// Pantalla del minijuego "Turno de Limpieza": pasillo con minas invisibles, detector y La Barredora.
import * as THREE from "three";
import { mat } from "../../scene/retro.js";
import { hazard, metalPlate } from "../../scene/textures.js";
import { ARENA } from "../../scene/factory.js";

// Medidas (las mismas que games/minas.js del servidor)
const COLS = 8;
const ROWS = 28;
const X0 = -4; // borde izquierdo del pasillo
const Z0 = 14; // primera fila de minas (z baja hacia la meta)
const GOAL_Z = -14.5;
const START_Z = 14.5;
const SONAR_RADIUS = 3.6;
const SONAR_STILL = 0.45; // segundos quieto para que escanee
const SONAR_EVERY = 1.1;
const BLAST_RADIUS = 1.35;
const MINE_RADIUS = 0.42;
const FORGET_AFTER = 0.5; // segundos moviéndote hasta que las minas vistas se apagan

const cellCenter = (i) => ({ x: X0 + (i % COLS) + 0.5, z: Z0 - Math.floor(i / COLS) - 0.5 });
const groundAt = (x, z) => (Math.abs(x) <= ARENA.size / 2 && Math.abs(z) <= ARENA.size / 2 ? ARENA.height : 0);
function cellAt(x, z) {
  const c = Math.floor(x - X0), r = Math.floor(Z0 - z);
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return -1;
  return r * COLS + c;
}

export function createMinas(ctx) {
  const { world, socket, ui } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  ctx.scene.add(root);

  // ---------- Pasillo ----------
  const stripeM = mat({ map: hazard(30, 1) });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 36), stripeM);
    rail.position.set(side * 4.15, 0.25, 0);
    root.add(rail);
  }
  const line = (z, color) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.35), new THREE.MeshBasicMaterial({ color }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.03, z);
    root.add(m);
  };
  line(START_Z, 0xd8d4c8);
  line(GOAL_Z, 0x4fd06a);
  // Arco de salida
  const steel = mat({ color: 0x3d3b36, flatShading: true });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.2, 0.4), steel);
    post.position.set(side * 4.3, 2.1, GOAL_Z);
    root.add(post);
  }
  const sign = (() => {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 12;
    const g = c.getContext("2d");
    g.fillStyle = "#123a1c"; g.fillRect(0, 0, 64, 12);
    g.fillStyle = "#5fe07a"; g.font = "bold 10px monospace"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("SALIDA", 32, 6.5);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const arch = new THREE.Mesh(new THREE.BoxGeometry(9, 0.9, 0.3), [steel, steel, steel, steel, new THREE.MeshBasicMaterial({ map: sign }), steel]);
  arch.position.set(0, 4.4, GOAL_Z); // el cartel (cara +z) mira hacia los jugadores que vienen
  root.add(arch);

  // ---------- Minas (cada una se muestra solo cuando la detectás) ----------
  const mineGeo = new THREE.CylinderGeometry(0.3, 0.34, 0.1, 8);
  const mineMat = mat({ color: 0x2a2a26, flatShading: true });
  const ledGeo = new THREE.BoxGeometry(0.1, 0.08, 0.1);
  const craterMat = new THREE.MeshBasicMaterial({ color: 0x0c0a08, transparent: true, opacity: 0.85, depthWrite: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.9, depthWrite: false });
  const mineMeshes = new Map(); // celda -> grupo
  function buildMines(list) {
    for (const g of mineMeshes.values()) root.remove(g);
    mineMeshes.clear();
    for (const i of list) {
      const { x, z } = cellCenter(i);
      const g = new THREE.Group();
      g.position.set(x, groundAt(x, z) + 0.05, z);
      g.add(new THREE.Mesh(mineGeo, mineMat));
      const led = new THREE.Mesh(ledGeo, new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
      led.position.y = 0.08;
      g.add(led);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 12), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -0.03;
      g.add(ring);
      g.userData.led = led;
      g.visible = false;
      root.add(g);
      mineMeshes.set(i, g);
    }
  }

  // Pulso del detector alrededor tuyo
  const sonar = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 32),
    new THREE.MeshBasicMaterial({ color: 0x5fe07a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  );
  sonar.rotation.x = -Math.PI / 2;
  root.add(sonar);
  let sonarT = 1;

  // Explosiones y cráteres
  const craters = [];
  const sparks = [];
  const sparkGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const sparkMats = [0xffb35a, 0xff5a1a, 0x3a3530].map((c) => new THREE.MeshBasicMaterial({ color: c }));
  let shake = 0;
  function explode(x, z) {
    const y = groundAt(x, z);
    const crater = new THREE.Mesh(new THREE.CircleGeometry(0.75, 8), craterMat);
    crater.rotation.x = -Math.PI / 2;
    crater.position.set(x, y + 0.025, z);
    root.add(crater);
    craters.push(crater);
    for (let k = 0; k < 22; k++) {
      const s = new THREE.Mesh(sparkGeo, sparkMats[k % 3]);
      s.position.set(x, y + 0.3, z);
      const a = Math.random() * Math.PI * 2;
      s.userData.v = new THREE.Vector3(Math.cos(a) * (2 + Math.random() * 4), 4 + Math.random() * 5, Math.sin(a) * (2 + Math.random() * 4));
      s.userData.life = 0.6 + Math.random() * 0.4;
      root.add(s);
      sparks.push(s);
    }
    shake = 0.45;
  }

  // ---------- La Barredora ----------
  const harv = new THREE.Group();
  const yellow = mat({ color: 0xb8892a, flatShading: true });
  const dark = mat({ color: 0x24221f, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3, 3), [yellow, yellow, yellow, yellow, mat({ map: metalPlate(3, "#8a6a26") }), yellow]);
  body.position.set(0, 2.1, 1.9);
  harv.add(body);
  const band = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.4, 3.05), mat({ map: hazard(10, 1) }));
  band.position.set(0, 3.2, 1.9);
  harv.add(band);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 2.2), dark);
  cab.position.set(0, 4.4, 2.4);
  harv.add(cab);
  // Rodillo con cuchillas
  const drum = new THREE.Group();
  drum.add(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 8.8, 8), dark));
  const bladeM = mat({ color: 0xa8a8a0, flatShading: true });
  for (let k = 0; k < 8; k++) {
    for (let s = -4; s <= 4; s += 1.6) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.7), bladeM);
      const a = (k / 8) * Math.PI * 2 + s;
      blade.position.set(Math.cos(a) * 0.95, s, Math.sin(a) * 0.95);
      blade.rotation.y = -a;
      drum.add(blade);
    }
  }
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, 0.95, 0.2);
  harv.add(drum);
  // Luces rojas
  const lights = [];
  for (const x of [-3.8, 3.8]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false }));
    l.position.set(x, 3.8, 0.6);
    harv.add(l);
    lights.push(l);
  }
  const harvLight = new THREE.PointLight(0xff4020, 40, 12, 1.5);
  harvLight.position.set(0, 3, -1.5);
  harv.add(harvLight);
  root.add(harv);

  // ---------- Estado de la ronda ----------
  const s = {
    mines: [],
    mineSet: new Set(),
    exploded: new Set(),
    revealed: new Set(),
    boomShown: new Set(),
    harvester: { z0: 27, speed: 1.65, delay: 2000 },
    go: false,
    goT: 0,
    still: 0,
    pulseCd: 0,
    finished: false,
  };

  function harvZ() {
    if (!s.go) return s.harvester.z0;
    return s.harvester.z0 - s.harvester.speed * Math.max(0, s.goT - s.harvester.delay / 1000);
  }

  function reveal(px, pz) {
    for (const i of s.mines) {
      if (s.revealed.has(i)) continue;
      const { x, z } = cellCenter(i);
      if (Math.hypot(x - px, z - pz) <= SONAR_RADIUS) {
        s.revealed.add(i);
        const g = mineMeshes.get(i);
        if (g && !s.exploded.has(i)) g.visible = true;
      }
    }
  }

  // Al moverte, las minas que viste se apagan: hay que memorizarlas o frenar de nuevo.
  function forget() {
    if (!s.revealed.size) return;
    s.revealed.clear();
    for (const g of mineMeshes.values()) g.visible = false;
  }

  function takeHit() {
    if (world.amIDead() || s.finished) return;
    if (world.amILegless()) {
      world.killMe();
      socket.emit("p:died");
      ui.bigMessage("¡BOOM! FIN DEL TURNO", 2200, "dead");
    } else {
      world.setLegless(true);
      socket.emit("g:fx", { type: "hurt" });
      ui.bigMessage("¡CHAU PIERNAS!", 1800, "dead");
      ui.machineSays("Puede seguir arrastrándose. El turno no terminó.");
    }
  }

  socket.on("mines:setup", (d) => {
    if (!ctx.isCurrent()) return;
    s.mines = d.mines;
    s.mineSet = new Set(d.mines);
    s.harvester = d.harvester;
    buildMines(d.mines);
    if (d.line) ui.machineSays(d.round > 1 ? `Ronda ${d.round}. Mismo mapa. ¿Se lo acuerdan?` : d.line);
  });

  socket.on("mines:go", () => {
    if (!ctx.isCurrent()) return;
    s.go = true;
    s.goT = 0;
  });

  socket.on("g:fx", (fx) => {
    if (!ctx.isCurrent()) return;
    if (fx.type === "boom" && fx.cell >= 0) {
      if (s.boomShown.has(fx.cell)) return; // cada mina explota una sola vez
      s.boomShown.add(fx.cell);
      s.exploded.add(fx.cell);
      const g = mineMeshes.get(fx.cell);
      if (g) g.visible = false;
      const { x, z } = cellCenter(fx.cell);
      explode(x, z);
      // La onda expansiva le pega a todos los que estén cerca (también a quien la pisó)
      const p = world.myPosition();
      if (p && Math.hypot(p.x - x, p.z - z) <= BLAST_RADIUS) takeHit();
    } else if (fx.type === "hurt" && fx.id !== socket.id) {
      world.setOtherLegless(fx.id);
      ui.feed(`${ctx.nameOf(fx.id)} perdió las piernas`);
    }
  });

  return {
    id: "minas",
    area: { minX: -3.6, maxX: 3.6, minZ: -17.5, maxZ: 17.8, cam: "follow" },
    deathText: (name) => `${name} no terminó el turno`,
    goalText: (name) => `${name} llegó a la salida`,
    begin() {
      Object.assign(s, { exploded: new Set(), revealed: new Set(), boomShown: new Set(), go: false, goT: 0, still: 0, pulseCd: 0, finished: false });
      for (const c of craters) root.remove(c);
      craters.length = 0;
      for (const g of mineMeshes.values()) g.visible = false;
      ctx.factory.pressHead.visible = false;
      root.visible = true;
      harv.position.set(0, 0, s.harvester.z0);
      ui.setStatus("QUEDATE QUIETO PARA ESCANEAR");
    },
    end() {
      root.visible = false;
      ctx.factory.pressHead.visible = true;
    },
    update(dt, time, camera) {
      if (!root.visible) return;
      if (s.go) s.goT += dt;
      const hz = harvZ();
      harv.position.z = hz;
      drum.rotation.x -= dt * (s.go ? 9 : 2);
      lights.forEach((l, k) => (l.visible = Math.sin(time * 8 + k * Math.PI) > 0));
      for (const g of mineMeshes.values()) if (g.visible) g.userData.led.visible = Math.sin(time * 6) > 0;

      // Chispas
      for (let k = sparks.length - 1; k >= 0; k--) {
        const sp = sparks[k];
        sp.userData.life -= dt;
        sp.userData.v.y -= 14 * dt;
        sp.position.addScaledVector(sp.userData.v, dt);
        if (sp.userData.life <= 0) {
          root.remove(sp);
          sparks.splice(k, 1);
        }
      }
      // Pulso del detector
      if (sonarT < 1) {
        sonarT = Math.min(1, sonarT + dt / 0.55);
        sonar.scale.setScalar(0.2 + sonarT * SONAR_RADIUS);
        sonar.material.opacity = 0.8 * (1 - sonarT);
      }

      const p = world.myPosition();
      if (p && !world.amIDead() && !s.finished) {
        // Detector: solo escanea si estás quieto
        if (world.amIStill()) {
          s.moving = 0;
          s.still += dt;
          s.pulseCd -= dt;
          if (s.still >= SONAR_STILL && s.pulseCd <= 0) {
            s.pulseCd = SONAR_EVERY;
            sonarT = 0;
            sonar.position.set(p.x, groundAt(p.x, p.z) + 0.06, p.z);
            reveal(p.x, p.z);
          }
          ui.setStatus(s.still >= SONAR_STILL ? "ESCANEANDO…" : "QUIETO…");
        } else {
          s.still = 0;
          s.pulseCd = 0;
          s.moving = (s.moving || 0) + dt;
          if (s.moving >= FORGET_AFTER) forget();
          const dist = Math.max(0, p.z - hz).toFixed(0);
          ui.setStatus(s.go ? `BARREDORA A ${dist} m` : "QUEDATE QUIETO PARA ESCANEAR");
        }

        // ¿Pisaste una mina?
        const cell = cellAt(p.x, p.z);
        if (cell >= 0 && s.mineSet.has(cell) && !s.exploded.has(cell) && p.y < 0.6) {
          const c = cellCenter(cell);
          if (Math.hypot(p.x - c.x, p.z - c.z) < MINE_RADIUS + 0.2) {
            s.exploded.add(cell); // para no pisarla dos veces mientras llega el aviso
            socket.emit("g:fx", { type: "boom", cell });
          }
        }

        // ¿Te alcanzó la Barredora?
        if (s.go && p.z > hz - 0.7) {
          world.killMe();
          socket.emit("p:died");
          ui.bigMessage("¡BARRIDO!", 2200, "dead");
        } else if (p.z < GOAL_Z) {
          // ¡Llegaste!
          s.finished = true;
          socket.emit("p:goal");
          ui.bigMessage("¡A SALVO!", 1800, "go");
          ui.setStatus("LLEGASTE A LA SALIDA");
        }
      }

      if (shake > 0 && camera) {
        shake = Math.max(0, shake - dt);
        camera.position.x += (Math.random() - 0.5) * shake;
        camera.position.y += (Math.random() - 0.5) * shake;
      }
    },
  };
}
