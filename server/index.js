import express from "express";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
const PORT = Number(process.env.PORT || 3001);
const players = new Map();

app.get("/health", (_req, res) => res.json({ ok: true, service: "golden-grind", online: players.size }));
app.use(express.static("dist"));

function broadcast(payload) {
  const message = JSON.stringify(payload);
  for (const client of wss.clients) if (client.readyState === 1) client.send(message);
}
function snapshot() {
  broadcast({ type: "state", players: [...players.values()].map(({ id, name, x, z, gold }) => ({ id, name, x, z, gold })) });
}
wss.on("connection", (socket) => {
  const id = randomUUID();
  let player;
  socket.on("message", (raw) => {
    let data;
    try { data = JSON.parse(raw.toString()); } catch { return; }
    if (!data || typeof data.type !== "string") return;
    if (data.type === "join" && !player) {
      const name = String(data.name || "모험가").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 16) || "모험가";
      player = { id, name, x: 0, z: 0, gold: 100, socket };
      players.set(id, player);
      socket.send(JSON.stringify({ type: "welcome", id }));
      broadcast({ type: "notice", text: `${name}님이 월드에 입장했습니다.` });
      snapshot();
      return;
    }
    if (!player) return;
    if (data.type === "move") {
      const x = Number(data.x), z = Number(data.z);
      if (Number.isFinite(x) && Number.isFinite(z)) {
        player.x = Math.max(-70, Math.min(70, x));
        player.z = Math.max(-70, Math.min(70, z));
      }
    }
    if (data.type === "chat") {
      const text = String(data.text || "").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 180);
      if (text) broadcast({ type: "chat", name: player.name, text });
    }
  });
  socket.on("close", () => {
    if (player) {
      players.delete(id);
      broadcast({ type: "notice", text: `${player.name}님이 월드를 떠났습니다.` });
      snapshot();
    }
  });
});
setInterval(snapshot, 250);
server.listen(PORT, "0.0.0.0", () => console.log(`GOLDEN GRIND server listening on ${PORT}`));