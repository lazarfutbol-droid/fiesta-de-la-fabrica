// Minijuego "Turno de Limpieza": cruzar un pasillo con minas invisibles antes de que llegue La Barredora.
// El mapa de minas se repite en las 3 rondas del minijuego (memorizarlo es una ventaja).

// Medidas del pasillo (las mismas que usa la pantalla en public/game/games/minas.js)
const COLS = 8; // 8 columnas de 1 m (x de -4 a 4)
const ROWS = 28; // 28 filas de 1 m (z de 14 a -14)
const DENSITY = 0.2;
const HARVESTER = { z0: 27, speed: 1.65, delay: 2000 }; // arranca 10 m atrás de la largada
const END_Z = -15.5; // cuando la Barredora pasa la meta, termina la ronda
const RESOLVE_WAIT = 1200;

function cellIndex(col, row) {
  return row * COLS + col;
}

// ¿Hay un camino sin minas desde la primera fila hasta la última?
function hasPath(mines) {
  const seen = new Set();
  const queue = [];
  for (let c = 0; c < COLS; c++) if (!mines.has(cellIndex(c, 0))) queue.push([c, 0]);
  while (queue.length) {
    const [c, r] = queue.shift();
    const k = cellIndex(c, r);
    if (seen.has(k)) continue;
    seen.add(k);
    if (r === ROWS - 1) return true;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      if (!mines.has(cellIndex(nc, nr))) queue.push([nc, nr]);
    }
  }
  return false;
}

function generateMines() {
  for (let attempt = 0; attempt < 200; attempt++) {
    const mines = new Set();
    // La primera y la última fila quedan limpias
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS; c++) if (Math.random() < DENSITY) mines.add(cellIndex(c, r));
    }
    if (hasPath(mines)) return [...mines].sort((a, b) => a - b);
  }
  return [];
}

const LINES = [
  "Turno de limpieza. Cuidado dónde pisan.",
  "La Barredora no frena. Ustedes tampoco deberían.",
  "Quieto se ve mejor. Quieto también se muere.",
  "El mapa es el mismo. ¿Se acuerdan?",
];

/**
 * Crea una ronda. `shared` guarda el mapa entre las rondas del mismo minijuego.
 */
function createMinesGame(playerIds, send, onEnd, shared) {
  if (!shared.mines) shared.mines = generateMines();
  shared.round = (shared.round || 0) + 1;

  const g = {
    playing: new Set(playerIds), // ni llegaron ni murieron
    finished: [],
    deaths: [],
    timers: [],
    ended: false,
    resolving: false,
  };
  const later = (ms, fn) => g.timers.push(setTimeout(() => !g.ended && fn(), ms));

  const spawns = {};
  playerIds.forEach((id, i) => {
    const x = playerIds.length === 1 ? 0 : -3 + (6 * i) / (playerIds.length - 1);
    spawns[id] = { x: +x.toFixed(2), z: 16.5 };
  });

  function end() {
    if (g.ended) return;
    g.ended = true;
    g.timers.forEach(clearTimeout);
    // Puestos: los que llegaron en orden; después los muertos del último al primero
    // (los que murieron casi juntos comparten puesto).
    const ranking = g.finished.map((id) => [id]);
    const deaths = [...g.deaths].sort((a, b) => b.t - a.t);
    for (const d of deaths) {
      const last = ranking[ranking.length - 1];
      if (last && last.t !== undefined && Math.abs(last.t - d.t) < 400) last.push(d.id);
      else {
        const group = [d.id];
        group.t = d.t;
        ranking.push(group);
      }
    }
    onEnd({ ranking: ranking.map((grp) => [...grp]), survivors: [...g.finished] });
  }

  function checkResolved() {
    if (g.playing.size === 0 && !g.resolving) {
      g.resolving = true;
      later(RESOLVE_WAIT, end);
    }
  }

  return {
    spawns,
    start(countdownMs) {
      send("mines:setup", { mines: shared.mines, cols: COLS, rows: ROWS, harvester: HARVESTER, round: shared.round, line: LINES[Math.floor(Math.random() * LINES.length)] });
      later(countdownMs + 400, () => {
        send("mines:go", {});
        // Cuando la Barredora pasa la meta, los que quedaron adentro mueren
        const travel = HARVESTER.delay + ((HARVESTER.z0 - END_Z) / HARVESTER.speed) * 1000;
        later(travel, () => {
          const now = Date.now();
          for (const id of g.playing) {
            g.deaths.push({ id, t: now });
            send("p:dead", { id });
          }
          g.playing.clear();
          checkResolved();
        });
      });
    },
    died(id) {
      if (g.ended || !g.playing.has(id)) return false;
      g.playing.delete(id);
      g.deaths.push({ id, t: Date.now() });
      checkResolved();
      return true;
    },
    goal(id) {
      if (g.ended || !g.playing.has(id)) return false;
      g.playing.delete(id);
      g.finished.push(id);
      checkResolved();
      return true;
    },
    left(id) {
      if (g.ended) return;
      g.playing.delete(id);
      g.finished = g.finished.filter((f) => f !== id);
      g.deaths = g.deaths.filter((d) => d.id !== id);
      checkResolved();
    },
    stop() {
      g.ended = true;
      g.timers.forEach(clearTimeout);
    },
  };
}

module.exports = { createMinesGame, COLS, ROWS };
