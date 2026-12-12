// Filtro retro: vértices que "tiemblan", baja resolución, pocos colores con tramado (dither).
import * as THREE from "three";

// Resolución de la pantalla interna; la comparten todos los materiales.
export const snapUniforms = {
  uSnapRes: { value: new THREE.Vector2(320, 240) },
};

/**
 * Modifica un material para que sus vértices se peguen a una grilla de píxeles,
 * como en las consolas de los 90 (el famoso "temblequeo" de los polígonos).
 */
export function retroMaterial(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnapRes = snapUniforms.uSnapRes;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "uniform vec2 uSnapRes;\nvoid main() {")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        {
          vec4 p = gl_Position;
          vec2 grid = uSnapRes * 0.5;
          p.xy = floor(p.xy / p.w * grid + 0.5) / grid * p.w;
          gl_Position = p;
        }`
      );
  };
  material.customProgramCacheKey = () => "retro";
  return material;
}

/** Atajo: material con luz simple (Lambert) y efecto retro. */
export function mat(options) {
  return retroMaterial(new THREE.MeshLambertMaterial(options));
}

/**
 * Renderiza la escena en baja resolución y le aplica el tramado y la reducción de colores.
 */
export class RetroRenderer {
  constructor(canvas, { pixelScale = 3, levels = 24 } = {}) {
    this.canvas = canvas;
    this.pixelScale = pixelScale;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });

    this.post = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.target.texture },
        uRes: { value: new THREE.Vector2(1, 1) },
        uLevels: { value: levels },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene;
        uniform vec2 uRes;
        uniform float uLevels;
        uniform float uTime;
        varying vec2 vUv;

        float bayer4(vec2 p) {
          ivec2 i = ivec2(mod(p, 4.0));
          int idx = i.x + i.y * 4;
          float m[16] = float[16](0.,8.,2.,10., 12.,4.,14.,6., 3.,11.,1.,9., 15.,7.,13.,5.);
          return m[idx] / 16.0 - 0.5;
        }

        void main() {
          vec3 lin = max(texture2D(tScene, vUv).rgb, 0.0);
          // De color lineal a sRGB (lo que ve la pantalla)
          vec3 c = mix(lin * 12.92, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, lin));
          vec2 px = vUv * uRes;
          // Tramado + pocos niveles de color
          c += bayer4(px) / uLevels;
          c = floor(c * uLevels + 0.5) / uLevels;
          // Leve viñeta y grano
          vec2 d = vUv - 0.5;
          c *= 1.0 - dot(d, d) * 0.9;
          float n = fract(sin(dot(floor(px) + uTime, vec2(12.9898, 78.233))) * 43758.5453);
          c += (n - 0.5) * 0.025;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));
  }

  /** Ajusta tamaño según la ventana. Devuelve [ancho, alto] internos. */
  resize(width, height) {
    const w = Math.max(1, Math.floor(width / this.pixelScale));
    const h = Math.max(1, Math.floor(height / this.pixelScale));
    this.renderer.setSize(w, h, false);
    this.target.setSize(w, h);
    this.post.uniforms.uRes.value.set(w, h);
    // Grilla de vértices un poco más gruesa que los píxeles: temblequeo visible.
    snapUniforms.uSnapRes.value.set(w / 1.5, h / 1.5);
    return [w, h];
  }

  render(scene, camera, time) {
    this.post.uniforms.uTime.value = Math.floor(time * 12);
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}
