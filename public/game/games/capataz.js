// Pantalla del minijuego "Hora de Salida": El Capataz dispara clavos desde su cabina;
// los obreros cruzan el patio de cobertura en cobertura hasta la puerta.
import * as THREE from "three";
import { mat } from "../../scene/retro.js";
import { wood, metalPlate, barrel, hazard } from "../../scene/textures.js";

const WIDE_FOV = 62;
const ZOOM_FOV = 16;
const HEAD_HEIGHT = 1.6; // por encima de esto, el clavo es en la cabeza

export function createCapataz(ctx) {
  const { world, socket, ui } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  ctx.scene.add(root);

  // ---------- Materiales ----------
  const crateM = mat({ map: wood(1) });
  const wallM = mat({ map: metalPlate(2, "#5a5750") });
  const barrelM = mat({ map: barrel("#7d2a22") });
  const darkM = mat({ color: 0x24221f, flatShading: true });
  const stripeM = mat({ map: hazard(6, 1) });

  // ---------- Patio ----------
  const coverMeshes = [];
  function buildYard(covers, goalZ, booth) {
    for (const c of [...root.children]) root.remove(c);
    coverMeshes.length = 0;
    covers.forEach(([x, z, hw, hd, h], k) => {
      let m;
      if (h < 2) {
        // Barril bajo
        m = new THREE.Mesh(new THREE.CylinderGeometry(hw, hw, h, 8), barrelM);
        m.position.set(x, h / 2, z);
      } else if (k % 2) {
        // Pared de chapa
        m = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, h, hd * 2), wallM);
        m.position.set(x, h / 2, z);
      } else {
        // Cajones apilados
        m = new THREE.Group();
        const n = Math.max(1, Math.round((hw * 2) / 1.2));
        for (let i = 0; i < n; i++) {
          for (const y of [0.62, 1.86]) {
            const c = new THREE.Mesh(new THREE.BoxGeometry((hw * 2) / n - 0.04, 1.24, hd * 2), crateM);
            c.position.set(-hw + (hw * 2 * (i + 0.5)) / n, y, 0);
            m.add(c);
          }
        }
        m.position.set(x, 0, z);
      }
      root.add(m);
      coverMeshes.push(m);
    });
    // Línea de salida y portón
    const line = new THREE.Mesh(new THREE.PlaneGeometry(17, 0.4), new THREE.MeshBasicMaterial({ color: 0x4fd06a }));
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.03, goalZ);
    root.add(line);
    // Cabina del Capataz sobre la puerta
    const cab = new THREE.Group();
    cab.position.set(booth.x, 0, booth.z - 0.4);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 3.2), darkM);
    floor.position.y = 4.8;
    cab.add(floor);
    const back = new THREE.Mesh(new THREE.BoxGeometry(5, 3.2, 0.3), wallM);
    back.position.set(0, 6.4, -1.45);
    cab.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.3, 3.6), darkM);
    roof.position.y = 8.1;
    cab.add(roof);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.2, 3.2), wallM);
      wall.position.set(side * 2.35, 6.4, 0);
      cab.add(wall);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.8, 0.4), stripeM);
      leg.position.set(side * 2.2, 2.4, 1.2);
      cab.add(leg);
    }
    const sill = new THREE.Mesh(new THREE.BoxGeometry(5, 1, 0.3), wallM); // baranda de la ventana
    sill.position.set(0, 5.5, 1.45);
    cab.add(sill);
    const lamp = new THREE.PointLight(0xffc77a, 20, 8, 1.5);
    lamp.position.set(0, 7.5, 0);
    cab.add(lamp);
    root.add(cab);
    root.add(tracer, spark);
  }

  // Trazo del clavo
  const tracer = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true })
  );
  tracer.visible = false;
  const spark = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), new THREE.MeshBasicMaterial({ color: 0xffb35a }));
  spark.visible = false;
  let tracerT = 0;

  // ---------- Mira del Capataz (HTML) ----------
  const hud = document.createElement("div");
  hud.id = "hunt-hud";
  hud.hidden = true;
  hud.innerHTML = `<div id="hunt-scope"><div class="cross"></div></div><div id="hunt-reload"><span></span></div><div id="hunt-help">Mouse: apuntar · Clic derecho: zoom · Clic izquierdo: disparar</div>`;
  document.body.append(hud);
  const scopeEl = hud.querySelector("#hunt-scope");
  const reloadBar = hud.querySelector("#hunt-reload span");

  // ---------- Estado ----------
  const s = {
    role: "runner",
    hunter: null,
    booth: { x: 0, y: 6.6, z: -17.4 },
    goalZ: -14,
    covers: [],
    reload: 1300,
    reloadUntil: 0,
    zoom: false,
    mouse: new THREE.Vector2(0, 0),
    go: false,
    goAt: 0,
    time: 75000,
    finished: false,
    wounded: false,
    camera: null,
  };
  const wideCam = new THREE.PerspectiveCamera(WIDE_FOV, 1, 0.1, 80);
  const raycaster = new THREE.Raycaster();
  const isHunter = () => s.role === "hunter";

  function aimRay(camera) {
    if (s.zoom) raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    else raycaster.setFromCamera(s.mouse, wideCam);
    return raycaster.ray;
  }

  // ---------- Controles del Capataz ----------
  const canvas = document.getElementById("game");
  window.addEventListener("mousemove", (e) => {
    s.mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  });
  canvas.addEventListener("contextmenu", (e) => {
    if (ctx.isCurrent() && isHunter()) e.preventDefault();
  });
  canvas.addEventListener("mousedown", (e) => {
    if (!ctx.isCurrent() || !isHunter() || !s.go) return;
    if (e.button === 2) {
      s.zoom = true;
      return;
    }
    if (e.button !== 0 || Date.now() < s.reloadUntil || !s.camera) return;
    // Disparo: ¿a quién le pega primero, a un obrero o a una cobertura?
    aimRay(s.camera);
    const targets = world.getOthers().filter((o) => !o.dead && o.id !== s.hunter);
    const hits = raycaster.intersectObjects([...targets.map((t) => t.group), ...coverMeshes], true);
    const hit = hits.find((h) => h.object.visible !== false && !(h.object.material && h.object.material.transparent));
    let target = null, head = false;
    const point = hit ? hit.point : raycaster.ray.at(60, new THREE.Vector3());
    if (hit) {
      const owner = targets.find((t) => {
        let o = hit.object;
        while (o) { if (o === t.group) return true; o = o.parent; }
        return false;
      });
      if (owner) {
        target = owner.id;
        head = hit.point.y - owner.group.position.y > HEAD_HEIGHT;
      }
    }
    s.reloadUntil = Date.now() + s.reload;
    world.hammer();
    socket.emit("g:act", { target, head, x: +point.x.toFixed(2), y: +point.y.toFixed(2), z: +point.z.toFixed(2) });
  });
  window.addEventListener("mouseup", (e) => {
    if (e.button === 2) s.zoom = false;
  });
  window.addEventListener("keydown", (e) => {
    if (ctx.isCurrent() && isHunter() && e.key === "Shift") s.zoom = true;
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === "Shift") s.zoom = false;
  });

  // ---------- Eventos del servidor ----------
  socket.on("hunt:setup", (d) => {
    if (!ctx.isCurrent()) return;
    s.hunter = d.hunter;
    s.booth = d.booth;
    s.goalZ = d.goalZ;
    s.covers = d.covers;
    s.reload = d.reload;
    s.time = d.time;
    buildYard(d.covers, d.goalZ, d.booth);
    setRole(d.hunter === socket.id ? "hunter" : "runner");
    if (isHunter()) ui.machineSays("Usted es el Capataz. Que nadie fiche la salida.");
    else ui.machineSays(d.hunter ? `${ctx.nameOf(d.hunter)} es el Capataz. Corran.` : "Yo vigilo la puerta hoy. Corran.");
  });
  socket.on("hunt:go", () => {
    if (!ctx.isCurrent()) return;
    s.go = true;
    s.goAt = Date.now();
  });
  socket.on("hunt:fire", ({ x, y, z }) => {
    if (!ctx.isCurrent()) return;
    const from = new THREE.Vector3(s.booth.x, s.booth.y - 0.3, s.booth.z + 1.2);
    tracer.geometry.setFromPoints([from, new THREE.Vector3(x, y, z)]);
    tracer.visible = true;
    tracer.material.opacity = 1;
    spark.position.set(x, y, z);
    spark.visible = true;
    tracerT = 0.18;
  });
  socket.on("hunt:hit", ({ target, head, dead }) => {
    if (!ctx.isCurrent()) return;
    if (target === socket.id) {
      if (!dead) {
        s.wounded = true;
        world.setSpeedFactor(0.7);
        ui.bigMessage("¡TE CLAVARON!", 1200, "dead");
      } else ui.bigMessage(head ? "¡CLAVO EN LA CABEZA!" : "¡CLAVADO!", 2200, "dead");
    } else {
      if (!dead) ui.feed(`${ctx.nameOf(target)} está herido`);
      if (isHunter()) ui.bigMessage(dead ? (head ? "¡A LA CABEZA!" : "¡ABATIDO!") : "¡HERIDO!", 700, dead ? "go" : "");
    }
  });
  socket.on("hunt:closed", () => {
    if (!ctx.isCurrent()) return;
    ui.bigMessage("¡PUERTA CERRADA!", 1800, "dead");
  });

  function setRole(role) {
    s.role = role;
    const runnerArea = {
      minX: -8.5, maxX: 8.5, minZ: -15.5, maxZ: 17.5, cam: "follow",
      rects: s.covers.map(([x, z, hw, hd]) => [x, z, hw, hd]),
    };
    if (role === "hunter") {
      world.setMode("game", { cam: "custom", minX: -60, maxX: 60, minZ: -60, maxZ: 60 });
      world.setScripted(true);
      world.placeMe(s.booth.x, 5.0, s.booth.z, 0, 0);
      hud.hidden = false;
      document.body.classList.add("hunter");
    } else {
      world.setMode("game", runnerArea);
      hud.hidden = true;
      document.body.classList.remove("hunter");
    }
    world.setFrozen(!s.go); // durante la cuenta regresiva nadie se mueve
  }

  return {
    id: "capataz",
    area: { minX: -8.5, maxX: 8.5, minZ: -15.5, maxZ: 17.5, cam: "follow" },
    deathText: (name) => `${name} quedó clavado`,
    goalText: (name) => `${name} fichó la salida`,
    begin() {
      Object.assign(s, { go: false, finished: false, wounded: false, zoom: false, reloadUntil: 0, role: "runner" });
      ctx.factory.pressHead.visible = false;
      root.visible = true;
      ui.setStatus("PREPARANDO EL PATIO");
    },
    end() {
      root.visible = false;
      hud.hidden = true;
      document.body.classList.remove("hunter");
      ctx.factory.pressHead.visible = true;
      s.go = false;
      s.zoom = false;
      if (s.camera) {
        s.camera.fov = 58;
        s.camera.updateProjectionMatrix();
      }
    },
    update(dt, time, camera) {
      if (!root.visible) return;
      s.camera = camera;
      if (tracerT > 0) {
        tracerT -= dt;
        tracer.material.opacity = Math.max(0, tracerT / 0.18);
        if (tracerT <= 0) { tracer.visible = false; spark.visible = false; }
      }
      const left = s.go ? Math.max(0, s.time - (Date.now() - s.goAt)) / 1000 : s.time / 1000;

      if (isHunter() && camera) {
        // Cámara del Capataz: vista amplia del patio, o zoom hacia donde apunta el mouse
        wideCam.aspect = camera.aspect;
        wideCam.position.set(s.booth.x, s.booth.y + 0.3, s.booth.z + 1.9); // asomado por la ventana
        wideCam.lookAt(0, 0.5, 4);
        wideCam.updateMatrixWorld();
        wideCam.updateProjectionMatrix();
        camera.position.copy(wideCam.position);
        if (s.zoom) {
          if (!s.zoomDir) {
            raycaster.setFromCamera(s.mouse, wideCam);
            s.zoomDir = raycaster.ray.direction.clone();
          } else {
            // Con zoom, el mouse mueve la mira despacio
            raycaster.setFromCamera(s.mouse, wideCam);
            s.zoomDir.lerp(raycaster.ray.direction, Math.min(1, dt * 3)).normalize();
          }
          camera.lookAt(camera.position.clone().add(s.zoomDir));
          camera.fov = ZOOM_FOV;
        } else {
          s.zoomDir = null;
          camera.quaternion.copy(wideCam.quaternion);
          camera.fov = WIDE_FOV;
        }
        camera.updateProjectionMatrix();
        scopeEl.classList.toggle("on", s.zoom);
        const r = Math.max(0, s.reloadUntil - Date.now());
        reloadBar.style.width = `${100 - (r / s.reload) * 100}%`;
        reloadBar.parentElement.classList.toggle("ready", r === 0);
        ui.setStatus(`CAPATAZ · ${r ? "RECARGANDO…" : "LISTO"} · ${left.toFixed(0)} s`);
      } else if (!isHunter()) {
        const p = world.myPosition();
        if (p && s.go && !world.amIDead() && !s.finished && p.z < s.goalZ) {
          s.finished = true;
          socket.emit("p:goal");
          ui.bigMessage("¡FICHASTE LA SALIDA!", 1800, "go");
        }
        ui.setStatus(s.finished ? "A SALVO" : `${s.wounded ? "HERIDO · " : ""}CORRÉ A LA SALIDA · ${left.toFixed(0)} s`);
      }
    },
  };
}
