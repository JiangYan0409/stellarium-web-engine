// V2.0.4 宇宙尺度层：三尺度真实视角（WebGL / Three.js）
// ① 宇宙级别：三维星系深场与宇宙膨胀（示意）
// ② 银河系级别：三维旋臂星系（粒子/星云/核球辉光）+ 太阳绕银心（模型推演）
// ③ 太阳系级别：三维七政（日、月、水金火木土）+ 地球，位置取自真实历表并受太阳光照
// 三景仍以全局时间（现实时刻或探索时刻）为推演起点，随现实时钟持续运转；
// 界面明示各尺度示意加速；暂停全局时间则推演冻结。银河/宇宙为模型示意，不冒充实测。

import { GALACTIC_MODEL } from './cosmic-location.js?v=2.0.4';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const YEAR_MS = 365.2422 * DAY_MS;
const AU_KM = 149597870.7;

export const SCALE_SPEEDS = Object.freeze({
  solarDaysPerSec: 10,        // 太阳系：1 秒 ≈ 10 天
  galaxyMyrPerSec: 5,         // 银河系：1 秒 ≈ 500 万年
  universeGyrPerSec: 0.6      // 宇宙级：1 秒 ≈ 6 亿年
});

const astro = () => (typeof window !== 'undefined' ? window.Astronomy : globalThis.Astronomy);
const frac = x => ((x % 1) + 1) % 1;
const yearFrac = ms => frac(ms / YEAR_MS);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// 七政（日月五星）+ 地球：真实黄经位置；轨道半径按示意压缩，否则外行星画不进一屏。
const SOLAR_BODIES = [
  { key: 'Mercury', name: '水星', a: 0.387, r: 0.22, seed: 11 },
  { key: 'Venus', name: '金星', a: 0.723, r: 0.38, seed: 23 },
  { key: 'Earth', name: '地球', a: 1.0, r: 0.42, seed: 37 },
  { key: 'Mars', name: '火星', a: 1.524, r: 0.30, seed: 53 },
  { key: 'Jupiter', name: '木星', a: 5.203, r: 1.15, seed: 71 },
  { key: 'Saturn', name: '土星', a: 9.537, r: 0.95, seed: 89 }
];
SOLAR_BODIES.forEach(p => { p.orbit = 11 * Math.pow(p.a, 0.45); });

// ---------- 小工具 ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rnd) {
  const u = Math.max(1e-9, rnd());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rnd());
}
function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}
function texFromCanvas(c) {
  const t = new THREE.CanvasTexture(c);
  if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true;
  return t;
}
function hexRgb(hex) {
  const s = hex.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
function rgba(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function blob(ctx, x, y, rx, ry, hex, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, rgba(hex, 1));
  g.addColorStop(0.55, rgba(hex, 0.55));
  g.addColorStop(1, rgba(hex, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ---------- 共享纹理 ----------
let _starTex = null;
function starTexture() {
  if (_starTex) return _starTex;
  _starTex = texFromCanvas(makeCanvas(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(205,225,255,0.25)');
    g.addColorStop(1, 'rgba(180,200,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }));
  return _starTex;
}
function glowTexture(warm = true) {
  return texFromCanvas(makeCanvas(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    if (warm) {
      g.addColorStop(0, 'rgba(255,252,240,1)');
      g.addColorStop(0.18, 'rgba(255,240,200,0.85)');
      g.addColorStop(0.45, 'rgba(255,196,110,0.30)');
      g.addColorStop(0.75, 'rgba(255,150,60,0.08)');
      g.addColorStop(1, 'rgba(255,140,50,0)');
    } else {
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.2, 'rgba(200,235,255,0.85)');
      g.addColorStop(0.5, 'rgba(120,180,255,0.25)');
      g.addColorStop(1, 'rgba(80,140,255,0)');
    }
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }));
}
function softCloudTexture() {
  return texFromCanvas(makeCanvas(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }));
}
function galaxySpriteTexture() {
  return texFromCanvas(makeCanvas(64, 64, (ctx, w, h) => {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, 0.58);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,252,244,1)');
    g.addColorStop(0.14, 'rgba(255,242,214,0.92)');
    g.addColorStop(0.38, 'rgba(255,222,176,0.36)');
    g.addColorStop(0.70, 'rgba(168,192,255,0.10)');
    g.addColorStop(1, 'rgba(120,150,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fill();
    ctx.restore();
  }));
}

// 程序化行星表面（真实色系与主要特征，非实测贴图）
function planetTexture(kind) {
  const W = 256, H = 128;
  const c = makeCanvas(W, H, (ctx) => {
    const rnd = rng(kind === 'earth' ? 37 : kind === 'jupiter' ? 71 : 101);
    if (kind === 'earth') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0f3a5f'); g.addColorStop(0.5, '#155a88'); g.addColorStop(1, '#0d3356');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const lands = ['#3d6b3a', '#5b7a3f', '#8a7b4c', '#4f6b34'];
      for (let i = 0; i < 22; i++) {
        const cx = rnd() * W, cy = 18 + rnd() * (H - 36);
        for (let j = 0; j < 5; j++) {
          blob(ctx, cx + gauss(rnd) * 14, cy + gauss(rnd) * 8, 7 + rnd() * 12, 4 + rnd() * 7, lands[(i + j) % lands.length], 0.8);
        }
      }
      blob(ctx, W * 0.2, 12, 40, 12, '#e8f2fb', 0.8);
      blob(ctx, W * 0.78, H - 12, 40, 12, '#e8f2fb', 0.8);
      for (let i = 0; i < 26; i++) {
        blob(ctx, rnd() * W, rnd() * H, 10 + rnd() * 18, 4 + rnd() * 6, '#ffffff', 0.24);
      }
    } else if (kind === 'jupiter' || kind === 'saturn') {
      const pal = kind === 'jupiter'
        ? ['#d9c19a', '#b68557', '#e8d9bd', '#9c6b46', '#cdae82', '#e3cfac']
        : ['#e0cf9f', '#c4ac76', '#ece0bd', '#b29a6a', '#d7c392', '#e8d9b2'];
      ctx.fillStyle = pal[0]; ctx.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 3) {
        const idx = Math.floor((Math.sin(y * 0.12) * 0.5 + 0.5) * 4 + rnd() * 2) % pal.length;
        ctx.globalAlpha = 0.55 + rnd() * 0.35;
        ctx.fillStyle = pal[idx];
        ctx.fillRect(0, y, W, 4);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 18; i++) {
        blob(ctx, rnd() * W, rnd() * H, 18 + rnd() * 26, 2 + rnd() * 3, i % 2 ? '#fff3da' : '#7a4d31', 0.28);
      }
      if (kind === 'jupiter') {
        blob(ctx, W * 0.68, H * 0.62, 17, 9, '#b85a3c', 0.9);
        blob(ctx, W * 0.68, H * 0.62, 11, 5.5, '#d77a55', 0.7);
      }
    } else if (kind === 'mars') {
      ctx.fillStyle = '#ad4f2d'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 26; i++) blob(ctx, rnd() * W, rnd() * H, 10 + rnd() * 20, 6 + rnd() * 12, i % 2 ? '#7d3a24' : '#cf8a5d', 0.45);
      blob(ctx, W * 0.5, 6, 34, 9, '#f1e7dc', 0.85);
      blob(ctx, W * 0.5, H - 6, 34, 9, '#f1e7dc', 0.85);
    } else if (kind === 'venus') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#d2b884'); g.addColorStop(0.5, '#ecdcb3'); g.addColorStop(1, '#c7a975');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 28; i++) blob(ctx, rnd() * W, rnd() * H, 16 + rnd() * 30, 5 + rnd() * 9, i % 2 ? '#fff0cc' : '#a88b58', 0.35);
    } else {
      // 水星 / 月球：灰岩 + 环形山
      const base = kind === 'moon' ? '#a9a9a6' : '#8e8b85';
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#7f7d78'); g.addColorStop(0.5, base); g.addColorStop(1, '#77756f');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 36; i++) {
        const cx = rnd() * W, cy = rnd() * H, rr = 2 + rnd() * 8;
        ctx.strokeStyle = 'rgba(235,235,230,0.35)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.stroke();
        blob(ctx, cx, cy, rr, rr, '#3c3a36', 0.45);
      }
      for (let i = 0; i < 14; i++) blob(ctx, rnd() * W, rnd() * H, 10 + rnd() * 16, 5 + rnd() * 9, '#6b6963', 0.3);
    }
  });
  return texFromCanvas(c);
}

function labelSprite(text, fontPx = 26, worldScale = 1, color = '#d7e8f5') {
  const font = `500 ${fontPx}px "PingFang SC","Microsoft YaHei",sans-serif`;
  const tmp = document.createElement('canvas').getContext('2d');
  tmp.font = font;
  const tw = Math.ceil(tmp.measureText(text).width);
  const w = tw + 16, h = fontPx + 14;
  const c = makeCanvas(w, h, (ctx) => {
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 5;
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, h / 2 + 1);
  });
  const mat = new THREE.SpriteMaterial({
    map: texFromCanvas(c), transparent: true, depthWrite: false, depthTest: false
  });
  const sp = new THREE.Sprite(mat);
  const k = 0.055 * worldScale;
  sp.scale.set(w * k, h * k, 1);
  sp.renderOrder = 10;
  return sp;
}

function makeStarfield(count, rMin, rMax, size, seed = 1234, gain = 1) {
  const rnd = rng(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1;
    const th = rnd() * TAU;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const r = rMin + rnd() * (rMax - rMin);
    pos[i * 3] = Math.cos(th) * s * r;
    pos[i * 3 + 1] = u * r;
    pos[i * 3 + 2] = Math.sin(th) * s * r;
    const t = rnd();
    if (t < 0.2) c.setHSL(0.08, 0.5, 0.85);
    else if (t < 0.62) c.setHSL(0.58, 0.35, 0.86);
    else c.setHSL(0.6, 0.12, 0.9);
    const b = (0.4 + rnd() * 0.6) * gain;
    col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
  });
  return new THREE.Points(geo, mat);
}

function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  r.setClearColor(0x01030a, 1);
  if ('outputEncoding' in r && THREE.sRGBEncoding) r.outputEncoding = THREE.sRGBEncoding;
  return r;
}

function resizeView(v) {
  const c = v.canvas;
  const w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  if (v._w === w && v._h === h) return;
  v._w = w; v._h = h;
  v.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  v.renderer.setSize(w, h, false);
  v.camera.aspect = w / h;
  v.camera.updateProjectionMatrix();
}

// ---------- 相机轨道控制：拖动旋转 / 滚轮·双指缩放 / 双击重置 ----------
function makeRig(v, { minDist, maxDist, minEl = -1.35, maxEl = 1.35 }) {
  const p = v.camera.position;
  const dist = Math.hypot(p.x, p.y, p.z) || 1;
  const az = Math.atan2(p.x, p.z);
  const el = Math.asin(Math.max(-1, Math.min(1, p.y / dist)));
  v.rig = { az, el, dist, tAz: az, tEl: el, tDist: dist, def: { az, el, dist }, minDist, maxDist, minEl, maxEl };
  return v.rig;
}

function applyRig(v) {
  const r = v.rig;
  if (!r) return;
  // 平滑趋近目标，产生“飞行穿梭”的阻尼感
  r.az += (r.tAz - r.az) * 0.16;
  r.el += (r.tEl - r.el) * 0.16;
  r.dist += (r.tDist - r.dist) * 0.16;
  const ce = Math.cos(r.el);
  v.camera.position.set(r.dist * ce * Math.sin(r.az), r.dist * Math.sin(r.el), r.dist * ce * Math.cos(r.az));
  v.camera.lookAt(0, 0, 0);
  v.camera.updateMatrixWorld();
}

function resetRig(v) {
  const r = v.rig;
  if (!r) return;
  r.az = r.tAz = r.def.az;
  r.el = r.tEl = r.def.el;
  r.dist = r.tDist = r.def.dist;
}

function bindControls(v) {
  const c = v.canvas;
  const pointers = new Map();
  let pinchD = 0;
  const zoom = factor => {
    const r = v.rig;
    if (!r) return;
    r.tDist = Math.max(r.minDist, Math.min(r.maxDist, r.tDist * factor));
  };
  c.addEventListener('pointerdown', e => {
    try { c.setPointerCapture?.(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchD = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  c.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (pointers.size === 1) {
      const r = v.rig;
      if (!r) return;
      const dx = cur.x - prev.x, dy = cur.y - prev.y;
      r.tAz -= dx * 0.0065;
      r.tEl = Math.max(r.minEl, Math.min(r.maxEl, r.tEl + dy * 0.0065));
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchD > 0 && d > 0) zoom(pinchD / d);
      pinchD = d;
    }
  });
  const end = e => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchD = 0;
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  c.addEventListener('pointerleave', end);
  c.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });
  c.addEventListener('dblclick', () => resetRig(v));
}

// ---------- 沉浸视角：把场景放大到全屏，自由进入、穿梭 ----------
let immersiveKey = null;
const IMMERSIVE_TITLES = {
  universe: '① 宇宙级别 · 三维星系深场（模型示意）',
  galaxy: '② 银河系级别 · 三维银河与太阳轨道（模型参数）',
  solar: '③ 太阳系级别 · 七政与地球（真实历表）'
};

function enterImmersive(key) {
  const v = st.views && st.views[key];
  const overlay = el('cosmicImmersive'), stage = el('immersiveStage');
  if (!v || !overlay || !stage) return false;
  if (immersiveKey) exitImmersive();
  if (!v.homeParent) v.homeParent = { parent: v.canvas.parentElement, next: v.canvas.nextSibling };
  immersiveKey = key;
  stage.appendChild(v.canvas);
  overlay.hidden = false;
  document.body.classList.add('immersive-open');
  const t = el('immersiveTitle');
  if (t) t.textContent = IMMERSIVE_TITLES[key] || '沉浸视角';
  // 进入时保持当前机位，确保整个场景先完整可见；之后由用户自由缩放穿梭
  ensureLoop();
  return true;
}

function exitImmersive() {
  if (!immersiveKey) return false;
  const v = st.views && st.views[immersiveKey];
  if (v && v.homeParent && v.homeParent.parent) {
    v.homeParent.parent.insertBefore(v.canvas, v.homeParent.next || null);
    v.homeParent = null;
  }
  const overlay = el('cosmicImmersive');
  if (overlay) overlay.hidden = true;
  document.body.classList.remove('immersive-open');
  immersiveKey = null;
  return true;
}

// ---------- ① 太阳系：三维七政 + 地球 ----------
function buildSolar(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 2, 0.1, 500);
  camera.position.set(0, 27, 49);
  camera.lookAt(0, 0, 0);

  scene.add(makeStarfield(900, 90, 210, 0.55, 2024, 0.9));
  scene.add(new THREE.AmbientLight(0x4a5c70, 0.85));
  const sunLight = new THREE.PointLight(0xfff0d4, 2.1, 0);
  scene.add(sunLight);

  // 太阳：亮核 + 双层辉光
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 40, 28),
    new THREE.MeshBasicMaterial({ color: 0xffd98c })
  );
  scene.add(sun);
  const gt = glowTexture(true);
  const glowA = new THREE.Sprite(new THREE.SpriteMaterial({
    map: gt, color: 0xffe3a8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
  }));
  glowA.scale.set(17, 17, 1); scene.add(glowA);
  const glowB = new THREE.Sprite(new THREE.SpriteMaterial({
    map: gt, color: 0xffc97a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.42
  }));
  glowB.scale.set(40, 40, 1); scene.add(glowB);
  const sunLabel = labelSprite('太阳', 26, 0.8, '#ffe9bd');
  sunLabel.position.set(0, -4.2, 0);
  scene.add(sunLabel);

  // 轨道线（压缩显示半径）
  for (const p of SOLAR_BODIES) {
    const pts = [];
    const N = 180;
    for (let i = 0; i <= N; i++) {
      const a = i / N * TAU;
      pts.push(new THREE.Vector3(Math.cos(a) * p.orbit, 0, Math.sin(a) * p.orbit));
    }
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x4a6a82, transparent: true, opacity: p.key === 'Earth' ? 0.55 : 0.32 })
    );
    scene.add(line);
  }

  // 行星
  const bodies = [];
  SOLAR_BODIES.forEach((p, idx) => {
    const grp = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(p.r, 30, 22),
      new THREE.MeshStandardMaterial({ map: planetTexture(p.key.toLowerCase()), roughness: 0.95, metalness: 0 })
    );
    grp.add(mesh);
    const lbl = labelSprite(p.name, 21, 0.68, '#d4e4f0');
    lbl.position.set(0, p.r + 1.25, 0);
    grp.add(lbl);
    if (p.key === 'Saturn') {
      for (const [ri, ro, op] of [[1.45, 1.78, 0.55], [1.84, 2.16, 0.42], [2.24, 2.42, 0.24]]) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(p.r * ri, p.r * ro, 72),
          new THREE.MeshBasicMaterial({ color: 0xd9c69b, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false })
        );
        ring.rotation.x = -Math.PI / 2 + 0.24;
        ring.rotation.z = 0.12;
        grp.add(ring);
      }
    }
    grp.userData.spin = 0.8 + idx * 0.12;
    scene.add(grp);
    bodies.push({ def: p, group: grp, mesh });
  });

  // 月球
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 18, 14),
    new THREE.MeshStandardMaterial({ map: planetTexture('moon'), roughness: 1, metalness: 0 })
  );
  scene.add(moon);
  const moonLabel = labelSprite('月', 19, 0.55, '#dbe6ef');
  scene.add(moonLabel);

  return { canvas, renderer, scene, camera, bodies, moon, moonLabel, last: null };
}

function updateSolar(v, simDate) {
  const A = astro();
  if (!A || !A.HelioVector || !A.Rotation_EQJ_ECL) return null;
  try {
    const rot = A.Rotation_EQJ_ECL();
    let earthPos = null, rAU = null;
    for (const b of v.bodies) {
      const vec = A.RotateVector(rot, A.HelioVector(A.Body[b.def.key], simDate));
      const len = Math.hypot(vec.x, vec.y, vec.z) || 1;
      const r = b.def.orbit;
      // 黄道坐标 (x,y,z) → 场景 (x, z, y)：黄道面落在 XZ 平面
      b.group.position.set(vec.x / len * r, vec.z / len * r, vec.y / len * r);
      b.mesh.rotation.y = (simDate.getTime() / DAY_MS) * b.group.userData.spin % TAU;
      if (b.def.key === 'Earth') { earthPos = b.group.position; rAU = len; }
    }
    const gm = A.EclipticGeoMoon(simDate);
    const lat = (gm.lat || 0) * RAD, lon = gm.lon * RAD;
    const dir = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
    if (earthPos) {
      const mp = earthPos.clone().addScaledVector(dir, 1.8);
      v.moon.position.copy(mp);
      v.moonLabel.position.copy(mp).add(new THREE.Vector3(0, 0.62, 0));
    }
    const pa = A.MoonPhase(simDate);
    const info = { rAU, distKm: rAU * AU_KM, phaseAngle: pa, illum: (1 - Math.cos(pa * RAD)) / 2 };
    v.last = info;
    return info;
  } catch (err) {
    return null;
  }
}

// ---------- ② 银河系：三维旋臂星系 ----------
function buildGalaxy(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 2, 0.1, 500);
  camera.position.set(0, 17, 27);
  camera.lookAt(0, 0, 0);
  scene.add(makeStarfield(520, 70, 160, 0.55, 77, 0.85));

  const galaxy = new THREE.Group();
  scene.add(galaxy);

  const rnd = rng(2024);
  const ARMS = 4;
  // 旋臂 + 盘面恒星粒子
  const diskN = 5200;
  const dPos = new Float32Array(diskN * 3);
  const dCol = new Float32Array(diskN * 3);
  const col = new THREE.Color();
  for (let i = 0; i < diskN; i++) {
    const r = 1.2 + Math.pow(rnd(), 0.62) * 16.4;
    let th;
    if (rnd() < 0.74) {
      const arm = Math.floor(rnd() * ARMS);
      th = arm * (TAU / ARMS) + Math.log(r / 1.2) * 1.65 + gauss(rnd) * 0.17;
    } else {
      th = rnd() * TAU;
    }
    dPos[i * 3] = Math.cos(th) * r;
    dPos[i * 3 + 1] = gauss(rnd) * (0.22 + (r < 3.5 ? 0.55 : 0.08));
    dPos[i * 3 + 2] = Math.sin(th) * r;
    const warm = rnd() < (r < 5 ? 0.45 : 0.16);
    if (warm) col.setHSL(0.09 + rnd() * 0.03, 0.55, 0.62 + rnd() * 0.18);
    else col.setHSL(0.58 + rnd() * 0.05, 0.35 + rnd() * 0.25, 0.62 + rnd() * 0.28);
    const b = 0.5 + rnd() * 0.5;
    dCol[i * 3] = col.r * b; dCol[i * 3 + 1] = col.g * b; dCol[i * 3 + 2] = col.b * b;
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  galaxy.add(new THREE.Points(dGeo, new THREE.PointsMaterial({
    size: 0.38, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
  })));

  // 核球
  const bN = 1100;
  const bPos = new Float32Array(bN * 3);
  const bCol = new Float32Array(bN * 3);
  for (let i = 0; i < bN; i++) {
    const r = Math.abs(gauss(rnd)) * 1.6;
    const u = rnd() * 2 - 1, th = rnd() * TAU, s = Math.sqrt(1 - u * u);
    bPos[i * 3] = Math.cos(th) * s * r;
    bPos[i * 3 + 1] = u * r * 0.55;
    bPos[i * 3 + 2] = Math.sin(th) * s * r;
    col.setHSL(0.1, 0.55, 0.68 + rnd() * 0.2);
    const b = 0.45 + rnd() * 0.4;
    bCol[i * 3] = col.r * b; bCol[i * 3 + 1] = col.g * b; bCol[i * 3 + 2] = col.b * b;
  }
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
  galaxy.add(new THREE.Points(bGeo, new THREE.PointsMaterial({
    size: 0.58, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
  })));

  // 晕星
  const hN = 260;
  const hPos = new Float32Array(hN * 3);
  for (let i = 0; i < hN; i++) {
    const r = 4 + rnd() * 17, u = rnd() * 2 - 1, th = rnd() * TAU, s = Math.sqrt(1 - u * u);
    hPos[i * 3] = Math.cos(th) * s * r;
    hPos[i * 3 + 1] = u * r * 0.6;
    hPos[i * 3 + 2] = Math.sin(th) * s * r;
  }
  const hGeo = new THREE.BufferGeometry();
  hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  galaxy.add(new THREE.Points(hGeo, new THREE.PointsMaterial({
    size: 0.5, color: 0x9fb7d8, map: starTexture(), transparent: true, opacity: 0.5,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  })));

  // 核球辉光
  const gtex = glowTexture(true);
  const coreA = new THREE.Sprite(new THREE.SpriteMaterial({
    map: gtex, color: 0xffe0a8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
  }));
  coreA.scale.set(8.5, 8.5, 1); galaxy.add(coreA);
  const coreB = new THREE.Sprite(new THREE.SpriteMaterial({
    map: gtex, color: 0xffc37a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4
  }));
  coreB.scale.set(19, 19, 1); galaxy.add(coreB);

  // 星云斑（恒星形成区）
  const cloudTex = softCloudTexture();
  const rnd2 = rng(4242);
  for (let i = 0; i < 9; i++) {
    const r = 4 + rnd2() * 11;
    const arm = Math.floor(rnd2() * ARMS);
    const th = arm * (TAU / ARMS) + Math.log(r / 1.2) * 1.65 + (rnd2() - 0.5) * 0.4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTex,
      color: i % 3 === 0 ? 0x6a86c8 : (i % 3 === 1 ? 0xb27ba6 : 0x4f8fb5),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.17
    }));
    sp.position.set(Math.cos(th) * r, gauss(rnd2) * 0.2, Math.sin(th) * r);
    const sz = 3.4 + rnd2() * 3.8;
    sp.scale.set(sz, sz, 1);
    galaxy.add(sp);
  }

  // 太阳系标记（位于猎户臂附近，约 8 kpc ≈ 半径 0.53 处）
  const sunR = 9.3;
  const sunTh = Math.log(sunR / 1.2) * 1.65;
  const sunPos = new THREE.Vector3(Math.cos(sunTh) * sunR, 0.22, Math.sin(sunTh) * sunR);
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(false), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
  }));
  sunGlow.position.copy(sunPos);
  sunGlow.scale.set(2.6, 2.6, 1);
  galaxy.add(sunGlow);
  const sunDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff5d8 })
  );
  sunDot.position.copy(sunPos);
  galaxy.add(sunDot);
  const sunLbl = labelSprite('太阳系', 22, 0.62, '#d9f0f6');
  sunLbl.position.copy(sunPos).add(new THREE.Vector3(0, 1.55, 0));
  galaxy.add(sunLbl);

  return { canvas, renderer, scene, camera, galaxy, sunPos };
}

// ---------- ③ 宇宙级：三维星系深场 ----------
function buildUniverse(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 2, 0.1, 600);
  camera.position.set(0, 9, 35);
  camera.lookAt(0, 0, 0);
  scene.add(makeStarfield(850, 80, 200, 0.5, 909, 0.8));

  // 淡淡的宇宙网背景云雾
  const cloudTex = softCloudTexture();
  const rnd = rng(9091);
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTex, color: i % 2 ? 0x384f8f : 0x5a3a72, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.13
    }));
    sp.position.set((rnd() * 2 - 1) * 22, (rnd() * 2 - 1) * 10, (rnd() * 2 - 1) * 14 - 4);
    const sz = 20 + rnd() * 16;
    sp.scale.set(sz, sz, 1);
    scene.add(sp);
  }

  // 宇宙网节点（团簇）
  const nodes = [];
  for (let i = 0; i < 14; i++) {
    const u = rnd() * 2 - 1, th = rnd() * TAU, s = Math.sqrt(1 - u * u);
    const r = 4 + rnd() * 18;
    nodes.push(new THREE.Vector3(Math.cos(th) * s * r, u * r * 0.6, Math.sin(th) * s * r));
  }

  const COUNT = 520;
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({
    map: galaxySpriteTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);

  const palette = [0xfff3dd, 0xdbe6ff, 0xffe1c2, 0xc7d4ff, 0xfff0cf, 0xf3d9c9];
  const seeds = [];
  for (let i = 0; i < COUNT; i++) {
    let p;
    if (i < 150) {
      const n = nodes[Math.floor(rnd() * nodes.length)];
      p = new THREE.Vector3(n.x + gauss(rnd) * 2.4, n.y + gauss(rnd) * 1.8, n.z + gauss(rnd) * 2.4);
    } else {
      const a = nodes[Math.floor(rnd() * nodes.length)];
      const b = nodes[Math.floor(rnd() * nodes.length)];
      const t = 0.15 + rnd() * 0.85;
      p = new THREE.Vector3(
        a.x + (b.x - a.x) * t + gauss(rnd) * 1.4,
        a.y + (b.y - a.y) * t + gauss(rnd) * 1.0,
        a.z + (b.z - a.z) * t + gauss(rnd) * 1.4
      );
    }
    const c = new THREE.Color(palette[Math.floor(rnd() * palette.length)]);
    seeds.push({
      base: p,
      offset: rnd(),
      size: 0.55 + rnd() * 1.15,
      aspect: 0.65 + rnd() * 0.7,
      rot: rnd() * TAU,
      color: c,
      bright: 0.55 + rnd() * 0.45
    });
  }

  return {
    canvas, renderer, scene, camera, mesh, seeds,
    dummy: new THREE.Object3D(),
    _v: new THREE.Vector3(),
    _q: new THREE.Quaternion(),
    _zAxis: new THREE.Vector3(0, 0, 1),
    _c: new THREE.Color(),
    phase: 0
  };
}

const _camQ = new THREE.Quaternion();
function updateUniverse(v, phase) {
  v.phase = phase;
  v.camera.getWorldQuaternion(_camQ);
  const mesh = v.mesh;
  for (let i = 0; i < v.seeds.length; i++) {
    const s = v.seeds[i];
    const z = frac(phase + s.offset);
    const f = 0.45 + 1.05 * z;
    v._v.copy(s.base).multiplyScalar(f);
    v._q.setFromAxisAngle(v._zAxis, s.rot);
    v._q.premultiply(_camQ);
    const sz = s.size * (0.42 + 0.8 * Math.pow(z, 0.7));
    v.dummy.position.copy(v._v);
    v.dummy.quaternion.copy(v._q);
    v.dummy.scale.set(sz * s.aspect, sz, 1);
    v.dummy.updateMatrix();
    mesh.setMatrixAt(i, v.dummy.matrix);
    const fade = Math.sin(Math.PI * z);
    const b = fade * fade * s.bright;
    v._c.copy(s.color).multiplyScalar(b);
    mesh.setColorAt(i, v._c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

// ---------- 状态与主循环 ----------
const st = {
  ready: false,
  anchorMs: null,
  lastDateMs: null,
  elapsedMs: 0,
  paused: false,
  lastFrame: 0,
  lastDraw: 0,
  lastTextAt: 0,
  rafId: 0,
  views: null,
  debug: {}
};

function init() {
  if (typeof window === 'undefined' || !window.THREE) return false;
  const cU = document.getElementById('scaleUniverseCanvas');
  const cG = document.getElementById('scaleGalaxyCanvas');
  const cS = document.getElementById('scaleSolarCanvas');
  if (!cU || !cG || !cS) return false;
  try {
    st.views = {
      universe: buildUniverse(cU),
      galaxy: buildGalaxy(cG),
      solar: buildSolar(cS)
    };
  } catch (err) {
    console.warn('[cosmic-scales] WebGL init failed', err);
    st.views = null;
    return false;
  }
  makeRig(st.views.universe, { minDist: 8, maxDist: 170, minEl: -1.4, maxEl: 1.4 });
  makeRig(st.views.galaxy, { minDist: 11, maxDist: 130, minEl: -1.4, maxEl: 1.4 });
  makeRig(st.views.solar, { minDist: 6, maxDist: 150, minEl: -1.45, maxEl: 1.45 });
  for (const v of Object.values(st.views)) bindControls(v);

  document.querySelectorAll('[data-scale-enter]').forEach(btn => {
    btn.addEventListener('click', () => enterImmersive(btn.dataset.scaleEnter));
  });
  const closeBtn = el('immersiveClose');
  if (closeBtn) closeBtn.addEventListener('click', exitImmersive);
  const resetBtn = el('immersiveReset');
  if (resetBtn) resetBtn.addEventListener('click', () => { if (immersiveKey) resetRig(st.views[immersiveKey]); });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && immersiveKey) exitImmersive(); });

  const layer = document.getElementById('layerCosmic');
  if (layer) layer.addEventListener('toggle', () => { if (layer.open) ensureLoop(); });
  st.ready = true;
  return true;
}

const el = id => document.getElementById(id);

function updateText(simDate, g) {
  const sec = st.elapsedMs / 1000;
  const uRead = el('scaleUniverseReadout');
  if (uRead) {
    uRead.textContent = `推演 +${(sec * SCALE_SPEEDS.universeGyrPerSec * 10).toFixed(1)} 亿年 · 宇宙年龄约 138 亿年 · 可观测宇宙直径约 930 亿光年 · 三维星系深场随膨胀彼此远离（示意）`;
  }
  const gRead = el('scaleGalaxyReadout');
  if (gRead) {
    gRead.textContent = `推演 +${(sec * SCALE_SPEEDS.galaxyMyrPerSec).toFixed(0)} 百万年 · 太阳距银心约 ${GALACTIC_MODEL.centerDistanceKpc.toFixed(1)} kpc（约 2.6 万光年）· 速度约 ${GALACTIC_MODEL.circularSpeedKms} km/s · 周期约 ${(GALACTIC_MODEL.orbitalPeriodMyr / 100).toFixed(1)} 亿年（模型参数）`;
  }
  const sRead = el('scaleSolarReadout');
  if (sRead && g) {
    const pa = g.phaseAngle;
    const name = pa < 15 || pa > 345 ? '朔（新月）'
      : (Math.abs(pa - 180) < 15 ? '望（满月）' : (pa < 180 ? '盈' : '亏'));
    const ds = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(simDate);
    sRead.textContent = `推演时刻 ${ds} · 日地距离 ${g.rAU.toFixed(3)} AU（约 ${Math.round(g.distKm).toLocaleString('zh-CN')} km）· 月相 ${name} ${(g.illum * 100).toFixed(0)}% · 七政按真实黄经`;
  }
  const clk = el('scaleClock');
  if (clk) {
    clk.textContent = st.paused
      ? '推演已暂停（跟随全局时间暂停）'
      : `推演进行中 · 太阳系 1 秒 ≈ ${SCALE_SPEEDS.solarDaysPerSec} 天 · 银河系 1 秒 ≈ ${SCALE_SPEEDS.galaxyMyrPerSec} 百万年 · 宇宙级 1 秒 ≈ ${(SCALE_SPEEDS.universeGyrPerSec * 10).toFixed(0)} 亿年`;
  }
  const status = el('cosmicStatus');
  if (status) status.textContent = st.paused ? '推演暂停' : '三尺度运转';
}

function drawAll(now) {
  const v = st.views;
  if (!v) return;
  const sec = st.elapsedMs / 1000;
  const anchorMs = st.anchorMs;

  // ① 宇宙级：三维星系深场随膨胀外流
  const pU = frac(yearFrac(anchorMs) + sec * SCALE_SPEEDS.universeGyrPerSec / 13.8);
  const vu = v.universe;
  resizeView(vu);
  applyRig(vu);
  updateUniverse(vu, pU);
  vu.renderer.render(vu.scene, vu.camera);

  // ② 银河系：三维旋臂星系旋转
  const gPhi = TAU * frac(yearFrac(anchorMs) + sec * SCALE_SPEEDS.galaxyMyrPerSec / GALACTIC_MODEL.orbitalPeriodMyr);
  const vg = v.galaxy;
  resizeView(vg);
  applyRig(vg);
  vg.galaxy.rotation.y = gPhi;
  vg.renderer.render(vg.scene, vg.camera);

  // ③ 太阳系：真实历表位置 + 太阳光照
  const simMs = anchorMs + st.elapsedMs * (SCALE_SPEEDS.solarDaysPerSec * DAY_MS / 1000);
  const simDate = new Date(simMs);
  const vs = v.solar;
  resizeView(vs);
  applyRig(vs);
  const g = updateSolar(vs, simDate);
  vs.renderer.render(vs.scene, vs.camera);

  if (now - st.lastTextAt > 250) {
    updateText(simDate, g);
    st.lastTextAt = now;
  }
  st.debug = {
    galaxyAngle: vg.galaxy.rotation.y,
    universePhase: pU,
    solarSimMs: simMs,
    planets: vs.bodies.map(b => ({
      name: b.def.name,
      pos: [+b.group.position.x.toFixed(3), +b.group.position.y.toFixed(3), +b.group.position.z.toFixed(3)]
    }))
  };
}

function frame(now) {
  st.rafId = 0;
  const layer = el('layerCosmic');
  if (!layer || (!layer.open && !immersiveKey)) return;
  const dt = st.lastFrame ? Math.min(200, Math.max(0, now - st.lastFrame)) : 0;
  st.lastFrame = now;
  if (!st.paused) st.elapsedMs += dt;
  if (now - st.lastDraw >= 33) {
    st.lastDraw = now;
    drawAll(now);
  }
  st.rafId = requestAnimationFrame(frame);
}

function ensureLoop() {
  if (st.rafId) return;
  st.lastFrame = 0;
  st.lastDraw = 0;
  st.rafId = requestAnimationFrame(frame);
}

// 供 main.js 在每次状态渲染时调用：d 为当前全局时间（Date）。
// d 出现大幅跳变（>4s）视为用户改时/回到此刻，重置推演起点为新的时刻；
// 正常 live tick（约 1s）不重置，动画连续推进。
export function renderCosmicScales(d, opts = {}) {
  if (!st.ready && !init()) return;
  const ms = d instanceof Date ? d.getTime() : Number(d);
  if (!Number.isFinite(ms)) return;
  if (st.anchorMs == null || Math.abs(ms - st.lastDateMs) > 4000) {
    st.anchorMs = ms;
    st.elapsedMs = 0;
    st.lastFrame = 0;
    st.lastDraw = 0;
    st.lastTextAt = 0;
  }
  st.lastDateMs = ms;
  const paused = !!(opts && opts.paused);
  if (paused !== st.paused) {
    st.paused = paused;
    st.lastFrame = 0;
    st.lastTextAt = 0;
  }
  const layer = el('layerCosmic');
  if (layer && layer.open) ensureLoop();
}

// 供端到端测试读取内部推演状态（不影响页面行为）
if (typeof window !== 'undefined') {
  window.__cosmicScales = {
    snapshot() {
      const vg = st.views && st.views.galaxy;
      return {
        ready: st.ready,
        paused: st.paused,
        elapsedMs: st.elapsedMs,
        galaxyAngle: vg ? vg.galaxy.rotation.y : null,
        universePhase: st.debug.universePhase != null ? st.debug.universePhase : 0,
        solarSimMs: st.debug.solarSimMs || null,
        planets: st.debug.planets || [],
        canvases: ['scaleUniverseCanvas', 'scaleGalaxyCanvas', 'scaleSolarCanvas'].map(id => {
          const c = document.getElementById(id);
          return c ? [c.width, c.height] : null;
        }),
        rigs: st.views ? Object.fromEntries(Object.entries(st.views).map(([k, v]) => [k, v.rig ? {
          az: +v.rig.az.toFixed(3), el: +v.rig.el.toFixed(3), dist: +v.rig.dist.toFixed(2),
          tDist: +v.rig.tDist.toFixed(2),
          defAz: +v.rig.def.az.toFixed(3), defEl: +v.rig.def.el.toFixed(3), defDist: +v.rig.def.dist.toFixed(2),
          minDist: v.rig.minDist, maxDist: v.rig.maxDist
        } : null])) : null,
        immersive: immersiveKey
      };
    }
  };
}
