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
  // ---- Más complicadas ----
  diagonales: () => {
    const k = Math.floor(Math.random() * 3), dir = Math.random() < 0.5;
    return all().filter((i) => { const [r, c] = rc(i); return ((dir ? r + c : r - c + 9) % 3) !== k; });
  },
  mitad: () => {
    const side = Math.floor(Math.random() * 4);
    const half = all().filter((i) => { const [r, c] = rc(i); return [c <= 2, c >= 2, r <= 2, r >= 2][side]; });
    return [...new Set([...half, ...shuffle(all()).slice(0, 3)])];
  },
  islas: (n) => {
    const safe = Math.max(2, 6 - Math.floor(n / 3)); // pocas baldosas sueltas a salvo
    const keep = new Set(shuffle(all()).slice(0, safe));
    return all().filter((i) => !keep.has(i));
  },
  anillos: () => {
    const outer = Math.random() < 0.5;
    return all().filter((i) => { const [r, c] = rc(i); const d = Math.max(Math.abs(r - 2), Math.abs(c - 2)); return outer ? d !== 1 : d === 1 || Math.random() < 0.3; });
  },
  esquinas: () => all().filter((i) => { const [r, c] = rc(i); return !((r < 2 && c < 2) || (r < 2 && c > 2) || (r > 2 && c < 2) || (r > 2 && c > 2)) || Math.random() < 0.35; }),
};

// Baldosa debajo de una posición (las mismas cuentas que la pantalla)
function tileAt(x, z) {
  const c = Math.floor((x + 5) / 2), r = Math.floor((z + 5) / 2);
  if (c < 0 || r < 0 || c >= GRID || r >= GRID) return -1;
  return r * GRID + c;
}

// "Cazador": aplasta donde están parados los vivos y alrededor.
function hunterTiles(positions, n) {
  const set = new Set();
  for (const p of positions) {
    const t = tileAt(p.x, p.z);
    if (t < 0) continue;
    set.add(t);
    const [r, c] = rc(t);
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nc >= 0 && nr < GRID && nc < GRID && Math.random() < 0.5) set.add(nr * GRID + nc);
    }
  }
  for (const i of shuffle(all()).slice(0, 4 + Math.floor(n / 2))) set.add(i);
  return [...set];
}

function pickTiles(wave, positions) {
  let name;
  if (wave === 0) name = "azar";
  else if (wave >= 3 && positions.length && Math.random() < 0.22) name = "cazador";
  else {
    const easy = ["filas", "columnas", "ajedrez", "borde", "centro", "cruz", "equis"];
    const hard = ["diagonales", "mitad", "islas", "anillos", "esquinas", "azar"];
    const pool = wave < 3 ? easy : wave < 6 ? [...easy, ...hard] : hard;
    name = pool[Math.floor(Math.random() * pool.length)];
  }
  let tiles = name === "cazador" ? hunterTiles(positions, wave) : PATTERNS[name](wave);
  // Siempre quedan baldosas a salvo, pero cada vez menos.
  const minSafe = Math.max(2, 9 - wave);
  if (TILES - tiles.length < minSafe) tiles = shuffle(tiles).slice(0, TILES - minSafe);
  return { name, tiles: tiles.sort((a, b) => a - b) };
}

// Doble golpe: el segundo aplasta casi todo lo que el primero dejó (hay que volver a lo ya aplastado).
function secondHit(first) {
  const rest = all().filter((i) => !first.includes(i));
  const keep = Math.max(1, Math.floor(rest.length * 0.25));
  return shuffle(rest).slice(keep).sort((a, b) => a - b);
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
function createPressGame(playerIds, send, onEnd, shared = {}, ctx = {}) {
  const positions = () => (ctx.positions ? ctx.positions([...g.alive]) : []);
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

  const afterSlam = () => later(SLAM_WINDOW, () => (shouldEnd() ? end() : later(GAP, nextWave)));

  function nextWave() {
    if (g.wave >= MAX_WAVES) return end();
    const n = g.wave++;
    const { tiles, name } = pickTiles(n, positions());
    // El aviso dura cada vez menos: de 2 segundos a 0,7
    const warn = Math.round(Math.max(700, 2000 - n * 130));
    const line = name === "cazador" ? "Los estoy viendo." : LINES[Math.floor(Math.random() * LINES.length)];
    send("press:warn", { wave: g.wave, tiles, warn, pattern: name, line });
    // Desde la oleada 5, a veces viene un segundo golpe enseguida
    const combo = n >= 4 && Math.random() < 0.3;
    later(warn, () => {
      send("press:slam", { tiles });
      if (!combo) return afterSlam();
      later(650, () => {
        if (shouldEnd()) return later(SLAM_WINDOW, end);
        g.wave++;
        const second = secondHit(tiles);
        send("press:warn", { wave: g.wave, tiles: second, warn: 850, pattern: "doble", line: "¡Doble golpe!" });
        later(850, () => {
          send("press:slam", { tiles: second });
          afterSlam();
        });
      });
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

module.exports = { createPressGame, GRID, pickTiles, secondHit };
