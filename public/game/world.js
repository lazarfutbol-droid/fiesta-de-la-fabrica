// Los obreros en la fábrica: tu personaje (con controles) y los de tus amigos (por red).
import * as THREE from "three";
import { socket } from "../net.js";
import { createCharacter } from "../scene/character.js";
import { ARENA } from "../scene/factory.js";

const SPEED = 6;
const JUMP = 7.5;
const GRAVITY = 22;
const RADIUS = 0.4;
const PUSH_RANGE = 1.7;
const PUSH_COOLDOWN = 0.6;
const SEND_EVERY = 1 / 15; // 15 veces por segundo

// Límites de la sala y obstáculos (círculos y rectángulos en el piso).
const BOUNDS = { x: 20.5, z: 18.5 };
const POST = ARENA.size / 2 + 1.1;
const CIRCLES = [[-POST, -POST, 0.45], [POST, -POST, 0.45], [-POST, POST, 0.45], [POST, POST, 0.45]];
const RECTS = [
  [15, -2, 1.3, 13], // cinta transportadora
  [15, -15.6, 1.7, 1], // trituradora
];

let scene = null;
let active = false;
let me = null; // { char, pos, vel, grounded, ry, pushCd, knock }
const others = new Map(); // id -> { char, pos, target, ry, targetRy, speed, look }
let sendT = 0;
let lastSent = "";
let pushQueued = false;
const keys = new Set();
let mode = "lobby"; // "lobby" (paseando por la fábrica) o "game" (en un minijuego)
let frozen = false; // durante la cuenta regresiva no se puede caminar
const GAME_LIMIT = ARENA.size / 2 - RADIUS;
// Zona de juego de cada minijuego: límites y tipo de cámara ("arena" = ve todo, "follow" = te sigue de atrás)
const ARENA_AREA = { minX: -GAME_LIMIT, maxX: GAME_LIMIT, minZ: -GAME_LIMIT, maxZ: GAME_LIMIT, cam: "arena" };
let area = ARENA_AREA;

const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const CAM_OFFSET = new THREE.Vector3(0, 4.6, 6.8);
// Por debajo de las vigas de la prensa (a 8 m) para que no tapen la arena.
const GAME_CAM_OFFSET = new THREE.Vector3(0, 7.2, 8.6);
// Alta y poco atrás: por encima de La Barredora (5 m) y mirando el piso donde están las minas
const FOLLOW_CAM_OFFSET = new THREE.Vector3(0, 9, 4.2);

// ---- Nombres arriba de las cabezas (texto de la página, siempre legible) ----
const labelLayer = document.getElementById("labels");
function makeLabel(p, isMe) {
  const el = document.createElement("div");
  el.className = "name-label" + (isMe ? " me" : "");
  el.textContent = p.name;
  el.style.setProperty("--c", p.color);
  labelLayer.append(el);
  return el;
}
const tmp = new THREE.Vector3();
function placeLabel(el, pos, camera, dead = false) {
  tmp.set(pos.x, pos.y + (dead ? 0.6 : 2.45), pos.z).project(camera);
  const visible = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
  el.style.display = visible ? "" : "none";
  if (!visible) return;
  const x = (tmp.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
  el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
}

export function init(theScene) {
  scene = theScene;

  window.addEventListener("keydown", (e) => {
    if (!active || (e.target instanceof Element && e.target.closest("input, textarea"))) return;
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
    if ((k === "e" || k === "j") && !e.repeat) pushQueued = true;
    keys.add(k);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());
  document.getElementById("game").addEventListener("mousedown", () => active && (pushQueued = true));

  socket.on("p:move", ({ id, x, y, z, ry }) => {
    const o = others.get(id);
    if (!o) return;
    o.target.set(x, y, z);
    o.targetRy = ry;
  });
  socket.on("p:act", ({ id, act }) => {
    const o = others.get(id);
    if (o && act === "push") o.pushing = true;
  });
  socket.on("p:pushed", ({ dx, dz }) => {
    if (!me || me.dead) return;
    me.knock.set(dx * 11, 0, dz * 11);
    me.vel.y = Math.max(me.vel.y, 4.5);
    me.grounded = false;
  });
}

export const isActive = () => active;

/** Posición de tu obrero (la usa el minijuego para saber si te aplastaron). */
export const myPosition = () => (me ? { x: +me.pos.x.toFixed(2), y: +me.pos.y.toFixed(2), z: +me.pos.z.toFixed(2) } : null);
export const amIDead = () => !!me?.dead;

/** Cambia entre la sala y un minijuego (con su zona y su cámara). */
export function setMode(m, gameArea = ARENA_AREA) {
  mode = m;
  area = gameArea;
  frozen = false;
}

/** ¿Estás completamente quieto? (para el detector de minas) */
export const amIStill = () => !!me && !me.dead && me.grounded && (me.speed || 0) < 0.05 && !frozen;

/** Más lento o más rápido (ej. herido = 0.7). */
export function setSpeedFactor(f) {
  if (me) me.speedFactor = f;
}

/** Los demás jugadores (para minijuegos que les apuntan, ej. el Capataz). */
export function getOthers() {
  return [...others.entries()].map(([id, o]) => ({ id, group: o.char.group, pos: o.pos, dead: !!o.dead }));
}

/**
 * Modo "guiado": el minijuego decide dónde está tu personaje (ej. sobre una escalera mecánica).
 * Sin gravedad ni teclas de movimiento; igual se anima y se envía la posición a los demás.
 */
export function setScripted(on) {
  if (me) me.scripted = on;
}
export function placeMe(x, y, z, ry = Math.PI, speed = 0) {
  if (!me || me.dead) return;
  me.pos.set(x, y, z);
  me.ry = ry;
  me.scriptSpeed = speed;
}

/** Golpe de herramienta: mueve los brazos (y los demás lo ven), sin empujar a nadie. */
export function hammer() {
  if (!me || me.dead) return;
  me.char.animate(0, { pushing: true, groundY: me.pos.y });
  socket.emit("p:act", "push");
}

/** Perdiste las piernas: más lento, sin saltar. */
export function setLegless(on = true) {
  if (!me) return;
  me.legless = on;
  me.char.setLegless(on);
}
export const amILegless = () => !!me?.legless;
export function setOtherLegless(id) {
  const o = others.get(id);
  if (o) o.char.setLegless(true);
}
export function setFrozen(f) {
  frozen = f;
  if (f && me) me.knock.set(0, 0, 0);
}

/** Te lleva a un lugar (la salida del minijuego), mirando al centro. */
export function teleport(x, z) {
  if (!me) return;
  me.pos.set(x, ARENA.height, z);
  me.vel.set(0, 0, 0);
  me.knock.set(0, 0, 0);
  me.ry = Math.atan2(-x, -z);
  me.char.body.rotation.y = me.ry;
  lastSent = "";
}

// Aplastado: queda chato en el piso, con una mancha.
let splatTex = null;
function flatten(entry) {
  if (entry.dead) return;
  entry.dead = true;
  const body = entry.char.body;
  body.scale.set(1.45, 0.1, 1.45);
  body.position.y = 0.02;
  entry.char.group.children.forEach((c) => c !== body && (c.visible = false)); // sin sombra
  if (!splatTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 16;
    const g = c.getContext("2d");
    g.fillStyle = "#5a1410";
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5) + Math.sin(x * 2.1 + y) * 1.5;
      if (d < 6.5) g.fillRect(x, y, 1, 1);
    }
    splatTex = new THREE.CanvasTexture(c);
    splatTex.magFilter = splatTex.minFilter = THREE.NearestFilter;
  }
  const splat = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ map: splatTex, transparent: true, depthWrite: false })
  );
  splat.rotation.x = -Math.PI / 2;
  splat.position.y = 0.025;
  entry.char.group.add(splat);
  entry.label.classList.add("dead");
}

/** Te aplastaron. */
export function killMe() {
  if (!me || me.dead) return;
  me.pos.y = groundAt(me.pos.x, me.pos.z);
  flatten(me);
  // Avisar la posición final
  socket.emit("p:move", { x: me.pos.x, y: me.pos.y, z: me.pos.z, ry: me.ry });
}

/** Aplastaron a otro. */
export function killOther(id) {
  const o = others.get(id);
  if (o) flatten(o);
}

// 8 lugares en ronda sobre la arena; se elige uno donde no haya nadie.
function spawnPoint(room) {
  const taken = room.players.filter((p) => p.id !== socket.id && p.s).map((p) => p.s);
  const start = room.players.findIndex((p) => p.id === socket.id);
  for (let i = 0; i < 8; i++) {
    const a = (((start + i) % 8) / 8) * Math.PI * 2;
    const x = Math.sin(a) * 2.8, z = Math.cos(a) * 2.8;
    if (taken.every((s) => Math.hypot(s.x - x, s.z - z) > 1.4)) return new THREE.Vector3(x, ARENA.height, z);
  }
  return new THREE.Vector3((Math.random() - 0.5) * 6, ARENA.height, (Math.random() - 0.5) * 6);
}

function makeOther(p) {
  const char = createCharacter(p);
  const pos = p.s ? new THREE.Vector3(p.s.x, p.s.y, p.s.z) : new THREE.Vector3(0, ARENA.height, 0);
  char.group.position.copy(pos);
  scene.add(char.group);
  return { char, pos: char.group.position, target: pos.clone(), ry: p.s?.ry || 0, targetRy: p.s?.ry || 0, speed: 0, look: p, pushing: false, label: makeLabel(p, false) };
}

function removeOther(o) {
  scene.remove(o.char.group);
  o.label.remove();
}

function lookKey(p) {
  return `${p.name}|${p.color}|${p.char}`;
}

/** Entrar a la sala: aparece tu obrero y los de los demás. */
export function enter(room) {
  leave();
  active = true;
  const idx = room.players.findIndex((p) => p.id === socket.id);
  const mine = room.players[idx];
  const char = createCharacter(mine);
  const pos = spawnPoint(room);
  char.group.position.copy(pos);
  scene.add(char.group);
  me = { char, pos: char.group.position, vel: new THREE.Vector3(), knock: new THREE.Vector3(), grounded: true, ry: 0, pushCd: 0, look: mine, label: makeLabel(mine, true) };
  me.char.body.rotation.y = Math.atan2(-pos.x, -pos.z); // mirando al centro
  me.ry = me.char.body.rotation.y;
  camPos.copy(pos).add(CAM_OFFSET);
  camLook.set(pos.x, pos.y + 1.2, pos.z);
  sync(room);
  lastSent = "";
}

/** Actualiza quién está en la sala. */
export function sync(room) {
  if (!active) return;
  // Si cambiaste de personaje, se rehace tu modelo en el mismo lugar.
  const mine = room.players.find((p) => p.id === socket.id);
  if (me && mine && lookKey(mine) !== lookKey(me.look)) {
    const pos = me.pos.clone();
    scene.remove(me.char.group);
    me.char = createCharacter(mine);
    me.char.group.position.copy(pos);
    me.pos = me.char.group.position;
    me.char.body.rotation.y = me.ry;
    scene.add(me.char.group);
    me.look = mine;
  }
  const ids = new Set(room.players.map((p) => p.id));
  for (const [id, o] of others) {
    if (!ids.has(id)) {
      removeOther(o);
      others.delete(id);
    }
  }
  for (const p of room.players) {
    if (p.id === socket.id) continue;
    const o = others.get(p.id);
    if (o && lookKey(o.look) === lookKey(p)) continue;
    if (o) removeOther(o);
    others.set(p.id, makeOther(p));
  }
}

/** Salir: se borran todos los obreros. */
export function leave() {
  active = false;
  if (me) {
    scene.remove(me.char.group);
    me.label.remove();
  }
  me = null;
  for (const o of others.values()) removeOther(o);
  others.clear();
  keys.clear();
}

function groundAt(x, z) {
  const h = ARENA.size / 2;
  return Math.abs(x) <= h && Math.abs(z) <= h ? ARENA.height : 0;
}

function collide(p, prevX, prevZ) {
  if (mode === "game") {
    p.x = THREE.MathUtils.clamp(p.x, area.minX, area.maxX);
    p.z = THREE.MathUtils.clamp(p.z, area.minZ, area.maxZ);
    // Obstáculos propios del minijuego (ej. coberturas del patio)
    for (const [cx, cz, hw, hd] of area.rects || []) {
      const ex = hw + RADIUS, ez = hd + RADIUS;
      const dx = p.x - cx, dz = p.z - cz;
      if (Math.abs(dx) < ex && Math.abs(dz) < ez) {
        if (ex - Math.abs(dx) < ez - Math.abs(dz)) p.x = cx + Math.sign(dx || 1) * ex;
        else p.z = cz + Math.sign(dz || 1) * ez;
      }
    }
  } else {
    p.x = THREE.MathUtils.clamp(p.x, -BOUNDS.x, BOUNDS.x);
    p.z = THREE.MathUtils.clamp(p.z, -BOUNDS.z, BOUNDS.z);
  }
  for (const [cx, cz, r] of CIRCLES) {
    const dx = p.x - cx, dz = p.z - cz;
    const d = Math.hypot(dx, dz), min = r + RADIUS;
    if (d < min && d > 0.0001) {
      p.x = cx + (dx / d) * min;
      p.z = cz + (dz / d) * min;
    }
  }
  for (const [cx, cz, hw, hd] of RECTS) {
    const ex = hw + RADIUS, ez = hd + RADIUS;
    const dx = p.x - cx, dz = p.z - cz;
    if (Math.abs(dx) < ex && Math.abs(dz) < ez) {
      // Salir por el lado más cercano
      if (ex - Math.abs(dx) < ez - Math.abs(dz)) p.x = cx + Math.sign(dx || 1) * ex;
      else p.z = cz + Math.sign(dz || 1) * ez;
    }
  }
  // No atravesar a los demás obreros. Solo frena si VOS te acercás:
  // así dos jugadores encimados no se empujan solos hasta la pared por el retraso de la red.
  for (const o of others.values()) {
    if (o.dead) continue; // a los aplastados se los pisa
    const dx = p.x - o.pos.x, dz = p.z - o.pos.z;
    const d = Math.hypot(dx, dz), min = RADIUS * 2;
    const before = Math.hypot(prevX - o.pos.x, prevZ - o.pos.z);
    if (d < min && d < before && d > 0.0001 && Math.abs(p.y - o.pos.y) < 1.5) {
      const keep = Math.min(min, before);
      p.x = o.pos.x + (dx / d) * keep;
      p.z = o.pos.z + (dz / d) * keep;
    }
  }
}

function tryPush() {
  if (me.pushCd > 0) return;
  me.pushCd = PUSH_COOLDOWN;
  me.pushing = true;
  socket.emit("p:act", "push");
  const fx = Math.sin(me.ry), fz = Math.cos(me.ry);
  for (const [id, o] of others) {
    if (o.dead) continue;
    const dx = o.pos.x - me.pos.x, dz = o.pos.z - me.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > PUSH_RANGE || d < 0.001) continue;
    // Solo a los que están adelante
    if ((dx * fx + dz * fz) / d < 0.35) continue;
    socket.emit("p:push", { target: id, dx: dx / d, dz: dz / d });
  }
}

function sendPosition(dt) {
  sendT += dt;
  if (sendT < SEND_EVERY) return;
  sendT = 0;
  const s = { x: +me.pos.x.toFixed(2), y: +me.pos.y.toFixed(2), z: +me.pos.z.toFixed(2), ry: +me.ry.toFixed(2) };
  const key = `${s.x},${s.y},${s.z},${s.ry}`;
  if (key !== lastSent) {
    lastSent = key;
    socket.volatile.emit("p:move", s);
  }
}

function updateMe(dt) {
  if (me.dead) {
    pushQueued = false;
    return;
  }
  if (me.scripted) {
    pushQueued = false;
    me.char.body.rotation.y = me.ry;
    me.char.animate(dt, { speed: me.scriptSpeed || 0, grounded: true, pushing: me.pushing, groundY: me.pos.y });
    me.pushing = false;
    sendPosition(dt);
    return;
  }
  // Dirección según teclas (la cámara mira hacia -z)
  let ix = 0, iz = 0;
  if (!frozen) {
    if (keys.has("w") || keys.has("arrowup")) iz -= 1;
    if (keys.has("s") || keys.has("arrowdown")) iz += 1;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;
  }
  const len = Math.hypot(ix, iz);
  if (len > 0) {
    ix /= len;
    iz /= len;
    const targetRy = Math.atan2(ix, iz);
    let diff = targetRy - me.ry;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    me.ry += diff * Math.min(1, dt * 14);
  }

  if (!frozen && !me.legless && keys.has(" ") && me.grounded) {
    me.vel.y = JUMP;
    me.grounded = false;
  }

  me.pushCd = Math.max(0, me.pushCd - dt);
  me.pushing = false;
  if (frozen) pushQueued = false;
  if (pushQueued) {
    pushQueued = false;
    tryPush();
  }

  // Empujón recibido: se va frenando
  me.knock.multiplyScalar(Math.exp(-dt * 4));

  const prevX = me.pos.x, prevZ = me.pos.z;
  const speedNow = (me.legless ? SPEED * 0.42 : SPEED) * (me.speedFactor ?? 1);
  me.pos.x += (ix * speedNow + me.knock.x) * dt;
  me.pos.z += (iz * speedNow + me.knock.z) * dt;
  me.vel.y -= GRAVITY * dt;
  me.pos.y += me.vel.y * dt;
  collide(me.pos, prevX, prevZ);

  // Piso: el del minijuego si tiene uno propio (puede haber huecos = null), si no el de la fábrica
  let ground = mode === "game" && area.groundAt ? area.groundAt(me.pos.x, me.pos.z) : groundAt(me.pos.x, me.pos.z);
  // Si ya caíste por debajo del piso, no te "sube" de golpe al pasar por abajo
  if (ground !== null && me.pos.y < ground - 1.2) ground = null;
  if (ground !== null && me.pos.y <= ground) {
    // Subir el escalón de la arena caminando
    me.pos.y = ground;
    me.vel.y = 0;
    me.grounded = true;
  } else if (ground === null || me.pos.y > ground + 0.05) {
    me.grounded = false;
  }
  if (me.pos.y < -40) {
    me.pos.y = -40;
    me.vel.y = 0;
  }

  const speed = Math.hypot(me.pos.x - prevX, me.pos.z - prevZ) / Math.max(dt, 0.0001);
  me.speed = speed;
  me.char.body.rotation.y = me.ry;
  me.char.animate(dt, { speed, grounded: me.grounded, pushing: me.pushing, groundY: ground });

  sendPosition(dt);
}

function updateOthers(dt) {
  const k = 1 - Math.exp(-dt * 12);
  for (const o of others.values()) {
    if (o.dead) {
      o.pos.x = o.target.x;
      o.pos.z = o.target.z;
      o.pos.y = groundAt(o.pos.x, o.pos.z);
      continue;
    }
    const prevX = o.pos.x, prevY = o.pos.y, prevZ = o.pos.z;
    o.pos.lerp(o.target, k);
    o.vy = (o.pos.y - prevY) / Math.max(dt, 0.0001);
    let diff = o.targetRy - o.ry;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    o.ry += diff * k;
    o.char.body.rotation.y = o.ry;
    const speed = Math.hypot(o.pos.x - prevX, o.pos.z - prevZ) / Math.max(dt, 0.0001);
    o.speed += (speed - o.speed) * k;
    const ground = groundAt(o.pos.x, o.pos.z);
    // Parado en el piso, o sobre algo que casi no sube ni baja (ej. una escalera): no está saltando
    const grounded = o.pos.y <= ground + 0.05 || (mode === "game" && Math.abs(o.vy) < 2.5);
    o.char.animate(dt, { speed: o.speed, grounded, pushing: o.pushing, groundY: grounded ? o.pos.y : ground });
    o.pushing = false;
  }
}

/** Se llama en cada cuadro mientras estás en una sala. Mueve la cámara detrás de tu obrero. */
export function update(dt, camera) {
  if (!active || !me) return;
  updateMe(dt);
  updateOthers(dt);
  if (!camera) return; // cámara libre (modo de prueba)

  if (mode === "game" && area.cam === "custom") {
    // La cámara la maneja el minijuego (ej. la mira del Capataz); acá solo van los nombres
    camera.updateMatrixWorld();
    placeLabel(me.label, me.pos, camera, me.dead);
    for (const o of others.values()) placeLabel(o.label, o.pos, camera, o.dead);
    return;
  }

  let want, look;
  if (mode === "game" && area.cam === "fixed") {
    // Cámara quieta que elige el minijuego
    want = area.camPos.clone();
    look = area.camLook.clone();
  } else if (mode === "game" && area.cam === "follow") {
    // Carrera: la cámara va detrás tuyo y mira hacia adelante (hacia -z)
    want = me.pos.clone().add(FOLLOW_CAM_OFFSET);
    look = me.pos.clone().add(new THREE.Vector3(0, 0, -4));
  } else if (mode === "game") {
    // En partida se ve toda la arena: la cámara sigue un poco a tu obrero, y si moriste mira al centro.
    const baseY = area.baseY ?? ARENA.height; // altura del piso del minijuego
    const focus = me.dead ? new THREE.Vector3(0, baseY, 0) : me.pos.clone().multiplyScalar(0.35).setY(baseY);
    want = focus.clone().add(GAME_CAM_OFFSET);
    look = focus.clone().setY(baseY + 0.3);
  } else {
    want = me.pos.clone().add(CAM_OFFSET);
    want.z = Math.min(want.z, 19.5); // que no se salga por la pared de atrás
    look = new THREE.Vector3(me.pos.x, me.pos.y + 1.1, me.pos.z);
  }
  camPos.lerp(want, 1 - Math.exp(-dt * 5));
  camLook.lerp(look, 1 - Math.exp(-dt * 8));
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camera.updateMatrixWorld();

  placeLabel(me.label, me.pos, camera, me.dead);
  for (const o of others.values()) placeLabel(o.label, o.pos, camera, o.dead);
}
