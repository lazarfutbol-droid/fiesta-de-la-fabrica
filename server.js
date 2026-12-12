// Servidor del juego: entrega la página y maneja las salas de jugadores.
const path = require("path");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");
const { createMatch, GAMES } = require("./games/match");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Render (y otros hostings) eligen el puerto con la variable PORT.
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/three", express.static(path.join(__dirname, "node_modules", "three", "build")));
app.get("/health", (req, res) => res.json({ ok: true, rooms: rooms.size }));

// ---------------- Salas ----------------
const MAX_PLAYERS = 5; // el juego está pensado para hasta 5 (ej. 5 escaleras en Contramano)
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I ni O para no confundir con 1 y 0
const COLORS = ["#d9822b", "#3f8fd2", "#c94a3f", "#5fae57", "#e0c341", "#9a5fc9", "#4fb8b0", "#d76fa4"];

/** code -> { code, hostId, players: Map<socketId, {id, name, color}> } */
const rooms = new Map();

function newCode() {
  let code;
  do {
    code = Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function cleanName(name) {
  return String(name || "").replace(/\s+/g, " ").trim().slice(0, 16);
}

function freeColor(room) {
  const used = new Set([...room.players.values()].map((p) => p.color));
  return COLORS.find((c) => !used.has(c)) || COLORS[0];
}

function roomState(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    maxPlayers: MAX_PLAYERS,
    state: room.match ? "game" : "lobby",
    gamesAvailable: GAMES.length,
    players: [...room.players.values()],
  };
}

function broadcastRoom(room) {
  io.to(room.code).emit("room", roomState(room));
}

const CHAR_COUNT = 4; // personajes disponibles (ver public/scene/character.js)

// El personaje menos usado en la sala (si empatan, uno al azar).
function freeChar(room) {
  const count = Array(CHAR_COUNT).fill(0);
  for (const p of room.players.values()) count[p.char]++;
  const min = Math.min(...count);
  const pool = [...count.keys()].filter((i) => count[i] === min);
  return pool[Math.floor(Math.random() * pool.length)];
}

function addPlayer(socket, room, name) {
  room.players.set(socket.id, {
    id: socket.id,
    name,
    color: freeColor(room),
    char: freeChar(room),
    s: null, // última posición conocida
  });
  socket.join(room.code);
  socket.data.roomCode = room.code;
}

function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  socket.data.roomCode = null;
  socket.leave(code);
  const room = rooms.get(code);
  if (!room) return;
  room.players.delete(socket.id);
  if (room.players.size === 0) {
    room.match?.stop();
    rooms.delete(code);
    return;
  }
  room.match?.left(socket.id);
  // Si se fue el anfitrión, el siguiente pasa a serlo.
  if (room.hostId === socket.id) room.hostId = room.players.keys().next().value;
  broadcastRoom(room);
}

io.on("connection", (socket) => {
  socket.on("room:create", ({ name } = {}, reply = () => {}) => {
    name = cleanName(name);
    if (!name) return reply({ ok: false, error: "Poné tu nombre." });
    leaveRoom(socket);
    const room = { code: newCode(), hostId: socket.id, players: new Map() };
    rooms.set(room.code, room);
    addPlayer(socket, room, name);
    reply({ ok: true, room: roomState(room) });
    broadcastRoom(room);
  });

  socket.on("room:join", ({ name, code } = {}, reply = () => {}) => {
    name = cleanName(name);
    code = String(code || "").trim().toUpperCase();
    if (!name) return reply({ ok: false, error: "Poné tu nombre." });
    const room = rooms.get(code);
    if (!room) return reply({ ok: false, error: `No existe la sala "${code}".` });
    if (room.players.size >= MAX_PLAYERS) return reply({ ok: false, error: "La sala está llena." });
    if (room.match) return reply({ ok: false, error: "Están en plena partida. Probá cuando termine." });
    const taken = [...room.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) return reply({ ok: false, error: "Ese nombre ya está en la sala. Elegí otro." });
    leaveRoom(socket);
    addPlayer(socket, room, name);
    reply({ ok: true, room: roomState(room) });
    broadcastRoom(room);
  });

  socket.on("room:leave", () => leaveRoom(socket));

  // Elegir personaje
  socket.on("p:char", (char) => {
    const room = rooms.get(socket.data.roomCode);
    const me = room?.players.get(socket.id);
    if (!me || !Number.isInteger(char) || char < 0 || char >= CHAR_COUNT) return;
    me.char = char;
    broadcastRoom(room);
  });

  // ---- Movimiento de los obreros ----
  const myRoom = () => rooms.get(socket.data.roomCode);
  const num = (v, max) => (Number.isFinite(v) ? Math.max(-max, Math.min(max, v)) : 0);

  socket.on("p:move", (s = {}) => {
    const room = myRoom();
    const me = room?.players.get(socket.id);
    if (!me) return;
    me.s = { x: num(s.x, 50), y: num(s.y, 50), z: num(s.z, 50), ry: num(s.ry, 10) };
    socket.to(room.code).volatile.emit("p:move", { id: socket.id, ...me.s });
  });

  socket.on("p:act", (act) => {
    const room = myRoom();
    if (!room || act !== "push") return;
    socket.to(room.code).emit("p:act", { id: socket.id, act });
  });

  socket.on("p:push", ({ target, dx, dz } = {}) => {
    const room = myRoom();
    if (!room || !room.players.has(target) || target === socket.id) return;
    const len = Math.hypot(dx, dz) || 1;
    io.to(target).emit("p:pushed", { from: socket.id, dx: num(dx / len, 1), dz: num(dz / len, 1) });
  });
  // ---- Partida ----
  socket.on("game:start", ({ games, only } = {}) => {
    const room = myRoom();
    if (!room || room.hostId !== socket.id || room.match) return;
    const gameCount = Number.isInteger(games) ? Math.max(1, Math.min(16, games)) : 10;
    startMatch(room, gameCount, typeof only === "string" ? only : null);
  });

  // El anfitrión corta la partida y se va directo al podio
  socket.on("match:finish", () => {
    const room = myRoom();
    if (room?.match && room.hostId === socket.id) room.match.finishNow();
  });

  // Cada minijuego avisa que alguien murió con este evento
  socket.on("p:died", () => {
    const room = myRoom();
    if (room?.match?.died(socket.id)) io.to(room.code).emit("p:dead", { id: socket.id });
  });

  // Acción propia de un minijuego (ej. el Capataz dispara)
  socket.on("g:act", (data = {}) => {
    const room = myRoom();
    room?.match?.act(socket.id, data);
  });

  // Entregar algo en un minijuego (ej. la plancha perforada)
  socket.on("g:submit", (data = {}) => {
    const room = myRoom();
    if (room?.match?.submit(socket.id, data)) socket.emit("g:submitted");
  });

  // Llegar a la meta (minijuegos de carrera)
  socket.on("p:goal", () => {
    const room = myRoom();
    if (room?.match?.goal(socket.id)) io.to(room.code).emit("p:goal", { id: socket.id });
  });

  // Efectos de un minijuego que ven todos (explosiones, heridas...). El servidor solo los reenvía.
  socket.on("g:fx", (fx = {}) => {
    const room = myRoom();
    if (!room?.match || typeof fx.type !== "string") return;
    const clean = { type: fx.type.slice(0, 20), x: num(fx.x, 50), z: num(fx.z, 50), cell: Number.isInteger(fx.cell) ? fx.cell : -1 };
    io.to(room.code).emit("g:fx", { id: socket.id, ...clean });
  });

  socket.on("disconnect", () => leaveRoom(socket));
});

function startMatch(room, gameCount, only = null) {
  const code = room.code;
  const match = createMatch(
    {
      players: () => room.players,
      emit: (event, data) => io.to(code).emit(event, data),
      onFinish: () => {
        if (room.match !== match) return;
        room.match = null;
        if (!rooms.has(code)) return;
        io.to(code).emit("game:lobby");
        broadcastRoom(room);
      },
    },
    { gameCount, only }
  );
  room.match = match;
  broadcastRoom(room);
  match.start();
}

server.listen(PORT, () => {
  console.log(`Servidor listo en http://localhost:${PORT}`);
});
