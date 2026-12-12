// Minijuego "Control de Calidad": La Máquina muestra un bloque de 3x3x3 cubitos con algunos sacados,
// se oculta, y cada obrero tiene que sacar exactamente esos mismos. El que falla, queda afuera.
//
// Cubito i = x + 3*y + 9*z (x, y, z de 0 a 2). El bloque se ve desde la diagonal (+x, +y, +z):
// un cubito se puede sacar si alguna de sus caras hacia la cámara está al aire.

const N = 3;
const SIZE = N * N * N; // 27 cubitos
const SHOW_BLANK = 1000; // plancha entera
const SHOW_MOLD = 3000; // molde para memorizar
const GRACE = 700; // margen para que llegue lo que envió cada uno
const RESULT_TIME = 2600; // se muestra quién aprobó antes del turno siguiente
const MAX_TURNS = 14; // jugando solo, si llegás acá, ganaste

const holesFor = (turn) => Math.min(4 + turn, 10);
const secondsFor = (turn) => Math.max(13 - turn, 5);

const idx = (x, y, z) => x + N * y + N * N * z;
// ¿Se ve (y se puede golpear) este cubito, dado lo que ya se sacó?
function exposed(i, removed) {
  const x = i % N, y = Math.floor(i / N) % N, z = Math.floor(i / (N * N));
  return [[x + 1, y, z], [x, y + 1, z], [x, y, z + 1]].some(
    ([a, b, c]) => a >= N || b >= N || c >= N || removed.has(idx(a, b, c))
  );
}

// Saca cubitos de a uno, siempre uno que se vea: así el molde siempre se puede tallar.
function randomMold(count) {
  const removed = new Set();
  while (removed.size < count) {
    const options = [...Array(SIZE).keys()].filter((i) => !removed.has(i) && exposed(i, removed));
    removed.add(options[Math.floor(Math.random() * options.length)]);
  }
  return [...removed].sort((a, b) => a - b);
}

const LINES = [
  "Miren la pieza. Tállenla igual. Entreguen.",
  "Una pieza mal hecha es un obrero menos.",
  "Precisión, por favor. Tengo cuotas.",
  "El molde no se repite. Ustedes tampoco.",
];

function createQualityGame(playerIds, send, onEnd) {
  const g = {
    alive: new Set(playerIds),
    started: playerIds.length,
    deaths: [], // { id, turn }
    timers: [],
    turn: 0,
    mold: [],
    submissions: new Map(),
    phase: "idle", // "memorize" | "work" | "result"
    ended: false,
  };
  const later = (ms, fn) => g.timers.push(setTimeout(() => !g.ended && fn(), ms));

  // Cada obrero en su banco, en fila frente a la cámara
  const spawns = {};
  const n = playerIds.length;
  playerIds.forEach((id, i) => {
    const x = n === 1 ? 0 : -((n - 1) * 2.3) / 2 + i * 2.3;
    spawns[id] = { x: +x.toFixed(2), z: 2.2 };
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

  function nextTurn() {
    if (shouldEnd()) return end();
    const t = g.turn++;
    g.mold = randomMold(holesFor(t));
    g.submissions = new Map();
    g.phase = "memorize";
    const seconds = secondsFor(t);
    send("qc:turn", {
      turn: g.turn,
      mold: g.mold,
      blank: SHOW_BLANK,
      memorize: SHOW_MOLD,
      seconds,
      holes: g.mold.length,
      line: t === 0 ? LINES[0] : LINES[Math.floor(Math.random() * LINES.length)],
    });
    later(SHOW_BLANK + SHOW_MOLD, () => {
      g.phase = "work";
      g.workTimer = setTimeout(() => !g.ended && judge(), seconds * 1000 + GRACE);
      g.timers.push(g.workTimer);
    });
  }

  function judge() {
    if (g.phase !== "work") return;
    g.phase = "result";
    clearTimeout(g.workTimer);
    const want = g.mold.join(",");
    const passed = [], failed = [];
    for (const id of g.alive) {
      const got = g.submissions.get(id);
      if (got === want) passed.push(id);
      else failed.push(id);
    }
    // Si fallaron todos, quedan empatados en este turno
    for (const id of failed) {
      g.alive.delete(id);
      g.deaths.push({ id, turn: g.turn });
    }
    send("qc:result", { turn: g.turn, mold: g.mold, passed, failed });
    for (const id of failed) send("p:dead", { id });
    later(RESULT_TIME, () => (shouldEnd() ? end() : nextTurn()));
  }

  return {
    spawns,
    start(countdownMs) {
      later(countdownMs + 300, nextTurn);
    },
    /** Un obrero entregó su plancha (lista de cuadrados perforados). */
    submit(id, data) {
      if (g.ended || g.phase !== "work" || !g.alive.has(id) || g.submissions.has(id)) return false;
      const holes = Array.isArray(data?.holes) ? data.holes : [];
      const clean = [...new Set(holes.filter((h) => Number.isInteger(h) && h >= 0 && h < SIZE))].sort((a, b) => a - b);
      g.submissions.set(id, clean.join(","));
      // Si ya entregaron todos, no hace falta esperar al reloj
      if ([...g.alive].every((a) => g.submissions.has(a))) later(300, judge);
      return true;
    },
    died() {
      return false; // acá muere el que falla, lo decide el servidor
    },
    left(id) {
      if (g.ended) return;
      g.alive.delete(id);
      g.deaths = g.deaths.filter((d) => d.id !== id);
      if (g.alive.size === 0) end();
      else if (g.phase === "work" && [...g.alive].every((a) => g.submissions.has(a))) later(300, judge);
    },
    stop() {
      g.ended = true;
      g.timers.forEach(clearTimeout);
    },
  };
}

module.exports = { createQualityGame, holesFor, secondsFor, randomMold, exposed };
