// Personajes de pocos polígonos, armados con cajas y texturas pixeladas.
// Son 4 diseños propios; el color de cada jugador va en su nombre.
import * as THREE from "three";
import { mat } from "./retro.js";

// ---------- Utilidades ----------
function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
}

function pixelTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Ruido suave para que las telas no se vean planas.
function grain(g, w, h, amount = 0.08) {
  for (let i = 0; i < w * h * 0.5; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${amount})` : `rgba(255,255,255,${amount * 0.6})`;
    g.fillRect(Math.floor(Math.random() * w), Math.floor(Math.random() * h), 1, 1);
  }
}

const solid = (color) => mat({ color, flatShading: true });
const textured = (map) => mat({ map });
const flatTex = (color, amount) => pixelTex(16, 16, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); grain(g, w, h, amount); });

// ---------- Caras ----------
function eyes(g, color = "#1a120c") {
  g.fillStyle = "#e8e0d0";
  g.fillRect(3, 6, 3, 2);
  g.fillRect(10, 6, 3, 2);
  g.fillStyle = color;
  g.fillRect(4, 6, 2, 2);
  g.fillRect(10, 6, 2, 2);
}

const FACES = {
  // Barba tupida, cejas caídas, mirada de "otra vez lo mismo"
  barba: (skin) => pixelTex(16, 16, (g) => {
    g.fillStyle = skin; g.fillRect(0, 0, 16, 16);
    eyes(g);
    g.fillStyle = "#2b1d14";
    g.fillRect(3, 4, 3, 1); g.fillRect(10, 4, 3, 1); g.fillRect(2, 5, 1, 1); g.fillRect(13, 5, 1, 1);
    g.fillStyle = "#b8835e"; g.fillRect(7, 8, 2, 3); // nariz
    g.fillStyle = "#2b1d14"; // barba
    g.fillRect(1, 10, 14, 6); g.fillRect(0, 8, 2, 8); g.fillRect(14, 8, 2, 8); g.fillRect(4, 10, 8, 1);
    g.fillStyle = "#c46e66"; g.fillRect(6, 12, 4, 1); // labios
    grain(g, 16, 16, 0.06);
  }),
  // Serio, cejas gruesas, candado de barba
  grandote: (skin) => pixelTex(16, 16, (g) => {
    g.fillStyle = skin; g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#120b07"; g.fillRect(0, 0, 16, 2); // pelo rapado arriba
    eyes(g);
    g.fillStyle = "#120b07"; g.fillRect(3, 4, 4, 1); g.fillRect(9, 4, 4, 1);
    g.fillStyle = "#4e3222"; g.fillRect(7, 8, 2, 3);
    g.fillStyle = "#120b07"; g.fillRect(5, 11, 6, 1); g.fillRect(6, 13, 4, 3); // bigote y candado
    g.fillStyle = "#3a2418"; g.fillRect(6, 12, 4, 1);
    grain(g, 16, 16, 0.05);
  }),
  // Anteojos negros, boca de pocos amigos
  rayado: (skin) => pixelTex(16, 16, (g) => {
    g.fillStyle = skin; g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#2a1c12"; g.fillRect(0, 0, 16, 3); g.fillRect(0, 0, 2, 9); g.fillRect(14, 0, 2, 9); // pelo
    g.fillStyle = "#c89a7a"; g.fillRect(7, 9, 2, 2);
    g.fillStyle = "#8a4e44"; g.fillRect(6, 12, 4, 1);
    grain(g, 16, 16, 0.05);
  }),
};

// Costados de la cabeza: piel con pelo arriba (y patillas).
const sideHair = (skin, hair, rows = 4) => pixelTex(16, 16, (g) => {
  g.fillStyle = skin; g.fillRect(0, 0, 16, 16);
  g.fillStyle = hair; g.fillRect(0, 0, 16, rows); g.fillRect(0, 0, 6, rows + 5);
  grain(g, 16, 16, 0.05);
});

// ---------- Ropa ----------
const TEX = {
  remeraBlanca: () => flatTex("#dcd8cf", 0.1),
  musculosa: (skin) => pixelTex(16, 16, (g) => {
    g.fillStyle = "#e6e2d8"; g.fillRect(0, 0, 16, 16);
    g.fillStyle = skin; // sisas y escote
    g.fillRect(0, 0, 4, 5); g.fillRect(12, 0, 4, 5); g.fillRect(6, 0, 4, 3);
    grain(g, 16, 16, 0.08);
  }),
  jean: () => pixelTex(16, 16, (g) => {
    g.fillStyle = "#3d5a86"; g.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? "#4c6a96" : "#324d75"; g.fillRect(Math.floor(Math.random() * 16), Math.floor(Math.random() * 16), 1, 2); }
  }),
  jeanOscuro: () => pixelTex(16, 16, (g) => {
    g.fillStyle = "#2a3346"; g.fillRect(0, 0, 16, 16);
    grain(g, 16, 16, 0.1);
  }),
  buzoVerde: () => flatTex("#3b4f2e", 0.1),
  buzoVerdeFrente: () => pixelTex(16, 16, (g) => {
    g.fillStyle = "#3b4f2e"; g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#2c3c22"; g.fillRect(2, 10, 12, 4); // bolsillo canguro
    g.fillStyle = "#d8d4c8"; g.fillRect(5, 1, 1, 6); g.fillRect(10, 1, 1, 5); // cordones
    grain(g, 16, 16, 0.1);
  }),
  rayas: () => pixelTex(16, 16, (g) => {
    for (let y = 0; y < 16; y++) {
      g.fillStyle = Math.floor(y / 3) % 2 ? "#7a3f9a" : "#161419";
      g.fillRect(0, y, 16, 1);
    }
    grain(g, 16, 16, 0.08);
  }),
  rayasFrente: () => pixelTex(16, 16, (g) => {
    for (let y = 0; y < 16; y++) {
      g.fillStyle = Math.floor(y / 3) % 2 ? "#7a3f9a" : "#161419";
      g.fillRect(0, y, 16, 1);
    }
    g.fillStyle = "#161419"; g.fillRect(9, 4, 4, 5); // bolsillo
    g.fillStyle = "#9a6ab4"; g.fillRect(10, 5, 2, 1); g.fillRect(10, 7, 2, 1); // dibujito propio
    g.fillStyle = "#e0dcd4"; g.fillRect(6, 0, 4, 1); // cuello de la remera de abajo
    grain(g, 16, 16, 0.08);
  }),
  jogging: () => flatTex("#141317", 0.12),
  mascara: () => pixelTex(16, 16, (g) => {
    g.fillStyle = "#7a4a2a"; g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#5a3319"; g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16); g.fillRect(6, 0, 4, 16); // vetas
    g.fillStyle = "#1a120c"; g.fillRect(2, 6, 4, 2); g.fillRect(10, 6, 4, 2); // ojos
    g.fillStyle = "#f2ead2"; g.fillRect(3, 6, 2, 1); g.fillRect(11, 6, 2, 1);
    g.fillStyle = "#1a120c"; g.fillRect(7, 8, 2, 8); // franja de la nariz
    g.fillStyle = "#a8743e"; g.fillRect(4, 2, 8, 1); g.fillRect(7, 1, 2, 3); // tallado
    grain(g, 16, 16, 0.08);
  }),
};

// ---------- Los 4 personajes ----------
// skin: piel · torso/torsoFront: ropa · arms: [brazo, antebrazo, mano] · build: contextura
export const CHARACTERS = [
  {
    id: "barba",
    name: "El Barba",
    skin: "#d9a47e",
    build: { torsoW: 0.74, armW: 0.21, legW: 0.29 },
    torso: () => textured(TEX.remeraBlanca()),
    arms: (s) => [textured(TEX.remeraBlanca()), solid(s), solid(s)],
    pants: () => textured(TEX.jeanOscuro()),
    shoes: () => [solid(0x1c1a18), solid(0xd8d4c8)],
    belt: null,
    head(head, s) {
      const skinM = solid(s);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), [skinM, skinM, skinM, skinM, textured(FACES.barba(s)), skinM]));
      const gris = textured(flatTex("#4a4a4c", 0.12));
      head.add(box(0.5, 0.24, 0.5, gris, 0, 0.17, -0.01)); // gorro de lana
      head.add(box(0.52, 0.08, 0.52, solid(0x38383a), 0, 0.06, -0.01)); // doblez del gorro
      head.add(box(0.47, 0.12, 0.08, solid(0x2b1d14), 0, -0.2, 0.21)); // barba bajo el mentón
    },
  },
  {
    id: "grandote",
    name: "El Grandote",
    skin: "#6b4632",
    build: { torsoW: 0.88, armW: 0.27, legW: 0.31, shoulders: true },
    torso: (s) => textured(TEX.musculosa(s)),
    arms: (s) => [solid(s), solid(s), solid(s)],
    pants: () => textured(TEX.jean()),
    shoes: () => [solid(0x141210), solid(0x141210)],
    belt: 0x5a3a1e,
    head(head, s) {
      const skinM = solid(s);
      const hair = solid(0x120b07);
      const side = textured(sideHair(s, "#120b07", 2));
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.46), [side, side, hair, skinM, textured(FACES.grandote(s)), hair]));
      head.add(box(0.22, 0.16, 0.22, skinM, 0, -0.3, 0)); // cuello ancho
    },
  },
  {
    id: "enmascarado",
    name: "El Enmascarado",
    skin: "#a87a58",
    build: { torsoW: 0.8, armW: 0.25, legW: 0.3 },
    torso: () => textured(TEX.buzoVerde()),
    torsoFront: () => textured(TEX.buzoVerdeFrente()),
    arms: () => [textured(TEX.buzoVerde()), textured(TEX.buzoVerde()), solid(0x121110)],
    pants: () => textured(TEX.jogging()),
    shoes: () => [solid(0x121110), solid(0x2a2826)],
    belt: null,
    head(head) {
      const verde = textured(TEX.buzoVerde());
      const oscuro = solid(0x1a1a18);
      head.add(box(0.44, 0.44, 0.44, oscuro, 0, 0, 0)); // cabeza (no se ve)
      // Capucha abierta adelante
      head.add(box(0.54, 0.08, 0.52, verde, 0, 0.27, -0.02));
      head.add(box(0.08, 0.52, 0.5, verde, -0.27, 0.02, -0.03));
      head.add(box(0.08, 0.52, 0.5, verde, 0.27, 0.02, -0.03));
      head.add(box(0.54, 0.52, 0.08, verde, 0, 0.02, -0.28));
      // Máscara de madera tallada
      const mascara = textured(TEX.mascara());
      const madera = solid(0x6a3d20);
      head.add(box(0.44, 0.52, 0.06, [madera, madera, madera, madera, mascara, madera], 0, 0.02, 0.25));
      for (const side of [-1, 1]) {
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 4), madera);
        tip.position.set(side * 0.16, 0.36, 0.25);
        tip.rotation.z = -side * 0.25;
        head.add(tip);
      }
      // Pañuelo en el cuello
      const panuelo = solid(0x1f3a34);
      head.add(box(0.5, 0.12, 0.48, panuelo, 0, -0.27, 0));
      const punta = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.26, 3), panuelo);
      punta.position.set(0, -0.42, 0.2);
      punta.rotation.set(Math.PI, 0, 0);
      head.add(punta);
    },
  },
  {
    id: "rayado",
    name: "El Rayado",
    skin: "#e2b893",
    build: { torsoW: 0.7, armW: 0.21, legW: 0.27 },
    torso: () => textured(TEX.rayas()),
    torsoFront: () => textured(TEX.rayasFrente()),
    arms: (s) => [textured(TEX.rayas()), textured(TEX.rayas()), solid(s)],
    pants: () => textured(TEX.jogging()),
    shoes: () => [solid(0xb0479a), solid(0xe8e2da)],
    belt: null,
    head(head, s) {
      const skinM = solid(s);
      const side = textured(sideHair(s, "#2a1c12", 5));
      const hairBack = solid(0x2a1c12);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.46, 0.44), [side, side, hairBack, skinM, textured(FACES.rayado(s)), hairBack]));
      const negro = solid(0x141316);
      head.add(box(0.48, 0.15, 0.48, negro, 0, 0.27, 0)); // gorra
      head.add(box(0.42, 0.04, 0.26, negro, 0, 0.21, 0.34)); // visera
      head.add(box(0.46, 0.1, 0.04, solid(0x050505), 0, 0.03, 0.235)); // anteojos negros
      head.add(box(0.02, 0.04, 0.3, solid(0x050505), -0.23, 0.05, 0.08));
      head.add(box(0.02, 0.04, 0.3, solid(0x050505), 0.23, 0.05, 0.08));
    },
  },
];

let shadowTex = null;
function blobShadow() {
  if (!shadowTex) {
    shadowTex = pixelTex(16, 16, (g) => {
      g.fillStyle = "#000";
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        if ((x - 7.5) ** 2 + (y - 7.5) ** 2 < 56) g.fillRect(x, y, 1, 1);
      }
    });
    shadowTex.colorSpace = THREE.NoColorSpace;
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

/**
 * Crea un personaje. look = { char: índice del personaje }.
 * Devuelve { group, body, animate(dt, state) }; state = { speed, grounded, pushing, groundY }.
 */
export function createCharacter(look) {
  const def = CHARACTERS[(look.char ?? 0) % CHARACTERS.length];
  const s = def.skin;
  const { torsoW, armW, legW, shoulders } = def.build;

  const root = new THREE.Group(); // posición en el mundo
  const body = new THREE.Group(); // gira hacia donde camina
  root.add(body);

  // Piernas (giran desde la cadera)
  const pants = def.pants();
  const [shoeM, soleM] = def.shoes();
  const legs = [-1, 1].map((side) => {
    const hip = new THREE.Group();
    hip.position.set(side * (torsoW / 4 + 0.01), 0.8, 0);
    hip.add(box(legW, 0.66, legW + 0.02, pants, 0, -0.33, 0));
    hip.add(box(legW + 0.02, 0.12, 0.42, shoeM, 0, -0.7, 0.05));
    hip.add(box(legW + 0.03, 0.05, 0.43, soleM, 0, -0.775, 0.05));
    body.add(hip);
    return hip;
  });

  // Torso
  const torso = new THREE.Group();
  torso.position.y = 0.8;
  const t = def.torso(s);
  const front = def.torsoFront ? def.torsoFront() : t;
  torso.add(box(torsoW, 0.74, 0.42, [t, t, t, t, front, t], 0, 0.37, 0));
  body.add(torso);
  if (def.belt) {
    torso.add(box(torsoW + 0.02, 0.09, 0.44, solid(def.belt), 0, 0.05, 0));
    torso.add(box(0.12, 0.08, 0.02, solid(0xb8b0a0), 0, 0.05, 0.225)); // hebilla
  }

  // Brazos (giran desde el hombro): brazo, antebrazo y mano
  const [upperM, lowerM, handM] = def.arms(s);
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (torsoW / 2 + armW / 2 + 0.01), 0.66, 0);
    shoulder.add(box(armW, 0.3, armW + 0.02, upperM, 0, -0.13, 0));
    shoulder.add(box(armW - 0.02, 0.3, armW, lowerM, 0, -0.43, 0));
    shoulder.add(box(armW - 0.02, 0.14, armW, handM, 0, -0.65, 0));
    if (shoulders) shoulder.add(box(armW + 0.06, 0.16, armW + 0.06, solid(s), 0, 0.02, 0)); // hombros anchos
    torso.add(shoulder);
    return shoulder;
  });

  // Cabeza
  const head = new THREE.Group();
  head.position.y = 0.74 + 0.27;
  def.head(head, s);
  torso.add(head);

  const shadow = blobShadow();
  shadow.scale.setScalar(1.1);
  root.add(shadow);

  // Muñón cuando pierde las piernas (se ve solo en ese caso)
  const stump = box(torsoW - 0.04, 0.08, 0.38, solid(0x5a1410), 0, -0.02, 0);
  stump.visible = false;
  torso.add(stump);

  let phase = 0;
  let pushT = 0;
  let legless = false;

  /** Sin piernas: se arrastra con los brazos. */
  function setLegless(on) {
    legless = on;
    legs.forEach((l) => (l.visible = !on));
    stump.visible = on;
  }

  function animate(dt, { speed = 0, grounded = true, pushing = false, groundY = 0 } = {}) {
    if (legless) {
      // Panza abajo, brazos tirando hacia adelante
      shadow.position.y = groundY - root.position.y + 0.03;
      phase += dt * (3 + speed * 2.5);
      torso.position.y = 0.22;
      torso.rotation.x = 1.25;
      const reach = Math.sin(phase) * 0.9 * Math.min(speed / 2, 1);
      arms[0].rotation.x = -2.6 + reach;
      arms[1].rotation.x = -2.6 - reach;
      arms[0].rotation.z = arms[1].rotation.z = 0;
      head.rotation.z = 0;
      return;
    }
    // Sombra pegada al piso aunque salte
    shadow.position.y = groundY - root.position.y + 0.03;
    const air = Math.min(1, Math.max(0, (root.position.y - groundY) / 2));
    shadow.scale.setScalar(1.1 - air * 0.5);

    if (pushing) pushT = 0.3;
    pushT = Math.max(0, pushT - dt);

    const walk = Math.min(speed / 5, 1);
    phase += dt * (4 + speed * 1.6);
    const swing = Math.sin(phase) * 0.8 * walk;

    if (!grounded) {
      legs[0].rotation.x = -0.5;
      legs[1].rotation.x = 0.35;
      arms[0].rotation.z = -0.9;
      arms[1].rotation.z = 0.9;
      arms[0].rotation.x = arms[1].rotation.x = -0.3;
    } else {
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      arms[0].rotation.z = -0.06;
      arms[1].rotation.z = 0.06;
      arms[0].rotation.x = -swing * 0.8;
      arms[1].rotation.x = swing * 0.8;
    }
    // Empujón: los dos brazos al frente
    if (pushT > 0) {
      const k = Math.sin((pushT / 0.3) * Math.PI);
      arms[0].rotation.x = arms[1].rotation.x = -1.6 * k;
      arms[0].rotation.z = arms[1].rotation.z = 0;
      torso.rotation.x = 0.25 * k;
    } else {
      torso.rotation.x = walk * 0.08;
    }
    // Balanceo al caminar, respiración quieto
    torso.position.y = 0.8 + (grounded ? Math.abs(Math.sin(phase)) * 0.05 * walk + Math.sin(phase * 0.3) * 0.01 : 0);
    head.rotation.z = Math.sin(phase * 0.5) * 0.04 * walk;
  }

  return { group: root, body, animate, setLegless };
}
