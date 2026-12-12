// Minijuego "Contramano": escaleras mecánicas que bajan hacia una trituradora.
// Cada uno sube apretando las flechas que le marca su monitor. El último que queda arriba gana.
// La subida la calcula cada jugador en su pantalla (para que responda al toque); el servidor lleva quién murió.

const LANES = [-4, -2, 0, 2, 4]; // x de cada escalera (5 carriles)
const PARAMS = {
  steps: 30, // escalones de la escalera
  start: 14, // escalón donde arranca cada uno
  speed0: 1.3, // escalones por segundo que baja la escalera al principio
  accel: 0.045, // cuánto acelera por segundo
  maxSpeed: 4.2,
  stumbleSteps: 2, // flecha equivocada: bajás 2
  stumbleLock: 500, // y medio segundo sin poder apretar
};
const TIME_LIMIT = 100000; // si alguien aguanta 100 s, ganan los que sigan vivos

function createEscalatorGame(playerIds, send, onEnd) {
  const g = {
    alive: new Set(playerIds),
    started: playerIds.length,
    deaths: [],
    timers: [],
    ended: false,
  };
  const later = (ms, fn) => g.timers.push(setTimeout(() => !g.ended && fn(), ms));

  const spawns = {};
  playerIds.forEach((id, i) => {
    spawns[id] = { x: LANES[i % LANES.length], z: 0, lane: i % LANES.length };
  });

  const shouldEnd = () => g.alive.size === 0 || (g.started >= 2 && g.alive.size <= 1);

  function end() {
    if (g.ended) return;
    g.ended = true;
    g.timers.forEach(clearTimeout);
    const ranking = [];
    if (g.alive.size) ranking.push([...g.alive]);
    const deaths = [...g.deaths].sort((a, b) => b.t - a.t);
    for (const d of deaths) {
      const last = ranking[ranking.length - 1];
      if (last && last.t !== undefined && Math.abs(last.t - d.t) < 300) last.push(d.id);
      else {
        const grp = [d.id];
        grp.t = d.t;
        ranking.push(grp);
      }
    }
    onEnd({ ranking: ranking.map((grp) => [...grp]), survivors: [...g.alive] });
  }

  return {
    spawns,
    start(countdownMs) {
      send("esc:setup", { ...PARAMS, lanes: LANES });
      later(countdownMs + 300, () => {
        send("esc:go", {});
        later(TIME_LIMIT, end);
      });
    },
    died(id) {
      if (g.ended || !g.alive.has(id)) return false;
      g.alive.delete(id);
      g.deaths.push({ id, t: Date.now() });
      if (shouldEnd()) later(1200, end);
      return true;
    },
    left(id) {
      if (g.ended) return;
      g.alive.delete(id);
      g.deaths = g.deaths.filter((d) => d.id !== id);
      if (shouldEnd()) later(800, end);
    },
    stop() {
      g.ended = true;
      g.timers.forEach(clearTimeout);
    },
  };
}

module.exports = { createEscalatorGame, LANES, PARAMS };
