// Arranca la escena 3D: la fábrica con el filtro retro y una cámara que recorre el lugar.
import * as THREE from "three";
import { RetroRenderer } from "./scene/retro.js";
import { buildFactory } from "./scene/factory.js";
import * as world from "./game/world.js";
import * as match from "./game/match.js";

const canvas = document.getElementById("game");
const retro = new RetroRenderer(canvas, { pixelScale: 3, levels: 22 });

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 80);
const factory = buildFactory(scene);
world.init(scene);
match.init(scene, factory);

function resize() {
  const [w, h] = retro.resize(window.innerWidth, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// Cámara del menú: da vueltas lentas alrededor de la arena, con un leve balanceo.
const lookAt = new THREE.Vector3(0, 4.6, -2);
function menuCamera(t) {
  const a = t * 0.06 + 0.6;
  const radius = 17 + Math.sin(t * 0.13) * 2;
  camera.position.set(Math.sin(a) * radius, 5.5 + Math.sin(t * 0.21) * 1.2, Math.cos(a) * radius);
  camera.lookAt(lookAt);
}

// Para probar desde la consola: __debug.freeCam = true y mover __debug.camera a mano.
window.__debug = { camera, scene, world, freeCam: false };

const clock = new THREE.Clock();
retro.renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;
  factory.update(t, dt);
  if (world.isActive()) world.update(dt, window.__debug.freeCam ? null : camera);
  else if (!window.__debug.freeCam) menuCamera(t);
  match.update(dt, t, window.__debug.freeCam ? null : camera);
  retro.render(scene, camera, t);
});
