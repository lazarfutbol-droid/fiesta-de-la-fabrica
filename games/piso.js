// Minijuego "Inventario": plataforma de 7x7 baldosas con símbolos colgada sobre un pozo.
// La Máquina muestra un símbolo; al sonar la bocina se caen todas las baldosas que no lo tienen.

const N = 7;
const TILES = N * N;
const SYMBOLS = 6; // tuerca, engranaje, rayo, llave, casco, gota
const MAX_TURNS = 25;
const DOWN_TIME = 2200; // cuánto tardan en volver las baldosas caídas
const FALL_WINDOW = 1600; // margen para que cada uno avise si se cayó
const MIN_FLOOR = 14; // la plataforma no se achica más que esto

const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};
const LINES = [
  "Inventario. Párense sobre lo que les digo.",
  "Lo que no está en la lista, se descarta.",
  "Revisen bien el símbolo. Yo no repito.",
  "El pozo también necesita personal.",
];

function createFloorGame(playerIds, send, onEnd) {
  const g = {
    alive: new Set(playerIds),
    started: playerIds.length,
    deaths: [],
    timers: [],
    turn: 0,
    present: new Set([...Array(TILES).keys()]),
    ended: false,
  };
  const later = (ms, fn) => g.timers.push(setTimeout(() => !g.ended && fn(), ms));

  const spawns = {};
  playerIds.forEach((id, i) => {
    const a = (i / playerIds.length) * Math.PI * 2;
    spawns[id] = { x: +(Math.sin(a) * 2.4).toFixed(2), z: +(Math.cos(a) * 2.4).toFixed(2) };
  });

  const shouldEnd = () => g.alive.size === 0 || (g.started >= 2 && g.alive.size <= 1) || g.turn >= MAX_TURNS;

  function end() {
    if (g.ended) return;
    g.ended = true;
    g.timers.forEach(clearTimeout);
    const ranking = [];
    if (g.alive.size) ranking.push([...g.alive]);
    const byTurn = new Map();
    for (const d of g.deaths) {
      if (!byTurn.has(d.turn)) byTurn.set(d.turn, []);
      byTurn.get(d.turn).push(d.id);
    }
    [...byTurn.keys()].sort((a, b) => b - a).forEach((t) => ranking.push(byTurn.get(t)));
    onEnd({ ranking, survivors: [...g.alive] });
  }

  // La plataforma se achica: se van baldosas de los bordes para siempre
  function shrink() {
    const r = (i) => Math.max(Math.abs((i % N) - 3), Math.abs(Math.floor(i / N) - 3));
    const outer = [...g.present].sort((a, b) => r(b) - r(a) || Math.random() - 0.5);
    const remove = Math.min(2, Math.max(0, g.present.size - MIN_FLOOR));
    for (const i of outer.slice(0, remove)) g.present.delete(i);
  }

  function nextTurn() {
    if (shouldEnd()) return end();
    const n = g.turn++;
    if (n > 0) shrink();
    const target = Math.floor(Math.random() * SYMBOLS);
    // Cuántas baldosas se salvan: cada vez menos
    const safeCount = Math.max(Math.min(2, g.alive.size), 10 - n);
    const tiles = shuffle([...g.present]);
    const safe = tiles.slice(0, Math.min(safeCount, tiles.length));
    const symbols = Array(TILES).fill(-1);
    for (const i of tiles) {
      if (safe.includes(i)) symbols[i] = target;
      else symbols[i] = (target + 1 + Math.floor(Math.random() * (SYMBOLS - 1))) % SYMBOLS;
    }
    const warn = Math.round(Math.max(1800, 4200 - n * 180));
    send("floor:turn", { turn: g.turn, symbols, target, warn, safe: safe.length, line: n === 0 ? LINES[0] : LINES[Math.floor(Math.random() * LINES.length)] });
    later(warn, () => {
      send("floor:drop", { safe: safe.sort((a, b) => a - b) });
      later(FALL_WINDOW, () => {
        if (shouldEnd()) return later(400, end);
        later(DOWN_TIME - FALL_WINDOW, () => {
          send("floor:restore", { present: [...g.present] });
          later(700, nextTurn);
        });
      });
    });
  }

  return {
    spawns,
    start(countdownMs) {
      send("floor:setup", { n: N, present: [...g.present] });
      later(countdownMs + 300, nextTurn);
    },
    died(id) {
      if (g.ended || !g.alive.has(id)) return false;
      g.alive.delete(id);
      g.deaths.push({ id, turn: g.turn });
      return true;
    },
    left(id) {
      if (g.ended) return;
      g.alive.delete(id);
      g.deaths = g.deaths.filter((d) => d.id !== id);
      if (g.alive.size === 0) end();
    },
    stop() {
      g.ended = true;
      g.timers.forEach(clearTimeout);
    },
  };
}

module.exports = { createFloorGame, N };
