import express from "express";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
const PORT = Number(process.env.PORT || 3001);
const players = new Map();
const listings = new Map();
const monsters = [
  {id:"slime-1",type:"slime",name:"초원 슬라임",level:1,x:17,z:-14,maxHp:45,hp:45,reward:18,drop:"slime_core",dropChance:.65,respawnMs:15000,respawnAt:0},
  {id:"slime-2",type:"slime",name:"초원 슬라임",level:1,x:23,z:-19,maxHp:45,hp:45,reward:18,drop:"slime_core",dropChance:.65,respawnMs:15000,respawnAt:0},
  {id:"wolf-1",type:"wolf",name:"숲 늑대",level:3,x:30,z:8,maxHp:100,hp:100,reward:45,drop:"wolf_pelt",dropChance:.55,respawnMs:22000,respawnAt:0},
  {id:"wolf-2",type:"wolf",name:"숲 늑대",level:3,x:37,z:13,maxHp:100,hp:100,reward:45,drop:"wolf_pelt",dropChance:.55,respawnMs:22000,respawnAt:0},
  {id:"golem-1",type:"golem",name:"바위 골렘",level:6,x:-5,z:-32,maxHp:240,hp:240,reward:110,drop:"golem_shard",dropChance:.45,respawnMs:35000,respawnAt:0}
];
const catalog = {
  copper: { name: "구리 광석", buy: 18, sell: 8 },
  iron: { name: "철 광석", buy: 45, sell: 22 },
  gold: { name: "금 광석", buy: 110, sell: 55 },
  crystal: { name: "수정", buy: 240, sell: 120 },
  slime_core: { name:"슬라임 핵", buy:70, sell:35 },
  wolf_pelt: { name:"늑대 가죽", buy:130, sell:65 },
  golem_shard: { name:"골렘 파편", buy:260, sell:130 }
};
const pickaxes = {
  wood: { name:"나무 곡괭이", tier:0, recipe:{}, gold:0 },
  copper: { name:"구리 곡괭이", tier:1, recipe:{copper:12}, gold:80 },
  iron: { name:"철 곡괭이", tier:2, recipe:{iron:10,copper:8}, gold:180 },
  gold: { name:"금 곡괭이", tier:3, recipe:{gold:8,iron:12}, gold:400 }
};
const nodes = [
  { id:"c1", type:"copper", x:-18, z:-3, requiredPickaxe:"wood", readyAt:0 },
  { id:"c2", type:"copper", x:-22, z:3, requiredPickaxe:"wood", readyAt:0 },
  { id:"i1", type:"iron", x:-27, z:-2, requiredPickaxe:"copper", readyAt:0 },
  { id:"i2", type:"iron", x:-31, z:4, requiredPickaxe:"copper", readyAt:0 },
  { id:"g1", type:"gold", x:-36, z:0, requiredPickaxe:"iron", readyAt:0 },
  { id:"x1", type:"crystal", x:-41, z:3, requiredPickaxe:"gold", readyAt:0 }
];
app.get("/health", (_req, res) => res.json({ ok:true, service:"golden-grind", online:players.size, listings:listings.size }));
app.use(express.static("dist"));
function send(socket, payload) { if (socket.readyState === 1) socket.send(JSON.stringify(payload)); }
function broadcast(payload) { for (const client of wss.clients) send(client,payload); }
function tell(player, text, ok=true) { send(player.socket,{type:"result",text,ok}); }
function distance(a,b) { return Math.hypot(a.x-b.x,a.z-b.z); }
function snapshot() {
  const publicPlayers=[...players.values()].map(({id,name,x,z,gold,inventory,pickaxe,kills})=>({id,name,x,z,gold,inventory,pickaxe,kills:kills||0}));
  const publicListings=[...listings.values()].map(({id,sellerId,sellerName,item,qty,price,createdAt})=>({id,sellerId,sellerName,item,qty,price,createdAt,itemName:catalog[item].name}));
  const publicNodes=nodes.map(({id,type,x,z,readyAt,requiredPickaxe})=>({id,type,x,z,readyAt,requiredPickaxe,ready:Date.now()>=readyAt}));
  const now=Date.now();
  for(const m of monsters)if(m.hp<=0&&now>=m.respawnAt){m.hp=m.maxHp;}
  const publicMonsters=monsters.map(({id,type,name,level,x,z,maxHp,hp})=>({id,type,name,level,x,z,maxHp,hp,alive:hp>0}));
  broadcast({type:"state",players:publicPlayers,listings:publicListings,nodes:publicNodes,monsters:publicMonsters,catalog,pickaxes});
}
function addItem(player,item,qty) { player.inventory[item]=(player.inventory[item]||0)+qty; }
wss.on("connection",(socket)=>{
  const id=randomUUID(); let player;
  socket.on("message",(raw)=>{
    let data; try{data=JSON.parse(raw.toString())}catch{return}
    if(!data||typeof data.type!=="string")return;
    if(data.type==="join"&&!player){
      const name=String(data.name||"모험가").replace(/[<>\u0000-\u001f]/g,"").trim().slice(0,16)||"모험가";
      player={id,name,x:0,z:0,gold:100,inventory:{},pickaxe:"wood",socket,lastMine:0,lastAttack:0,kills:0};
      players.set(id,player); send(socket,{type:"welcome",id});
      broadcast({type:"notice",text:`${name}님이 월드에 입장했습니다.`}); snapshot(); return;
    }
    if(!player)return;
    if(data.type==="move"){
      const x=Number(data.x),z=Number(data.z);
      if(Number.isFinite(x)&&Number.isFinite(z)){player.x=Math.max(-70,Math.min(70,x));player.z=Math.max(-70,Math.min(70,z))}
    }
    if(data.type==="chat"){
      const text=String(data.text||"").replace(/[<>\u0000-\u001f]/g,"").trim().slice(0,180);
      if(text)broadcast({type:"chat",name:player.name,text});
    }
    if(data.type==="attack"){
      const now=Date.now();
      if(now-player.lastAttack<750){tell(player,"공격은 잠깐 쉬었다가 다시 할 수 있어.",false);return}
      const monster=monsters.find(m=>m.id===String(data.monsterId||""));
      if(!monster||monster.hp<=0){tell(player,"그 몬스터는 지금 공격할 수 없어.",false);return}
      if(distance(player,monster)>5){tell(player,"몬스터에게 더 가까이 다가가야 해.",false);return}
      player.lastAttack=now;monster.hp=Math.max(0,monster.hp-25);
      if(monster.hp<=0){player.gold+=monster.reward;player.kills=(player.kills||0)+1;let dropText="";if(Math.random()<monster.dropChance){addItem(player,monster.drop,1);dropText=` ${catalog[monster.drop].name} 획득!`;}monster.respawnAt=now+monster.respawnMs;tell(player,`${monster.name} 처치! +${monster.reward}G.${dropText}`);}
      else tell(player,`${monster.name} 공격! 남은 체력 ${monster.hp}/${monster.maxHp}`);
      snapshot();return;
    }
    if(data.type==="mine"){
      const now=Date.now();
      if(now-player.lastMine<900){tell(player,"잠깐만! 채집은 조금 기다려야 해.",false);return}
      const node=nodes.find(n=>n.id===data.nodeId);
      if(!node||distance(player,node)>5){tell(player,"광맥 가까이에서 채집해야 해.",false);return}
      if((pickaxes[player.pickaxe]?.tier??0)<(pickaxes[node.requiredPickaxe]?.tier??0)){tell(player,pickaxes[node.requiredPickaxe].name+" 이상이 필요해!",false);return}
      if(now<node.readyAt){tell(player,"이 광맥은 아직 다시 생성되지 않았어.",false);return}
      const qty=node.type==="copper"?2:1;
      addItem(player,node.type,qty); player.lastMine=now; node.readyAt=now+12000;
      tell(player,`${catalog[node.type].name} ${qty}개를 채집했어!`); snapshot();
    }
    if(data.type==="shop"){
      if(Math.hypot(player.x-12,player.z)>6){tell(player,"마을 상인 가까이에서 거래해야 해.",false);return}
      const item=String(data.item||""); const action=data.action;
      const entry=catalog[item]; const qty=Math.floor(Number(data.qty));
      if(!entry||!Number.isInteger(qty)||qty<1||qty>99){tell(player,"거래 수량을 확인해 줘.",false);return}
      if(action==="buy"){
        const cost=entry.buy*qty;if(player.gold<cost){tell(player,"골드가 부족해!",false);return}
        player.gold-=cost;addItem(player,item,qty);tell(player,`${entry.name} ${qty}개 구매 완료!`);
      }else if(action==="sell"){
        if((player.inventory[item]||0)<qty){tell(player,"가방에 수량이 부족해.",false);return}
        player.inventory[item]-=qty;player.gold+=entry.sell*qty;tell(player,`${entry.name} ${qty}개 판매 완료!`);
      }else return;
      snapshot();
    }
    if(data.type==="craftPickaxe"){
      if(Math.hypot(player.x,player.z-8)>6){tell(player,"대장간 가까이에서 곡괭이를 제작해야 해.",false);return}
      const pickId=String(data.pickaxe||"");const recipe=pickaxes[pickId];const current=pickaxes[player.pickaxe];
      if(!recipe||pickId==="wood"||!current||recipe.tier!==current.tier+1){tell(player,"현재 곡괭이 다음 단계만 제작할 수 있어.",false);return}
      if(player.gold<recipe.gold){tell(player,"골드가 부족해!",false);return}
      for(const [material,amount] of Object.entries(recipe.recipe)){if((player.inventory[material]||0)<amount){tell(player,catalog[material].name+" "+amount+"개가 필요해.",false);return}}
      for(const [material,amount] of Object.entries(recipe.recipe))player.inventory[material]-=amount;
      player.gold-=recipe.gold;player.pickaxe=pickId;
      tell(player,recipe.name+" 제작 완료! 더 높은 등급의 광맥을 캘 수 있어.");snapshot();
    }
    if(data.type==="list"){
      const item=String(data.item||"");const qty=Math.floor(Number(data.qty));const price=Math.floor(Number(data.price));
      const myCount=[...listings.values()].filter(l=>l.sellerId===id).length;
      if(myCount>=5){tell(player,"개인 상점에는 상품을 최대 5개까지 등록할 수 있어.",false);return}
      if(!catalog[item]||!Number.isInteger(qty)||qty<1||qty>99||!Number.isInteger(price)||price<1||price>100000){tell(player,"등록 정보를 확인해 줘. 수량은 1~99개, 가격은 1~100,000G야.",false);return}
      if((player.inventory[item]||0)<qty){tell(player,"등록할 아이템이 부족해.",false);return}
      player.inventory[item]-=qty;const listing={id:randomUUID(),sellerId:id,sellerName:player.name,item,qty,price,createdAt:Date.now()};
      listings.set(listing.id,listing);tell(player,`${catalog[item].name} ${qty}개를 ${price}G에 등록했어.`);snapshot();
    }
    if(data.type==="buyListing"){
      const listing=listings.get(String(data.listingId||""));
      if(!listing){tell(player,"이미 판매되었거나 사라진 상품이야.",false);return}
      if(listing.sellerId===id){tell(player,"내 상품은 구매할 수 없어.",false);return}
      if(player.gold<listing.price){tell(player,"골드가 부족해!",false);return}
      const seller=players.get(listing.sellerId);
      if(!seller){tell(player,"판매자가 접속을 종료했어. 상품을 취소할 수 있어.",false);return}
      player.gold-=listing.price;seller.gold+=listing.price;addItem(player,listing.item,listing.qty);listings.delete(listing.id);
      tell(player,`${catalog[listing.item].name} 구매 완료!`);tell(seller,`${listing.itemName||catalog[listing.item].name} 상품이 판매되어 ${listing.price}G를 받았어!`);snapshot();
    }
    if(data.type==="cancelListing"){
      const listing=listings.get(String(data.listingId||""));
      if(!listing||listing.sellerId!==id){tell(player,"취소할 수 없는 상품이야.",false);return}
      addItem(player,listing.item,listing.qty);listings.delete(listing.id);tell(player,"상품 등록을 취소했어. 아이템을 돌려받았어.");snapshot();
    }
  });
  socket.on("close",()=>{
    if(player){players.delete(id);for(const [listingId,listing] of listings)if(listing.sellerId===id)listings.delete(listingId);broadcast({type:"notice",text:`${player.name}님이 월드를 떠났습니다.`});snapshot()}
  });
});
setInterval(snapshot,1000);
server.listen(PORT,"0.0.0.0",()=>console.log(`GOLDEN GRIND server listening on ${PORT}`));
