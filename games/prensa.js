// Minijuego "La Prensa": la arena se divide en 5x5 baldosas.
// La Máquina marca algunas en rojo y después las aplasta. El último en pie gana.

const GRID = 5; // 5x5 baldosas de 2x2 metros (la arena mide 10x10)
const TILES = GRID * GRID;
const MAX_WAVES = 20; // si alguien llega al final, todos los vivos ganan
const SLAM_WINDOW = 1300; // tiempo para que los clientes avisen si murieron
const GAP = 500; // pausa entre oleadas

const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};
const all = () => [...Array(TILES).keys()];
const rc = (i) => [Math.floor(i / GRID), i % GRID];

// Figuras que puede dibujar la prensa.
const PATTERNS = {
  azar: (n) => shuffle(all()).slice(0, Math.round(TILES * Math.min(0.3 + n * 0.035, 0.8))),
  filas: () => {
    const rows = shuffle([0, 1, 2, 3, 4]).slice(0, 2 + Math.floor(Math.random() * 2));
    return all().filter((i) => rows.includes(rc(i)[0]));
  },
  columnas: () => {
    const cols = shuffle([0, 1, 2, 3, 4]).slice(0, 2 + Math.floor(Math.random() * 2));
    return all().filter((i) => cols.includes(rc(i)[1]));
  },
  ajedrez: () => {
    const p = Math.round(Math.random());
    return all().filter((i) => (rc(i)[0] + rc(i)[1]) % 2 === p);
  },
  borde: () => all().filter((i) => { const [r, c] = rc(i); return r === 0 || c === 0 || r === 4 || c === 4; }),
  centro: () => all().filter((i) => { const [r, c] = rc(i); return r > 0 && c > 0 && r < 4 && c < 4; }),
  cruz: () => all().filter((i) => { const [r, c] = rc(i); return r === 2 || c === 2; }),
  equis: () => all().filter((i) => { const [r, c] = rc(i); return r === c || r + c === 4; }),
};

function pickTiles(wave) {
  const names = wave < 2 ? ["azar"] : Object.keys(PATTERNS);
  const name = names[Math.floor(Math.random() * names.length)];
  let tiles = PATTERNS[name](wave);
  // Siempre quedan baldosas a salvo (menos a medida que avanza).
  const minSafe = Math.max(3, 12 - wave);
  if (TILES - tiles.length < minSafe) tiles = shuffle(tiles).slice(0, TILES - minSafe);
  return { name, tiles: tiles.sort((a, b) => a - b) };
}

// Frases de La Máquina para cada oleada.
const LINES = [
  "No se muevan. O sí.",
  "Control de calidad en curso.",
  "Recorte de personal.",
  "Esto no duele. Casi.",
  "Gracias por su esfuerzo.",
  "Optimizando la plantilla.",
  "Les recuerdo: no hay horas extra.",
  "¿Quién fichó tarde hoy?",
  "Prensado gratis para todos.",
  "Aplanando la curva.",
];

/**
 * Crea una ronda. `send(evento, datos)` manda a toda la sala.
 * `onEnd({ ranking, survivors })` se llama al terminar; ranking = grupos de ids por puesto (empates juntos).
 */
function createPressGame(playerIds, send, onEnd) {
  const g = {
    alive: new Set(playerIds),
    started: playerIds.length,
    deaths: [],
    timers: [],
    wave: 0,
    ended: false,
  };

  const later = (ms, fn) => g.timers.push(setTimeout(() => !g.ended && fn(), ms));

  function shouldEnd() {
    return g.alive.size === 0 || (g.started >= 2 && g.alive.size <= 1);
  }

  function end() {
    if (g.ended) return;
    g.ended = true;
    g.timers.forEach(clearTimeout);
    // Puestos: primero los vivos, después los muertos del último golpe al primero.
    // Los que murieron en el mismo golpe comparten el puesto.
    const ranking = [];
    if (g.alive.size) ranking.push([...g.alive]);
    const byWave = new Map();
    for (const d of g.deaths) {
      if (!byWave.has(d.wave)) byWave.set(d.wave, []);
      byWave.get(d.wave).push(d.id);
    }
    [...byWave.keys()].sort((a, b) => b - a).forEach((w) => ranking.push(byWave.get(w)));
    onEnd({ ranking, survivors: [...g.alive] });
  }

  function nextWave() {
    if (g.wave >= MAX_WAVES) return end();
    const n = g.wave++;
    const { tiles, name } = pickTiles(n);
    const warn = Math.round(Math.max(900, 2400 - n * 110));
    send("press:warn", { wave: g.wave, tiles, warn, pattern: name, line: LINES[Math.floor(Math.random() * LINES.length)] });
    later(warn, () => {
      send("press:slam", { tiles });
      later(SLAM_WINDOW, () => (shouldEnd() ? end() : later(GAP, nextWave)));
    });
  }

  // Lugares de salida en ronda, sobre la arena
  const spawns = {};
  playerIds.forEach((id, i) => {
    const a = (i / playerIds.length) * Math.PI * 2;
    spawns[id] = { x: +(Math.sin(a) * 2.6).toFixed(2), z: +(Math.cos(a) * 2.6).toFixed(2) };
  });

  return {
    spawns,
    start(countdownMs) {
      later(countdownMs + 400, nextWave);
    },
    died(id) {
      if (g.ended || !g.alive.has(id)) return false;
      g.alive.delete(id);
      g.deaths.push({ id, wave: g.wave });
      return true;
    },
    left(id) {
      if (g.ended) return;
      g.alive.delete(id);
      g.deaths = g.deaths.filter((d) => d.id !== id); // el que se fue no aparece en el podio
      if (shouldEnd()) end();
    },
    stop() {
      g.ended = true;
      g.timers.forEach(clearTimeout);
    },
  };
}

module.exports = { createPressGame, GRID };
