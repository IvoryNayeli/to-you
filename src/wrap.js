// Papier cadeau pleine page (Three.js). Source du bundle js/wrap.bundle.js — se régénère avec `npm run build`.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  MeshBasicMaterial, PMREMGenerator, ACESFilmicToneMapping, SRGBColorSpace, CanvasTexture,
  RepeatWrapping, DirectionalLight, HemisphereLight, PlaneGeometry, BufferGeometry,
  Float32BufferAttribute, Points, ShaderMaterial, Vector3, Color, InstancedMesh, Object3D,
  MathUtils, DoubleSide, BackSide, InstancedBufferAttribute, LinearFilter, Line, LineBasicMaterial,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const TAU = Math.PI * 2;
const { clamp, lerp } = MathUtils;
const rand = (a, b) => a + Math.random() * (b - a);
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Le plus petit côté de l'écran vaut toujours BASE unités ; la caméra est à distance D.
const BASE = 2;
const D = 6;
const TILE = 0.8;
const FLAP_ANGLE = 2.1;

// Nœud illustré (img/bow.svg) : viewBox, centre du nœud, taille à l'écran.
// Le canvas du nœud descend plus bas que le dessin, car les pans s'allongent quand on tire.
const BOW_VIEW = { x: 20, y: 36, w: 514, h: 480 };
const BOW_KNOT = { x: 277, y: 221 };
const BOW_YMAX = 920;
const BOW_PX = 1.5;
const BOW_SIZE = 2.1;
const RIBBON_RATIO = 88 / 514; // largeur du ruban par rapport à celle du dessin
const RIBBON_FLOAT = 0.12; // > relief maximal du papier (≈ 0.1)

/* ───────────── Textures procédurales ───────────── */

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function paperTextures(renderer) {
  const s = 512;
  const [c, g] = canvasOf(s, s);
  g.fillStyle = '#fbf9f6';
  g.fillRect(0, 0, s, s);
  const img = g.getImageData(0, 0, s, s);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 12;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // Relief : grain fin + quelques plis
  const [bc, bg] = canvasOf(256, 256);
  const bi = bg.createImageData(256, 256);
  for (let i = 0; i < bi.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 90;
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = v; bi.data[i + 3] = 255;
  }
  bg.putImageData(bi, 0, 0);
  bg.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    bg.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},0.18)`;
    bg.lineWidth = rand(1, 2.5);
    bg.beginPath();
    const x = rand(0, 256), y = rand(0, 256), a = rand(0, TAU), l = rand(60, 160);
    bg.moveTo(x, y);
    bg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    bg.stroke();
  }
  const bump = new CanvasTexture(bc);
  bump.wrapS = bump.wrapT = RepeatWrapping;
  return { map, bump };
}

// Ruban en croix : un aplat uni avec un fin contour et un liseré, pour qu'il reste bien plat
// et assorti au nœud illustré (img/bow.svg).
function satinTexture() {
  const w = 256;
  const [c, g] = canvasOf(w, 4);
  const band = (a, b, col) => { g.fillStyle = col; g.fillRect(Math.round(a * w), 0, Math.ceil((b - a) * w), 4); };
  band(0, 1, '#a5667b');
  band(0.1, 0.9, '#b57a8f');
  band(0.055, 0.075, '#e3cfd6');
  band(0.925, 0.945, '#e3cfd6');
  band(0, 0.02, '#5e3146');
  band(0.98, 1, '#5e3146');
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function stripShadowTexture() {
  const [c, g] = canvasOf(128, 4);
  const gr = g.createLinearGradient(0, 0, 128, 0);
  gr.addColorStop(0, '#000');
  gr.addColorStop(0.3, '#fff');
  gr.addColorStop(0.7, '#fff');
  gr.addColorStop(1, '#000');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 4);
  return new CanvasTexture(c);
}

// Dégradé radial en niveaux de gris, à utiliser en alphaMap (évite les artefacts de pré-multiplication)
function radialAlpha(stops) {
  const [c, g] = canvasOf(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([o, v]) => gr.addColorStop(o, `rgb(${v},${v},${v})`));
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

function starTexture() {
  const [c, g] = canvasOf(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.ellipse(32, 32, 31, 1.6, 0, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(32, 32, 1.6, 31, 0, 0, TAU); g.fill();
  return new CanvasTexture(c);
}

/* ───────────── Géométries ───────────── */

function petalGeometry() {
  const geo = new PlaneGeometry(0.2, 0.28, 3, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const v = y / 0.28 + 0.5;
    const taper = 0.45 + 0.55 * Math.sin(Math.PI * clamp(v, 0, 1));
    p.setX(i, x * taper);
    p.setZ(i, x * x * 2.2 + y * y * 0.9);
  }
  geo.computeVertexNormals();
  return geo;
}

// Grille rectangulaire statique (calculée une seule fois : aucune déformation à l'exécution).
// Les sommets sont exprimés par rapport à `hinge` (charnière) ; `zFn(x, y)` donne le relief et
// `uvFn(x, y)` les coordonnées de texture, toutes deux en coordonnées « écran » absolues.
function gridSurface(x0, x1, y0, y1, nx, ny, hinge, zFn, uvFn) {
  const pos = [];
  const uv = [];
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + (x1 - x0) * (i / nx);
      const y = y0 + (y1 - y0) * (j / ny);
      pos.push(x - hinge[0], y - hinge[1], zFn(x, y));
      uv.push(...uvFn(x, y));
    }
  }
  const idx = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// Ruban plat dont l'un des bouts (`vEnd` : 'a0' ou 'a1') est coupé en V de profondeur `notch`.
// `axis` : 'y' = ruban vertical (longueur en y), 'x' = ruban horizontal. Le relief est calculé une fois.
function stripSurface(axis, a0, a1, c0, c1, vEnd, notch, zFn) {
  const body0 = vEnd === 'a0' ? a0 + notch : a0;
  const body1 = vEnd === 'a1' ? a1 - notch : a1;
  const n = Math.max(8, Math.round((body1 - body0) / 0.1));
  const rows = [];
  if (vEnd === 'a0') rows.push(a0);
  for (let i = 0; i <= n; i++) rows.push(body0 + (body1 - body0) * (i / n));
  if (vEnd === 'a1') rows.push(a1);
  const cols = [c0, (c0 + c1) / 2, c1];
  const pos = [];
  const uv = [];
  rows.forEach((r, i) => {
    const isEnd = (vEnd === 'a0' && i === 0) || (vEnd === 'a1' && i === rows.length - 1);
    cols.forEach((c, j) => {
      const along = isEnd && j === 1 ? (vEnd === 'a0' ? a0 + notch : a1 - notch) : r;
      const x = axis === 'y' ? c : along;
      const y = axis === 'y' ? along : c;
      pos.push(x, y, zFn(x, y));
      uv.push((c - c0) / (c1 - c0), 0.5);
    });
  });
  const idx = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < 2; j++) {
      const a = i * 3 + j;
      idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

// Contour du bout en V (le reste du contour est dans la texture du ruban)
function vOutline(axis, a0, a1, rw, vEnd, notch, zFn, material) {
  const edge = vEnd === 'a0' ? a0 : a1;
  const tip = vEnd === 'a0' ? a0 + notch : a1 - notch;
  const pts = [[-rw / 2, edge], [0, tip], [rw / 2, edge]].map(([c, a]) => {
    const x = axis === 'y' ? c : a;
    const y = axis === 'y' ? a : c;
    return new Vector3(x, y, zFn(x, y));
  });
  return new Line(new BufferGeometry().setFromPoints(pts), material);
}

/* ───────────── Nœud illustré : pièces et pose ───────────── */

// Découpe img/bow.svg en pièces (queue, dessous, boucle, nœud central), chacune rasterisée à part
async function loadBowPieces(url) {
  const text = await (await fetch(url)).text();
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  const ser = new XMLSerializer();
  const defs = Array.from(doc.querySelector('defs').childNodes).map((n) => ser.serializeToString(n)).join('');
  const knot = Array.from(doc.children)
    .filter((n) => n.tagName !== 'defs' && n.tagName !== 'use')
    .map((n) => ser.serializeToString(n))
    .join('');
  const w = Math.round(BOW_VIEW.w * BOW_PX);
  const h = Math.round(BOW_VIEW.h * BOW_PX);
  const load = (body) => new Promise((resolve, reject) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${BOW_VIEW.x} ${BOW_VIEW.y} ${BOW_VIEW.w} ${BOW_VIEW.h}" width="${w}" height="${h}"><defs>${defs}</defs>${body}</svg>`;
    const url2 = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    // On fige l'image en bitmap : étirer directement un SVG dans le canvas échoue sur certains mobiles
    img.onload = () => {
      URL.revokeObjectURL(url2);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(c);
    };
    img.onerror = reject;
    img.src = url2;
  });
  const [tail, under, wing, knotImg] = await Promise.all([
    load('<use xlink:href="#tailL"/>'),
    load('<use xlink:href="#underL"/>'),
    load('<use xlink:href="#wingL"/>'),
    load(knot),
  ]);
  return { tail, under, wing, knot: knotImg };
}

// Pose du nœud selon l'avancement p (0 = serré, 1 = défait) :
// les boucles rentrent dans le nœud, les pans se resserrent et s'allongent par le dessous.
function bowPose(p) {
  const pull = smooth(0.04, 0.5, p);
  return {
    rot: 5 * pull,
    ws: 1 - 0.97 * pull,
    wop: 1 - smooth(0.5, 0.56, p),
    tsx: 1 - 0.58 * smooth(0.3, 0.66, p),
    tsy: 1 + 1.5 * smooth(0.04, 0.62, p),
    k: 1 + 0.04 * smooth(0, 0.3, p) - 0.04 * smooth(0.4, 0.7, p),
    krot: Math.sin(p * 20) * (1 - p) * 6 * smooth(0, 0.15, p),
  };
}

/* ───────────── Étincelles (shader) ───────────── */

function makeSparkles(count, palette, tex, driftAmp) {
  const geo = new BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  const alpha = new Float32Array(count);
  const col = new Float32Array(count * 3);
  const tmp = new Color();
  for (let i = 0; i < count; i++) {
    seed[i] = Math.random();
    alpha[i] = 1;
    tmp.set(palette[i % palette.length]);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
  geo.setAttribute('aAlpha', new Float32BufferAttribute(alpha, 1));
  geo.setAttribute('aColor', new Float32BufferAttribute(col, 3));
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uScale: { value: 400 }, uMap: { value: tex }, uDrift: { value: driftAmp }, uFade: { value: 1 } },
    vertexShader: `
      attribute float aSeed; attribute float aAlpha; attribute vec3 aColor;
      uniform float uTime; uniform float uScale; uniform float uDrift; uniform float uFade;
      varying float vA; varying vec3 vC;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.7 + aSeed * 30.0) * uDrift;
        p.x += cos(uTime * 0.5 + aSeed * 17.0) * uDrift * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float tw = 0.5 + 0.5 * sin(uTime * (1.6 + aSeed * 2.4) + aSeed * 40.0);
        vA = aAlpha * uFade * (0.2 + 0.8 * tw);
        vC = aColor;
        gl_PointSize = uScale * (0.25 + aSeed * 0.55) * (0.6 + 0.7 * tw) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; varying float vA; varying vec3 vC;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vA;
        gl_FragColor = vec4(vC, a);
      }`,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

/* ───────────── Scène ───────────── */

export function createWrap(canvas, opts = {}) {
  const BOW_SVG = opts.bowSvg || 'img/bow.svg?v=17';
  const reduced = !!opts.reducedMotion;
  let dprCap = 2;
  const dpr = () => Math.min(window.devicePixelRatio || 1, dprCap);

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr());
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.5, 40);
  camera.position.set(0, 0, D);

  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  const key = new DirectionalLight(0xfff1e2, 2.4);
  key.position.set(-2.5, 3.5, 5);
  scene.add(key);
  const rim = new DirectionalLight(0xfff3e6, 0.6);
  rim.position.set(3, -2, 3);
  scene.add(rim);
  scene.add(new HemisphereLight(0xffffff, 0xe6d3da, 0.5));

  // Matériaux
  const { map, bump } = paperTextures(renderer);
  bump.repeat.set(3, 3);
  const paperMat = new MeshPhysicalMaterial({
    map, bumpMap: bump, bumpScale: 1.1, roughness: 0.55, metalness: 0,
    sheen: 0.3, sheenRoughness: 0.5, sheenColor: new Color(0xfff6ea),
    color: new Color(0.68, 0.7, 0.72), toneMapped: false,
  });
  const liningMat = new MeshStandardMaterial({ color: 0xfbf9f6, roughness: 0.85, side: BackSide });
  const satinMap = satinTexture();
  const ribbonMat = new MeshBasicMaterial({ map: satinMap, side: DoubleSide, toneMapped: false });
  const shadowTex = stripShadowTexture();
  const stripShadowMat = new MeshBasicMaterial({
    color: 0x3a1f2c, alphaMap: shadowTex, opacity: 0.22, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, side: DoubleSide,
  });
  const outlineMat = new LineBasicMaterial({ color: 0x5e3146 });

  const wrapG = new Group();
  scene.add(wrapG);

  // Lueur derrière le papier
  const glow = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      color: 0xfbf9f6, alphaMap: radialAlpha([[0, 255], [0.45, 190], [1, 0]]),
      transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
    }),
  );
  glow.position.z = -0.6;
  scene.add(glow);

  /* ───── Papier, rubans ───── */
  let W = 2, H = 2;
  let time = 0;
  const doors = []; // { group, sign, delay }
  const rib = { top: null, bottom: null, hor: null, topDist: 0, horDist: 0 };

  // Relief fixe du papier (plis doux) : calculé une seule fois, donc des ombres stables
  function field(x, y) {
    return 0.05 * Math.sin(1.9 * x + 1.1 * y + 0.6) + 0.035 * Math.sin(-1.3 * x + 2.4 * y + 2.0) + 0.018 * Math.sin(3.7 * x - 0.8 * y);
  }

  function clearWrap() {
    wrapG.children.slice().forEach((c) => {
      c.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      wrapG.remove(c);
    });
    doors.length = 0;
  }

  function buildWrap() {
    clearWrap();
    const hw = W / 2, hh = H / 2;
    const rw = RIBBON_RATIO * BOW_SIZE * bowBase; // même proportion ruban / nœud que dans le dessin
    const uvs = 1 / TILE;
    const paperUV = (x, y) => [x * uvs, y * uvs];
    const ny = Math.max(12, Math.round(H * 9));

    // Papier : deux battants articulés sur les bords gauche et droit de l'écran
    for (const sign of [-1, 1]) {
      const g = new Group();
      g.position.set(sign * hw, 0, 0);
      wrapG.add(g);
      const geo = gridSurface(sign < 0 ? -hw : 0, sign < 0 ? 0 : hw, -hh, hh, 12, ny, [sign * hw, 0], field, paperUV);
      g.add(new Mesh(geo, paperMat), new Mesh(geo, liningMat));
      doors.push({ group: g, sign, delay: sign < 0 ? 0.05 : 0.13 });
    }

    // Rubans : trois blocs (haut, bas, horizontal), aux bouts coupés en V, qui partent en dénouant
    const notch = rw * 0.25;
    const pad = 0.07;
    const part = (axis, a0, a1, vEnd) => {
      const g = new Group();
      wrapG.add(g);
      // Les rubans glissent : on les soulève au-dessus du relief maximal du papier pour qu'il ne les recouvre jamais
      const lift = RIBBON_FLOAT + (axis === 'x' ? 0.036 : 0.022); // le ruban horizontal passe par-dessus le vertical
      const zr = (x, y) => field(x, y) + lift;
      const sh = new Mesh(stripSurface(axis, a0, a1, -rw / 2 - pad, rw / 2 + pad, vEnd, notch, (x, y) => field(x, y) + RIBBON_FLOAT + 0.008), stripShadowMat);
      sh.position.set(0.025, -0.035, 0);
      sh.renderOrder = 1;
      const rb = new Mesh(stripSurface(axis, a0, a1, -rw / 2, rw / 2, vEnd, notch, zr), ribbonMat);
      rb.renderOrder = axis === 'x' ? 3 : 2;
      g.add(sh, rb);
      if (vEnd) {
        const line = vOutline(axis, a0, a1, rw, vEnd, notch, (x, y) => zr(x, y) + 0.004, outlineMat);
        line.renderOrder = axis === 'x' ? 4 : 3;
        g.add(line);
      }
      return g;
    };
    rib.top = part('y', 0, hh, 'a0');
    rib.bottom = part('y', -hh, 0, null);
    rib.hor = part('x', -hw - 0.15, hw + 0.1, 'a0');
    rib.topDist = hh + 0.4;
    rib.horDist = W + 0.65;

    glow.scale.set(Math.max(W, H) * 1.6, Math.max(W, H) * 1.6, 1);
    wrapG.visible = true;
  }

  /* ───── Nœud ───── */
  const bow = new Group();
  bow.position.z = 0.09;
  scene.add(bow);
  const bowInner = new Group();
  bow.add(bowInner);

  // Le nœud est redessiné à chaque image dans un canvas, à partir des pièces de img/bow.svg.
  const bowCanvas = document.createElement('canvas');
  bowCanvas.width = Math.round(BOW_VIEW.w * BOW_PX);
  bowCanvas.height = Math.round((BOW_YMAX - BOW_VIEW.y) * BOW_PX);
  const bowCtx = bowCanvas.getContext('2d');
  const bowTex = new CanvasTexture(bowCanvas);
  bowTex.colorSpace = SRGBColorSpace;
  bowTex.generateMipmaps = false;
  bowTex.minFilter = LinearFilter;
  const bowUnit = BOW_SIZE / BOW_VIEW.w; // unités de scène par unité du dessin
  const bowMesh = new Mesh(
    new PlaneGeometry(BOW_SIZE, (BOW_YMAX - BOW_VIEW.y) * bowUnit),
    new MeshBasicMaterial({ map: bowTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
  );
  // Le centre du nœud doit tomber sur l'origine du groupe
  bowMesh.position.y = -(((BOW_VIEW.y + BOW_YMAX) / 2) - BOW_KNOT.y) * bowUnit;
  bowMesh.renderOrder = 5;
  bowMesh.visible = false;
  bowInner.add(bowMesh);

  // Ombre du nœud : sa propre silhouette, teintée et décalée (deux couches pour l'adoucir).
  const bowShadows = [[0.05, -0.065, 0.2], [0.085, -0.1, 0.1]].map(([dx, dy, op]) => {
    const m = new Mesh(
      bowMesh.geometry,
      new MeshBasicMaterial({ map: bowTex, color: 0x3a1f2c, transparent: true, opacity: op, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    m.position.set(dx, bowMesh.position.y + dy, -0.01);
    m.renderOrder = 3;
    m.visible = false;
    bowInner.add(m);
    return m;
  });

  let bowPieces = null;
  let bowDrawnP = -1;
  function drawBow(pp) {
    if (!bowPieces) return;
    const q = bowPose(pp);
    const g = bowCtx;
    const S = BOW_PX;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, bowCanvas.width, bowCanvas.height);
    g.setTransform(S, 0, 0, S, -BOW_VIEW.x * S, -BOW_VIEW.y * S);
    const piece = (img, base, mirror, alpha = 1) => {
      g.save();
      g.globalAlpha = alpha;
      base();
      if (mirror) { g.translate(554, 0); g.scale(-1, 1); }
      g.drawImage(img, BOW_VIEW.x, BOW_VIEW.y, BOW_VIEW.w, BOW_VIEW.h);
      g.restore();
    };
    // Les pans sortent par le dessous du nœud : on ne garde que ce qui est sous sa base
    g.save();
    g.beginPath();
    g.rect(0, 250, 600, 800);
    g.clip();
    for (const mirror of [false, true]) {
      piece(bowPieces.tail, () => { g.translate(277, 232); g.scale(q.tsx, q.tsy); g.translate(-277, -232); }, mirror);
    }
    g.restore();
    if (q.wop > 0.003) {
      const wingBase = (s) => () => { g.translate(277, 221); g.rotate((s * q.rot * Math.PI) / 180); g.scale(q.ws, q.ws); g.translate(-277, -221); };
      piece(bowPieces.under, wingBase(-1), false, q.wop);
      piece(bowPieces.under, wingBase(1), true, q.wop);
      piece(bowPieces.wing, wingBase(-1), false, q.wop);
      piece(bowPieces.wing, wingBase(1), true, q.wop);
    }
    piece(bowPieces.knot, () => { g.translate(277, 221); g.rotate((q.krot * Math.PI) / 180); g.scale(q.k, q.k); g.translate(-277, -221); }, false);
    bowTex.needsUpdate = true;
    bowDrawnP = pp;
  }

  const ready = loadBowPieces(BOW_SVG).then((pieces) => {
    bowPieces = pieces;
    bowMesh.visible = true;
    bowShadows.forEach((m) => { m.visible = true; });
    drawBow(0);
  });

  /* ───── Étincelles, pétales ───── */
  const sTex = starTexture();
  const sparkles = makeSparkles(16, ['#c2a4af', '#a5667b', '#d9c3ca', '#ffffff'], sTex, 0.05);
  sparkles.position.z = 0.2;
  if (!reduced) scene.add(sparkles);

  const DUST = 90;
  const dust = makeSparkles(DUST, ['#fbf9f6', '#e3cfd6', '#c2a4af', '#a5667b', '#ffffff'], sTex, 0);
  dust.visible = false;
  const dustVel = new Float32Array(DUST * 3);
  const dustLife = new Float32Array(DUST);
  scene.add(dust);

  const PETALS = reduced ? 50 : 150;
  const petalColors = ['#a5667b', '#c2a4af', '#d9c3ca', '#fbf9f6', '#8a4d63', '#e3cfd6'];
  const petalMesh = new InstancedMesh(petalGeometry(), new MeshStandardMaterial({ side: DoubleSide, roughness: 0.6 }), PETALS);
  petalMesh.frustumCulled = false;
  const tmpC = new Color();
  const petalColAttr = new InstancedBufferAttribute(new Float32Array(PETALS * 3), 3);
  for (let i = 0; i < PETALS; i++) {
    tmpC.set(petalColors[i % petalColors.length]);
    petalColAttr.setXYZ(i, tmpC.r, tmpC.g, tmpC.b);
  }
  petalMesh.instanceColor = petalColAttr;
  petalMesh.visible = false;
  scene.add(petalMesh);
  const P = {
    alive: new Uint8Array(PETALS), pos: new Float32Array(PETALS * 3), vel: new Float32Array(PETALS * 3),
    rot: new Float32Array(PETALS * 3), rotV: new Float32Array(PETALS * 3),
    ph: new Float32Array(PETALS), size: new Float32Array(PETALS),
  };
  const dummy = new Object3D();
  let petalsAlive = 0;

  function burst() {
    petalMesh.visible = true;
    dust.visible = true;
    for (let i = 0; i < PETALS; i++) {
      const a = rand(0, TAU);
      const sp = rand(0.8, 3.6);
      P.alive[i] = 1;
      P.pos.set([Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.3], i * 3);
      P.vel.set([Math.cos(a) * sp, Math.sin(a) * sp + rand(1.5, 4), rand(0.4, 2.2)], i * 3);
      P.rot.set([rand(0, TAU), rand(0, TAU), rand(0, TAU)], i * 3);
      P.rotV.set([rand(-4, 4), rand(-4, 4), rand(-4, 4)], i * 3);
      P.ph[i] = rand(0, TAU);
      P.size[i] = rand(0.45, 0.95);
    }
    petalsAlive = PETALS;
    const dp = dust.geometry.attributes.position;
    for (let i = 0; i < DUST; i++) {
      const a = rand(0, TAU);
      const sp = rand(0.6, 4);
      dp.setXYZ(i, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.4);
      dustVel.set([Math.cos(a) * sp, Math.sin(a) * sp, rand(0.5, 3)], i * 3);
      dustLife[i] = rand(0.7, 1.4);
    }
    dp.needsUpdate = true;
  }

  function updatePetals(dt) {
    if (!petalMesh.visible) return;
    const floor = -(H / 2 + 2.5);
    for (let i = 0; i < PETALS; i++) {
      if (!P.alive[i]) { dummy.scale.setScalar(0); dummy.updateMatrix(); petalMesh.setMatrixAt(i, dummy.matrix); continue; }
      const k = i * 3;
      P.vel[k + 1] -= 4.2 * dt;
      const drag = Math.exp(-2.2 * dt);
      P.vel[k] *= drag; P.vel[k + 1] *= drag; P.vel[k + 2] *= Math.exp(-1.2 * dt);
      P.vel[k] += Math.sin(time * 2.1 + P.ph[i]) * 1.6 * dt;
      P.vel[k + 2] -= 1.0 * dt;
      P.pos[k] += P.vel[k] * dt; P.pos[k + 1] += P.vel[k + 1] * dt; P.pos[k + 2] += P.vel[k + 2] * dt;
      P.rot[k] += P.rotV[k] * dt; P.rot[k + 1] += P.rotV[k + 1] * dt; P.rot[k + 2] += P.rotV[k + 2] * dt;
      if (P.pos[k + 1] < floor || P.pos[k + 2] > D - 0.8 || Math.abs(P.pos[k]) > W + 3) { P.alive[i] = 0; petalsAlive--; }
      dummy.position.set(P.pos[k], P.pos[k + 1], P.pos[k + 2]);
      dummy.rotation.set(P.rot[k], P.rot[k + 1], P.rot[k + 2]);
      dummy.scale.setScalar(P.size[i]);
      dummy.updateMatrix();
      petalMesh.setMatrixAt(i, dummy.matrix);
    }
    petalMesh.instanceMatrix.needsUpdate = true;
    if (petalsAlive <= 0) petalMesh.visible = false;
  }

  function updateDust(dt) {
    if (!dust.visible) return;
    const dp = dust.geometry.attributes.position;
    const da = dust.geometry.attributes.aAlpha;
    let any = false;
    for (let i = 0; i < DUST; i++) {
      dustLife[i] -= dt * 0.55;
      const l = Math.max(dustLife[i], 0);
      if (l > 0) any = true;
      const k = i * 3;
      dustVel[k + 1] -= 1.6 * dt;
      const drag = Math.exp(-1.6 * dt);
      dustVel[k] *= drag; dustVel[k + 1] *= drag; dustVel[k + 2] *= drag;
      dp.setXYZ(i, dp.getX(i) + dustVel[k] * dt, dp.getY(i) + dustVel[k + 1] * dt, dp.getZ(i) + dustVel[k + 2] * dt);
      da.setX(i, Math.min(1, l * 1.6));
    }
    dp.needsUpdate = true; da.needsUpdate = true;
    if (!any) dust.visible = false;
  }

  /* ───── Interaction ───── */
  // p : avancement du dénouage (0 = serré, 1 = défait). Il suit le doigt, puis file tout seul une fois validé.
  let dragging = false, downX = 0, downY = 0, downT = 0, dragDX = 0, dragDY = 0;
  let p = 0, pullTarget = 0;
  let bowBase = 1;
  let tickStage = 0;
  let hoverX = 0, hoverY = 0;
  let nudge = -1, nextNudge = 2.2;
  let committed = false, opened = false, openT = 0, burstDone = false, revealDone = false, finished = false;
  let tapShake = 0;
  const ts = reduced ? 2 : 1;

  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    if (committed || tapShake) return;
    dragging = true;
    downX = e.clientX; downY = e.clientY; downT = performance.now();
    dragDX = dragDY = 0; tickStage = 0;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    hoverX = ((e.clientX - r.left) / r.width) * 2 - 1;
    hoverY = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (!dragging || committed) return;
    dragDX = e.clientX - downX;
    dragDY = e.clientY - downY;
    pullTarget = Math.hypot(dragDX, dragDY) / (0.5 * Math.min(canvas.clientWidth, canvas.clientHeight));
    const stage = Math.floor(clamp(pullTarget, 0, 1) * 3);
    if (stage > tickStage) { tickStage = stage; navigator.vibrate?.(6); }
    if (pullTarget >= 1) commit();
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    if (committed) return;
    const dist = Math.hypot(dragDX, dragDY);
    const quick = performance.now() - downT < 600;
    if (e.type === 'pointerup' && dist < 10 && quick) {
      pullTarget = 0;
      shakeThenCommit();
    } else if (e.type === 'pointerup' && p > 0.5) {
      commit();
    } else {
      pullTarget = 0; // le nœud se resserre
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      shakeThenCommit();
    }
  });

  function shakeThenCommit() {
    if (committed || tapShake) return;
    tapShake = 0.01;
    setTimeout(commit, 520);
  }

  function commit() {
    if (committed) return;
    committed = true; dragging = false;
    navigator.vibrate?.(16);
    opts.onOpen?.();
  }

  // Le nœud est défait : le papier peut s'ouvrir
  function startOpen() {
    opened = true; openT = 0;
    rib.top.visible = rib.bottom.visible = rib.hor.visible = false;
    bow.visible = false;
  }

  /* ───── Mise en page ───── */
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(dpr());
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    if (aspect < 1) { W = BASE; H = BASE / aspect; } else { H = BASE; W = BASE * aspect; }
    bowBase = aspect < 1 ? 0.72 : 0.7;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(H / 2 / D));
    camera.updateProjectionMatrix();
    const s = h * dpr() * 0.3;
    sparkles.material.uniforms.uScale.value = s;
    dust.material.uniforms.uScale.value = s * 1.5;
    // Répartition des étincelles sur toute la surface
    const sp = sparkles.geometry.attributes.position;
    for (let i = 0; i < sp.count; i++) sp.setXYZ(i, rand(-W / 2, W / 2), rand(-H / 2, H / 2), 0);
    sp.needsUpdate = true;
    if (!opened) buildWrap();
  }
  resize();
  window.addEventListener('resize', resize);

  let perfFrames = 0, perfStart = 0;
  function watchPerf() {
    if (perfFrames === 0) perfStart = performance.now();
    perfFrames++;
    if (perfFrames < 70) return;
    const avg = (performance.now() - perfStart) / perfFrames;
    perfFrames = 0;
    if (avg > 30 && dprCap > 1) { dprCap = dprCap > 1.4 ? 1.3 : 1; resize(); }
    else perfFrames = -1e9;
  }

  /* ───── Boucle ───── */
  let running = true;
  let last = 0;

  function frame(now) {
    if (!running) return;
    if (!last) last = now;
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    time += dt;
    update(dt);
    renderer.render(scene, camera);
    if (perfFrames >= 0) watchPerf();
  }

  function update(dt) {
    sparkles.material.uniforms.uTime.value = time;
    dust.material.uniforms.uTime.value = time;

    if (!opened) {
      // p suit le doigt (avec un peu d'inertie), ou file seul une fois le nœud validé
      if (committed) p = Math.min(1, p + dt * ts * 0.62);
      else p += (clamp(pullTarget, 0, 1) - p) * (1 - Math.exp(-(dragging ? 16 : 9) * dt));
      if (p < 0.0015 && !dragging && pullTarget <= 0) p = 0;

      // Petit appel pour inviter à tirer
      let wob = 0;
      if (tapShake > 0) {
        tapShake += dt;
        wob = Math.sin(tapShake * 38) * 0.07 * Math.exp(-tapShake * 4);
        if (tapShake > 0.9) tapShake = 0;
      } else if (!dragging && !committed && !reduced) {
        if (nudge < 0 && time > nextNudge) nudge = 0;
        if (nudge >= 0) {
          nudge += dt / 0.9;
          wob = Math.sin(nudge * 26) * 0.045 * (1 - clamp(nudge, 0, 1));
          if (nudge >= 1) { nudge = -1; nextNudge = time + 2.6; }
        }
      }

      if (Math.abs(p - bowDrawnP) > 0.002) drawBow(p);

      // Le nœud descend avec le ruban du bas, celui du haut est tiré vers le haut,
      // le ruban horizontal glisse d'un bloc
      const slide = smooth(0.66, 1, p) * (H / 2 + 1.6);
      const floatY = reduced || p > 0 ? 0 : Math.sin(time * 1.2) * 0.012;
      bow.position.set(0, floatY - slide, 0.14);
      const calm = 1 - smooth(0, 0.3, p);
      bowInner.rotation.z = wob + (reduced ? 0 : Math.sin(time * 0.8) * 0.02 * calm);
      bowInner.rotation.x = reduced ? 0 : (-hoverY * 0.1) * calm;
      bowInner.rotation.y = reduced ? 0 : (hoverX * 0.12) * calm;
      bowInner.scale.setScalar(bowBase);

      rib.bottom.position.y = -slide;
      rib.bottom.scale.x = 1 - 0.38 * smooth(0.45, 0.66, p);
      rib.top.position.y = smooth(0.62, 1, p) * rib.topDist;
      rib.hor.position.x = smooth(0.55, 1, p) * rib.horDist;
      sparkles.material.uniforms.uFade.value = 1 - smooth(0.15, 0.7, p);

      if (p >= 1) { sparkles.visible = false; startOpen(); }
    } else {
      openT += dt * ts;
      const T = openT;

      if (T > 0.05 && !burstDone) {
        burstDone = true;
        burst();
        navigator.vibrate?.([20, 40, 30]);
        opts.onBurst?.();
      }

      // Le papier s'ouvre en deux battants, comme des portes
      let allGone = true;
      for (const d of doors) {
        const u = clamp((T - d.delay) / 1.25, 0, 1);
        d.group.rotation.y = d.sign * FLAP_ANGLE * easeInOut(u);
        if (u < 1) allGone = false;
      }
      if (allGone) wrapG.visible = false;

      // Lueur qui jaillit derrière, puis s'éteint
      glow.material.opacity = 0.5 * easeOutCubic((T - 0.1) / 0.6) * (1 - easeInOut((T - 0.9) / 0.9));

      if (T > 0.85 && !revealDone) { revealDone = true; opts.onReveal?.(); }
    }

    // Parallaxe de lumière (légère)
    key.position.x = -2.5 + hoverX * 0.8;
    key.position.y = 3.5 - hoverY * 0.6;

    updatePetals(dt);
    updateDust(dt);

    if (opened && !wrapG.visible && !bow.visible && petalsAlive <= 0 && !dust.visible && !finished) {
      finished = true;
      opts.onDone?.();
    }
  }

  const onVisibility = () => { last = 0; };
  document.addEventListener('visibilitychange', onVisibility);
  renderer.setAnimationLoop(frame);

  return {
    scene,
    ready,
    get opened() { return committed; },
    open() { shakeThenCommit(); },
    dispose() {
      running = false;
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.dispose();
    },
  };
}
