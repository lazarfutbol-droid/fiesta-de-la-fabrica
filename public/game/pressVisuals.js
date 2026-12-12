// Lo que se ve del minijuego de la prensa: baldosas que se marcan en rojo y prensas que bajan.
import * as THREE from "three";
import { mat } from "../scene/retro.js";
import { metalPlate, hazard } from "../scene/textures.js";
import { ARENA } from "../scene/factory.js";

export const GRID = 5;
export const TILE = ARENA.size / GRID; // 2 metros

const TOP = ARENA.height; // altura del piso de la arena
const UP_Y = 15; // donde esperan las prensas (arriba de la cámara, fuera de la vista)
const READY_Y = 10; // durante el aviso tiemblan arriba, fuera de la vista; el piso rojo avisa
const HEAD_H = 1.1;

/** Centro de la baldosa i (fila, columna) */
export function tileCenter(i) {
  const r = Math.floor(i / GRID), c = i % GRID;
  return { x: -ARENA.size / 2 + TILE * (c + 0.5), z: -ARENA.size / 2 + TILE * (r + 0.5) };
}

/** En qué baldosa está un punto (o -1 si está afuera) */
export function tileAt(x, z) {
  const c = Math.floor((x + ARENA.size / 2) / TILE);
  const r = Math.floor((z + ARENA.size / 2) / TILE);
  if (c < 0 || r < 0 || c >= GRID || r >= GRID) return -1;
  return r * GRID + c;
}

export function createPressVisuals(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const plate = mat({ map: metalPlate(1, "#3d3b36") });
  const stripe = mat({ map: hazard(2, 1) });
  const rod = mat({ color: 0x55534d, flatShading: true });

  const tiles = [];
  for (let i = 0; i < GRID * GRID; i++) {
    const { x, z } = tileCenter(i);

    // Marca roja en el piso
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(TILE - 0.12, TILE - 0.12),
      new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, depthWrite: false })
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(x, TOP + 0.02, z);
    group.add(mark);

    // Cabezal de la prensa con su vástago
    const press = new THREE.Group();
    const block = new THREE.Mesh(new THREE.BoxGeometry(TILE - 0.08, HEAD_H, TILE - 0.08), plate);
    block.position.y = HEAD_H / 2;
    press.add(block);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(TILE - 0.04, 0.14, TILE - 0.04), stripe);
    edge.position.y = 0.07;
    press.add(edge);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 12, 6), rod);
    shaft.position.y = HEAD_H + 6;
    press.add(shaft);
    press.position.set(x, UP_Y, z);
    group.add(press);

    tiles.push({ mark, press, state: "idle", t: 0, dur: 1, shake: 0 });
  }

  // Polvo cuando golpea
  const dust = [];
  const dustGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  const dustMat = new THREE.MeshBasicMaterial({ color: 0x8a7f6a, transparent: true, opacity: 0.8 });
  function puff(x, z) {
    for (let k = 0; k < 10; k++) {
      const m = new THREE.Mesh(dustGeo, dustMat);
      const a = Math.random() * Math.PI * 2;
      m.position.set(x + Math.cos(a) * 0.9, TOP + 0.1, z + Math.sin(a) * 0.9);
      m.userData.v = new THREE.Vector3(Math.cos(a) * 3, 1 + Math.random() * 2, Math.sin(a) * 3);
      m.userData.life = 0.5 + Math.random() * 0.3;
      group.add(m);
      dust.push(m);
    }
  }

  let shake = 0;

  return {
    show(on) {
      group.visible = on;
      if (!on) this.reset();
    },
    reset() {
      for (const t of tiles) {
        t.state = "idle";
        t.mark.material.opacity = 0;
        t.press.position.y = UP_Y;
      }
    },
    /** Marca las baldosas en rojo y baja las prensas a amenazar. */
    warn(list, ms) {
      for (const i of list) Object.assign(tiles[i], { state: "warn", t: 0, dur: ms / 1000 });
    },
    /** ¡PUM! */
    slam(list) {
      for (const i of list) {
        Object.assign(tiles[i], { state: "slam", t: 0 });
        const { x, z } = tileCenter(i);
        puff(x, z);
      }
      shake = 0.35;
    },
    /** Sacudida de cámara pendiente (la usa la cámara). */
    takeShake(dt) {
      shake = Math.max(0, shake - dt);
      return shake;
    },
    update(dt, time) {
      for (const t of tiles) {
        t.t += dt;
        if (t.state === "warn") {
          const k = Math.min(1, t.t / t.dur);
          // Titila cada vez más rápido
          const blink = Math.sin(time * (8 + k * 30)) > 0 ? 1 : 0.35;
          t.mark.material.opacity = 0.25 + 0.45 * blink * (0.5 + k * 0.5);
          // Baja a la posición de amenaza y tiembla al final
          const y = THREE.MathUtils.lerp(UP_Y, READY_Y, Math.min(1, t.t / 0.5));
          t.press.position.y = y + (k > 0.6 ? (Math.random() - 0.5) * 0.08 : 0);
        } else if (t.state === "slam") {
          t.mark.material.opacity = Math.max(0, 0.7 - t.t * 1.5);
          if (t.t < 0.1) t.press.position.y = THREE.MathUtils.lerp(READY_Y, TOP, t.t / 0.1);
          else if (t.t < 0.7) t.press.position.y = TOP;
          else if (t.t < 1.3) t.press.position.y = THREE.MathUtils.lerp(TOP, UP_Y, (t.t - 0.7) / 0.6);
          else t.state = "idle";
        } else {
          t.mark.material.opacity = 0;
          t.press.position.y = UP_Y;
        }
      }
      for (let k = dust.length - 1; k >= 0; k--) {
        const m = dust[k];
        m.userData.life -= dt;
        m.userData.v.y -= 6 * dt;
        m.position.addScaledVector(m.userData.v, dt);
        if (m.userData.life <= 0) {
          group.remove(m);
          dust.splice(k, 1);
        }
      }
    },
  };
}
