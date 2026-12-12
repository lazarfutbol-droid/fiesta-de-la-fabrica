// Pantalla del minijuego "Inventario": baldosas con símbolos sobre un pozo.
// Pararse sobre el símbolo que muestra La Máquina; las demás baldosas se caen.
import * as THREE from "three";
import { mat } from "../../scene/retro.js";
import { metalPlate, hazard } from "../../scene/textures.js";

const N = 7;
const SIZE = 1.6; // lado de cada baldosa
const BASE = 5; // altura de la plataforma
const HALF = (N * SIZE) / 2;

// Símbolos: nombre, color de fondo y dibujo en 16x16
const SYMBOLS = [
  { name: "TUERCA", bg: "#4a5a6e", draw: (g) => { g.fillStyle = "#d8dde4"; g.fillRect(4, 3, 8, 10); g.fillRect(2, 5, 12, 6); g.fillStyle = "#4a5a6e"; g.fillRect(6, 6, 4, 4); } },
  { name: "ENGRANAJE", bg: "#8a4a1e", draw: (g) => { g.fillStyle = "#f0b060"; g.fillRect(4, 4, 8, 8); for (const [x, y] of [[7, 1], [7, 12], [1, 7], [12, 7], [3, 3], [11, 3], [3, 11], [11, 11]]) g.fillRect(x, y, 3, 3); g.fillStyle = "#8a4a1e"; g.fillRect(7, 7, 2, 2); } },
  { name: "RAYO", bg: "#6e5a12", draw: (g) => { g.fillStyle = "#ffe24a"; [[9, 1, 3, 2], [7, 3, 3, 2], [5, 5, 3, 2], [4, 7, 8, 2], [8, 9, 3, 2], [6, 11, 3, 2], [4, 13, 3, 2]].forEach((r) => g.fillRect(...r)); } },
  { name: "LLAVE", bg: "#3a5a3a", draw: (g) => { g.fillStyle = "#cfe8c8"; g.fillRect(7, 5, 2, 10); g.fillRect(4, 1, 8, 5); g.fillStyle = "#3a5a3a"; g.fillRect(6, 1, 4, 3); } },
  { name: "CASCO", bg: "#7a2a26", draw: (g) => { g.fillStyle = "#ffd04a"; g.fillRect(4, 5, 8, 6); g.fillRect(3, 7, 10, 4); g.fillRect(1, 11, 14, 2); g.fillStyle = "#c89a20"; g.fillRect(7, 4, 2, 7); } },
  { name: "GOTA", bg: "#1e5a6a", draw: (g) => { g.fillStyle = "#8ae8ff"; g.fillRect(7, 2, 2, 2); g.fillRect(6, 4, 4, 2); g.fillRect(5, 6, 6, 3); g.fillRect(4, 9, 8, 3); g.fillRect(5, 12, 6, 2); } },
];

function symbolTexture(k) {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const g = c.getContext("2d");
  g.fillStyle = SYMBOLS[k].bg;
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(0, 15, 16, 1);
  g.fillRect(15, 0, 1, 16);
  SYMBOLS[k].draw(g);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const tileCenter = (i) => ({ x: -HALF + SIZE * ((i % N) + 0.5), z: -HALF + SIZE * (Math.floor(i / N) + 0.5) });
function tileAt(x, z) {
  const c = Math.floor((x + HALF) / SIZE), r = Math.floor((z + HALF) / SIZE);
  if (c < 0 || r < 0 || c >= N || r >= N) return -1;
  return r * N + c;
}

export function createPiso(ctx) {
  const { world, socket, ui } = ctx;
  const root = new THREE.Group();
  root.visible = false;
  ctx.scene.add(root);

  // ---------- Pozo (oscuridad debajo de la plataforma) ----------
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: 0x030202 }));
  pit.rotation.x = -Math.PI / 2;
  pit.position.y = 0.46;
  root.add(pit);
  // Vigas que sostienen la plataforma
  const girderM = mat({ map: hazard(8, 1) });
  for (const side of [-1, 1]) {
    for (const along of ["x", "z"]) {
      const g = new THREE.Mesh(new THREE.BoxGeometry(along === "x" ? N * SIZE + 1 : 0.4, 0.4, along === "x" ? 0.4 : N * SIZE + 1), girderM);
      if (along === "x") g.position.set(0, BASE - 0.55, side * (HALF + 0.5));
      else g.position.set(side * (HALF + 0.5), BASE - 0.55, 0);
      root.add(g);
    }
  }

  // ---------- Baldosas ----------
  const symMats = SYMBOLS.map((_, k) => mat({ map: symbolTexture(k) }));
  const sideMat = mat({ map: metalPlate(1, "#3d3b36") });
  const tiles = [];
  for (let i = 0; i < N * N; i++) {
    const { x, z } = tileCenter(i);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(SIZE - 0.08, 0.35, SIZE - 0.08), [sideMat, sideMat, symMats[0], sideMat, sideMat, sideMat]);
    mesh.position.set(x, BASE - 0.175, z);
    root.add(mesh);
    tiles.push({ mesh, present: true, down: false, vy: 0, symbol: 0 });
  }

  // ---------- Pantalla del norte ----------
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 48;
  screenCanvas.height = 24;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.magFilter = screenTex.minFilter = THREE.NearestFilter;
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Group();
  board.position.set(0, BASE + 3.4, -HALF - 1.6);
  board.add(new THREE.Mesh(new THREE.BoxGeometry(5.6, 3, 0.3), mat({ color: 0x1a1917 })));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.6), new THREE.MeshBasicMaterial({ map: screenTex, fog: false }));
  screen.position.z = 0.16;
  board.add(screen);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.5, 0.25), mat({ color: 0x24221f }));
    leg.position.set(side * 2.5, -3, 0);
    board.add(leg);
  }
  root.add(board);
  const icons = SYMBOLS.map((sym) => {
    const icon = document.createElement("canvas");
    icon.width = icon.height = 16;
    const ig = icon.getContext("2d");
    ig.fillStyle = sym.bg;
    ig.fillRect(0, 0, 16, 16);
    sym.draw(ig);
    return icon;
  });
  let shownKey = "";
  function drawScreen(k, blink) {
    const key = `${k}|${blink}`;
    if (key === shownKey) return; // solo se redibuja si cambia
    shownKey = key;
    const g = screenCanvas.getContext("2d");
    g.fillStyle = "#050806";
    g.fillRect(0, 0, 48, 24);
    if (k >= 0 && blink) {
      g.imageSmoothingEnabled = false;
      g.drawImage(icons[k], 14, 2, 20, 20);
    }
    g.fillStyle = "rgba(0,0,0,0.35)";
    for (let y = 0; y < 24; y += 2) g.fillRect(0, y, 48, 1);
    screenTex.needsUpdate = true;
  }

  // ---------- Estado ----------
  const s = { target: -1, deadline: 0, warn: 0, dropping: false, fell: false };

  // Piso para la física: altura de la baldosa si está, o hueco (null)
  function groundAt(x, z) {
    const i = tileAt(x, z);
    if (i < 0) return null;
    const t = tiles[i];
    return t.present && !t.down ? BASE : null;
  }

  function setSymbols(symbols) {
    symbols.forEach((k, i) => {
      const t = tiles[i];
      t.present = k >= 0;
      t.symbol = Math.max(0, k);
      t.mesh.material[2] = symMats[t.symbol];
      t.mesh.visible = t.present;
    });
  }

  socket.on("floor:setup", ({ present }) => {
    if (!ctx.isCurrent()) return;
    const set = new Set(present);
    tiles.forEach((t, i) => {
      t.present = set.has(i);
      t.down = false;
      t.mesh.visible = t.present;
      t.mesh.position.y = BASE - 0.175;
    });
  });

  socket.on("floor:turn", ({ turn, symbols, target, warn, safe, line }) => {
    if (!ctx.isCurrent()) return;
    setSymbols(symbols);
    s.target = target;
    s.warn = warn;
    s.deadline = Date.now() + warn;
    ui.setStatus(`TURNO ${turn} · ${SYMBOLS[target].name} · ${safe} SEGURAS`);
    ui.bigMessage(SYMBOLS[target].name, 1100, "count");
    if (line) ui.machineSays(line);
    targetEl.hidden = false;
    targetIcon.style.background = SYMBOLS[target].bg;
    targetName.textContent = SYMBOLS[target].name;
    drawTargetIcon(target);
  });

  socket.on("floor:drop", ({ safe }) => {
    if (!ctx.isCurrent()) return;
    const keep = new Set(safe);
    tiles.forEach((t, i) => {
      if (t.present && !keep.has(i)) {
        t.down = true;
        t.vy = 0;
      }
    });
    s.deadline = 0;
    ui.bigMessage("¡BOCINA!", 700, "dead");
  });

  socket.on("floor:restore", ({ present }) => {
    if (!ctx.isCurrent()) return;
    const set = new Set(present);
    tiles.forEach((t, i) => {
      t.present = set.has(i);
      t.down = false;
      t.mesh.visible = t.present;
      t.mesh.position.y = BASE - 0.175;
    });
  });

  // Cartel del símbolo arriba (HTML)
  const targetEl = document.createElement("div");
  targetEl.id = "floor-target";
  targetEl.hidden = true;
  targetEl.innerHTML = `<canvas width="16" height="16"></canvas><div><b></b><div class="bar"><span></span></div></div>`;
  document.body.append(targetEl);
  const targetIcon = targetEl.querySelector("canvas");
  const targetName = targetEl.querySelector("b");
  const targetBar = targetEl.querySelector(".bar span");
  function drawTargetIcon(k) {
    targetIcon.getContext("2d").drawImage(icons[k], 0, 0);
  }

  return {
    id: "piso",
    area: { minX: -14, maxX: 14, minZ: -14, maxZ: 14, cam: "arena", baseY: BASE, groundAt },
    deathText: (name) => `${name} se fue al pozo`,
    begin({ round, spawns }) {
      Object.assign(s, { target: -1, deadline: 0, fell: false });
      tiles.forEach((t) => {
        t.present = true;
        t.down = false;
        t.mesh.visible = true;
        t.mesh.position.y = BASE - 0.175;
        t.mesh.material[2] = symMats[Math.floor(Math.random() * SYMBOLS.length)];
      });
      const mine = spawns?.[socket.id];
      if (mine) world.placeMe(mine.x, BASE, mine.z, Math.atan2(-mine.x, -mine.z), 0);
      ctx.factory.pressFrame.visible = false; // las vigas quedarían delante de la cámara
      root.visible = true;
      shownKey = "";
      drawScreen(-1, false);
      ui.setStatus("ESPERANDO EL INVENTARIO");
      ui.machineSays(round > 1 ? `Ronda ${round}. Inventario nuevo.` : "Inventario. Párense sobre lo que les digo.");
    },
    end() {
      root.visible = false;
      targetEl.hidden = true;
      ctx.factory.pressFrame.visible = true;
    },
    update(dt, time) {
      if (!root.visible) return;
      // Baldosas cayendo
      for (const t of tiles) {
        if (t.down && t.mesh.visible) {
          t.vy -= 20 * dt;
          t.mesh.position.y += t.vy * dt;
          if (t.mesh.position.y < -6) t.mesh.visible = false;
        }
      }
      // Pantalla y cartel
      const left = s.deadline ? Math.max(0, s.deadline - Date.now()) : 0;
      drawScreen(s.target, s.target >= 0 && (left > 900 || Math.sin(time * 14) > 0));
      targetBar.style.width = s.warn ? `${(left / s.warn) * 100}%` : "0%";
      targetEl.classList.toggle("urgent", left > 0 && left < 1000);

      // ¿Te caíste?
      const p = world.myPosition();
      if (p && !world.amIDead() && p.y < BASE - 3) {
        world.killMe();
        socket.emit("p:died");
        ui.bigMessage("¡AL POZO!", 2200, "dead");
      }
    },
  };
}
