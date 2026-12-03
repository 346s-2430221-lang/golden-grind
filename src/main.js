import * as THREE from "three";
import "./style.css";

const game = document.querySelector("#game");
const nameScreen = document.querySelector("#name-screen");
const joinForm = document.querySelector("#join-form");
const nicknameInput = document.querySelector("#nickname");
const chatForm = document.querySelector("#chat-form");
const chatInput = document.querySelector("#chat-input");
const messages = document.querySelector("#messages");
const ranking = document.querySelector("#ranking");

let socket;
let myId;
let nickname = "";
const players = new Map();
const keys = new Set();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bc5d8);
scene.fog = new THREE.Fog(0x9bc5d8, 28, 95);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 160);
camera.position.set(0, 3.2, 7);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
game.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdff4ff, 0x5d654d, 2.0));
const sun = new THREE.DirectionalLight(0xffedc9, 2.2);
sun.position.set(-12, 22, 8);
sun.castShadow = true;
scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), new THREE.MeshStandardMaterial({ color: 0x66875c, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const plaza = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 0.22, 48), new THREE.MeshStandardMaterial({ color: 0xb8aa8a }));
plaza.position.y = 0.02;
plaza.receiveShadow = true;
scene.add(plaza);

function block(x, y, z, sx, sy, sz, color) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshStandardMaterial({ color, roughness: 0.88 }));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// Small frontier village around the central spawn plaza.
for (let i = 0; i < 18; i++) {
  const a = (i / 18) * Math.PI * 2;
  const r = 21 + (i % 3) * 2.2;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  block(x, 2.1, z, 5.2, 4.2, 4.8, i % 2 ? 0x9b7656 : 0xb18b62);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.8, 4), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x694b42 : 0x765047 }));
  roof.position.set(x, 5.6, z); roof.rotation.y = Math.PI / 4; roof.castShadow = true; scene.add(roof);
}
for (let i = 0; i < 28; i++) {
  const a = Math.random() * Math.PI * 2, r = 15 + Math.random() * 43;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  block(x, 1.2, z, 0.7, 2.4, 0.7, 0x624b35);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.5, 7), new THREE.MeshStandardMaterial({ color: 0x315c43 }));
  crown.position.set(x, 4.5, z); crown.castShadow = true; scene.add(crown);
}

const avatarGeometry = new THREE.CapsuleGeometry(0.48, 0.8, 4, 8);
const myMaterial = new THREE.MeshStandardMaterial({ color: 0xe8bd62 });
const myAvatar = new THREE.Mesh(avatarGeometry, myMaterial);
myAvatar.position.set(0, 1.1, 0); myAvatar.castShadow = true; scene.add(myAvatar);

function addMessage(text, kind = "") {
  const p = document.createElement("p");
  p.className = kind;
  p.textContent = text;
  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;
  while (messages.children.length > 60) messages.firstChild.remove();
}
function send(data) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
}
function makeRemote(id, name) {
  const mesh = new THREE.Mesh(avatarGeometry, new THREE.MeshStandardMaterial({ color: 0x77b9db }));
  mesh.position.set(0, 1.1, 0); mesh.castShadow = true; scene.add(mesh);
  players.set(id, { mesh, name, target: new THREE.Vector3() });
}
function updateHud(data) {
  document.querySelector("#online").textContent = data.players.length;
  ranking.replaceChildren();
  [...data.players].sort((a,b) => b.gold - a.gold).slice(0, 8).forEach((p, i) => {
    const li = document.createElement("li");
    li.textContent = `${i + 1}. ${p.name} · ${p.gold}G`;
    ranking.appendChild(li);
  });
}
function connect() {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  socket = new WebSocket(`${protocol}//${location.host}/ws`);
  socket.addEventListener("open", () => send({ type: "join", name: nickname }));
  socket.addEventListener("message", (event) => {
    const data = JSON.parse(event.data);
    if (data.type === "welcome") { myId = data.id; addMessage(`월드에 입장했습니다. 환영합니다, ${nickname}!`, "system"); }
    if (data.type === "state") {
      updateHud(data);
      const live = new Set(data.players.map(p => p.id));
      for (const p of data.players) {
        if (p.id === myId) { document.querySelector("#gold").textContent = p.gold; continue; }
        if (!players.has(p.id)) makeRemote(p.id, p.name);
        const remote = players.get(p.id);
        remote.name = p.name;
        remote.target.set(p.x, 1.1, p.z);
      }
      for (const [id, remote] of players) if (!live.has(id)) { scene.remove(remote.mesh); players.delete(id); }
    }
    if (data.type === "chat") addMessage(`${data.name}: ${data.text}`);
    if (data.type === "notice") addMessage(data.text, "system");
  });
  socket.addEventListener("close", () => addMessage("서버 연결이 끊겼습니다. 새로고침해 주세요.", "system"));
}
joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  nickname = nicknameInput.value.trim();
  if (nickname.length < 2) return;
  nameScreen.classList.add("hidden");
  connect();
});
chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (text) send({ type: "chat", text });
  chatInput.value = "";
});
addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys.add(e.code);
  if (e.code === "Enter") { chatInput.focus(); e.preventDefault(); }
});
addEventListener("keyup", (e) => keys.delete(e.code));

let yaw = 0;
renderer.domElement.addEventListener("click", () => renderer.domElement.requestPointerLock?.());
addEventListener("mousemove", (e) => {
  if (document.pointerLockElement === renderer.domElement) yaw -= e.movementX * 0.002;
});
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

let lastSend = 0;
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const forward = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0);
  const side = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
  const direction = new THREE.Vector3(side, 0, -forward);
  if (direction.lengthSq()) {
    direction.normalize().applyAxisAngle(new THREE.Vector3(0,1,0), yaw);
    myAvatar.position.addScaledVector(direction, 7 * dt);
    myAvatar.position.x = THREE.MathUtils.clamp(myAvatar.position.x, -70, 70);
    myAvatar.position.z = THREE.MathUtils.clamp(myAvatar.position.z, -70, 70);
    myAvatar.rotation.y = Math.atan2(direction.x, direction.z);
  }
  camera.position.set(myAvatar.position.x + Math.sin(yaw) * 7, 4.2, myAvatar.position.z + Math.cos(yaw) * 7);
  camera.lookAt(myAvatar.position.x, 1.1, myAvatar.position.z);
  for (const remote of players.values()) remote.mesh.position.lerp(remote.target, 0.18);
  const now = performance.now();
  if (now - lastSend > 80 && myId) {
    send({ type: "move", x: myAvatar.position.x, z: myAvatar.position.z });
    lastSend = now;
  }
  renderer.render(scene, camera);
}
animate();