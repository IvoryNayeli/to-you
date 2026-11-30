// Papier cadeau pleine page (Three.js). Source du bundle js/wrap.bundle.js — se régénère avec `npm run build`.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  MeshBasicMaterial, PMREMGenerator, ACESFilmicToneMapping, SRGBColorSpace, CanvasTexture,
  RepeatWrapping, DirectionalLight, HemisphereLight, PlaneGeometry, BufferGeometry,
  Float32BufferAttribute, Points, ShaderMaterial, Vector3, Color, InstancedMesh, Object3D,
  MathUtils, DoubleSide, BackSide, InstancedBufferAttribute, TextureLoader,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const TAU = Math.PI * 2;
const { clamp, lerp } = MathUtils;
const rand = (a, b) => a + Math.random() * (b - a);
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

// Le plus petit côté de l'écran vaut toujours BASE unités ; la caméra est à distance D.
const BASE = 2;
const D = 6;
const TILE = 0.8;
const RIBBON_W = 0.36;
const FLAP_ANGLE = 2.1;

/* ───────────── Textures procédurales ───────────── */

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function heartPath(g, x, y, r) {
  g.beginPath();
  g.moveTo(x, y + r);
  g.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.75, y - r * 1.15, x, y - r * 0.4);
  g.bezierCurveTo(x + r * 0.75, y - r * 1.15, x + r * 1.5, y - r * 0.1, x, y + r);
  g.closePath();
}

function paperTextures(renderer) {
  const s = 512;
  const [c, g] = canvasOf(s, s);
  g.fillStyle = '#b97a91';
  g.fillRect(0, 0, s, s);
  const step = s / 4;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = col * step + step / 2 + (row % 2 ? step / 2 : 0);
      const y = row * step + step / 2;
      for (const ox of [0, -s, s]) {
        g.fillStyle = 'rgba(255, 238, 244, 0.5)';
        heartPath(g, x + ox, y, 17);
        g.fill();
      }
      g.fillStyle = 'rgba(255, 238, 244, 0.35)';
      g.beginPath(); g.arc(x + step / 2, y + step / 2, 3.2, 0, TAU); g.fill();
    }
  }
  const img = g.getImageData(0, 0, s, s);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 16;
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
  band(0, 1, '#86b6e2');
  band(0.1, 0.9, '#8fbde6');
  band(0.055, 0.075, '#bcd8f2');
  band(0.925, 0.945, '#bcd8f2');
  band(0, 0.02, '#3d6491');
  band(0.98, 1, '#3d6491');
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
  const BOW_IMAGE = opts.bowImage || 'img/bow.webp';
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
  const rim = new DirectionalLight(0xb7d6ff, 0.9);
  rim.position.set(3, -2, 3);
  scene.add(rim);
  scene.add(new HemisphereLight(0xffffff, 0xe6d3da, 0.5));

  // Matériaux
  const { map, bump } = paperTextures(renderer);
  bump.repeat.set(3, 3);
  const paperMat = new MeshPhysicalMaterial({
    map, bumpMap: bump, bumpScale: 1.1, roughness: 0.55, metalness: 0,
    sheen: 0.8, sheenRoughness: 0.5, sheenColor: new Color(0xffd9e4),
  });
  const liningMat = new MeshStandardMaterial({ color: 0xfaeee8, roughness: 0.85, side: BackSide });
  const satinMap = satinTexture();
  const ribbonMat = new MeshBasicMaterial({ map: satinMap, side: DoubleSide, toneMapped: false });
  const shadowTex = stripShadowTexture();
  const stripShadowMat = new MeshBasicMaterial({
    color: 0x3c1432, alphaMap: shadowTex, opacity: 0.28, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  });

  const wrapG = new Group();
  scene.add(wrapG);

  // Lueur derrière le papier
  const glow = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      color: 0xffdcaa, alphaMap: radialAlpha([[0, 255], [0.45, 190], [1, 0]]),
      transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
    }),
  );
  glow.position.z = -0.6;
  scene.add(glow);

  /* ───── Papier, rubans ───── */
  let W = 2, H = 2;
  let time = 0;
  const doors = []; // { group, sign, delay }
  const ribbons = []; // { group, axis, dir, dist }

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
    ribbons.length = 0;
  }

  function buildWrap() {
    clearWrap();
    const hw = W / 2, hh = H / 2;
    const rw = RIBBON_W;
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
      doors.push({ group: g, sign, delay: sign < 0 ? 0.5 : 0.58 });
    }

    // Rubans : quatre moitiés qui glissent hors de l'écran, avec leur ombre portée
    const ribbonPiece = (x0, x1, y0, y1, axis, dir) => {
      const g = new Group();
      wrapG.add(g);
      const across = axis === 'y' ? (x, y) => [(x - x0) / (x1 - x0), 0.5] : (x, y) => [(y - y0) / (y1 - y0), 0.5];
      const nx = axis === 'x' ? 26 : 2;
      const ny2 = axis === 'y' ? 26 : 2;
      const pad = 0.07;
      const shGeo = axis === 'y'
        ? gridSurface(x0 - pad, x1 + pad, y0, y1, nx, ny2, [0, 0], (x, y) => field(x, y) + 0.008, (x, y) => [(x - (x0 - pad)) / (x1 - x0 + 2 * pad), 0.5])
        : gridSurface(x0, x1, y0 - pad, y1 + pad, nx, ny2, [0, 0], (x, y) => field(x, y) + 0.008, (x, y) => [(y - (y0 - pad)) / (y1 - y0 + 2 * pad), 0.5]);
      const sh = new Mesh(shGeo, stripShadowMat);
      sh.position.set(0.025, -0.035, 0);
      sh.renderOrder = 1;
      // Le ruban horizontal passe par-dessus le vertical : hauteur distincte, donc plus de z-fighting
      const lift = axis === 'x' ? 0.036 : 0.022;
      const rib = new Mesh(gridSurface(x0, x1, y0, y1, nx, ny2, [0, 0], (x, y) => field(x, y) + lift, across), ribbonMat);
      rib.renderOrder = axis === 'x' ? 3 : 2;
      g.add(sh, rib);
      ribbons.push({ group: g, axis, dir, dist: (axis === 'y' ? hh : hw) + 0.2 });
    };
    const ov = 0.03; // léger chevauchement au centre pour éviter toute couture
    ribbonPiece(-rw / 2, rw / 2, -ov, hh, 'y', 1);
    ribbonPiece(-rw / 2, rw / 2, -hh, ov, 'y', -1);
    ribbonPiece(-ov, hw, -rw / 2, rw / 2, 'x', 1);
    ribbonPiece(-hw, ov, -rw / 2, rw / 2, 'x', -1);

    glow.scale.set(Math.max(W, H) * 1.6, Math.max(W, H) * 1.6, 1);
    wrapG.visible = true;
  }

  /* ───── Nœud ───── */
  const bow = new Group();
  bow.position.z = 0.09;
  scene.add(bow);
  const bowInner = new Group();
  bow.add(bowInner);
  // Le nœud est une illustration vectorielle (img/bow.svg, exportée en img/bow.webp), viewBox 514 x 480
  const BOW_ASPECT = 480 / 514;
  const BOW_SIZE = 2.1;
  const bowTex = new TextureLoader().load(BOW_IMAGE);
  bowTex.colorSpace = SRGBColorSpace;
  bowTex.anisotropy = 4;
  const bowMesh = new Mesh(
    new PlaneGeometry(BOW_SIZE, BOW_SIZE * BOW_ASPECT),
    new MeshBasicMaterial({ map: bowTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
  );
  // Le centre du nœud (y = 221) est au-dessus du centre de l'image (y = 276)
  bowMesh.position.y = -((276 - 221) / 480) * BOW_SIZE * BOW_ASPECT;
  bowMesh.renderOrder = 5;
  bowInner.add(bowMesh);

  // Ombre du nœud : sa propre silhouette, teintée et décalée (deux couches pour l'adoucir).
  // Elle reste attachée au nœud, donc suit son mouvement sans artefact.
  const bowShadows = [[0.05, -0.065, 1.02, 0.2], [0.085, -0.1, 1.07, 0.1]].map(([dx, dy, sc, op]) => {
    const m = new Mesh(
      bowMesh.geometry,
      new MeshBasicMaterial({ map: bowTex, color: 0x3c1432, transparent: true, opacity: op, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    m.position.set(dx, bowMesh.position.y + dy, -0.01);
    m.scale.setScalar(sc);
    m.renderOrder = 3;
    m.userData.op = op;
    bowInner.add(m);
    return m;
  });
  const setBowShadow = (k) => bowShadows.forEach((m) => { m.material.opacity = m.userData.op * k; });

  /* ───── Étincelles, pétales ───── */
  const sTex = starTexture();
  const sparkles = makeSparkles(26, ['#fff3d6', '#ffe6a8', '#ffffff', '#d4e8ff'], sTex, 0.05);
  sparkles.position.z = 0.2;
  if (!reduced) scene.add(sparkles);

  const DUST = 90;
  const dust = makeSparkles(DUST, ['#f3c76a', '#ffe9b0', '#a9d0f3', '#f0b8c9', '#ffffff'], sTex, 0);
  dust.visible = false;
  const dustVel = new Float32Array(DUST * 3);
  const dustLife = new Float32Array(DUST);
  scene.add(dust);

  const PETALS = reduced ? 50 : 150;
  const petalColors = ['#c9899f', '#e3b3c4', '#f4d6df', '#fbf1ea', '#8ec0ee', '#bcd9f4'];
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
  const PULL_FULL = () => 0.3 * Math.min(canvas.clientWidth, canvas.clientHeight);
  let dragging = false, downX = 0, downY = 0, downT = 0, dragDX = 0, dragDY = 0, pull = 0;
  const bowOff = new Vector3();
  const bowVel = new Vector3();
  let released = false;
  let bowBase = 1;
  let tickStage = 0;
  let hoverX = 0, hoverY = 0;
  let nudge = -1, nextNudge = 2.2;
  let opened = false, openT = 0, burstDone = false, revealDone = false, finished = false;
  let tapShake = 0;
  let flightDir = new Vector3(0, 1, 0);
  let spin = 0;
  const ts = reduced ? 2 : 1;

  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    if (opened) return;
    dragging = true; released = false;
    downX = e.clientX; downY = e.clientY; downT = performance.now();
    dragDX = dragDY = 0; tickStage = 0;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    hoverX = ((e.clientX - r.left) / r.width) * 2 - 1;
    hoverY = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (!dragging || opened) return;
    dragDX = e.clientX - downX;
    dragDY = e.clientY - downY;
    pull = Math.hypot(dragDX, dragDY) / PULL_FULL();
    const stage = Math.floor(clamp(pull, 0, 1) * 3);
    if (stage > tickStage) { tickStage = stage; navigator.vibrate?.(6); }
    if (pull >= 1) startOpen(dragDX, -dragDY);
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    if (opened) return;
    const dist = Math.hypot(dragDX, dragDY);
    const quick = performance.now() - downT < 600;
    if (e.type === 'pointerup' && dist < 10 && quick) {
      tapShake = 0.01;
      setTimeout(() => startOpen(0, 1), 520);
    } else if (e.type === 'pointerup' && pull > 0.55) {
      startOpen(dragDX, -dragDY);
    } else {
      released = true;
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!opened && !tapShake) { tapShake = 0.01; setTimeout(() => startOpen(0, 1), 520); }
    }
  });

  function startOpen(dx, dy) {
    if (opened) return;
    opened = true; openT = 0; dragging = false;
    const len = Math.hypot(dx, dy) || 1;
    flightDir.set(dx / len, dy / len, 0);
    spin = (dx >= 0 ? -1 : 1) * rand(2.5, 4);
    bowVel.set(flightDir.x * 3.2, flightDir.y * 3.2, 1.5);
    navigator.vibrate?.(16);
    opts.onOpen?.();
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

    const pxToWorld = H / (canvas.clientHeight || 1);
    let spinZ = 0;
    let scaleBow = 1;
    let tailStretch = 1;

    if (!opened) {
      // Le nœud suit le doigt, avec un peu de résistance ; au lâcher il revient en rebondissant
      const target = new Vector3(dragging ? dragDX * pxToWorld * 0.8 : 0, dragging ? -dragDY * pxToWorld * 0.8 : 0, 0);
      if (dragging) {
        bowOff.lerp(target, 1 - Math.exp(-18 * dt));
        bowVel.set(0, 0, 0);
      } else {
        bowVel.addScaledVector(target.sub(bowOff), 120 * dt).multiplyScalar(Math.exp(-7 * dt));
        bowOff.addScaledVector(bowVel, dt);
        pull = Math.max(0, pull - dt * 3);
      }
      const p = clamp(pull, 0, 1);
      scaleBow = 1 - 0.14 * p;
      tailStretch = 1 + 0.08 * p;
      spinZ = clamp(bowOff.x * 0.35, -0.5, 0.5);

      // Petit appel pour inviter à tirer
      let wob = 0;
      if (tapShake > 0) {
        tapShake += dt;
        wob = Math.sin(tapShake * 38) * 0.07 * Math.exp(-tapShake * 4);
        if (tapShake > 0.9) tapShake = 0;
      } else if (!dragging && !reduced) {
        if (nudge < 0 && time > nextNudge) nudge = 0;
        if (nudge >= 0) {
          nudge += dt / 0.9;
          wob = Math.sin(nudge * 26) * 0.045 * (1 - clamp(nudge, 0, 1));
          if (nudge >= 1) { nudge = -1; nextNudge = time + 2.6; }
        }
      }
      const floatY = reduced ? 0 : Math.sin(time * 1.2) * 0.012;
      bow.position.set(bowOff.x, bowOff.y + floatY, 0.14);
      bowInner.rotation.z = spinZ + wob + (reduced ? 0 : Math.sin(time * 0.8) * 0.02);
      bowInner.rotation.x = reduced ? 0 : -hoverY * 0.1 - 0.05 * p;
      bowInner.rotation.y = reduced ? 0 : hoverX * 0.12;
      bowInner.scale.setScalar(scaleBow * bowBase);
      bowInner.scale.y *= tailStretch;
      setBowShadow(1 - 0.3 * p);
    } else {
      openT += dt * ts;
      const T = openT;

      // Envol du nœud
      if (bow.visible) {
        bowVel.z += 9 * dt;
        bow.position.addScaledVector(bowVel, dt);
        bowInner.rotation.z += spin * dt;
        bowInner.scale.multiplyScalar(1 + 0.25 * dt);
        bowShadows.forEach((m) => { m.material.opacity = Math.max(0, m.material.opacity - dt * 0.8); });
        if (bow.position.z > D - 1.2 || T > 1.6) bow.visible = false;
      }

      if (T > 0.12 && !burstDone) {
        burstDone = true;
        burst();
        navigator.vibrate?.([20, 40, 30]);
        opts.onBurst?.();
      }

      // 1) les rubans glissent hors de l'écran, chaque moitié dans sa direction
      for (const r of ribbons) {
        const u = clamp((T - 0.1) / 0.75, 0, 1);
        r.group.position[r.axis === 'y' ? 'y' : 'x'] = r.dir * r.dist * u * u * (1.6 - 0.6 * u);
        if (u >= 1) r.group.visible = false;
      }

      // 2) le papier s'ouvre en deux battants, comme des portes
      let allGone = true;
      for (const d of doors) {
        const u = clamp((T - d.delay) / 1.25, 0, 1);
        d.group.rotation.y = d.sign * FLAP_ANGLE * easeInOut(u);
        if (u < 1) allGone = false;
      }
      if (allGone) wrapG.visible = false;

      // Lueur qui jaillit derrière, puis s'éteint
      glow.material.opacity = 0.5 * easeOutCubic((T - 0.3) / 0.6) * (1 - easeInOut((T - 1.2) / 0.9));

      if (T > 1.15 && !revealDone) { revealDone = true; opts.onReveal?.(); }
      sparkles.material.uniforms.uFade.value = Math.max(0, 1 - T / 0.7);
      if (T > 0.7) sparkles.visible = false;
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
    get opened() { return opened; },
    open() { if (!opened) startOpen(0, 1); },
    dispose() {
      running = false;
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.dispose();
    },
  };
}
