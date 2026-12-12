// Minijuego "Hora de Salida": uno es El Capataz (dispara clavos desde su cabina) y los demás
// cruzan el patio de cobertura en cobertura hasta la puerta de salida.

// Coberturas del patio: [x, z, medio ancho, media profundidad, alto]. Las usa también la pantalla.
const COVERS = [
  // fila 1
  [-5.5, 11, 1.2, 0.5, 2.5], [0, 11.5, 1.5, 0.5, 2.5], [5.5, 11, 1.2, 0.5, 2.5],
  // fila 2 (barriles bajos: la cabeza queda expuesta)
  [-3, 7, 0.6, 0.6, 1.4], [3, 7, 0.6, 0.6, 1.4], [-7, 6.5, 0.8, 0.5, 2.5], [7, 6.5, 0.8, 0.5, 2.5],
  // fila 3
  [-3.5, 2, 1.3, 0.5, 2.5], [3.5, 2, 1.3, 0.5, 2.5], [0, 3, 0.6, 0.6, 1.4],
  // fila 4
  [-6, -2.5, 1.0, 0.5, 2.5], [0, -2, 1.4, 0.5, 2.5], [6, -2.5, 1.0, 0.5, 2.5],
  // fila 5
  [-3, -7, 0.6, 0.6, 1.4], [3, -7.5, 1.2, 0.5, 2.5], [-6.5, -8, 0.9, 0.5, 2.5],
  // fila 6
  [0, -10.5, 1.3, 0.5, 2.5], [5, -11, 0.6, 0.6, 1.4],
];
// Columnas de la prensa del medio de la fábrica (también tapan)
const POSTS = [[-6.1, -6.1], [6.1, -6.1], [-6.1, 6.1], [6.1, 6.1]].map(([x, z]) => [x, z, 0.35, 0.35, 8.5]);
const BOOTH = { x: 0, y: 6.6, z: -17.4 }; // ojo del Capataz
const GOAL_Z = -14; // pasando esta línea, salís
const SPAWN_Z = 16;
const TIME_LIMIT = 75000;
const RELOAD = 1300;
const HP = 2; // cuerpo = 1, cabeza = 2

// ¿Algo tapa la línea entre el Capataz y este punto?
function blocked(x, y, z) {
  const boxes = [...COVERS, ...POSTS];
  for (let k = 1; k < 40; k++) {
    const t = k / 40;
    const px = BOOTH.x + (x - BOOTH.x) * t, py = BOOTH.y + (y - BOOTH.y) * t, pz = BOOTH.z + (z - BOOTH.z) * t;
    for (const [cx, cz, hw, hd, h] of boxes) {
      if (Math.abs(px - cx) < hw && Math.abs(pz - cz) < hd && py < h) return true;
    }
  }
  return false;
}

function createHuntGame(playerIds, send, onEnd, shared = {}, ctx = {}) {
  // Cada ronda, capataz distinto (mientras haya a quién darle el turno)
  let hunter = null;
  if (playerIds.length >= 2) {
    shared.used = shared.used || [];
    let pool = playerIds.filter((id) => !shared.used.includes(id));
    if (!pool.length) {
      shared.used = [];
      pool = playerIds;
    }
    hunter = pool[Math.floor(Math.random() * pool.length)];
    shared.used.push(hunter);
  }
  const runners = playerIds.filter((id) => id !== hunter);

  const g = {
    hunter,
    playing: new Set(runners),
    hp: new Map(runners.map((id) => [id, HP])),
    finished: [],
    deaths: [],
    reloadUntil: 0,
    timers: [],
    ended: false,
    go: false,
  };
  const later = (ms, fn) => g.timers.push(setTimeout(() => !g.ended && fn(), ms));

  const spawns = {};
  runners.forEach((id, i) => {
    const x = runners.length === 1 ? 0 : -5 + (10 * i) / (runners.length - 1);
    spawns[id] = { x: +x.toFixed(2), z: SPAWN_Z, role: "runner" };
  });
  if (hunter) spawns[hunter] = { x: 0, z: BOOTH.z, role: "hunter" };

  function end() {
    if (g.ended) return;
    g.ended = true;
    g.timers.forEach(clearTimeout);
    // Los que salieron (en orden), después el Capataz, después los muertos del último al primero
    const ranking = g.finished.map((id) => [id]);
    if (g.hunter) ranking.push([g.hunter]);
    [...g.deaths].sort((a, b) => b.t - a.t).forEach((d) => ranking.push([d.id]));
    const survivors = [...g.finished];
    if (g.hunter && g.finished.length === 0) survivors.push(g.hunter);
    onEnd({ ranking, survivors });
  }

  function check() {
    if (g.playing.size === 0) later(1200, end);
  }

  function kill(id) {
    if (!g.playing.has(id)) return;
    g.playing.delete(id);
    g.deaths.push({ id, t: Date.now() });
    send("p:dead", { id });
    check();
  }

  // Un disparo (del Capataz o del bot). target = a quién le pegó, head = en la cabeza.
  function shot({ target, head, x, y, z }) {
    send("hunt:fire", { x, y, z, reload: RELOAD });
    if (!target || !g.playing.has(target)) return;
    const left = g.hp.get(target) - (head ? 2 : 1);
    g.hp.set(target, left);
    send("hunt:hit", { target, head: !!head, dead: left <= 0 });
    if (left <= 0) kill(target);
  }

  // La Máquina hace de Capataz si se juega solo o si el Capataz se fue
  function botLoop() {
    if (g.ended || g.hunter) return;
    later(1700 + Math.random() * 900, () => {
      const pos = ctx.positionsById ? ctx.positionsById([...g.playing]) : [];
      const visible = (pos || []).filter((p) => !blocked(p.x, 1.4, p.z));
      if (visible.length) {
        const p = visible[Math.floor(Math.random() * visible.length)];
        const hit = Math.random() < 0.5;
        const head = hit && Math.random() < 0.2;
        const miss = hit ? 0 : 1.2;
        shot({ target: hit ? p.id : null, head, x: p.x + (Math.random() - 0.5) * miss * 2, y: head ? 1.9 : 1.2, z: p.z + (Math.random() - 0.5) * miss });
      }
      botLoop();
    });
  }

  return {
    spawns,
    start(countdownMs) {
      send("hunt:setup", { hunter, covers: COVERS, goalZ: GOAL_Z, booth: BOOTH, reload: RELOAD, time: TIME_LIMIT });
      later(countdownMs + 300, () => {
        g.go = true;
        send("hunt:go", {});
        botLoop();
        // Se acabó el tiempo: el Capataz cierra la puerta
        later(TIME_LIMIT, () => {
          send("hunt:closed", {});
          for (const id of [...g.playing]) kill(id);
        });
      });
    },
    /** Acción del Capataz: disparar. */
    act(id, data = {}) {
      if (g.ended || !g.go || id !== g.hunter || Date.now() < g.reloadUntil) return false;
      g.reloadUntil = Date.now() + RELOAD - 100;
      const num = (v) => (Number.isFinite(v) ? Math.max(-60, Math.min(60, v)) : 0);
      shot({ target: typeof data.target === "string" ? data.target : null, head: !!data.head, x: num(data.x), y: num(data.y), z: num(data.z) });
      return true;
    },
    goal(id) {
      if (g.ended || !g.playing.has(id)) return false;
      g.playing.delete(id);
      g.finished.push(id);
      check();
      return true;
    },
    died() {
      return false; // acá las muertes las decide el servidor (por los clavos)
    },
    left(id) {
      if (g.ended) return;
      if (id === g.hunter) {
        g.hunter = null;
        if (g.go) botLoop();
      }
      g.playing.delete(id);
      g.finished = g.finished.filter((f) => f !== id);
      g.deaths = g.deaths.filter((d) => d.id !== id);
      check();
    },
    stop() {
      g.ended = true;
      g.timers.forEach(clearTimeout);
    },
  };
}

module.exports = { createHuntGame, COVERS, POSTS, BOOTH, GOAL_Z, blocked };
