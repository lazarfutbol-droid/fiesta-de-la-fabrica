// Maneja una partida en pantalla: arranca cada ronda con el minijuego que toca, muestra carteles,
// la tabla de puntos y el podio. Lo propio de cada minijuego está en game/games/.
import { socket } from "../net.js";
import * as world from "./world.js";
import { createPrensa } from "./games/prensa.js";
import { createMinas } from "./games/minas.js";
import { createCalidad } from "./games/calidad.js";
import { createEscalera } from "./games/escalera.js";
import { createCapataz } from "./games/capataz.js";
import { createPiso } from "./games/piso.js";
import { createSierras } from "./games/sierras.js";

const $ = (id) => document.getElementById(id);

let room = null;
let inGame = false;
let current = null; // módulo del minijuego en curso
const modules = {};
let alive = new Set();
let total = 0;
let countdownTimer = null;
let msgTimer = null;

const nameOf = (id) => room?.players.find((p) => p.id === id)?.name || "Alguien";
const colorOf = (id) => room?.players.find((p) => p.id === id)?.color || "#888";
const isHost = () => room?.hostId === socket.id;

// ---------- Carteles ----------
const ui = {
  bigMessage(text, ms = 1200, kind = "") {
    const el = $("big-msg");
    el.textContent = text;
    el.className = "show " + kind;
    clearTimeout(msgTimer);
    if (ms) msgTimer = setTimeout(() => (el.className = ""), ms);
  },
  machineSays(text) {
    const el = $("machine-line");
    el.textContent = `LA MÁQUINA: "${text}"`;
    el.classList.remove("show");
    void el.offsetWidth; // reinicia la animación
    el.classList.add("show");
  },
  feed(text) {
    const el = document.createElement("div");
    el.textContent = text;
    $("kill-feed").prepend(el);
    setTimeout(() => el.remove(), 4000);
  },
  setStatus(text) {
    $("hud-wave").textContent = text;
  },
};

function updateAlive() {
  $("hud-alive").textContent = `VIVOS ${alive.size}/${total}`;
}

// ---------- Ciclo de cada ronda ----------
function onStart({ game, spawns, countdown, gameName, gameIndex, totalGames, round, roundsPerGame }) {
  current?.end();
  current = modules[game] || modules.prensa;
  inGame = true;
  $("hud-title").textContent = (gameName || "").toUpperCase();
  $("hud-round").textContent = gameIndex ? `JUEGO ${gameIndex}/${totalGames} · RONDA ${round}/${roundsPerGame}` : "";
  document.body.classList.add("in-game");
  $("results").hidden = true;
  alive = new Set(Object.keys(spawns));
  total = alive.size;
  updateAlive();

  world.setMode("game", current.area);
  world.enter(room); // personajes nuevos (por si alguno quedó aplastado o sin piernas)
  const s = spawns[socket.id];
  if (s) world.teleport(s.x, s.z);
  world.setFrozen(true);
  current.begin({ round, spawns });

  // Cuenta regresiva
  let n = Math.round(countdown / 1000);
  ui.bigMessage(String(n), 0, "count");
  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    n--;
    if (n > 0) ui.bigMessage(String(n), 0, "count");
    else {
      clearInterval(countdownTimer);
      ui.bigMessage("¡A TRABAJAR!", 1000, "go");
      if (!current?.lockMovement) world.setFrozen(false);
    }
  }, 1000);
}

function onDead({ id }) {
  if (!inGame) return;
  alive.delete(id);
  if (id !== socket.id) {
    world.killOther(id);
    ui.feed(current?.deathText ? current.deathText(nameOf(id)) : `${nameOf(id)} murió`);
  } else if (!world.amIDead()) {
    world.killMe(); // el servidor decidió que moriste (ej. se terminó el tiempo)
  }
  updateAlive();
}

function onGoal({ id }) {
  if (!inGame) return;
  if (id !== socket.id && current?.goalText) ui.feed(current.goalText(nameOf(id)));
}

// ---------- Tabla de puntos ----------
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

function onRoundEnd(d) {
  world.setFrozen(true);
  current?.end(); // se guarda lo del minijuego mientras se ve la tabla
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
  current?.end();
  current = null;
  clearInterval(countdownTimer);
  document.body.classList.remove("in-game");
  $("results").hidden = true;
  $("big-msg").className = "";
  $("machine-line").classList.remove("show");
  world.setMode("lobby");
}

export function setRoom(r) {
  room = r;
}

export function init(scene, factory) {
  const make = (create) => {
    const ctx = { scene, factory, world, socket, ui, nameOf, isCurrent: () => inGame && current === mod };
    const mod = create(ctx);
    return mod;
  };
  modules.prensa = make(createPrensa);
  modules.minas = make(createMinas);
  modules.calidad = make(createCalidad);
  modules.escalera = make(createEscalera);
  modules.capataz = make(createCapataz);
  modules.piso = make(createPiso);
  modules.sierras = make(createSierras);

  socket.on("game:start", onStart);
  socket.on("p:dead", onDead);
  socket.on("p:goal", onGoal);
  socket.on("round:end", onRoundEnd);
  socket.on("match:end", onMatchEnd);
  socket.on("game:lobby", onLobby);
  $("btn-finish").addEventListener("click", () => socket.emit("match:finish"));
}

/** Cada cuadro: el minijuego en curso anima lo suyo. */
export function update(dt, time, camera) {
  if (inGame && current) current.update(dt, time, camera);
}
