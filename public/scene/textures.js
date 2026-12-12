// Texturas dibujadas con código, en baja resolución y sin suavizado (look retro).
import * as THREE from "three";

// Generador pseudoaleatorio con semilla: las texturas salen siempre iguales.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")];
}

function toTexture(c, repeatX = 1, repeatY = repeatX) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shade(hex, amount) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return `#${c.getHexString()}`;
}

// Ruido de píxeles sobre un color base.
function noise(ctx, w, h, base, spread, r, count = w * h) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = shade(base, (r() - 0.5) * spread);
    ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1);
  }
}

// Manchas (óxido, aceite, humedad).
function stains(ctx, w, h, color, n, maxR, r, alpha = 0.35) {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = 1 + r() * maxR;
    for (let k = 0; k < rad * 3; k++) {
      ctx.globalAlpha = alpha * r();
      const a = r() * Math.PI * 2, d = r() * rad;
      ctx.fillRect(Math.floor(x + Math.cos(a) * d), Math.floor(y + Math.sin(a) * d), 2, 2);
    }
  }
  ctx.globalAlpha = 1;
}

export function concrete(repeat = 1) {
  const r = rng(11);
  const [c, ctx] = canvas(64);
  noise(ctx, 64, 64, "#57524a", 0.12, r);
  stains(ctx, 64, 64, "#2b2721", 7, 8, r);
  // Juntas del piso
  ctx.fillStyle = "#2e2a24";
  ctx.fillRect(0, 0, 64, 1);
  ctx.fillRect(0, 0, 1, 64);
  // Grietas
  ctx.fillStyle = "#24211c";
  for (let i = 0; i < 3; i++) {
    let x = r() * 64, y = r() * 64;
    for (let k = 0; k < 14; k++) {
      ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
      x += (r() - 0.5) * 3;
      y += r() * 2;
    }
  }
  return toTexture(c, repeat);
}

export function metalPlate(repeat = 1, base = "#5d5a52") {
  const r = rng(23);
  const [c, ctx] = canvas(32);
  noise(ctx, 32, 32, base, 0.08, r);
  stains(ctx, 32, 32, "#7a3e1c", 4, 5, r, 0.5);
  // Bordes y remaches
  ctx.fillStyle = shade(base, -0.15);
  ctx.fillRect(0, 31, 32, 1);
  ctx.fillRect(31, 0, 1, 32);
  ctx.fillStyle = shade(base, 0.12);
  ctx.fillRect(0, 0, 32, 1);
  ctx.fillRect(0, 0, 1, 32);
  for (const [x, y] of [[3, 3], [28, 3], [3, 28], [28, 28]]) {
    ctx.fillStyle = shade(base, 0.2);
    ctx.fillRect(x - 1, y - 1, 2, 2);
    ctx.fillStyle = shade(base, -0.2);
    ctx.fillRect(x, y, 1, 1);
  }
  return toTexture(c, repeat);
}

export function brick(repeatX = 1, repeatY = 1) {
  const r = rng(37);
  const [c, ctx] = canvas(64);
  ctx.fillStyle = "#2a2420";
  ctx.fillRect(0, 0, 64, 64);
  for (let row = 0; row < 8; row++) {
    const off = row % 2 ? 8 : 0;
    for (let col = -1; col < 4; col++) {
      const base = ["#5b3a2c", "#523428", "#634133", "#4a2f25"][Math.floor(r() * 4)];
      ctx.fillStyle = base;
      ctx.fillRect(col * 16 + off + 1, row * 8 + 1, 15, 7);
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = shade(base, (r() - 0.5) * 0.12);
        ctx.fillRect(col * 16 + off + 1 + Math.floor(r() * 15), row * 8 + 1 + Math.floor(r() * 7), 1, 1);
      }
    }
  }
  stains(ctx, 64, 64, "#14110d", 6, 10, r, 0.3);
  // Humedad que chorrea desde arriba
  ctx.fillStyle = "#1c1915";
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(r() * 64), len = 10 + r() * 30;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(x, 0, 2, len);
  }
  ctx.globalAlpha = 1;
  return toTexture(c, repeatX, repeatY);
}

export function hazard(repeatX = 1, repeatY = 1) {
  const r = rng(41);
  const [c, ctx] = canvas(32, 8);
  for (let x = -8; x < 40; x++) {
    for (let y = 0; y < 8; y++) {
      const band = Math.floor((x + y) / 4) % 2 === 0;
      ctx.fillStyle = band ? "#c98d2a" : "#1b1813";
      ctx.fillRect(x, y, 1, 1);
    }
  }
  stains(ctx, 32, 8, "#000", 4, 3, r, 0.4);
  return toTexture(c, repeatX, repeatY);
}

export function grate(repeat = 1) {
  const [c, ctx] = canvas(16);
  ctx.fillStyle = "#121110";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = "#4a473f";
  for (let i = 0; i < 16; i += 4) {
    ctx.fillRect(i, 0, 1, 16);
    ctx.fillRect(0, i, 16, 1);
  }
  return toTexture(c, repeat);
}

export function wood(repeat = 1) {
  const r = rng(59);
  const [c, ctx] = canvas(32);
  for (let y = 0; y < 32; y++) {
    ctx.fillStyle = y % 8 === 0 ? "#3a2614" : shade("#7a5431", (r() - 0.5) * 0.08);
    ctx.fillRect(0, y, 32, 1);
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = "#5c3d22";
    ctx.fillRect(Math.floor(r() * 32), Math.floor(r() * 32), 2 + Math.floor(r() * 4), 1);
  }
  ctx.fillStyle = "#2a1c10";
  ctx.fillRect(0, 0, 32, 2);
  ctx.fillRect(0, 30, 32, 2);
  ctx.fillRect(0, 0, 2, 32);
  ctx.fillRect(30, 0, 2, 32);
  return toTexture(c, repeat);
}

export function barrel(color = "#7d2a22") {
  const r = rng(67);
  const [c, ctx] = canvas(32);
  noise(ctx, 32, 32, color, 0.1, r);
  ctx.fillStyle = shade(color, -0.12);
  ctx.fillRect(0, 9, 32, 2);
  ctx.fillRect(0, 21, 32, 2);
  stains(ctx, 32, 32, "#3d1a0c", 5, 4, r, 0.6);
  return toTexture(c);
}

// Cartel con texto (letras de baja resolución).
export function sign(lines, { bg = "#d8cfb8", fg = "#1a1712", accent = "#a83226", w = 64, h = 48 } = {}) {
  const r = rng(lines.join("").length * 7);
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h - 3, w, 3);
  // El texto se dibuja aparte y se copia solo donde es bien opaco: píxeles duros, sin suavizado.
  const [tc, tctx] = canvas(w, h);
  tctx.fillStyle = "#fff";
  tctx.textAlign = "center";
  tctx.textBaseline = "middle";
  const size = Math.floor((h - 12) / lines.length) - 1;
  tctx.font = `bold ${size}px monospace`;
  lines.forEach((line, i) => tctx.fillText(line, w / 2, 9 + size / 2 + i * (size + 1), w - 4));
  const text = tctx.getImageData(0, 0, w, h).data;
  ctx.fillStyle = fg;
  for (let i = 0; i < w * h; i++) {
    if (text[i * 4 + 3] > 110) ctx.fillRect(i % w, Math.floor(i / w), 1, 1);
  }
  stains(ctx, w, h, "#4a3a22", 6, 6, r, 0.3);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// La pantalla de "La Máquina": un ojo rojo de píxeles.
export function machineEye() {
  const [c, ctx] = canvas(32, 24);
  ctx.fillStyle = "#070505";
  ctx.fillRect(0, 0, 32, 24);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = (x - 15.5) / 12, dy = (y - 11.5) / 6;
      const d = dx * dx + dy * dy;
      if (d < 1) {
        const inner = Math.hypot(x - 15.5, y - 11.5);
        ctx.fillStyle = inner < 2.5 ? "#000" : inner < 5 ? "#ff3b2b" : d < 0.75 ? "#8f1a12" : "#4a0d08";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.fillStyle = "#ffd0c0";
  ctx.fillRect(13, 8, 2, 2);
  // Líneas de pantalla
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  for (let y = 0; y < 24; y += 2) ctx.fillRect(0, y, 32, 1);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Cinta transportadora (se anima moviendo el offset).
export function belt(repeatX = 1, repeatY = 1) {
  const [c, ctx] = canvas(16);
  ctx.fillStyle = "#1c1b19";
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = "#2c2a26";
  for (let y = 0; y < 16; y += 4) ctx.fillRect(0, y, 16, 2);
  ctx.fillStyle = "#3b3833";
  ctx.fillRect(0, 0, 16, 1);
  return toTexture(c, repeatX, repeatY);
}

// Partícula de polvo/humo (punto suave pixelado).
export function dust() {
  const [c, ctx] = canvas(8);
  ctx.fillStyle = "#cfc3a5";
  ctx.fillRect(2, 2, 4, 4);
  ctx.fillRect(3, 1, 2, 6);
  ctx.fillRect(1, 3, 6, 2);
  const t = toTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
