// Maneja una partida: escucha al servidor, mueve las prensas, detecta si te aplastaron y muestra los carteles.
import { socket } from "../net.js";
import * as world from "./world.js";
import { createPressVisuals, tileAt } from "./pressVisuals.js";

const $ = (id) => document.getElementById(id);

let visuals = null;
let factory = null;
let room = null;
let inGame = false;
let alive = new Set();
let total = 0;
let countdownTimer = null;
let msgTimer = null;

const nameOf = (id) => room?.players.find((p) => p.id === id)?.name || "Alguien";
const colorOf = (id) => room?.players.find((p) => p.id === id)?.color || "#888";

// ---------- Carteles ----------
function bigMessage(text, ms = 1200, kind = "") {
  const el = $("big-msg");
  el.textContent = text;
  el.className = "show " + kind;
  clearTimeout(msgTimer);
  if (ms) msgTimer = setTimeout(() => (el.className = ""), ms);
}

function machineSays(text) {
  const el = $("machine-line");
  el.textContent = `LA MÁQUINA: "${text}"`;
  el.classList.remove("show");
  void el.offsetWidth; // reinicia la animación
  el.classList.add("show");
}

function feed(text) {
  const el = document.createElement("div");
  el.textContent = text;
  $("kill-feed").prepend(el);
  setTimeout(() => el.remove(), 4000);
}

function updateHud(wave) {
  if (wave !== undefined) $("hud-wave").textContent = `OLEADA ${wave}`;
  $("hud-alive").textContent = `VIVOS ${alive.size}/${total}`;
}


// ---------- Ciclo de la partida ----------
function onStart({ spawns, countdown, gameName, gameIndex, totalGames, round, roundsPerGame }) {
  inGame = true;
  $("hud-title").textContent = (gameName || "La Prensa").toUpperCase();
  $("hud-round").textContent = gameIndex ? `JUEGO ${gameIndex}/${totalGames} · RONDA ${round}/${roundsPerGame}` : "";
  document.body.classList.add("in-game");
  $("results").hidden = true;
  alive = new Set(Object.keys(spawns));
  total = alive.size;

  world.setMode("game");
  world.enter(room); // personajes nuevos (por si alguno quedó aplastado)
  const s = spawns[socket.id];
  if (s) world.teleport(s.x, s.z);
  world.setFrozen(true);

  factory.pressHead.visible = false;
  visuals.show(true);
  updateHud(0);
  machineSays(round > 1 ? `Ronda ${round}. Otra vez a la prensa.` : "Bienvenidos a la prensa. Quédense donde no está rojo.");

  // Cuenta regresiva
  let n = Math.round(countdown / 1000);
  bigMessage(String(n), 0, "count");
  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    n--;
    if (n > 0) bigMessage(String(n), 0, "count");
    else {
      clearInterval(countdownTimer);
      bigMessage("¡A TRABAJAR!", 1000, "go");
      world.setFrozen(false);
    }
  }, 1000);
}

function onWarn({ wave, tiles, warn, line }) {
  if (!inGame) return;
  visuals.warn(tiles, warn);
  updateHud(wave);
  if (line) machineSays(line);
}

function onSlam({ tiles }) {
  if (!inGame) return;
  visuals.slam(tiles);
  if (world.amIDead()) return;
  const p = world.myPosition();
  if (p && tiles.includes(tileAt(p.x, p.z))) {
    world.killMe();
    alive.delete(socket.id);
    socket.emit("p:died");
    bigMessage("¡TE APLASTARON!", 2200, "dead");
    updateHud();
  }
}

function onDead({ id }) {
  if (!inGame) return;
  alive.delete(id);
  if (id !== socket.id) {
    world.killOther(id);
    feed(`${nameOf(id)} fue prensado`);
  }
  updateHud();
}


// Tabla de puntos (entre rondas y al final)
function showTable(title, table, extra = {}, footer = "") {
  $("results-title").textContent = title;
  const list = $("results-list");
  list.innerHTML = "";
  table
    .filter((r) => room?.players.some((p) => p.id === r.id))
    .forEach((r, i) => {
      const li = document.createElement("li");
      li.style.setProperty("--c", colorOf(r.id));
      if (r.id === socket.id) li.classList.add("me");
      const place = document.createElement("b");
      place.textContent = `${i + 1}°`;
      li.append(place, ` ${nameOf(r.id)}`);
      const small = document.createElement("small");
      small.textContent = (extra[r.id] !== undefined ? `+${extra[r.id]} · ` : "") + `${r.points} pts`;
      li.append(small);
      list.append(li);
    });
  document.querySelector("#results .hint").textContent = footer;
  $("results").hidden = false;
}

const isHost = () => room?.hostId === socket.id;

function onRoundEnd(d) {
  world.setFrozen(true);
  clearInterval(countdownTimer);
  clearTimeout(msgTimer);
  $("big-msg").className = "";
  const next = d.next ? `Sigue: ${d.next.gameName} · ronda ${d.next.round}/${d.roundsPerGame}` : "¡Última ronda! Ahora el podio…";
  showTable(`${d.gameName} · ronda ${d.round}/${d.roundsPerGame}`, d.table, d.points, next);
  $("btn-finish").hidden = !isHost() || !d.next;
}

function onMatchEnd({ table }) {
  const top = table.find((r) => room?.players.some((p) => p.id === r.id));
  showTable(top ? `¡${nameOf(top.id)} GANÓ LA PARTIDA!` : "FIN DE LA PARTIDA", table, {}, "Volviendo a la sala…");
  $("btn-finish").hidden = true;
}

function onLobby() {
  reset();
  if (room) world.enter(room);
}

/** Vuelve todo a la sala (también si te vas o se corta). */
export function reset() {
  inGame = false;
  clearInterval(countdownTimer);
  document.body.classList.remove("in-game");
  $("results").hidden = true;
  $("big-msg").className = "";
  $("machine-line").classList.remove("show");
  visuals?.show(false);
  if (factory) factory.pressHead.visible = true;
  world.setMode("lobby");
}

export function setRoom(r) {
  room = r;
}

export function init(scene, theFactory) {
  factory = theFactory;
  visuals = createPressVisuals(scene);
  socket.on("game:start", onStart);
  socket.on("press:warn", onWarn);
  socket.on("press:slam", onSlam);
  socket.on("p:dead", onDead);
  $("btn-finish").addEventListener("click", () => socket.emit("match:finish"));
  socket.on("round:end", onRoundEnd);
  socket.on("match:end", onMatchEnd);
  socket.on("game:lobby", onLobby);
}

/** Cada cuadro: anima las prensas y sacude la cámara cuando golpean. */
export function update(dt, time, camera) {
  if (!visuals) return;
  visuals.update(dt, time);
  const shake = visuals.takeShake(dt);
  if (shake > 0 && camera) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.8;
    camera.position.y += (Math.random() - 0.5) * shake * 0.8;
  }
}
