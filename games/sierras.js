// Minijuego "Sierras Sueltas": tres conductos escupen sierras que rebotan en un cuarto cerrado.
// El servidor solo dice cuándo y desde dónde sale cada sierra (con su velocidad);
// cada pantalla calcula el recorrido con la misma fórmula, así todos las ven en el mismo lugar.

const LIMIT = 4.25; // las sierras rebotan entre -LIMIT y LIMIT (en x y en z)
const DUCTS = [
  { x: 0, z: -LIMIT, dir: [0, 1] }, // norte: sale hacia el sur
  { x: LIMIT, z: 0, dir: [-1, 0] }, // este: sale hacia el oeste
  { x: -LIMIT, z: 0, dir: [1, 0] }, // oeste: sale hacia el este
];
const MAX_SAWS = 16;
const TIME_LIMIT = 120000;

function createSawGame(playerIds, send, onEnd) {
  const g = {
    alive: new Set(playerIds),
    started: playerIds.length,
    deaths: [],
    timers: [],
    saws: 0,
    ended: false,
  };
  const later = (ms, fn) => g.timers.push(setTimeout(() => !g.ended && fn(), ms));

  const spawns = {};
  playerIds.forEach((id, i) => {
    const a = (i / playerIds.length) * Math.PI * 2 + Math.PI / 4;
    spawns[id] = { x: +(Math.sin(a) * 2.2).toFixed(2), z: +(Math.cos(a) * 2.2).toFixed(2) };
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

  function spawnSaw() {
    if (g.saws >= MAX_SAWS) return;
    const di = g.saws % DUCTS.length;
    const duct = DUCTS[di];
    // Sale del conducto en ángulo (nunca derecho, así rebota en diagonal)
    const speed = 4.6 + Math.min(g.saws, 10) * 0.18;
    const spread = (0.35 + Math.random() * 0.5) * (Math.random() < 0.5 ? -1 : 1);
    const [dx, dz] = duct.dir;
    let vx = dx + (dz !== 0 ? spread : 0);
    let vz = dz + (dx !== 0 ? spread : 0);
    const len = Math.hypot(vx, vz);
    vx = (vx / len) * speed;
    vz = (vz / len) * speed;
    g.saws++;
    send("saw:spawn", { id: g.saws, duct: di, x: duct.x, z: duct.z, vx: +vx.toFixed(3), vz: +vz.toFixed(3), limit: LIMIT });
    // Cada vez salen más seguido
    later(Math.max(1800, 3600 - g.saws * 140), spawnSaw);
  }

  return {
    spawns,
    start(countdownMs) {
      send("saw:setup", { limit: LIMIT, ducts: DUCTS });
      later(countdownMs + 600, () => {
        spawnSaw();
        later(TIME_LIMIT, end);
      });
    },
    died(id) {
      if (g.ended || !g.alive.has(id)) return false;
      g.alive.delete(id);
      g.deaths.push({ id, t: Date.now() });
      if (shouldEnd()) later(1000, end);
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

module.exports = { createSawGame, LIMIT };
