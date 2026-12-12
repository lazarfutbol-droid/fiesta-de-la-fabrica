// Pantalla del minijuego "Control de Calidad": memorizar el molde y perforar la plancha igual.
import * as THREE from "three";
import { mat } from "../../scene/retro.js";
import { metalPlate, wood, sign } from "../../scene/textures.js";

const SIZE = 16;

export function createCalidad(ctx) {
  const { world, socket, ui } = ctx;

  // ---------- Panel de la plancha (HTML, así se ve y se toca bien) ----------
  const panel = document.createElement("section");
  panel.id = "qc-panel";
  panel.className = "panel";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="stripes"></div>
    <div class="qc-head"><span id="qc-phase">ATENCIÓN</span><span id="qc-timer"></span></div>
    <div id="qc-grid"></div>
    <div id="qc-info" class="hint"></div>
    <div class="qc-actions">
      <button id="qc-reset" class="small">Reiniciar plancha</button>
      <button id="qc-send" class="primary">Entregar</button>
    </div>`;
  document.body.append(panel);
  const $ = (id) => panel.querySelector("#" + id);
  const cells = [];
  for (let i = 0; i < SIZE; i++) {
    const b = document.createElement("button");
    b.className = "qc-cell";
    b.setAttribute("aria-label", `Cuadrado ${i + 1}`);
    b.addEventListener("click", () => punch(i));
    $("qc-grid").append(b);
    cells.push(b);
  }

  const s = {
    phase: "idle", // blank | mold | work | sent | result | out
    mold: [],
    holes: new Set(),
    deadline: 0,
    resetUntil: 0,
    timers: [],
  };
  const clearTimers = () => { s.timers.forEach(clearTimeout); s.timers = []; };

  function paint() {
    const moldSet = new Set(s.mold);
    cells.forEach((c, i) => {
      c.className = "qc-cell";
      if (s.phase === "mold" && moldSet.has(i)) c.classList.add("hole", "mold");
      else if (s.phase === "result") {
        const mine = s.holes.has(i), want = moldSet.has(i);
        if (mine && want) c.classList.add("hole", "ok");
        else if (mine && !want) c.classList.add("hole", "bad");
        else if (!mine && want) c.classList.add("missed");
      } else if ((s.phase === "work" || s.phase === "sent") && s.holes.has(i)) c.classList.add("hole");
      c.disabled = s.phase !== "work" || Date.now() < s.resetUntil;
    });
    $("qc-send").disabled = s.phase !== "work";
    $("qc-reset").disabled = s.phase !== "work";
    $("qc-info").textContent =
      s.phase === "work" ? `Agujeros: ${s.holes.size}/${s.mold.length}` : s.phase === "sent" ? "Entregado. Esperando a los demás…" : "";
  }

  function punch(i) {
    if (s.phase !== "work" || Date.now() < s.resetUntil || s.holes.has(i)) return;
    s.holes.add(i); // una vez perforado, no se puede tapar: para eso está "Reiniciar"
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
    s.resetUntil = Date.now() + 1200; // rearmar la plancha lleva su tiempo
    $("qc-phase").textContent = "REARMANDO…";
    paint();
    s.timers.push(setTimeout(() => { if (s.phase === "work") { $("qc-phase").textContent = "¡PERFORÁ!"; paint(); } }, 1250));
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
    ui.setStatus(`TURNO ${d.turn} · ${d.holes} AGUJEROS · ${d.seconds} s`);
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
      $("qc-phase").textContent = "¡PERFORÁ!";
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
