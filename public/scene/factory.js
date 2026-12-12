// La fábrica: el escenario donde pasa todo.
import * as THREE from "three";
import { mat, retroMaterial } from "./retro.js";
import * as tex from "./textures.js";

// Datos de la arena (los minijuegos la van a usar).
export const ARENA = { size: 10, height: 0.4 };

const ROOM = { w: 44, d: 40, h: 16 };

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
}

function cyl(rTop, rBot, h, material, seg = 8) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material);
}

export function buildFactory(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const updaters = [];

  // ---------- Materiales ----------
  const M = {
    floor: mat({ map: tex.concrete(ROOM.w / 4) }),
    wall: mat({ map: tex.brick(ROOM.w / 6, ROOM.h / 6) }),
    sideWall: mat({ map: tex.brick(ROOM.d / 6, ROOM.h / 6) }),
    ceiling: mat({ color: 0x0f0e0c }),
    plate: mat({ map: tex.metalPlate(ARENA.size / 2) }),
    plateDark: mat({ map: tex.metalPlate(1, "#3d3b36") }),
    hazard: mat({ map: tex.hazard(ARENA.size / 1.2, 1) }),
    hazardPost: mat({ map: tex.hazard(1, 6) }),
    steel: mat({ color: 0x55534d, flatShading: true }),
    darkSteel: mat({ color: 0x2c2b28, flatShading: true }),
    rust: mat({ color: 0x6b3b22, flatShading: true }),
    pipe: mat({ color: 0x4d5a52, flatShading: true }),
    pipeRed: mat({ color: 0x6e2a22, flatShading: true }),
    grate: mat({ map: tex.grate(6), transparent: true, alphaTest: 0.5 }),
    wood: mat({ map: tex.wood(1) }),
    barrelRed: mat({ map: tex.barrel("#7d2a22") }),
    barrelBlue: mat({ map: tex.barrel("#2f4a6b") }),
    barrelYellow: mat({ map: tex.barrel("#9a7a2a") }),
    belt: mat({ map: tex.belt(1, 12) }),
  };

  // ---------- Sala ----------
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d, 8, 8), M.floor);
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const back = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.h, 6, 3), M.wall);
  back.position.set(0, ROOM.h / 2, -ROOM.d / 2);
  root.add(back);
  const front = back.clone();
  front.position.z = ROOM.d / 2;
  front.rotation.y = Math.PI;
  root.add(front);
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.d, ROOM.h, 6, 3), M.sideWall);
    wall.position.set((side * ROOM.w) / 2, ROOM.h / 2, 0);
    wall.rotation.y = (-side * Math.PI) / 2;
    root.add(wall);
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), M.ceiling);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = ROOM.h;
  root.add(ceiling);

  // Vigas del techo
  for (let x = -18; x <= 18; x += 6) root.add(box(0.6, 0.9, ROOM.d, M.rust, x, ROOM.h - 0.45, 0));
  // Zócalo de chapa en las paredes
  root.add(box(ROOM.w, 1.2, 0.2, M.plateDark, 0, 0.6, -ROOM.d / 2 + 0.1));

  // ---------- Arena central ----------
  const arena = new THREE.Group();
  const s = ARENA.size;
  const top = box(s, ARENA.height, s, [M.hazard, M.hazard, M.plate, M.plate, M.hazard, M.hazard], 0, ARENA.height / 2, 0);
  arena.add(top);
  // Borde de peligro alrededor, en el piso
  for (const [w, d, x, z] of [[s + 1.2, 0.6, 0, s / 2 + 0.3], [s + 1.2, 0.6, 0, -s / 2 - 0.3], [0.6, s, s / 2 + 0.3, 0], [0.6, s, -s / 2 - 0.3, 0]]) {
    // Si la franja es vertical, se gira para que las rayas sigan el lado largo.
    const vertical = d > w;
    const strip = box(vertical ? d : w, 0.04, vertical ? w : d, mat({ map: tex.hazard(Math.max(w, d) / 1.2, 1) }), x, 0.02, z);
    if (vertical) strip.rotation.y = Math.PI / 2;
    arena.add(strip);
  }
  root.add(arena);

  // Estructura de la prensa sobre la arena
  const press = new THREE.Group();
  const postH = 8.5;
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    press.add(box(0.7, postH, 0.7, M.hazardPost, x * (s / 2 + 1.1), postH / 2, z * (s / 2 + 1.1)));
  }
  press.add(box(s + 3, 0.9, 1, M.darkSteel, 0, postH, -(s / 2 + 1.1)));
  press.add(box(s + 3, 0.9, 1, M.darkSteel, 0, postH, s / 2 + 1.1));
  press.add(box(1, 0.9, s + 3, M.darkSteel, -(s / 2 + 1.1), postH, 0));
  press.add(box(1, 0.9, s + 3, M.darkSteel, s / 2 + 1.1, postH, 0));
  // Cabezal de la prensa con sus pistones
  const head = new THREE.Group();
  head.add(box(3.4, 0.8, 3.4, M.plateDark, 0, 0, 0));
  head.add(box(3.6, 0.15, 3.6, M.hazard, 0, -0.45, 0));
  const pistons = [];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const piston = cyl(0.18, 0.18, 1, M.steel, 6);
    piston.position.set(x * 1.1, 0, z * 1.1);
    head.add(piston);
    pistons.push(piston);
  }
  press.add(head);
  root.add(press);
  updaters.push((t) => {
    // Sube y baja despacio, como esperando.
    const y = 6.2 + Math.sin(t * 0.6) * 0.5;
    head.position.y = y;
    for (const p of pistons) {
      const len = postH - y;
      p.scale.y = len;
      p.position.y = len / 2;
    }
  });

  // ---------- La Máquina (pantalla con el ojo) ----------
  const machine = new THREE.Group();
  machine.position.set(0, 11.6, -ROOM.d / 2 + 0.6);
  machine.add(box(8.4, 6.2, 1, M.darkSteel, 0, 0, 0));
  machine.add(box(8.8, 0.5, 1.2, M.rust, 0, 3.2, 0));
  const eyeTex = tex.machineEye();
  // Sin niebla: la pantalla brilla aunque esté lejos.
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(7, 5.25), new THREE.MeshBasicMaterial({ map: eyeTex, fog: false }));
  screen.position.z = 0.52;
  machine.add(screen);
  // Cables que bajan de la máquina
  for (let i = 0; i < 5; i++) {
    const cable = cyl(0.08, 0.08, 11.6, i % 2 ? M.pipeRed : M.darkSteel, 5);
    cable.position.set(-3.5 + i * 1.75, -8.9, 0.2 + (i % 2) * 0.2);
    machine.add(cable);
  }
  root.add(machine);
  const eyeGlow = new THREE.PointLight(0xff3020, 25, 14, 1.6);
  eyeGlow.position.set(0, 11, -ROOM.d / 2 + 3);
  root.add(eyeGlow);
  updaters.push((t) => {
    // Parpadeo del ojo cada tanto.
    const blink = (t % 6.5) > 6.3 ? 0.08 : 1;
    screen.scale.y = blink;
    eyeGlow.intensity = 20 * blink + Math.sin(t * 3) * 4;
    eyeTex.offset.x = Math.round(Math.sin(t * 0.5) * 3) / 32; // la pupila "mira" de lado a lado
  });

  // ---------- Pasarela en la pared del fondo ----------
  const catY = 4.2;
  for (const side of [-1, 1]) {
    const x = side * 13;
    const walk = box(12, 0.15, 2.4, M.grate, x, catY, -ROOM.d / 2 + 1.2);
    root.add(walk);
    root.add(box(12, 0.08, 0.08, M.steel, x, catY + 1.1, -ROOM.d / 2 + 2.35));
    root.add(box(12, 0.08, 0.08, M.steel, x, catY + 0.55, -ROOM.d / 2 + 2.35));
    for (let i = -6; i <= 6; i += 2) {
      root.add(box(0.08, 1.1, 0.08, M.steel, x + i, catY + 0.55, -ROOM.d / 2 + 2.35));
      root.add(box(0.2, catY, 0.2, M.darkSteel, x + i, catY / 2, -ROOM.d / 2 + 2.3));
    }
  }

  // ---------- Caños ----------
  for (const side of [-1, 1]) {
    const x = side * (ROOM.w / 2 - 0.6);
    for (const [y, m, r] of [[10.2, M.pipe, 0.35], [11.4, M.pipeRed, 0.25], [9.4, M.darkSteel, 0.2]]) {
      const p = cyl(r, r, ROOM.d, m, 8);
      p.rotation.x = Math.PI / 2;
      p.position.set(x - side * (r + 0.1), y, 0);
      root.add(p);
    }
    for (const z of [-12, 2, 14]) {
      const v = cyl(0.3, 0.3, 10.2, M.pipe, 8);
      v.position.set(x - side * 0.45, 5.1, z);
      root.add(v);
      const valve = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 4, 8), M.pipeRed);
      valve.position.set(x - side * 0.95, 3, z);
      valve.rotation.y = Math.PI / 2;
      root.add(valve);
    }
  }

  // ---------- Engranaje gigante en la pared izquierda ----------
  const gear = new THREE.Group();
  const gearBody = cyl(2.6, 2.6, 0.5, M.rust, 12);
  gearBody.rotation.x = Math.PI / 2;
  gear.add(gearBody);
  for (let i = 0; i < 12; i++) {
    const tooth = box(0.7, 0.9, 0.5, M.rust);
    const a = (i / 12) * Math.PI * 2;
    tooth.position.set(Math.cos(a) * 2.9, Math.sin(a) * 2.9, 0);
    tooth.rotation.z = a;
    gear.add(tooth);
  }
  const hub = cyl(0.7, 0.7, 0.8, M.darkSteel, 6);
  hub.rotation.x = Math.PI / 2;
  gear.add(hub);
  gear.position.set(-ROOM.w / 2 + 0.5, 5.5, 8);
  gear.rotation.order = "YXZ"; // primero mira hacia la sala, después gira sobre su propio eje
  gear.rotation.y = Math.PI / 2;
  root.add(gear);
  updaters.push((t, dt) => (gear.rotation.z += dt * 0.25));

  // ---------- Cinta transportadora con cajas ----------
  const belt = new THREE.Group();
  const beltLen = 26;
  belt.position.set(15, 0, -2);
  belt.add(box(2.6, 0.9, beltLen, M.darkSteel, 0, 0.45, 0));
  const beltTop = new THREE.Mesh(new THREE.PlaneGeometry(2.2, beltLen), M.belt);
  beltTop.rotation.x = -Math.PI / 2;
  beltTop.position.y = 0.91;
  belt.add(beltTop);
  for (const side of [-1, 1]) belt.add(box(0.15, 0.3, beltLen, M.hazardPost, side * 1.25, 1.05, 0));
  const crates = [];
  for (let i = 0; i < 5; i++) {
    const c = box(1.3, 1.3, 1.3, M.wood, 0, 0.91 + 0.65, 0);
    c.userData.offset = (i / 5) * beltLen;
    belt.add(c);
    crates.push(c);
  }
  root.add(belt);
  const beltSpeed = 1.2;
  updaters.push((t) => {
    M.belt.map.offset.y = (t * beltSpeed) / (beltLen / 12);
    for (const c of crates) {
      const z = ((t * beltSpeed + c.userData.offset) % beltLen) - beltLen / 2;
      c.position.z = -z; // van hacia el fondo
      c.visible = Math.abs(z) < beltLen / 2 - 0.7;
    }
  });
  // Boca de la trituradora donde terminan las cajas
  const shredder = box(3.4, 3.2, 2, M.plateDark, 15, 1.6, -2 - beltLen / 2 - 0.6);
  root.add(shredder);
  root.add(box(3.6, 0.3, 2.2, M.hazard, 15, 3.3, -2 - beltLen / 2 - 0.6));

  // ---------- Barriles y cajas ----------
  const barrelGeo = new THREE.CylinderGeometry(0.6, 0.6, 1.6, 8);
  const barrelSpots = [
    [-17, -14, M.barrelRed], [-15.6, -14.4, M.barrelBlue], [-16.4, -12.8, M.barrelRed],
    [-18, 12, M.barrelYellow], [-16.6, 13, M.barrelRed], [8, 15, M.barrelBlue], [9.3, 15.6, M.barrelYellow],
    [-9, -16, M.barrelYellow],
  ];
  const r = mulberry(5);
  for (const [x, z, m] of barrelSpots) {
    const b = new THREE.Mesh(barrelGeo, m);
    b.position.set(x, 0.8, z);
    b.rotation.y = r() * Math.PI;
    root.add(b);
  }
  // Un barril caído
  const fallen = new THREE.Mesh(barrelGeo, M.barrelRed);
  fallen.position.set(-14, 0.6, -11.5);
  fallen.rotation.set(Math.PI / 2, 0, 0.6);
  root.add(fallen);

  for (const [x, z, n] of [[-17, 4, 3], [18, 15, 2], [-6, 16, 2], [6, -16, 3]]) {
    for (let i = 0; i < n; i++) {
      const c = box(1.6, 1.6, 1.6, M.wood, x + (i % 2) * 0.3, 0.8 + i * 1.6, z + (i % 2) * 0.2);
      c.rotation.y = r() * 0.5 - 0.25;
      root.add(c);
    }
  }

  // ---------- Carteles ----------
  const signs = [
    [["DÍAS SIN", "ACCIDENTES", "0"], -8, 6.2, -ROOM.d / 2 + 0.05, 0],
    [["PELIGRO", "PRENSA", "EN USO"], 8, 6.2, -ROOM.d / 2 + 0.05, 0],
    [["SONREÍ:", "TE ESTAMOS", "MIDIENDO"], -ROOM.w / 2 + 0.05, 4.5, -6, Math.PI / 2],
    [["¿FICHASTE", "HOY?"], ROOM.w / 2 - 0.05, 4.5, 8, -Math.PI / 2],
    [["LA MÁQUINA", "TE CUIDA"], 0, 4.2, ROOM.d / 2 - 0.05, Math.PI],
  ];
  for (const [lines, x, y, z, ry] of signs) {
    const sMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.95), mat({ map: tex.sign(lines) }));
    sMesh.position.set(x, y, z);
    sMesh.rotation.y = ry;
    root.add(sMesh);
  }

  // ---------- Luces ----------
  scene.add(new THREE.HemisphereLight(0x5a5244, 0x1a140e, 1.6));

  const lamps = [];
  for (const [x, z, color, flicker] of [[-7, 3, 0xffb35a, false], [7, -3, 0xffb35a, true], [-5, 11, 0xffc77a, false], [-14, -10, 0xff9a40, true]]) {
    const cord = box(0.05, ROOM.h - 7, 0.05, M.darkSteel, x, (ROOM.h + 7) / 2, z);
    const shadeMesh = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.7, 8, 1, true), retroMaterial(new THREE.MeshLambertMaterial({ color: 0x2e3b33, side: THREE.DoubleSide })));
    shadeMesh.position.set(x, 7, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 4), new THREE.MeshBasicMaterial({ color, fog: false }));
    bulb.position.set(x, 6.7, z);
    const light = new THREE.PointLight(color, 60, 22, 1.4);
    light.position.set(x, 6.4, z);
    root.add(cord, shadeMesh, bulb, light);
    lamps.push({ light, bulb, flicker, base: 60, color: new THREE.Color(color) });
  }
  updaters.push((t) => {
    for (const l of lamps) {
      if (!l.flicker) continue;
      // Titila como un tubo viejo: casi siempre prendido, a veces se corta.
      const phase = Math.sin(t * 2.3 + l.base) + Math.sin(t * 7.1) * 0.5;
      const off = phase > 1.25 && Math.random() < 0.6;
      l.light.intensity = off ? 4 : l.base * (0.9 + Math.random() * 0.1);
      l.bulb.material.color.copy(l.color).multiplyScalar(off ? 0.15 : 1);
    }
  });

  // Baliza roja giratoria arriba de la prensa
  const beacon = new THREE.Group();
  beacon.position.set(0, postH + 0.8, -(s / 2 + 1.1));
  beacon.add(cyl(0.35, 0.4, 0.5, new THREE.MeshBasicMaterial({ color: 0xff2a1a }), 8));
  const spot = new THREE.SpotLight(0xff2a1a, 120, 30, 0.45, 0.6, 1.3);
  const spotTarget = new THREE.Object3D();
  beacon.add(spot, spotTarget);
  spot.target = spotTarget;
  root.add(beacon);
  updaters.push((t) => {
    const a = t * 2.4;
    spotTarget.position.set(Math.cos(a) * 10, -8, Math.sin(a) * 10);
  });

  // ---------- Polvo flotando ----------
  const DUST = 350;
  const dustGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(DUST * 3);
  const speed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    pos[i * 3] = (r() - 0.5) * ROOM.w;
    pos[i * 3 + 1] = r() * ROOM.h;
    pos[i * 3 + 2] = (r() - 0.5) * ROOM.d;
    speed[i] = 0.05 + r() * 0.15;
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ map: tex.dust(), size: 0.12, transparent: true, opacity: 0.5, depthWrite: false, alphaTest: 0.3 })
  );
  root.add(dust);
  updaters.push((t, dt) => {
    for (let i = 0; i < DUST; i++) {
      pos[i * 3 + 1] -= speed[i] * dt;
      pos[i * 3] += Math.sin(t * 0.3 + i) * 0.003;
      if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] = ROOM.h;
    }
    dustGeo.attributes.position.needsUpdate = true;
  });

  // ---------- Niebla y fondo ----------
  scene.background = new THREE.Color(0x0b0a08);
  scene.fog = new THREE.Fog(0x0b0a08, 16, 58);

  return {
    root,
    pressHead: head, // el minijuego de la prensa lo esconde y usa sus propias prensas
    pressFrame: press, // columnas y vigas de la prensa (algún minijuego las esconde para que no tapen)
    update(t, dt) {
      for (const u of updaters) u(t, dt);
    },
  };
}

function mulberry(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
