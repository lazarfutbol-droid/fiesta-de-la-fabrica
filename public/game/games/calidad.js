// Pantalla del minijuego "Control de Calidad": memorizar la pieza y tallar el bloque 3D igual.
import * as THREE from "three";
import { mat } from "../../scene/retro.js";
import { metalPlate, wood, sign } from "../../scene/textures.js";

const N = 3;
const SIZE = N * N * N; // cubito i = x + 3*y + 9*z

export function createCalidad(ctx) {
  const { world, socket, ui } = ctx;

  // ---------- Panel con el bloque ----------
  const panel = document.createElement("section");
  panel.id = "qc-panel";
  panel.className = "panel";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="stripes"></div>
    <div class="qc-head"><span id="qc-phase">ATENCIÓN</span><span id="qc-timer"></span></div>
    <canvas id="qc-canvas" width="150" height="150"></canvas>
    <div id="qc-info" class="hint"></div>
    <div class="qc-actions">
      <button id="qc-reset" class="small">Reiniciar bloque</button>
      <button id="qc-send" class="primary">Entregar</button>
    </div>`;
  document.body.append(panel);
  const $ = (id) => panel.querySelector("#" + id);

  // Mini escena 3D solo para el bloque (dibujada chiquita y agrandada: se ve pixelada como el resto)
  const canvas = $("qc-canvas");
  const r3 = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
  r3.setPixelRatio(1);
  r3.setSize(150, 150, false);
  const scene3 = new THREE.Scene();
  const cam3 = new THREE.OrthographicCamera(-2.7, 2.7, 2.7, -2.7, 0.1, 50);
  cam3.position.set(6, 5.2, 6);
  cam3.lookAt(1, 1, 1);
  scene3.add(new THREE.HemisphereLight(0xfff2dc, 0x3a3226, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 8, 5);
  scene3.add(sun);
  const voxGeo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
  const edgeGeo = new THREE.EdgesGeometry(voxGeo);
  const metal = new THREE.MeshLambertMaterial({ map: metalPlate(1, "#8a867c") });
  const missedMat = new THREE.MeshLambertMaterial({ color: 0xc94a3f });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x2a2824 });
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.35, depthWrite: false });
  const voxels = [];
  for (let i = 0; i < SIZE; i++) {
    const x = i % N, y = Math.floor(i / N) % N, z = Math.floor(i / (N * N));
    const m = new THREE.Mesh(voxGeo, metal);
    m.position.set(x, y, z);
    m.userData.i = i;
    m.add(new THREE.LineSegments(edgeGeo, edgeMat));
    const ghost = new THREE.Mesh(voxGeo, ghostMat); // marca de "lo sacaste de más"
    ghost.position.copy(m.position);
    ghost.visible = false;
    scene3.add(m, ghost);
    voxels.push({ mesh: m, ghost });
  }
  const raycaster = new THREE.Raycaster();
  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, cam3);
    const hit = raycaster.intersectObjects(voxels.map((v) => v.mesh).filter((m) => m.visible), false)[0];
    if (hit) punch(hit.object.userData.i);
  });

  const s = {
    phase: "idle", // blank | mold | work | sent | result | out
    mold: [],
    holes: new Set(),
    deadline: 0,
    resetUntil: 0,
    timers: [],
  };
  const clearTimers = () => { s.timers.forEach(clearTimeout); s.timers = []; };

  // Dibuja el bloque según la fase: entero, molde, lo tuyo o la corrección
  function paint() {
    const moldSet = new Set(s.mold);
    voxels.forEach(({ mesh, ghost }, i) => {
      let removed = false;
      mesh.material = metal;
      ghost.visible = false;
      if (s.phase === "mold") removed = moldSet.has(i);
      else if (s.phase === "work" || s.phase === "sent") removed = s.holes.has(i);
      else if (s.phase === "result") {
        const mine = s.holes.has(i), want = moldSet.has(i);
        removed = mine;
        if (!mine && want) mesh.material = missedMat; // te faltó sacarlo
        if (mine && !want) ghost.visible = true; // lo sacaste de más
      }
      mesh.visible = !removed;
    });
    r3.render(scene3, cam3);
    canvas.classList.toggle("locked", s.phase !== "work" || Date.now() < s.resetUntil);
    $("qc-send").disabled = s.phase !== "work";
    $("qc-reset").disabled = s.phase !== "work";
    $("qc-info").textContent =
      s.phase === "work" ? `Sacados: ${s.holes.size}/${s.mold.length}` : s.phase === "sent" ? "Entregado. Esperando a los demás…" : "";
  }

  function punch(i) {
    if (s.phase !== "work" || Date.now() < s.resetUntil || s.holes.has(i)) return;
    s.holes.add(i); // lo que sacás no vuelve: para eso está "Reiniciar"
    world.hammer();
    paint();
  }

  function submit() {
    if (s.phase !== "work") return;
    s.phase = "sent";
    socket.emit("g:submit", { holes: [...s.holes] });
    $("qc-phase").textContent = "ENTREGADO";
    $("qc-timer").textContent = "";
    paint();
  }

  $("qc-send").addEventListener("click", submit);
  $("qc-reset").addEventListener("click", () => {
    if (s.phase !== "work") return;
    s.holes.clear();
    s.resetUntil = Date.now() + 1200; // rearmar el bloque lleva su tiempo
    $("qc-phase").textContent = "REARMANDO…";
    paint();
    s.timers.push(setTimeout(() => { if (s.phase === "work") { $("qc-phase").textContent = "¡TALLÁ!"; paint(); } }, 1250));
  });

  // ---------- Bancos de trabajo en 3D ----------
  const root = new THREE.Group();
  root.visible = false;
  ctx.scene.add(root);
  const benchMat = mat({ map: wood(1) });
  const plateMat = mat({ map: metalPlate(1, "#6a6760") });
  const legMat = mat({ color: 0x2c2b28, flatShading: true });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.3), mat({ map: sign(["CONTROL DE CALIDAD"], { w: 96, h: 20, accent: "#2f6a3a" }) }));
  signMesh.position.set(0, 4.3, -1.5);
  root.add(signMesh);
  function buildBenches(spawns) {
    for (const c of [...root.children]) if (c !== signMesh) root.remove(c);
    for (const sp of Object.values(spawns)) {
      const bench = new THREE.Group();
      bench.position.set(sp.x, 0.4, sp.z - 1.1);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 0.8), benchMat);
      top.position.y = 0.95;
      bench.add(top);
      for (const [x, z] of [[-0.75, -0.3], [0.75, -0.3], [-0.75, 0.3], [0.75, 0.3]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.1), legMat);
        leg.position.set(x, 0.47, z);
        bench.add(leg);
      }
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.6), plateMat);
      plate.position.y = 1.04;
      bench.add(plate);
      root.add(bench);
    }
  }

  // ---------- Eventos del servidor ----------
  socket.on("qc:turn", (d) => {
    if (!ctx.isCurrent() || world.amIDead()) return;
    clearTimers();
    s.mold = d.mold;
    s.holes = new Set();
    s.resetUntil = 0;
    panel.hidden = false;
    ui.setStatus(`TURNO ${d.turn} · SACAR ${d.holes} · ${d.seconds} s`);
    if (d.line) ui.machineSays(d.line);

    s.phase = "blank";
    $("qc-phase").textContent = "ATENCIÓN…";
    $("qc-timer").textContent = "";
    paint();
    s.timers.push(setTimeout(() => {
      s.phase = "mold";
      $("qc-phase").textContent = "¡MEMORIZÁ!";
      paint();
      const end = Date.now() + d.memorize;
      const tick = () => {
        if (s.phase !== "mold") return;
        $("qc-timer").textContent = Math.max(0, (end - Date.now()) / 1000).toFixed(1);
        s.timers.push(setTimeout(tick, 100));
      };
      tick();
    }, d.blank));
    s.timers.push(setTimeout(() => {
      s.phase = "work";
      s.deadline = Date.now() + d.seconds * 1000;
      $("qc-phase").textContent = "¡TALLÁ!";
      paint();
    }, d.blank + d.memorize));
  });

  socket.on("qc:result", ({ mold, passed }) => {
    if (!ctx.isCurrent()) return;
    if (s.phase === "out") return;
    clearTimers();
    s.mold = mold;
    s.phase = "result";
    const ok = passed.includes(socket.id);
    $("qc-phase").textContent = ok ? "✔ APROBADO" : "✘ RECHAZADO";
    $("qc-timer").textContent = "";
    paint();
    if (ok) ui.bigMessage("APROBADO", 1200, "go");
    else {
      ui.bigMessage("¡PIEZA RECHAZADA!", 2200, "dead");
      s.timers.push(setTimeout(() => { s.phase = "out"; panel.hidden = true; }, 2200));
    }
  });

  return {
    id: "calidad",
    area: undefined,
    lockMovement: true, // cada uno queda en su banco
    deathText: (name) => `${name} fue reciclado`,
    begin({ round, spawns }) {
      clearTimers();
      s.phase = "idle";
      s.holes = new Set();
      buildBenches(spawns || {});
      root.visible = true;
      ctx.factory.pressHead.visible = false;
      panel.hidden = true;
      ui.setStatus("PREPARANDO PLANCHAS");
      ui.machineSays(round > 1 ? `Ronda ${round}. Moldes nuevos.` : "Control de calidad. Sin errores, por favor.");
    },
    end() {
      clearTimers();
      s.phase = "idle";
      panel.hidden = true;
      root.visible = false;
      ctx.factory.pressHead.visible = true;
    },
    update() {
      if (s.phase === "work") {
        const left = (s.deadline - Date.now()) / 1000;
        $("qc-timer").textContent = Math.max(0, left).toFixed(1);
        $("qc-timer").classList.toggle("urgent", left < 3);
        if (left <= 0) submit(); // se acabó el tiempo: se entrega como está
      } else $("qc-timer").classList.remove("urgent");
    },
  };
}
