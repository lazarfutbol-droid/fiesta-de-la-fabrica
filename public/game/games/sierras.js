// Pantalla del minijuego "Sierras Sueltas": sierras que rebotan en un cuarto cerrado.
// El recorrido de cada sierra es una fórmula del tiempo (rebote "doblado"), así todos las ven igual.
import * as THREE from "three";
import { mat } from "../../scene/retro.js";
import { metalPlate, hazard } from "../../scene/textures.js";
import { ARENA } from "../../scene/factory.js";

const R = 0.55; // radio de la sierra
const FLOOR = ARENA.height; // piso de la arena
const WALL = 5; // las paredes están en ±5
const PLAYER_R = 0.32;

/**
 * Posición de algo que rebota entre -L y L: se "dobla" la recta como un acordeón.
 * Devuelve [posición, sentido (+1 / -1)].
 */
function fold(p0, v, t, L) {
  const W = 2 * L;
  const q = p0 + v * t + L;
  const u = ((q % (2 * W)) + 2 * W) % (2 * W);
  return u <= W ? [-L + u, 1] : [L - (u - W), -1];
}

export function createSierras(ctx) {
  const { world, socket, ui } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  ctx.scene.add(root);

  // ---------- Cuarto ----------
  const wallM = mat({ map: metalPlate(3, "#5a5750") });
  const stripeM = mat({ map: hazard(8, 1) });
  for (const [x, z, w, d] of [[0, -WALL, 10.6, 0.3], [0, WALL, 10.6, 0.3], [-WALL, 0, 0.3, 10.6], [WALL, 0, 0.3, 10.6]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), wallM);
    wall.position.set(x, FLOOR + 0.7, z);
    root.add(wall);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.15, d + 0.02), stripeM);
    top.position.set(x, FLOOR + 1.45, z);
    root.add(top);
  }
  // Conductos (norte, este, oeste): caja con boca oscura y luz que se prende cuando sale una sierra
  const ducts = [];
  const darkM = new THREE.MeshBasicMaterial({ color: 0x050403 });
  for (const [x, z, ry] of [[0, -WALL, 0], [WALL, 0, -Math.PI / 2], [-WALL, 0, Math.PI / 2]]) {
    const d = new THREE.Group();
    d.position.set(x, FLOOR, z);
    d.rotation.y = ry;
    const box = new THREE.Mesh(new THREE.BoxGeometry(2, 1.9, 1.2), mat({ color: 0x3a3833, flatShading: true }));
    box.position.set(0, 0.95, -0.55);
    d.add(box);
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.25), darkM);
    mouth.position.set(0, 0.68, 0.06);
    d.add(mouth);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.2), stripeM);
    frame.position.set(0, 1.4, 0.08);
    d.add(frame);
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.2), new THREE.MeshBasicMaterial({ color: 0x441010 }));
    light.position.set(0, 1.75, 0.05);
    d.add(light);
    root.add(d);
    ducts.push({ light, flash: 0 });
  }

  // ---------- Sierras ----------
  const steelM = new THREE.MeshBasicMaterial({ color: 0xe8e6dc }); // sin sombreado: brilla y se distingue del piso
  const markM = new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.45, depthWrite: false });
  const hubM = mat({ color: 0x2a2826, flatShading: true });
  const redM = mat({ color: 0x8a1a12, flatShading: true });
  function makeSaw() {
    const g = new THREE.Group(); // orientado según hacia dónde va
    const blade = new THREE.Group(); // gira
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.08, R - 0.08, 0.07, 14), steelM);
    disc.rotation.z = Math.PI / 2; // queda parado, con el eje en x
    blade.add(disc);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 6), hubM);
    hub.rotation.z = Math.PI / 2;
    blade.add(hub);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.14), k % 3 ? steelM : redM);
      tooth.position.set(0, Math.cos(a) * (R - 0.04), Math.sin(a) * (R - 0.04));
      tooth.rotation.x = a + 0.5;
      blade.add(tooth);
    }
    blade.position.y = FLOOR + R;
    g.add(blade);
    // Marca roja en el piso: ayuda a leer por dónde pasa
    const mark = new THREE.Mesh(new THREE.CircleGeometry(R + 0.15, 12), markM);
    mark.rotation.x = -Math.PI / 2;
    mark.position.y = FLOOR + 0.02;
    g.add(mark);
    g.userData.blade = blade;
    return g;
  }
  let saws = []; // { mesh, x0, z0, vx, vz, t0, sx, sz }

  // Chispas en los rebotes
  const sparks = [];
  const sparkGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const sparkM = new THREE.MeshBasicMaterial({ color: 0xffc04a });
  function spark(x, z) {
    for (let k = 0; k < 6; k++) {
      const s = new THREE.Mesh(sparkGeo, sparkM);
      s.position.set(x, FLOOR + 0.3, z);
      s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5);
      s.userData.life = 0.35;
      root.add(s);
      sparks.push(s);
    }
  }

  const s = { limit: 4.25, count: 0, start: 0 };

  function clearSaws() {
    for (const sw of saws) root.remove(sw.mesh);
    saws = [];
  }

  socket.on("saw:setup", ({ limit }) => {
    if (!ctx.isCurrent()) return;
    s.limit = limit;
  });

  socket.on("saw:spawn", ({ x, z, vx, vz, duct, limit }) => {
    if (!ctx.isCurrent()) return;
    const mesh = makeSaw();
    root.add(mesh);
    saws.push({ mesh, x0: x, z0: z, vx, vz, t0: performance.now(), sx: 0, sz: 0 });
    s.count++;
    s.limit = limit;
    if (ducts[duct]) ducts[duct].flash = 0.8;
    if (s.count === 1) ui.machineSays("Afilamos las sierras. Disfruten.");
    else if (s.count % 5 === 0) ui.machineSays(`${s.count} sierras. Sigo contando.`);
  });

  return {
    id: "sierras",
    area: { minX: -4.55, maxX: 4.55, minZ: -4.55, maxZ: 4.55, cam: "arena" },
    deathText: (name) => `${name} fue cortado`,
    begin({ round }) {
      clearSaws();
      s.count = 0;
      s.start = performance.now();
      ctx.factory.pressHead.visible = false;
      root.visible = true;
      ui.setStatus("SIERRAS: 0");
      ui.machineSays(round > 1 ? `Ronda ${round}. Sierras nuevas.` : "Taller de corte. No toquen nada filoso.");
    },
    end() {
      root.visible = false;
      clearSaws();
      ctx.factory.pressHead.visible = true;
    },
    update(dt, time) {
      if (!root.visible) return;
      const now = performance.now();
      const p = world.myPosition();
      const alive = p && !world.amIDead();

      for (const sw of saws) {
        const t = (now - sw.t0) / 1000;
        const [x, sx] = fold(sw.x0, sw.vx, t, s.limit);
        const [z, sz] = fold(sw.z0, sw.vz, t, s.limit);
        // Rebotó: chispas contra la pared
        if (sw.sx && (sx !== sw.sx || sz !== sw.sz)) spark(x + Math.sign(x) * R, z + Math.sign(z) * R);
        sw.sx = sx;
        sw.sz = sz;
        const vx = sw.vx * sx, vz = sw.vz * sz;
        sw.mesh.position.set(x, 0, z);
        sw.mesh.rotation.y = Math.atan2(vx, vz);
        sw.mesh.userData.blade.rotation.x += dt * 22;

        // ¿Me cortó? (si la salté por encima, no)
        if (alive && Math.hypot(p.x - x, p.z - z) < R + PLAYER_R && p.y - FLOOR < R * 2 - 0.15) {
          world.killMe();
          socket.emit("p:died");
          ui.bigMessage("¡CORTADO!", 2200, "dead");
        }
      }

      for (const d of ducts) {
        d.flash = Math.max(0, d.flash - dt);
        d.light.material.color.setHex(d.flash > 0 && Math.sin(time * 30) > 0 ? 0xff3020 : 0x441010);
      }
      for (let k = sparks.length - 1; k >= 0; k--) {
        const sp = sparks[k];
        sp.userData.life -= dt;
        sp.userData.v.y -= 12 * dt;
        sp.position.addScaledVector(sp.userData.v, dt);
        if (sp.userData.life <= 0) {
          root.remove(sp);
          sparks.splice(k, 1);
        }
      }
      ui.setStatus(`SIERRAS: ${s.count}`);
    },
  };
}
