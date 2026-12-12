// Pantalla del minijuego "Contramano": escaleras mecánicas que bajan a una trituradora.
// Subís apretando las flechas que marca tu monitor; si te equivocás, tropezás y bajás.
import * as THREE from "three";
import { mat } from "../../scene/retro.js";
import { hazard, metalPlate } from "../../scene/textures.js";

// Geometría de las escaleras (escalón 0 = abajo, junto a la trituradora)
const STEP = 0.45; // largo de cada escalón sobre la rampa
const ANGLE = (32 * Math.PI) / 180;
const DZ = -Math.cos(ANGLE) * STEP;
const DY = Math.sin(ANGLE) * STEP;
const Z0 = 7.2, Y0 = 0.6;
const ARROWS = ["up", "down", "left", "right"];
const SYMBOL = { up: "↑", down: "↓", left: "←", right: "→" };
const KEYMAP = { arrowup: "up", w: "up", arrowdown: "down", s: "down", arrowleft: "left", a: "left", arrowright: "right", d: "right" };

const stepPos = (lane, s) => ({ x: lane, y: Y0 + s * DY, z: Z0 + s * DZ });

function arrowCanvas(dir, color) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  g.fillStyle = "#081008";
  g.fillRect(0, 0, 32, 32);
  if (dir) {
    g.fillStyle = color;
    g.font = "bold 28px monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(SYMBOL[dir], 16, 17);
  } else {
    g.fillStyle = "#2a4a2a";
    g.fillRect(8, 15, 4, 3); g.fillRect(14, 15, 4, 3); g.fillRect(20, 15, 4, 3);
  }
  g.fillStyle = "rgba(0,0,0,0.35)";
  for (let y = 0; y < 32; y += 2) g.fillRect(0, y, 32, 1);
  return c;
}

export function createEscalera(ctx) {
  const { world, socket, ui } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  ctx.scene.add(root);

  const p = { steps: 30, start: 14, speed0: 1.3, accel: 0.045, maxSpeed: 4.2, stumbleSteps: 2, stumbleLock: 500, lanes: [-4, -2, 0, 2, 4] };

  // ---------- Escaleras ----------
  const beltTex = (() => {
    const c = document.createElement("canvas");
    c.width = 16; c.height = 16;
    const g = c.getContext("2d");
    g.fillStyle = "#3a3833"; g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#56524a"; g.fillRect(0, 0, 16, 3);
    g.fillStyle = "#1d1c19"; g.fillRect(0, 15, 16, 1);
    for (let x = 1; x < 16; x += 3) { g.fillStyle = "#2c2a26"; g.fillRect(x, 4, 1, 10); }
    const t = new THREE.CanvasTexture(c);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 31);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const beltMat = mat({ map: beltTex });
  const railMat = mat({ color: 0x151412, flatShading: true });
  const sideMat = mat({ map: metalPlate(4, "#4d4a44") });
  const length = (p.steps + 2) * STEP;
  const monitors = [];
  function buildLanes() {
    for (const c of [...root.children]) if (c.userData.lane) root.remove(c);
    monitors.length = 0;
    p.lanes.forEach((x, i) => {
      const lane = new THREE.Group();
      lane.userData.lane = true;
      const mid = stepPos(x, p.steps / 2);
      // Rampa con escalones que bajan
      const belt = new THREE.Mesh(new THREE.PlaneGeometry(1.5, length), beltMat);
      belt.position.set(x, mid.y - 0.02, mid.z);
      belt.rotation.x = -Math.PI / 2 + ANGLE;
      lane.add(belt);
      // Costados y pasamanos
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, length), sideMat);
        wall.position.set(x + side * 0.84, mid.y + 0.25, mid.z);
        wall.rotation.x = ANGLE;
        lane.add(wall);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, length), railMat);
        rail.position.set(x + side * 0.84, mid.y + 0.75, mid.z);
        rail.rotation.x = ANGLE;
        lane.add(rail);
      }
      // Monitor arriba de la escalera
      const top = stepPos(x, p.steps);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 0.25), railMat);
      frame.position.set(x, top.y + 2.9, top.z - 0.3);
      lane.add(frame);
      const canvas = arrowCanvas(null);
      const tex = new THREE.CanvasTexture(canvas);
      tex.magFilter = tex.minFilter = THREE.NearestFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.95), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
      screen.position.set(x, top.y + 2.9, top.z - 0.16);
      lane.add(screen);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), railMat);
      post.position.set(x, top.y + 1.4, top.z - 0.3);
      lane.add(post);
      monitors.push({ tex, canvas, shown: "" });
      root.add(lane);
    });
  }

  // ---------- Trituradora abajo ----------
  const crusher = new THREE.Group();
  crusher.position.set(0, 0, Z0 + 1.6);
  const pit = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.3, 2.6), mat({ color: 0x0a0908 }));
  pit.position.y = 0.05;
  crusher.add(pit);
  const rollers = [];
  const spikeM = mat({ color: 0xa8a8a0, flatShading: true });
  for (const [dz, dir] of [[-0.55, 1], [0.6, -1]]) {
    const roller = new THREE.Group();
    roller.add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 11, 8), mat({ color: 0x3a2a20, flatShading: true })));
    for (let k = 0; k < 6; k++) {
      for (let s = -5; s <= 5; s += 1) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 4), spikeM);
        const a = (k / 6) * Math.PI * 2 + s * 0.7;
        spike.position.set(Math.cos(a) * 0.6, s, Math.sin(a) * 0.6);
        spike.rotation.z = -Math.PI / 2 + a; // apuntan hacia afuera
        spike.lookAt(Math.cos(a) * 2, s, Math.sin(a) * 2);
        spike.rotateX(Math.PI / 2);
        roller.add(spike);
      }
    }
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0, 0.45, dz);
    roller.userData.dir = dir;
    crusher.add(roller);
    rollers.push(roller);
  }
  const edge = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.2, 0.3), mat({ map: hazard(12, 1) }));
  edge.position.set(0, 0.25, -1.4);
  crusher.add(edge);
  const glow = new THREE.PointLight(0xff3020, 30, 9, 1.5);
  glow.position.set(0, 1.5, 0.5);
  crusher.add(glow);
  root.add(crusher);

  // ---------- Panel de flechas (HTML) ----------
  const panel = document.createElement("section");
  panel.id = "esc-panel";
  panel.hidden = true;
  panel.innerHTML = `<div id="esc-seq"></div><div id="esc-info"></div>`;
  document.body.append(panel);
  const seqEl = panel.querySelector("#esc-seq");
  const infoEl = panel.querySelector("#esc-info");

  // ---------- Estado ----------
  const s = {
    lane: 0,
    laneIdx: 0,
    step: 14,
    seq: [],
    go: false,
    t: 0,
    lockUntil: 0,
    dead: false,
    stepRate: 0,
    streak: 0,
    flash: 0,
  };
  const randomArrow = () => ARROWS[Math.floor(Math.random() * 4)];
  function fillSeq() {
    while (s.seq.length < 6) s.seq.push(randomArrow());
  }
  function renderSeq() {
    seqEl.innerHTML = "";
    s.seq.slice(0, 5).forEach((d, i) => {
      const el = document.createElement("span");
      el.className = "esc-arrow" + (i === 0 ? " now" : "");
      el.textContent = SYMBOL[d];
      seqEl.append(el);
    });
    panel.classList.toggle("locked", Date.now() < s.lockUntil);
    // El monitor de tu carril muestra la flecha que toca
    monitors.forEach((m, i) => {
      const want = i === s.laneIdx && !s.dead ? s.seq[0] : "";
      const color = Date.now() < s.lockUntil ? "#ff4a3a" : "#5fe07a";
      const key = want + color;
      if (m.shown === key) return;
      m.shown = key;
      const c = arrowCanvas(want || null, color);
      m.canvas.getContext("2d").drawImage(c, 0, 0);
      m.tex.needsUpdate = true;
    });
  }

  function onKey(e) {
    if (!ctx.isCurrent() || s.dead || !s.go) return;
    const dir = KEYMAP[e.key.toLowerCase()];
    if (!dir || e.repeat) return;
    e.preventDefault();
    if (Date.now() < s.lockUntil) return;
    if (dir === s.seq[0]) {
      s.seq.shift();
      fillSeq();
      s.step = Math.min(p.steps, s.step + 1);
      s.stepRate = Math.min(6, s.stepRate + 1.6);
      s.streak++;
    } else {
      // Tropezón: bajás y perdés el ritmo
      s.step -= p.stumbleSteps;
      s.lockUntil = Date.now() + p.stumbleLock;
      s.streak = 0;
      s.flash = 0.3;
      ui.bigMessage("¡TROPEZASTE!", 600, "dead");
    }
    renderSeq();
  }
  window.addEventListener("keydown", onKey);

  socket.on("esc:setup", (d) => {
    if (!ctx.isCurrent()) return;
    Object.assign(p, d);
  });
  socket.on("esc:go", () => {
    if (!ctx.isCurrent()) return;
    s.go = true;
    s.t = 0;
    ui.machineSays("Suban. La escalera no espera a nadie.");
  });

  return {
    id: "escalera",
    area: { cam: "fixed", camPos: new THREE.Vector3(0, 8.5, 19), camLook: new THREE.Vector3(0, 5.2, 0), minX: -5, maxX: 5, minZ: -8, maxZ: 9 },
    deathText: (name) => `${name} se fue por la trituradora`,
    begin({ spawns }) {
      buildLanes();
      const mine = spawns?.[socket.id];
      s.laneIdx = mine?.lane ?? 0;
      s.lane = p.lanes[s.laneIdx] ?? 0;
      Object.assign(s, { step: p.start, seq: [], go: false, t: 0, lockUntil: 0, dead: false, stepRate: 0, streak: 0, flash: 0 });
      fillSeq();
      world.setScripted(true);
      const pos = stepPos(s.lane, s.step);
      world.placeMe(pos.x, pos.y, pos.z, Math.PI, 0);
      ctx.factory.pressFrame.visible = false;
      root.visible = true;
      panel.hidden = false;
      renderSeq();
      ui.setStatus("APRETÁ LAS FLECHAS");
    },
    end() {
      root.visible = false;
      panel.hidden = true;
      ctx.factory.pressFrame.visible = true;
      s.go = false;
    },
    update(dt, time) {
      if (!root.visible) return;
      const speed = s.go ? Math.min(p.maxSpeed, p.speed0 + p.accel * s.t) : 0;
      if (s.go) s.t += dt;
      // Los escalones se mueven hacia abajo
      beltTex.offset.y += (speed * dt) / (p.steps + 2) * 31 * -1;
      rollers.forEach((r) => (r.rotation.x += r.userData.dir * dt * 5));
      glow.intensity = 25 + Math.sin(time * 9) * 8;

      if (!s.dead && s.go) {
        s.step -= speed * dt;
        s.stepRate = Math.max(0, s.stepRate - dt * 4);
        const pos = stepPos(s.lane, Math.max(0, s.step));
        world.placeMe(pos.x, pos.y, pos.z, Math.PI, s.stepRate);
        ui.setStatus(`ESCALÓN ${Math.max(0, Math.floor(s.step))}/${p.steps} · VEL ${speed.toFixed(1)}`);
        infoEl.textContent = s.streak >= 10 ? `¡${s.streak} seguidas!` : "";
        if (s.step <= 0) {
          s.dead = true;
          const bottom = stepPos(s.lane, 0);
          world.placeMe(bottom.x, 0.2, bottom.z + 1.4, Math.PI, 0);
          world.killMe();
          socket.emit("p:died");
          ui.bigMessage("¡TRITURADO!", 2200, "dead");
          panel.hidden = true;
          renderSeq();
        }
      }
      if (s.flash > 0) s.flash -= dt;
      panel.classList.toggle("locked", Date.now() < s.lockUntil);
    },
  };
}
