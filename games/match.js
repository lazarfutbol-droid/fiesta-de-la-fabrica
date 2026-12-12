// Una partida completa: varios minijuegos elegidos al azar, cada uno con varias rondas, y puntos acumulados.
const { GAMES } = require("./index");

const ROUNDS_PER_GAME = 3;
const COUNTDOWN = 3000; // 3, 2, 1...
const STANDINGS_TIME = 8000; // tabla entre rondas
const FINAL_TIME = 12000; // podio final

const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

/**
 * Puntos por puesto: el 1° gana 10, el último 0 y en el medio se reparte parejo.
 * Los empatados comparten el puesto más alto del grupo.
 * Ej. con 4 jugadores: 10, 7, 3, 0.
 */
function pointsFor(ranking, survivors = []) {
  const n = ranking.reduce((s, g) => s + g.length, 0);
  const pts = {};
  let place = 0;
  for (const group of ranking) {
    // Solo: 10 si sobreviviste (o llegaste), 0 si moriste
    const value = n <= 1 ? (survivors.includes(group[0]) ? 10 : 0) : Math.round((10 * (n - 1 - place)) / (n - 1));
    for (const id of group) pts[id] = value;
    place += group.length;
  }
  return pts;
}

/**
 * Crea una partida en una sala.
 * hooks: { players() -> Map, emit(evento, datos), onFinish() }
 */
function createMatch(hooks, { gameCount = 10, only = null } = {}) {
  const count = Math.max(1, Math.min(gameCount, GAMES.length));
  // "only": jugar un minijuego en particular (para practicar o probar)
  const chosen = GAMES.find((g) => g.id === only);
  const plan = chosen ? [chosen] : shuffle([...GAMES]).slice(0, count);
  const scores = new Map([...hooks.players().keys()].map((id) => [id, 0]));

  const m = {
    plan,
    gameIdx: 0,
    round: 1,
    current: null, // minijuego en curso
    shared: {}, // datos que un minijuego guarda entre sus rondas (ej. el mapa de minas)
    phase: "starting", // "playing" | "standings" | "final"
    timers: [],
    done: false,
  };

  const later = (ms, fn) => m.timers.push(setTimeout(() => !m.done && fn(), ms));

  const table = () =>
    [...scores.entries()]
      .filter(([id]) => hooks.players().has(id))
      .map(([id, points]) => ({ id, points }))
      .sort((a, b) => b.points - a.points);

  const info = () => ({
    game: plan[m.gameIdx].id,
    gameName: plan[m.gameIdx].name,
    gameIndex: m.gameIdx + 1,
    totalGames: plan.length,
    round: m.round,
    roundsPerGame: ROUNDS_PER_GAME,
  });

  function startRound() {
    if (m.done) return;
    const ids = [...hooks.players().keys()];
    for (const id of ids) if (!scores.has(id)) scores.set(id, 0);
    const def = plan[m.gameIdx];
    m.phase = "playing";
    // ctx.positions: dónde están parados los jugadores (para minijuegos que "persiguen")
    const ctx = {
      positions: (only) =>
        (only || ids).map((id) => hooks.players().get(id)?.s).filter(Boolean).map((s) => ({ x: s.x, z: s.z })),
      positionsById: (only) =>
        (only || ids)
          .map((id) => ({ id, s: hooks.players().get(id)?.s }))
          .filter((p) => p.s)
          .map((p) => ({ id: p.id, x: p.s.x, z: p.s.z })),
    };
    m.current = def.create(ids, hooks.emit, (result) => endRound(result), m.shared, ctx);
    hooks.emit("game:start", { ...info(), spawns: m.current.spawns, countdown: COUNTDOWN });
    m.current.start(COUNTDOWN);
  }

  function endRound({ ranking, survivors = [] }) {
    if (m.done) return;
    m.current = null;
    // Solo cuentan los que siguen en la sala
    ranking = ranking.map((g) => g.filter((id) => hooks.players().has(id))).filter((g) => g.length);
    const pts = pointsFor(ranking, survivors);
    for (const [id, p] of Object.entries(pts)) scores.set(id, (scores.get(id) || 0) + p);

    const isLastRound = m.round >= ROUNDS_PER_GAME;
    const isLastGame = m.gameIdx >= plan.length - 1;
    const finished = isLastRound && isLastGame;
    const next = finished
      ? null
      : isLastRound
        ? { gameName: plan[m.gameIdx + 1].name, gameIndex: m.gameIdx + 2, round: 1 }
        : { gameName: plan[m.gameIdx].name, gameIndex: m.gameIdx + 1, round: m.round + 1 };

    m.phase = "standings";
    hooks.emit("round:end", { ...info(), ranking, points: pts, table: table(), next, wait: STANDINGS_TIME });

    if (finished) return later(STANDINGS_TIME, finish);
    if (isLastRound) {
      m.gameIdx++;
      m.round = 1;
      m.shared = {}; // minijuego nuevo, memoria nueva
    } else m.round++;
    later(STANDINGS_TIME, startRound);
  }

  function finish() {
    if (m.done || m.phase === "final") return;
    m.current?.stop();
    m.current = null;
    m.phase = "final";
    m.timers.forEach(clearTimeout);
    m.timers = [];
    hooks.emit("match:end", { table: table(), wait: FINAL_TIME });
    m.timers.push(setTimeout(() => {
      m.done = true;
      hooks.onFinish();
    }, FINAL_TIME));
  }

  return {
    plan: plan.map((g) => ({ id: g.id, name: g.name })),
    roundsPerGame: ROUNDS_PER_GAME,
    start() {
      hooks.emit("match:start", { plan: plan.map((g) => g.name), roundsPerGame: ROUNDS_PER_GAME });
      startRound();
    },
    died(id) {
      return m.current ? m.current.died(id) : false;
    },
    /** Una acción propia del minijuego (ej. el Capataz dispara). */
    act(id, data) {
      return m.current?.act ? m.current.act(id, data) : false;
    },
    /** Un jugador entregó algo (ej. su plancha en Control de Calidad). */
    submit(id, data) {
      return m.current?.submit ? m.current.submit(id, data) : false;
    },
    /** Un jugador llegó a la meta (en los minijuegos de carrera). */
    goal(id) {
      return m.current?.goal ? m.current.goal(id) : false;
    },
    left(id) {
      m.current?.left(id);
      if (hooks.players().size === 0) this.stop();
    },
    /** El anfitrión corta la partida: se muestra el podio con los puntos que haya. */
    finishNow() {
      finish();
    },
    stop() {
      m.done = true;
      m.current?.stop();
      m.timers.forEach(clearTimeout);
    },
  };
}

module.exports = { createMatch, pointsFor, GAMES };
