// Pantallas de inicio y sala de espera.
import { socket } from "./net.js";
import * as world from "./game/world.js";
import { CHARACTERS } from "./scene/character.js";
import * as match from "./game/match.js";

const $ = (id) => document.getElementById(id);

const menu = $("screen-menu");
const lobby = $("screen-lobby");
const nameInput = $("name");
const codeInput = $("code");
const menuError = $("menu-error");

let room = null;

// Recordar el nombre y leer el código del link (?sala=ABCD).
nameInput.value = localStorage.getItem("playerName") || "";
const linkCode = new URLSearchParams(location.search).get("sala");
if (linkCode) codeInput.value = linkCode.toUpperCase().slice(0, 4);
(nameInput.value ? codeInput : nameInput).focus();

function show(screen) {
  menu.hidden = screen !== menu;
  lobby.hidden = screen !== lobby;
  document.body.classList.toggle("in-room", screen === lobby);
  if (screen !== lobby) {
    match.reset();
    world.leave();
  }
}

function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2200);
}

function getName() {
  const name = nameInput.value.trim();
  if (!name) {
    menuError.textContent = "Poné tu nombre.";
    nameInput.focus();
    return null;
  }
  localStorage.setItem("playerName", name);
  return name;
}

function enterRoom(res) {
  if (!res.ok) {
    menuError.textContent = res.error;
    return;
  }
  menuError.textContent = "";
  room = res.room;
  history.replaceState(null, "", `?sala=${room.code}`);
  renderRoom();
  show(lobby);
  document.activeElement?.blur(); // para que las teclas muevan al obrero
  world.enter(room);
}

function renderRoom() {
  match.setRoom(room);
  $("room-code").textContent = room.code;
  $("count").textContent = `(${room.players.length}/${room.maxPlayers})`;

  const list = $("players");
  list.innerHTML = "";
  for (const p of room.players) {
    const li = document.createElement("li");
    li.style.setProperty("--c", p.color);
    if (p.id === socket.id) li.classList.add("me");
    li.textContent = p.name;
    const who = document.createElement("small");
    who.className = "who";
    who.textContent = CHARACTERS[p.char]?.name || "";
    li.append(who);
    const tags = [];
    if (p.id === room.hostId) tags.push("anfitrión");
    if (p.id === socket.id) tags.push("vos");
    if (tags.length) {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = tags.join(" · ");
      li.append(tag);
    }
    list.append(li);
  }

  const mine = room.players.find((p) => p.id === socket.id);
  if (mine) $("char-name").textContent = CHARACTERS[mine.char]?.name || "—";

  const isHost = room.hostId === socket.id;
  const solo = room.players.length < 2;
  const start = $("btn-start");
  start.hidden = !isHost;
  start.disabled = room.state !== "lobby";
  start.textContent = solo ? "Practicar solo" : "Empezar";
  $("host-options").hidden = !isHost;
  const avail = room.gamesAvailable || 1;
  const playing = Math.min(gameCount, avail);
  $("games-count").textContent = `${gameCount} · ${gameCount * 3} rondas`;
  $("games-note").textContent = avail < gameCount ? `(hay ${avail} hecho${avail === 1 ? "" : "s"}: se juegan ${playing})` : "";
  $("lobby-hint").textContent = isHost
    ? solo
      ? "Pasale el link a tus amigos, o practicá solo."
      : "Cuando estén todos, empezá."
    : "Esperando a que el anfitrión empiece.";
}

// Después de tocar un botón de la sala, soltar el foco: así la barra espaciadora salta y no aprieta el botón.
lobby.addEventListener("click", (e) => e.target.closest("button")?.blur());

// --- Botones ---
$("btn-create").addEventListener("click", () => {
  const name = getName();
  if (name) socket.emit("room:create", { name }, enterRoom);
});

function join() {
  const name = getName();
  if (!name) return;
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 4) {
    menuError.textContent = "El código tiene 4 letras.";
    codeInput.focus();
    return;
  }
  socket.emit("room:join", { name, code }, enterRoom);
}
$("btn-join").addEventListener("click", join);
codeInput.addEventListener("keydown", (e) => e.key === "Enter" && join());
codeInput.addEventListener("input", () => (codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z]/g, "")));
nameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") (codeInput.value.length === 4 ? join() : $("btn-create").click());
});

$("btn-copy").addEventListener("click", async () => {
  const link = `${location.origin}/?sala=${room.code}`;
  try {
    await navigator.clipboard.writeText(link);
    toast("Link copiado. Pasáselo a tus amigos.");
  } catch {
    prompt("Copiá este link:", link);
  }
});

$("btn-leave").addEventListener("click", () => {
  socket.emit("room:leave");
  room = null;
  history.replaceState(null, "", "/");
  codeInput.value = "";
  show(menu);
});

function changeChar(step) {
  const mine = room?.players.find((p) => p.id === socket.id);
  if (!mine) return;
  const next = (mine.char + step + CHARACTERS.length) % CHARACTERS.length;
  socket.emit("p:char", next);
}
$("char-prev").addEventListener("click", () => changeChar(-1));
$("char-next").addEventListener("click", () => changeChar(1));

// Cuántos minijuegos por partida (cada uno son 3 rondas)
let gameCount = Number(localStorage.getItem("gameCount")) || 10;
function setGameCount(n) {
  gameCount = Math.max(1, Math.min(16, n));
  localStorage.setItem("gameCount", gameCount);
  if (room) renderRoom();
}
$("games-less").addEventListener("click", () => setGameCount(gameCount - 1));
$("games-more").addEventListener("click", () => setGameCount(gameCount + 1));

$("btn-start").addEventListener("click", () => {
  socket.emit("game:start", { games: gameCount });
});

// --- Servidor ---
socket.on("connect", () => ($("conn").textContent = "Conectado al servidor"));
socket.on("disconnect", () => {
  $("conn").textContent = "Se cortó la conexión. Reintentando…";
  if (room) {
    room = null;
    show(menu);
    menuError.textContent = "Se cortó la conexión con la sala.";
  }
});
socket.on("room", (state) => {
  if (!room || state.code !== room.code) return;
  room = state;
  renderRoom();
  world.sync(room);
});
