import express from "express";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join as joinPath } from "node:path";

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
const PORT = Number(process.env.PORT || 3001);
const players = new Map();
const listings = new Map();
const parties = new Map();
const invitations = new Map();
const savePath = joinPath(process.cwd(),"data","characters.json");
let savedCharacters = {};
let saveTimer = null;
let dungeon = {active:false,partyId:null,floor:0};
const monsters = [
  {id:"slime-1",type:"slime",name:"초원 슬라임",level:1,x:17,z:-14,maxHp:45,hp:45,reward:18,drop:"slime_core",dropChance:.65,respawnMs:15000,respawnAt:0},
  {id:"slime-2",type:"slime",name:"초원 슬라임",level:1,x:23,z:-19,maxHp:45,hp:45,reward:18,drop:"slime_core",dropChance:.65,respawnMs:15000,respawnAt:0},
  {id:"wolf-1",type:"wolf",name:"숲 늑대",level:3,x:30,z:8,maxHp:100,hp:100,reward:45,drop:"wolf_pelt",dropChance:.55,respawnMs:22000,respawnAt:0},
  {id:"wolf-2",type:"wolf",name:"숲 늑대",level:3,x:37,z:13,maxHp:100,hp:100,reward:45,drop:"wolf_pelt",dropChance:.55,respawnMs:22000,respawnAt:0},
  {id:"golem-1",type:"golem",name:"바위 골렘",level:6,x:-5,z:-32,maxHp:240,hp:240,reward:110,drop:"golem_shard",dropChance:.45,respawnMs:35000,respawnAt:0},
  {id:"dragon-king",type:"boss",name:"고대의 화염룡",level:12,x:-18,z:-43,maxHp:1400,hp:1400,reward:1800,drop:"dragon_scale",dropChance:.8,respawnMs:180000,respawnAt:0}
];
const catalog = {
  copper: { name: "구리 광석", buy: 18, sell: 8 },
  iron: { name: "철 광석", buy: 45, sell: 22 },
  gold: { name: "금 광석", buy: 110, sell: 55 },
  crystal: { name: "수정", buy: 240, sell: 120 },
  slime_core: { name:"슬라임 핵", buy:70, sell:35 },
  wolf_pelt: { name:"늑대 가죽", buy:130, sell:65 },
  golem_shard: { name:"골렘 파편", buy:260, sell:130 },
  dragon_scale: {name:"용의 비늘",buy:900,sell:450},
  dungeon_token: {name:"던전 인장",buy:1200,sell:600}
};
const pickaxes = {
  wood: { name:"나무 곡괭이", tier:0, recipe:{}, gold:0 },
  copper: { name:"구리 곡괭이", tier:1, recipe:{copper:12}, gold:80 },
  iron: { name:"철 곡괭이", tier:2, recipe:{iron:10,copper:8}, gold:180 },
  gold: { name:"금 곡괭이", tier:3, recipe:{gold:8,iron:12}, gold:400 }
};
const weapons = {
  wood_sword:{name:"훈련용 검",damage:20,tier:0,recipe:{},gold:0},
  copper_sword:{name:"구리 검",damage:30,tier:1,recipe:{copper:12,slime_core:2},gold:100},
  iron_sword:{name:"철 검",damage:45,tier:2,recipe:{iron:10,copper:8,wolf_pelt:2},gold:250},
  crystal_blade:{name:"수정 검",damage:65,tier:3,recipe:{crystal:5,golem_shard:2},gold:700}
};
const classes = {
  warrior:{name:"전사",damage:1.15,maxHp:115,description:"공격 피해 +15%"},
  ranger:{name:"궁수",damage:1.08,maxHp:100,description:"균형형 공격"},
  mage:{name:"마법사",damage:1.3,maxHp:90,description:"공격 피해 +30%, 체력 낮음"},
  guardian:{name:"수호자",damage:.9,maxHp:145,description:"높은 체력"}
};
const armors = {
  cloth:{name:"천 갑옷",defense:0,recipe:{},gold:0,tier:0},
  leather:{name:"가죽 갑옷",defense:3,recipe:{wolf_pelt:4,slime_core:2},gold:180,tier:1},
  iron:{name:"철 갑옷",defense:7,recipe:{iron:14,golem_shard:2},gold:420,tier:2},
  crystal:{name:"수정 갑옷",defense:12,recipe:{crystal:8,golem_shard:5},gold:900,tier:3}
};
const nodes = [
  { id:"c1", type:"copper", x:-18, z:-3, requiredPickaxe:"wood", readyAt:0 },
  { id:"c2", type:"copper", x:-22, z:3, requiredPickaxe:"wood", readyAt:0 },
  { id:"i1", type:"iron", x:-27, z:-2, requiredPickaxe:"copper", readyAt:0 },
  { id:"i2", type:"iron", x:-31, z:4, requiredPickaxe:"copper", readyAt:0 },
  { id:"g1", type:"gold", x:-36, z:0, requiredPickaxe:"iron", readyAt:0 },
  { id:"x1", type:"crystal", x:-41, z:3, requiredPickaxe:"gold", readyAt:0 }
];
async function loadCharacters(){try{savedCharacters=JSON.parse(await readFile(savePath,"utf8"));}catch{savedCharacters={};}}
await loadCharacters();
function scheduleSave(){
 clearTimeout(saveTimer);
 saveTimer=setTimeout(async()=>{
  try{
   await mkdir(joinPath(process.cwd(),"data"),{recursive:true});
   for(const p of players.values())savedCharacters[p.saveKey]={name:p.name,gold:p.gold,inventory:p.inventory,pickaxe:p.pickaxe,weapon:p.weapon,weaponLevel:p.weaponLevel,classId:p.classId,armor:p.armor,hp:p.hp,maxHp:p.maxHp,kills:p.kills||0};
   await writeFile(savePath,JSON.stringify(savedCharacters,null,2));
  }catch(error){console.error("Character save failed:",error.message);}
 },250);
}
app.get("/health", (_req, res) => res.json({ ok:true, service:"golden-grind", online:players.size, listings:listings.size }));
app.use(express.static("dist"));
function send(socket, payload) { if (socket.readyState === 1) socket.send(JSON.stringify(payload)); }
function broadcast(payload) { for (const client of wss.clients) send(client,payload); }
function tell(player, text, ok=true) { send(player.socket,{type:"result",text,ok}); }
function partyFor(player){return player.partyId?parties.get(player.partyId):null;}
function publicParty(p){return {id:p.id,leaderId:p.leaderId,members:p.members.map(id=>({id,name:players.get(id)?.name||"오프라인"}))};}
function spawnDungeonWave(partyId){monsters.push({id:"dungeon-"+partyId+"-a",type:"dungeonMob",name:"지하 감시병",level:9,x:47,z:50,maxHp:220,hp:220,reward:0,drop:"dungeon_token",dropChance:0,respawnMs:0,respawnAt:0,dungeon:true,partyId},{id:"dungeon-"+partyId+"-b",type:"dungeonMob",name:"지하 감시병",level:9,x:54,z:53,maxHp:220,hp:220,reward:0,drop:"dungeon_token",dropChance:0,respawnMs:0,respawnAt:0,dungeon:true,partyId});}
function spawnDungeonBoss(partyId){monsters.push({id:"dungeon-"+partyId+"-boss",type:"dungeonBoss",name:"심연의 파수꾼",level:15,x:51,z:61,maxHp:2200,hp:2200,reward:0,drop:"dungeon_token",dropChance:0,respawnMs:0,respawnAt:0,dungeon:true,partyId,lastHit:0,phase:1});}
function distance(a,b) { return Math.hypot(a.x-b.x,a.z-b.z); }
function snapshot() {
  scheduleSave();
  const publicPlayers=[...players.values()].map(({id,name,x,z,gold,inventory,pickaxe,weapon,weaponLevel,hp,maxHp,kills,classId,armor,partyId})=>({id,name,x,z,gold,inventory,pickaxe,weapon,weaponLevel,hp,maxHp,kills:kills||0,classId,armor,partyId}));
  const publicListings=[...listings.values()].map(({id,sellerId,sellerName,item,qty,price,createdAt})=>({id,sellerId,sellerName,item,qty,price,createdAt,itemName:catalog[item].name}));
  const publicNodes=nodes.map(({id,type,x,z,readyAt,requiredPickaxe})=>({id,type,x,z,readyAt,requiredPickaxe,ready:Date.now()>=readyAt}));
  const now=Date.now();
  for(const m of monsters)if(!m.dungeon&&m.hp<=0&&now>=m.respawnAt){m.hp=m.maxHp;}
  const publicMonsters=monsters.map(({id,type,name,level,x,z,maxHp,hp,phase,dungeon:inDungeon})=>({id,type,name,level,x,z,maxHp,hp,phase,dungeon:!!inDungeon,alive:hp>0}));
  broadcast({type:"state",players:publicPlayers,listings:publicListings,nodes:publicNodes,monsters:publicMonsters,catalog,pickaxes,weapons,classes,armors,parties:[...parties.values()].map(publicParty),invitations:[...invitations.values()].filter(v=>players.has(v.to)).map(v=>({from:v.fromName})),dungeon:{active:dungeon.active,floor:dungeon.floor}});
}
function addItem(player,item,qty) { player.inventory[item]=(player.inventory[item]||0)+qty; }
wss.on("connection",(socket)=>{
  const id=randomUUID(); let player;
  socket.on("message",(raw)=>{
    let data; try{data=JSON.parse(raw.toString())}catch{return}
    if(!data||typeof data.type!=="string")return;
    if(data.type==="join"&&!player){
      const name=String(data.name||"모험가").replace(/[<>\u0000-\u001f]/g,"").trim().slice(0,16)||"모험가";
      const saveKey=name.toLocaleLowerCase("ko-KR");const prior=savedCharacters[saveKey];
      const classId=prior&&classes[prior.classId]?prior.classId:(classes[data.classId]?data.classId:"warrior");const chosen=classes[classId];
      player={id,name,saveKey,x:0,z:0,gold:prior?.gold??100,inventory:prior?.inventory||{},pickaxe:prior?.pickaxe||"wood",weapon:prior?.weapon||"wood_sword",weaponLevel:prior?.weaponLevel||0,classId,armor:prior?.armor||"cloth",hp:prior?.hp??chosen.maxHp,maxHp:prior?.maxHp??chosen.maxHp,socket,lastMine:0,lastAttack:0,lastMonsterHit:0,kills:prior?.kills||0,partyId:null};
      player.maxHp=chosen.maxHp+(armors[player.armor]?.defense||0)*2;player.hp=Math.min(player.hp,player.maxHp);
      players.set(id,player); send(socket,{type:"welcome",id,restored:!!prior});
      broadcast({type:"notice",text:`${name}님이 월드에 입장했습니다.`});tell(player,prior?"저장된 캐릭터를 불러왔어!":"새 캐릭터가 생성됐어. 닉네임으로 저장돼.");snapshot();scheduleSave();return;
    }
    if(!player)return;
    if(data.type==="partyCreate"){
      if(player.partyId){tell(player,"이미 파티에 속해 있어.",false);return}
      const party={id:randomUUID(),leaderId:id,members:[id]};parties.set(party.id,party);player.partyId=party.id;tell(player,"파티를 만들었어! 최대 5명까지 초대할 수 있어.");snapshot();return;
    }
    if(data.type==="partyInvite"){
      const party=partyFor(player);const target=[...players.values()].find(p=>p.name.toLocaleLowerCase("ko-KR")===String(data.name||"").trim().toLocaleLowerCase("ko-KR"));
      if(!party||party.leaderId!==id){tell(player,"파티장만 초대할 수 있어.",false);return}
      if(party.members.length>=5||!target||target.id===id||target.partyId){tell(player,"초대할 수 없는 플레이어야. 최대 5명이야.",false);return}
      invitations.set(party.id,{to:target.id,fromName:player.name});tell(player,target.name+"님에게 초대했어.");tell(target,player.name+"님이 파티에 초대했어! 패널에서 수락해.");snapshot();return;
    }
    if(data.type==="partyAccept"){
      const invite=[...invitations.entries()].find(([,v])=>v.to===id);if(!invite||player.partyId){tell(player,"받을 수 있는 초대가 없어.",false);return}
      const party=parties.get(invite[0]);invitations.delete(invite[0]);
      if(!party||party.members.length>=5){tell(player,"파티가 해산됐거나 가득 찼어.",false);return}
      party.members.push(id);player.partyId=party.id;tell(player,"파티에 참가했어!");snapshot();return;
    }
    if(data.type==="partyLeave"){
      const party=partyFor(player);if(!party){tell(player,"현재 파티가 없어.",false);return}
      if(dungeon.active&&dungeon.partyId===party.id){tell(player,"던전 진행 중에는 파티를 나갈 수 없어.",false);return}
      party.members=party.members.filter(v=>v!==id);player.partyId=null;if(!party.members.length)parties.delete(party.id);else if(party.leaderId===id)party.leaderId=party.members[0];tell(player,"파티에서 나왔어.");snapshot();return;
    }
    if(data.type==="dungeonStart"){
      const party=partyFor(player);if(!party||party.leaderId!==id){tell(player,"파티장만 던전을 시작할 수 있어.",false);return}
      if(dungeon.active){tell(player,"다른 파티가 던전을 진행 중이야.",false);return}
      const members=party.members.map(v=>players.get(v)).filter(Boolean);
      if(members.length!==party.members.length||members.some(v=>distance(v,{x:0,z:-50})>9)){tell(player,"파티원 모두 입구 X:0, Z:-50 근처에 모여야 해.",false);return}
      dungeon={active:true,partyId:party.id,floor:1};for(const member of members){member.x=50;member.z=48;}
      spawnDungeonWave(party.id);for(const member of members)tell(member,"던전 1층 시작! 감시병을 처치해.");snapshot();return;
    }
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
      if(monster.dungeon&&(!dungeon.active||player.partyId!==monster.partyId)){tell(player,"이 던전 몬스터는 해당 파티만 공격할 수 있어.",false);return}
      if(distance(player,monster)>5){tell(player,"몬스터에게 더 가까이 다가가야 해.",false);return}
      player.lastAttack=now;const weapon=weapons[player.weapon]||weapons.wood_sword;const damage=Math.round((weapon.damage+(player.weaponLevel||0)*5)*(classes[player.classId]?.damage||1));monster.hp=Math.max(0,monster.hp-damage);
      if(monster.hp<=0){
        player.kills=(player.kills||0)+1;
        if(monster.dungeon){
          if(monster.type==="dungeonBoss"){
            const party=parties.get(monster.partyId);
            for(const memberId of party?.members||[]){const member=players.get(memberId);if(member){member.gold+=500;addItem(member,"dungeon_token",1);member.x=0;member.z=0;tell(member,"던전 공략 성공! +500G · 던전 인장 1개!");}}
            for(let i=monsters.length-1;i>=0;i--)if(monsters[i].dungeon&&monsters[i].partyId===monster.partyId)monsters.splice(i,1);
            dungeon={active:false,partyId:null,floor:0};
          }else{
            const left=monsters.some(m=>m.dungeon&&m.partyId===monster.partyId&&m.hp>0);
            if(!left&&dungeon.floor===1){dungeon.floor=2;spawnDungeonBoss(monster.partyId);for(const memberId of parties.get(monster.partyId)?.members||[]){const member=players.get(memberId);if(member)tell(member,"2층 보스 등장! 심연의 파수꾼을 상대해!");}}
          }
        }else{
          player.gold+=monster.reward;let dropText="";if(Math.random()<monster.dropChance){addItem(player,monster.drop,1);dropText=" "+catalog[monster.drop].name+" 획득!";}monster.respawnAt=now+monster.respawnMs;tell(player,monster.name+" 처치! +"+monster.reward+"G."+dropText);
        }
      }
      else tell(player,weapon.name+" 공격! "+damage+" 피해 · 남은 체력 "+monster.hp+"/"+monster.maxHp);
      scheduleSave();snapshot();return;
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
    if(data.type==="craftWeapon"){
      if(Math.hypot(player.x,player.z-8)>6){tell(player,"대장간 가까이에서 무기를 제작해야 해.",false);return}
      const id=String(data.weapon||"");const recipe=weapons[id];const current=weapons[player.weapon]||weapons.wood_sword;
      if(!recipe||id==="wood_sword"||recipe.tier!==current.tier+1){tell(player,"현재 무기 다음 단계만 제작할 수 있어.",false);return}
      if(player.gold<recipe.gold){tell(player,"골드가 부족해!",false);return}
      for(const [mat,amount] of Object.entries(recipe.recipe)){if((player.inventory[mat]||0)<amount){tell(player,catalog[mat].name+" "+amount+"개가 필요해.",false);return}}
      for(const [mat,amount] of Object.entries(recipe.recipe))player.inventory[mat]-=amount;
      player.gold-=recipe.gold;player.weapon=id;player.weaponLevel=0;
      tell(player,recipe.name+" 제작 완료! 공격력 "+recipe.damage);snapshot();return;
    }
    if(data.type==="craftArmor"){
      if(Math.hypot(player.x,player.z-8)>6){tell(player,"대장간 가까이에서 방어구를 제작해야 해.",false);return}
      const id=String(data.armor||"");const recipe=armors[id];const current=armors[player.armor]||armors.cloth;
      if(!recipe||id==="cloth"||recipe.tier!==current.tier+1){tell(player,"현재 방어구 다음 단계만 제작할 수 있어.",false);return}
      if(player.gold<recipe.gold){tell(player,"골드가 부족해!",false);return}
      for(const [mat,amount] of Object.entries(recipe.recipe)){if((player.inventory[mat]||0)<amount){tell(player,catalog[mat].name+" "+amount+"개가 필요해.",false);return}}
      for(const [mat,amount] of Object.entries(recipe.recipe))player.inventory[mat]-=amount;
      player.gold-=recipe.gold;player.armor=id;player.maxHp=(classes[player.classId]?.maxHp||100)+recipe.defense*2;player.hp=Math.min(player.maxHp,player.hp+20);
      tell(player,recipe.name+" 제작 완료! 방어력 "+recipe.defense);snapshot();return;
    }
    if(data.type==="upgradeWeapon"){
      if(Math.hypot(player.x,player.z-8)>6){tell(player,"대장간 가까이에서 강화해야 해.",false);return}
      const weapon=weapons[player.weapon]||weapons.wood_sword;const level=player.weaponLevel||0;
      if(level>=5){tell(player,"무기 강화는 +5가 최대야.",false);return}
      const cost=100*(level+1);const material=level<2?"copper":level<4?"iron":"crystal";const amount=level+1;
      if(player.gold<cost){tell(player,cost+"G가 필요해.",false);return}
      if((player.inventory[material]||0)<amount){tell(player,catalog[material].name+" "+amount+"개가 필요해.",false);return}
      player.gold-=cost;player.inventory[material]-=amount;player.weaponLevel=level+1;
      tell(player,weapon.name+" +"+player.weaponLevel+" 강화 성공! 공격력 "+(weapon.damage+player.weaponLevel*5));snapshot();return;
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
    if(player){savedCharacters[player.saveKey]={name:player.name,gold:player.gold,inventory:player.inventory,pickaxe:player.pickaxe,weapon:player.weapon,weaponLevel:player.weaponLevel,classId:player.classId,armor:player.armor,hp:player.hp,maxHp:player.maxHp,kills:player.kills||0};scheduleSave();players.delete(id);const party=partyFor(player);if(party){party.members=party.members.filter(v=>v!==id);if(!party.members.length)parties.delete(party.id);else if(party.leaderId===id)party.leaderId=party.members[0];}for(const [partyId,invite] of invitations)if(invite.to===id)invitations.delete(partyId);if(dungeon.active&&dungeon.partyId===player.partyId&&!parties.has(player.partyId)){for(let i=monsters.length-1;i>=0;i--)if(monsters[i].dungeon&&monsters[i].partyId===player.partyId)monsters.splice(i,1);dungeon={active:false,partyId:null,floor:0};}for(const [listingId,listing] of listings)if(listing.sellerId===id)listings.delete(listingId);broadcast({type:"notice",text:player.name+"님이 월드를 떠났습니다."});snapshot()}
  });
});
setInterval(()=>{
  const now=Date.now();
  for(const monster of monsters){
    if(monster.hp<=0||now-(monster.lastHit||0)<(monster.type==="slime"?2600:monster.type==="wolf"?2100:3200))continue;
    const aggro=monster.type==="dungeonBoss"?24:monster.type==="boss"?22:monster.dungeon?18:14;
    const target=[...players.values()].filter(p=>p.hp>0&&distance(p,monster)<=aggro&&(!monster.dungeon||p.partyId===monster.partyId)).sort((a,b)=>distance(a,monster)-distance(b,monster))[0];
    if(!target)continue;
    const dist=distance(target,monster);const range=monster.type==="dungeonBoss"?4:monster.type==="boss"?3.2:2.2;
    if(dist>range){
      const speed=monster.type==="wolf"?3.2:monster.type==="boss"?1.35:monster.type==="dungeonBoss"?1.6:monster.type==="golem"?0.9:1.8;
      const step=Math.min(speed*.5,dist-range);
      monster.x+=(target.x-monster.x)/dist*step;monster.z+=(target.z-monster.z)/dist*step;
      continue;
    }
    monster.lastHit=now;
    if(monster.type==="dungeonBoss")monster.phase=monster.hp<=monster.maxHp*.3?3:monster.hp<=monster.maxHp*.65?2:1;
    const baseDamage=monster.type==="slime"?6:monster.type==="wolf"?10:monster.type==="boss"?28:monster.type==="dungeonBoss"?(monster.phase===3?36:monster.phase===2?26:18):monster.dungeon?18:16;
    const defense=armors[target.armor]?.defense||0;const damage=Math.max(1,baseDamage-defense);
    target.hp=Math.max(0,target.hp-damage);
    tell(target,monster.name+"의 반격! "+damage+" 피해 (HP "+target.hp+"/"+target.maxHp+")");
    if(target.hp<=0){target.hp=target.maxHp;target.x=dungeon.active&&target.partyId===dungeon.partyId?50:0;target.z=dungeon.active&&target.partyId===dungeon.partyId?48:0;tell(target,"기절했어! 체력을 회복하고 안전 지점에서 다시 시작해.");scheduleSave();}
  }
},500);
setInterval(snapshot,1000);
server.listen(PORT,"0.0.0.0",()=>console.log(`GOLDEN GRIND server listening on ${PORT}`));
