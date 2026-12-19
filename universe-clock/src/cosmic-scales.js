// V2.2.0 宇宙尺度层：三尺度真实视角（WebGL / Three.js）
// ① 宇宙级别：三维星系深场与宇宙膨胀（示意）
// ② 银河系级别：三维旋臂星系（粒子/星云/核球辉光）+ 太阳绕银心（模型推演）
// ③ 太阳系级别：完整太阳系（八大行星 + 冥王星、主要卫星、小行星带、柯伊伯带、哈雷彗星），
//    行星位置取自真实历表（HelioVector）；椭圆轨道/轴倾角/自转/两档尺度；可点击聚焦并看真实数据
// 三景仍以全局时间（现实时刻或探索时刻）为推演起点，随现实时钟持续运转；
// 界面明示各尺度示意加速；暂停全局时间则推演冻结。银河/宇宙为模型示意，不冒充实测。

import { GALACTIC_MODEL } from './cosmic-location.js?v=2.2.0';
import {
  PLANETS, MOONS, SOLAR_SCALE_MODES, COMET,
  orbitSamplesAU, cometOrbitSamplesAU, cometPositionAU, toScene, bodyFacts, AU_KM as AU_KM_SS
} from './solar-system.js?v=2.2.0';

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

// 太阳系天体数据（轨道要素/物理参数/卫星/尺度模式）见 ./solar-system.js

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
    } else if (kind === 'uranus') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#a9e6ea'); g.addColorStop(0.5, '#8fd8e0'); g.addColorStop(1, '#7cc9d4');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 5) {
        ctx.globalAlpha = 0.16 + rnd() * 0.18;
        ctx.fillStyle = rnd() > 0.5 ? '#d6f4f6' : '#6fb9c6';
        ctx.fillRect(0, y, W, 3);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 10; i++) blob(ctx, rnd() * W, rnd() * H, 14 + rnd() * 20, 3 + rnd() * 4, '#e6fbfc', 0.2);
    } else if (kind === 'neptune') {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#3a63c4'); g.addColorStop(0.5, '#2a4fb0'); g.addColorStop(1, '#223f92');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 4) {
        ctx.globalAlpha = 0.2 + rnd() * 0.22;
        ctx.fillStyle = rnd() > 0.5 ? '#6f96e8' : '#1c357c';
        ctx.fillRect(0, y, W, 3);
      }
      ctx.globalAlpha = 1;
      blob(ctx, W * 0.62, H * 0.6, 18, 9, '#16296b', 0.85);
      for (let i = 0; i < 8; i++) blob(ctx, rnd() * W, H * 0.35 + rnd() * H * 0.2, 14 + rnd() * 16, 2 + rnd() * 2, '#e8f1ff', 0.35);
    } else if (kind === 'pluto') {
      ctx.fillStyle = '#b09a80'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 22; i++) blob(ctx, rnd() * W, rnd() * H, 10 + rnd() * 22, 6 + rnd() * 10, i % 2 ? '#8a6f58' : '#cbb99e', 0.42);
      blob(ctx, W * 0.55, H * 0.58, 26, 16, '#ecdfcc', 0.75);
      blob(ctx, W * 0.46, H * 0.66, 12, 8, '#d9c7a9', 0.6);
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
  sp.userData.baseScale = { x: w * k, y: h * k };
  sp.renderOrder = 10;
  return sp;
}

// 让标签在屏幕上维持相对稳定的视觉占比（随相机距离缩放），近看不会糊满屏、远看不会缩成点
function fitLabel(sp, dist, frac) {
  if (!sp || !sp.userData || !sp.userData.baseScale) return;
  const targetH = 2 * Math.tan(21 * RAD) * Math.max(0.05, dist) * frac;
  const f = Math.max(0.03, Math.min(14, targetH / sp.userData.baseScale.y));
  sp.scale.set(sp.userData.baseScale.x * f, sp.userData.baseScale.y * f, 1);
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
  v.rig = { az, el, dist, tAz: az, tEl: el, tDist: dist, def: { az, el, dist }, minDist, maxDist, minEl, maxEl, target: new THREE.Vector3(0, 0, 0) };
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
  const t = r.target || ZERO3;
  v.camera.position.set(t.x + r.dist * ce * Math.sin(r.az), t.y + r.dist * Math.sin(r.el), t.z + r.dist * ce * Math.cos(r.az));
  v.camera.lookAt(t.x, t.y, t.z);
  v.camera.updateMatrixWorld();
}

function resetRig(v) {
  const r = v.rig;
  if (!r) return;
  if (v.focusKey) {
    if (st.views && v === st.views.galaxy) clearGalaxyFocus(v);
    else clearSolarFocus(v);
  }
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
  galaxy: '② 银河系级别 · 三维棒旋银河（模型参数）',
  solar: '③ 太阳系级别 · 完整太阳系（真实历表）'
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
  if (key === 'solar' && v.focusKey) {
    const fb = v.bodies.find(b => b.def.key === v.focusKey);
    if (t) t.textContent = `③ 太阳系级别 · 聚焦 ${v.focusKey === 'Sun' ? '太阳' : (fb ? fb.def.name : v.focusKey)}`;
  } else if (key === 'galaxy' && v.focusKey && GALAXY_CARDS[v.focusKey]) {
    if (t) t.textContent = `② 银河系级别 · ${GALAXY_CARDS[v.focusKey].title}`;
  }
  const igv = el('immersiveGalaxyView');
  if (igv) {
    igv.hidden = key !== 'galaxy';
    igv.textContent = `视角：${GALAXY_VIEW_PRESETS[galaxyViewIdx].name} ⇄`;
  }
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
  const igv = el('immersiveGalaxyView');
  if (igv) igv.hidden = true;
  document.body.classList.remove('immersive-open');
  immersiveKey = null;
  return true;
}

// ---------- ① 太阳系：完整太阳系（八大行星 + 冥王星 + 卫星 + 小行星带 + 柯伊伯带 + 哈雷彗星） ----------
const SOLAR_BELT_PALETTE = ['#9a8f82', '#b3a796', '#7f766c', '#c9bda9'];
const SOLAR_KUIPER_PALETTE = ['#9fb8cc', '#c7d6e2', '#8aa4b8', '#b7c8d6'];
const ZERO3 = new THREE.Vector3(0, 0, 0);

function makeBelt(count, aMin, aMax, thick, seed, palette, sizes) {
  const rnd = rng(seed);
  const dirs = new Float32Array(count * 3);
  const radiiAU = new Float32Array(count);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = aMin + (aMax - aMin) * Math.pow(rnd(), 0.85);
    const th = rnd() * TAU;
    const y = (rnd() - 0.5) * thick * (0.5 + rnd());
    const x = Math.cos(th) * a, z = Math.sin(th) * a;
    const r = Math.hypot(x, y, z) || 1;
    dirs[i * 3] = x / r; dirs[i * 3 + 1] = y / r; dirs[i * 3 + 2] = z / r;
    radiiAU[i] = r;
    c.set(palette[(rnd() * palette.length) | 0]);
    const b = 0.55 + rnd() * 0.45;
    col[i * 3] = c.r * b; col[i * 3 + 1] = c.g * b; col[i * 3 + 2] = c.b * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: sizes.comp, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, opacity: 0.9
  });
  const points = new THREE.Points(geo, mat);
  points.userData = { dirs, radiiAU, sizes };
  return points;
}

function scaleBelt(points, mode) {
  if (!points) return;
  const S = SOLAR_SCALE_MODES[mode];
  const pos = points.geometry.attributes.position;
  const { dirs, radiiAU, sizes } = points.userData;
  for (let i = 0; i < radiiAU.length; i++) {
    const r = S.rAU(radiiAU[i]);
    pos.array[i * 3] = dirs[i * 3] * r;
    pos.array[i * 3 + 1] = dirs[i * 3 + 1] * r;
    pos.array[i * 3 + 2] = dirs[i * 3 + 2] * r;
  }
  pos.needsUpdate = true;
  points.material.size = mode === 'true' ? sizes.true : sizes.comp;
}

function buildSolarOrbits(v, mode) {
  while (v.orbits.children.length) {
    const ch = v.orbits.children.pop();
    if (ch.geometry) ch.geometry.dispose();
    if (ch.material) ch.material.dispose();
  }
  const addLine = (samples, color, opacity) => {
    const pts = samples.map(p => {
      const sp = toScene(p, mode);
      return new THREE.Vector3(sp.x, sp.y, sp.z);
    });
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity })
    );
    v.orbits.add(line);
    return line;
  };
  for (const def of PLANETS) {
    const isEarth = def.key === 'Earth';
    const isPluto = def.key === 'Pluto';
    addLine(orbitSamplesAU(def, 160), isEarth ? 0x6fa7c8 : (isPluto ? 0x4d5a6b : 0x3f5f7a), isEarth ? 0.62 : (isPluto ? 0.38 : 0.34));
  }
  v.comet.orbitLine = addLine(cometOrbitSamplesAU(240), 0x7fb4d8, 0.28);
}

function buildSolar(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 2, 0.06, 2600);
  camera.position.set(0, 42, 88);
  camera.lookAt(0, 0, 0);

  scene.add(makeStarfield(1100, 160, 420, 0.9, 2024, 0.9));
  scene.add(new THREE.AmbientLight(0x4a5c70, 0.85));
  const sunLight = new THREE.PointLight(0xfff0d4, 2.1, 0, 0);
  scene.add(sunLight);

  // 太阳（几何按单位半径，比例随尺度模式调整）
  const sunGrp = new THREE.Group();
  const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.MeshBasicMaterial({ color: 0xffd98c }));
  sunGrp.add(sunMesh);
  const gt = glowTexture(true);
  const glowA = new THREE.Sprite(new THREE.SpriteMaterial({
    map: gt, color: 0xffe3a8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
  }));
  const glowB = new THREE.Sprite(new THREE.SpriteMaterial({
    map: gt, color: 0xffc97a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.42
  }));
  sunGrp.add(glowA); sunGrp.add(glowB);
  scene.add(sunGrp);
  const sunLabel = labelSprite('太阳', 26, 0.8, '#ffe9bd');
  scene.add(sunLabel);

  // 轨道线容器
  const orbits = new THREE.Group();
  scene.add(orbits);

  // 小行星带（2.06–3.3 AU）与柯伊伯带（32–50 AU）
  const belt = makeBelt(1700, 2.06, 3.3, 0.22, 771, SOLAR_BELT_PALETTE, { comp: 0.27, true: 0.42 });
  const kuiper = makeBelt(1500, 32, 50, 3.2, 442, SOLAR_KUIPER_PALETTE, { comp: 0.32, true: 0.62 });
  scene.add(belt); scene.add(kuiper);

  // 行星
  const bodies = [];
  const pickables = [];
  PLANETS.forEach((def, idx) => {
    const grp = new THREE.Group();
    const vis = new THREE.Group();
    const tilt = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 24),
      new THREE.MeshStandardMaterial({ map: planetTexture(def.key.toLowerCase()), roughness: 0.95, metalness: 0 })
    );
    mesh.userData.bodyKey = def.key;
    tilt.add(mesh);
    // 土星环（三带）/ 天王星薄环
    if (def.key === 'Saturn') {
      for (const [ri, ro, op] of [[1.35, 1.72, 0.55], [1.8, 2.14, 0.42], [2.22, 2.42, 0.22]]) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(ri, ro, 80),
          new THREE.MeshBasicMaterial({ color: 0xd9c69b, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false })
        );
        ring.rotation.x = Math.PI / 2;
        tilt.add(ring);
      }
    }
    if (def.key === 'Uranus') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.7, 1.86, 64),
        new THREE.MeshBasicMaterial({ color: 0xbfe9ef, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = Math.PI / 2;
      tilt.add(ring);
    }
    // 轴倾角：倾斜自转轴（视觉上用 z 轴倾斜表示）
    tilt.rotation.z = def.tiltDeg * RAD;
    vis.add(tilt);
    // 大气辉光
    if (def.glow > 0) {
      const gp = glowTexture(false);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: gp, color: def.glowColor || 0xbfe4ff, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: def.glow * 0.55
      }));
      halo.scale.set(3.4, 3.4, 1);
      vis.add(halo);
    }
    grp.add(vis);
    const lbl = labelSprite(def.name, 20, def.key === 'Pluto' ? 0.56 : 0.62, '#d4e4f0');
    grp.add(lbl);
    // 卫星
    const moons = [];
    for (const md of (MOONS[def.key] || [])) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshStandardMaterial({ color: md.color, roughness: 1, metalness: 0 })
      );
      const mLabel = labelSprite(md.name, 13, 0.4, '#b9cad8');
      grp.add(m); grp.add(mLabel);
      moons.push({ def: md, mesh: m, label: mLabel, angle0: 0.7 + idx * 1.31 + moons.length * 1.93, radius: 0.1, orbitR: 1 });
    }
    scene.add(grp);
    bodies.push({ def, group: grp, vis, tilt, mesh, label: lbl, moons, radius: def.rComp });
    pickables.push(mesh);
  });
  sunMesh.userData.bodyKey = 'Sun';
  pickables.push(sunMesh);

  // 哈雷彗星：核 + 背日彗尾（两层锥）+ 轨道线
  const cometGrp = new THREE.Group();
  const cometDot = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(true), color: 0xdff3ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
  }));
  cometDot.scale.set(1.5, 1.5, 1);
  cometGrp.add(cometDot);
  const tailGeo = new THREE.ConeGeometry(0.5, 1, 12, 1, true);
  tailGeo.translate(0, -0.5, 0); // 顶点在原点，底沿 -y 方向展开
  const tailMat = new THREE.MeshBasicMaterial({
    color: 0x9fd6ff, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide
  });
  const cometTail = new THREE.Mesh(tailGeo, tailMat);
  const cometTail2 = new THREE.Mesh(tailGeo, tailMat.clone());
  cometTail2.material.opacity = 0.12;
  cometGrp.add(cometTail); cometGrp.add(cometTail2);
  const cometLabel = labelSprite('哈雷彗星', 15, 0.46, '#a9d8f5');
  cometGrp.add(cometLabel);
  scene.add(cometGrp);
  const comet = { group: cometGrp, dot: cometDot, tail: cometTail, tail2: cometTail2, label: cometLabel, orbitLine: null, rAU: null };

  const v = {
    canvas, renderer, scene, camera, bodies, pickables, sunGrp, sunMesh, sunLight, sunLabel, glowA, glowB,
    orbits, belt, kuiper, comet, mode: 'compressed', focusKey: null, focusData: null, last: null
  };
  return v;
}

function applySolarMode(v, mode) {
  if (!SOLAR_SCALE_MODES[mode]) mode = 'compressed';
  const S = SOLAR_SCALE_MODES[mode];
  v.mode = mode;
  // 太阳
  v.sunMesh.scale.setScalar(S.sunR);
  v.glowA.scale.set(S.sunR * 6.6, S.sunR * 6.6, 1);
  v.glowB.scale.set(S.sunR * 15.4, S.sunR * 15.4, 1);
  v.sunLabel.position.set(0, -S.sunR * 1.6 - 0.6, 0);
  // 行星与卫星
  for (const b of v.bodies) {
    const r = mode === 'true' ? b.def.rTrue : b.def.rComp;
    b.radius = r;
    b.vis.scale.setScalar(r);
    b.label.position.set(0, r + (mode === 'true' ? 0.26 : 0.62), 0);
    for (const m of b.moons) {
      m.radius = Math.max(0.02, r * m.def.r);
      m.orbitR = r * m.def.factor;
      m.mesh.scale.setScalar(m.radius);
    }
  }
  buildSolarOrbits(v, mode);
  scaleBelt(v.belt, mode);
  scaleBelt(v.kuiper, mode);
  if (v.rig) {
    v.rig.minDist = S.minDist;
    v.rig.maxDist = S.maxDist;
    if (!v.focusKey) v.rig.tDist = S.defaultDist;
  }
  const btn = el('solarScaleToggle');
  if (btn) btn.textContent = `比例：${S.label} ⇄`;
  const hint = el('solarScaleHint');
  if (hint) {
    hint.textContent = mode === 'true'
      ? '真实相对距离：1 AU = 1.5 单位（内行星贴近太阳、外行星与柯伊伯带极远——太阳系其实很空）；滚轮可拉近查看。'
      : '压缩示意：轨道半径按幂律压紧（近距疏、远距密），便于同屏看全；切到「真实相对距离」可感受真实尺度。';
  }
}

function updateSolarFocusDOM(v) {
  const card = el('solarFocusCard');
  if (!card) return;
  const key = v.focusKey;
  if (!key) { card.hidden = true; return; }
  card.hidden = false;
  let html = '';
  if (key === 'Sun') {
    html += `<div class="focus-title">太阳 <small>恒星 · 太阳系中心</small></div>`
      + `<div class="focus-grid">`
      + `<span>直径</span><b>约 1,392,700 km（109 个地球）</b>`
      + `<span>质量占比</span><b>约 99.86%</b>`
      + `<span>表面温度</span><b>约 5,500 °C（核心约 1500 万 °C）</b>`
      + `<span>自转周期</span><b>约 25.4 天（赤道）</b>`
      + `<span>此刻日地距离</span><b>${v.last ? v.last.rAU.toFixed(3) + ' AU' : '—'}</b>`
      + `</div>`;
  } else {
    const b = v.bodies.find(x => x.def.key === key);
    if (!b) { card.hidden = true; return; }
    const f = bodyFacts(b.def);
    const d = v.focusData || {};
    html += `<div class="focus-title">${b.def.name} <small>${f.type}</small></div>`
      + `<div class="focus-grid">`
      + `<span>直径</span><b>${f.diameter}</b>`
      + `<span>公转周期</span><b>${f.period}</b>`
      + `<span>自转周期</span><b>${f.rot}</b>`
      + `<span>自转轴倾角</span><b>${f.tilt}</b>`
      + `<span>已确认卫星</span><b>${f.moons}</b>`
      + `<span>此刻日心距</span><b>${d.rAU != null ? d.rAU.toFixed(3) + ' AU（约 ' + Math.round(d.rAU * AU_KM / 1e4).toLocaleString('zh-CN') + ' 万 km）' : '—'}</b>`
      + `<span>此刻日心黄经</span><b>${d.lon != null ? d.lon.toFixed(1) + '°' : '—'}</b>`
      + `</div>`;
  }
  card.innerHTML = html;
  if (immersiveKey === 'solar') {
    const t = el('immersiveTitle');
    if (t) t.textContent = `③ 太阳系级别 · 聚焦 ${key === 'Sun' ? '太阳' : (v.bodies.find(x => x.def.key === key)?.def.name || key)}`;
  }
}

function setSolarFocus(v, key) {
  if (key !== 'Sun' && !v.bodies.some(b => b.def.key === key)) return;
  const S = SOLAR_SCALE_MODES[v.mode];
  v.focusKey = key;
  st.solarFocusKey = key;
  const rig = v.rig;
  if (rig) {
    const target = key === 'Sun' ? new THREE.Vector3(0, 0, 0) : v.bodies.find(b => b.def.key === key).group.position.clone();
    rig.target = target;
    rig.tDist = key === 'Sun'
      ? Math.max(S.minDist * 1.6, S.sunR * 6)
      : Math.max(S.minDist * 1.15, (key ? v.bodies.find(b => b.def.key === key).radius : 0.3) * (v.mode === 'true' ? 14 : 7));
  }
  const resetBtn = el('solarFocusReset');
  if (resetBtn) resetBtn.hidden = false;
  const immReset = el('immersiveFocusReset');
  if (immReset) immReset.hidden = false;
  updateSolarFocusDOM(v);
}

function clearSolarFocus(v) {
  v.focusKey = null;
  st.solarFocusKey = null;
  v.focusData = null;
  if (v.rig) {
    v.rig.target = new THREE.Vector3(0, 0, 0);
    v.rig.tDist = SOLAR_SCALE_MODES[v.mode].defaultDist;
    v.rig.tEl = v.rig.def.el;
    v.rig.az = v.rig.tAz = v.rig.def.az;
  }
  const resetBtn = el('solarFocusReset');
  if (resetBtn) resetBtn.hidden = true;
  const immReset = el('immersiveFocusReset');
  if (immReset && !st.galaxyFocusKey) immReset.hidden = true;
  const card = el('solarFocusCard');
  if (card) card.hidden = true;
  if (immersiveKey === 'solar') {
    const t = el('immersiveTitle');
    if (t) t.textContent = IMMERSIVE_TITLES.solar;
  }
}

function toggleSolarMode() {
  const v = st.views && st.views.solar;
  if (!v) return;
  const next = v.mode === 'compressed' ? 'true' : 'compressed';
  if (v.focusKey) clearSolarFocus(v);
  applySolarMode(v, next);
  if (v.rig) v.rig.tDist = SOLAR_SCALE_MODES[next].defaultDist;
}

function pickSolarAt(v, clientX, clientY) {
  const rect = v.canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, v.camera);
  const hits = ray.intersectObjects(v.pickables, false);
  if (!hits.length) return null;
  const key = hits[0].object.userData.bodyKey;
  if (key) setSolarFocus(v, key);
  return key;
}

function bindSolarPick(v) {
  const c = v.canvas;
  let downX = 0, downY = 0, downT = 0, moved = false, pickTimer = 0;
  c.addEventListener('pointerdown', e => {
    downX = e.clientX; downY = e.clientY; downT = performance.now(); moved = false;
  });
  c.addEventListener('pointermove', e => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) moved = true;
  });
  c.addEventListener('pointerup', e => {
    if (moved || performance.now() - downT > 700) return;
    const cx = e.clientX, cy = e.clientY;
    clearTimeout(pickTimer);
    // 延迟判定，避免双击（重置视角）时误触聚焦
    pickTimer = setTimeout(() => pickSolarAt(v, cx, cy), 230);
  });
  c.addEventListener('dblclick', () => clearTimeout(pickTimer));
}

function updateSolar(v, simDate, mode) {
  const A = astro();
  if (!A || !A.HelioVector || !A.Rotation_EQJ_ECL) return null;
  const S = SOLAR_SCALE_MODES[mode] || SOLAR_SCALE_MODES.compressed;
  const ms = simDate.getTime();
  const days = ms / DAY_MS;
  try {
    const rot = A.Rotation_EQJ_ECL();
    let earthPos = null, rAU = null, earthLon = 0;
    const data = {};
    for (const b of v.bodies) {
      const hv = A.HelioVector(A.Body[b.def.key], simDate);
      const vec = A.RotateVector(rot, hv);
      const len = Math.hypot(vec.x, vec.y, vec.z) || 1;
      const r = S.rAU(len);
      // 黄道坐标 (x,y,z) → 场景 (x, z, y)：黄道面落在 XZ 平面
      b.group.position.set(vec.x / len * r, vec.z / len * r, vec.y / len * r);
      // 自转（真实自转周期，负值逆行）
      b.mesh.rotation.y = TAU * ((days / b.def.rotDays) % 1);
      // 卫星（网格与标签均为行星组的子对象，位置为相对母行星的局部坐标）
      for (const m of b.moons) {
        let lx, ly, lz;
        if (b.def.key === 'Earth') {
          const gm = A.EclipticGeoMoon(simDate);
          const lat = (gm.lat || 0) * RAD, lon = gm.lon * RAD;
          lx = Math.cos(lat) * Math.cos(lon) * m.orbitR;
          ly = Math.sin(lat) * m.orbitR;
          lz = Math.cos(lat) * Math.sin(lon) * m.orbitR;
        } else {
          const ang = m.angle0 + TAU * ((ms / DAY_MS) / m.def.periodDays);
          lx = Math.cos(ang) * m.orbitR;
          ly = 0;
          lz = Math.sin(ang) * m.orbitR;
        }
        m.mesh.position.set(lx, ly, lz);
        m.label.position.set(lx, ly + m.radius + (mode === 'true' ? 0.12 : 0.3), lz);
      }
      const lonDeg = ((Math.atan2(vec.y, vec.x) / RAD) + 360) % 360;
      data[b.def.key] = { rAU: len, lon: lonDeg };
      if (b.def.key === 'Earth') { earthPos = b.group.position; rAU = len; earthLon = lonDeg; }
    }
    // 带旋转（示意：按各自平均轨道周期）
    v.belt.rotation.y = TAU * (days / (365.256 * Math.pow(2.7, 1.5)));
    v.kuiper.rotation.y = TAU * (days / (365.256 * Math.pow(40, 1.5)));
    // 哈雷彗星：开普勒椭圆（逆行、倾角 162°）+ 背日彗尾
    const cAU = cometPositionAU(ms);
    const cs = toScene(cAU, mode);
    v.comet.group.position.set(cs.x, cs.y, cs.z);
    v.comet.rAU = cAU.r;
    v.comet.label.position.set(0, mode === 'true' ? 0.5 : 1.3, 0);
    const out = new THREE.Vector3(cs.x, cs.y, cs.z);
    if (out.lengthSq() > 1e-6) {
      out.normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), out);
      const baseLen = mode === 'true' ? 0.9 : 2.6;
      const len = baseLen + (mode === 'true' ? 0.6 : 1.8) / Math.max(0.7, cAU.r);
      const w = mode === 'true' ? 0.16 : 0.55;
      v.comet.tail.quaternion.copy(q); v.comet.tail2.quaternion.copy(q);
      v.comet.tail.scale.set(w, len, w);
      v.comet.tail2.scale.set(w * 1.9, len * 0.72, w * 1.9);
      v.comet.dot.scale.setScalar(mode === 'true' ? 0.6 : 1.5);
    }
    // 标签按屏幕占比自适应（最近一帧相机位置）
    const cam = v.camera.position;
    fitLabel(v.sunLabel, cam.length(), 0.038);
    fitLabel(v.comet.label, cam.distanceTo(v.comet.group.position), 0.026);
    for (const b of v.bodies) {
      const dB = cam.distanceTo(b.group.position);
      fitLabel(b.label, dB, 0.034);
      for (const m of b.moons) {
        fitLabel(m.label, dB, 0.025);
        m.label.visible = dB < 50; // 远景下隐藏卫星标签，避免拥挤；拉近后显示
      }
    }
    v.focusData = v.focusKey && v.focusKey !== 'Sun' ? data[v.focusKey] : null;
    const pa = A.MoonPhase(simDate);
    const info = { rAU, distKm: rAU * AU_KM, phaseAngle: pa, illum: (1 - Math.cos(pa * RAD)) / 2, lon: earthLon, planets: data, comet: cAU };
    v.last = info;
    return info;
  } catch (err) {
    return null;
  }
}

// ---------- ② 银河系：三维棒旋星系（对数螺线四臂 + 银棒 + 核球 + 尘埃带 + 电离氢区 + 球状星团） ----------
const GALAXY_VIEW_PRESETS = [
  { name: '斜视', az: 0, el: 0.562, dist: 31.9 },
  { name: '俯视', az: 0, el: 1.36, dist: 33 },
  { name: '侧视', az: 0, el: 0.045, dist: 35 }
];
const GALAXY_ARM_NAMES = ['英仙臂', '盾牌-半人马臂', '人马臂', '矩尺臂'];
const GALAXY_CARDS = {
  sun: {
    title: '太阳系 · 猎户臂', sub: '银河系中的位置',
    rows: [
      ['距银心', '约 8.0 kpc（约 2.6 万光年）'],
      ['绕银心速度', '约 220 km/s'],
      ['绕银心周期', '约 2.3 亿年（一个“银河年”）'],
      ['银盘面上方', '约 20 pc（约 65 光年）'],
      ['所在结构', '猎户臂（本地臂，位于人马臂与英仙臂之间的支臂）']
    ]
  },
  core: {
    title: '银心 · 人马座 A*', sub: '超大质量黑洞',
    rows: [
      ['类型', '超大质量黑洞（射电源 Sgr A*）'],
      ['质量', '约 430 万倍太阳质量'],
      ['距地球', '约 2.6 万光年'],
      ['核球直径', '约 1.5 万光年'],
      ['银棒', '长约 2–3 万光年，相对日心方向倾斜约 27°']
    ]
  },
  milkyway: {
    title: '银河系', sub: '棒旋星系 SB(rs)bc',
    rows: [
      ['直径', '约 10 万光年（约 30 kpc）'],
      ['薄盘厚度', '约 1000 光年'],
      ['恒星数量', '约 1000–4000 亿颗'],
      ['总质量', '约 1.5 万亿倍太阳质量（含暗物质晕）'],
      ['年龄', '约 136 亿年'],
      ['太阳位置', '距银心约 8.0 kpc，位于猎户臂'],
      ['太阳绕银心周期', '约 2.3 亿年']
    ]
  }
};
const GALAXY_ARM_COUNT = 4;
const GALAXY_PITCH = 2.3;        // 对数螺线卷绕系数（俯仰角约 13°）
const GALAXY_R_REF = 2.2;        // 旋臂起点参考半径（kpc）
function galaxyArmTheta(arm, r) {
  return arm * (TAU / GALAXY_ARM_COUNT) + Math.log(Math.max(r, GALAXY_R_REF) / GALAXY_R_REF) * GALAXY_PITCH;
}

function buildGalaxy(canvas) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 2, 0.04, 600);
  camera.position.set(0, 17, 27);
  camera.lookAt(0, 0, 0);
  scene.add(makeStarfield(760, 90, 240, 0.62, 77, 0.85));

  const galaxy = new THREE.Group();
  scene.add(galaxy);

  const rnd = rng(2024);
  const col = new THREE.Color();
  const stats = { stars: 0, armStars: 0, bar: 0, bulge: 0, hii: 0, clusters: 0 };

  // ---- 1) 盘面恒星：指数盘 + 旋臂密度波增强 + 猎户支臂 ----
  const diskN = 5600;
  const dPos = new Float32Array(diskN * 3);
  const dCol = new Float32Array(diskN * 3);
  for (let i = 0; i < diskN; i++) {
    let r, th, young = false;
    const t = rnd();
    if (t < 0.46) {
      // 旋臂上：年轻蓝白星为主
      r = GALAXY_R_REF + 0.7 + Math.pow(rnd(), 0.72) * 12.6;
      const arm = Math.floor(rnd() * GALAXY_ARM_COUNT);
      th = galaxyArmTheta(arm, r) + gauss(rnd) * (0.12 + 0.05 * Math.sin(r * 1.3 + arm));
      young = rnd() < 0.72;
    } else if (t < 0.54) {
      // 猎户支臂（太阳所在）
      r = 6.3 + rnd() * 3.7;
      th = galaxyArmTheta(0, r) - 0.45 + gauss(rnd) * 0.06;
      young = rnd() < 0.6;
    } else {
      // 盘面平滑分布（指数盘，标长 ~3 kpc）
      r = -3.0 * Math.log(1 - rnd() * 0.992);
      if (r < 1.6) r = 1.6 + rnd() * 0.8;
      if (r > 15.6) r = 15.6;
      th = rnd() * TAU;
      young = rnd() < 0.14;
    }
    const z = gauss(rnd) * (r < 3.2 ? 0.42 : 0.13);
    dPos[i * 3] = Math.cos(th) * r;
    dPos[i * 3 + 1] = z;
    dPos[i * 3 + 2] = Math.sin(th) * r;
    if (young) col.setHSL(0.57 + rnd() * 0.05, 0.42 + rnd() * 0.2, 0.66 + rnd() * 0.22);
    else col.setHSL(0.09 + rnd() * 0.035, 0.42 + rnd() * 0.2, 0.58 + rnd() * 0.2);
    const b = 0.5 + rnd() * 0.5;
    dCol[i * 3] = col.r * b; dCol[i * 3 + 1] = col.g * b; dCol[i * 3 + 2] = col.b * b;
  }
  stats.stars = diskN;
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
  const dMat = new THREE.PointsMaterial({
    size: 0.36, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
  });
  galaxy.add(new THREE.Points(dGeo, dMat));

  // ---- 2) 旋臂亮星（更亮更蓝，强化旋臂轮廓） ----
  const armN = 3200;
  const aPos = new Float32Array(armN * 3);
  const aCol = new Float32Array(armN * 3);
  for (let i = 0; i < armN; i++) {
    const r = GALAXY_R_REF + 0.5 + Math.pow(rnd(), 0.7) * 12.9;
    const arm = Math.floor(rnd() * GALAXY_ARM_COUNT);
    const th = galaxyArmTheta(arm, r) + gauss(rnd) * 0.085;
    aPos[i * 3] = Math.cos(th) * r;
    aPos[i * 3 + 1] = gauss(rnd) * 0.1;
    aPos[i * 3 + 2] = Math.sin(th) * r;
    col.setHSL(0.565 + rnd() * 0.06, 0.5 + rnd() * 0.25, 0.74 + rnd() * 0.2);
    const b = 0.55 + rnd() * 0.45;
    aCol[i * 3] = col.r * b; aCol[i * 3 + 1] = col.g * b; aCol[i * 3 + 2] = col.b * b;
  }
  stats.armStars = armN;
  const aGeo = new THREE.BufferGeometry();
  aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
  aGeo.setAttribute('color', new THREE.BufferAttribute(aCol, 3));
  const aMat = new THREE.PointsMaterial({
    size: 0.5, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true, opacity: 0.95
  });
  galaxy.add(new THREE.Points(aGeo, aMat));

  // ---- 3) 银棒（拉长的暖色恒星棒，约 27° 倾角） ----
  const barN = 1600;
  const barAng = 0.5;
  const barPos = new Float32Array(barN * 3);
  const barCol = new Float32Array(barN * 3);
  const cb = Math.cos(barAng), sb = Math.sin(barAng);
  for (let i = 0; i < barN; i++) {
    const lx = gauss(rnd) * 1.75;           // 沿棒方向（约 ±4.4 kpc）
    const lz = gauss(rnd) * 0.62;           // 垂直棒方向
    const ly = gauss(rnd) * 0.34;
    barPos[i * 3] = lx * cb - lz * sb;
    barPos[i * 3 + 1] = ly;
    barPos[i * 3 + 2] = lx * sb + lz * cb;
    col.setHSL(0.09 + rnd() * 0.03, 0.5, 0.66 + rnd() * 0.18);
    const b = 0.45 + rnd() * 0.4;
    barCol[i * 3] = col.r * b; barCol[i * 3 + 1] = col.g * b; barCol[i * 3 + 2] = col.b * b;
  }
  stats.bar = barN;
  const barGeo = new THREE.BufferGeometry();
  barGeo.setAttribute('position', new THREE.BufferAttribute(barPos, 3));
  barGeo.setAttribute('color', new THREE.BufferAttribute(barCol, 3));
  const barMat = new THREE.PointsMaterial({
    size: 0.52, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
  });
  galaxy.add(new THREE.Points(barGeo, barMat));

  // ---- 4) 核球 ----
  const bN = 1300;
  const bPos = new Float32Array(bN * 3);
  const bCol = new Float32Array(bN * 3);
  for (let i = 0; i < bN; i++) {
    const r = Math.abs(gauss(rnd)) * 1.25;
    const u = rnd() * 2 - 1, th = rnd() * TAU, sp = Math.sqrt(1 - u * u);
    bPos[i * 3] = Math.cos(th) * sp * r;
    bPos[i * 3 + 1] = u * r * 0.58;
    bPos[i * 3 + 2] = Math.sin(th) * sp * r;
    col.setHSL(0.1, 0.55, 0.68 + rnd() * 0.2);
    const b = 0.45 + rnd() * 0.4;
    bCol[i * 3] = col.r * b; bCol[i * 3 + 1] = col.g * b; bCol[i * 3 + 2] = col.b * b;
  }
  stats.bulge = bN;
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
  bGeo.setAttribute('color', new THREE.BufferAttribute(bCol, 3));
  const bMat = new THREE.PointsMaterial({
    size: 0.56, map: starTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true, sizeAttenuation: true
  });
  galaxy.add(new THREE.Points(bGeo, bMat));

  // ---- 5) 球状星团晕 ----
  const hN = 90;
  const hPos = new Float32Array(hN * 3);
  for (let i = 0; i < hN; i++) {
    const r = 3.5 + Math.pow(rnd(), 1.4) * 14;
    const u = rnd() * 2 - 1, th = rnd() * TAU, sp = Math.sqrt(1 - u * u);
    hPos[i * 3] = Math.cos(th) * sp * r;
    hPos[i * 3 + 1] = u * r * 0.78;
    hPos[i * 3 + 2] = Math.sin(th) * sp * r;
  }
  stats.clusters = hN;
  const hGeo = new THREE.BufferGeometry();
  hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
  const hMat = new THREE.PointsMaterial({
    size: 0.78, color: 0xd6e2f2, map: starTexture(), transparent: true, opacity: 0.62,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true
  });
  galaxy.add(new THREE.Points(hGeo, hMat));
  const sizeMats = [
    { mat: dMat, base: 0.36 }, { mat: aMat, base: 0.5 }, { mat: barMat, base: 0.52 },
    { mat: bMat, base: 0.56 }, { mat: hMat, base: 0.78 }
  ];

  // ---- 6) 核球辉光（三层） ----
  const gtex = glowTexture(true);
  const glows = [];
  for (const [sc, color, op] of [[4.8, 0xffe7b8, 0.95], [11, 0xffc37a, 0.46], [21, 0xd98a4a, 0.16]]) {
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: gtex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: op
    }));
    glow.scale.set(sc, sc, 1);
    galaxy.add(glow);
    glows.push({ sp: glow, base: sc });
  }
  const softSprites = [];

  // ---- 7) 电离氢区（沿旋臂的粉红恒星形成区） ----
  const rnd3 = rng(3131);
  for (let i = 0; i < 26; i++) {
    const arm = i % GALAXY_ARM_COUNT;
    const r = 4 + rnd3() * 10.8;
    const th = galaxyArmTheta(arm, r) + (rnd3() - 0.5) * 0.2;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softCloudTexture(), color: i % 3 === 0 ? 0xe07a9c : 0xc85f8c,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5
    }));
    sp.position.set(Math.cos(th) * r, gauss(rnd3) * 0.08, Math.sin(th) * r);
    const sz = 0.5 + rnd3() * 0.85;
    sp.scale.set(sz, sz, 1);
    galaxy.add(sp);
    softSprites.push({ sp, sx: sz, sy: sz });
  }
  stats.hii = 26;

  // ---- 8) 尘埃带（沿旋臂的暗色云带） ----
  const dustTex = softCloudTexture();
  const rndD = rng(5858);
  for (let i = 0; i < 18; i++) {
    const arm = i % GALAXY_ARM_COUNT;
    const r = 3.4 + (i / 18) * 10.4 + rndD() * 0.8;
    const th = galaxyArmTheta(arm, r) + (i % 2 ? 0.1 : -0.08);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: dustTex, color: 0x0b0704, transparent: true, opacity: 0.26 + rndD() * 0.14,
      depthWrite: false, blending: THREE.NormalBlending
    }));
    sp.position.set(Math.cos(th) * r, 0.05, Math.sin(th) * r);
    const sz = 1.6 + rndD() * 1.6;
    sp.scale.set(sz * 1.6, sz, 1);
    galaxy.add(sp);
    softSprites.push({ sp, sx: sz * 1.6, sy: sz });
  }

  // ---- 9) 太阳系标记（猎户臂，r = 8.0 kpc） ----
  const sunR = 8.0;
  const sunTh = galaxyArmTheta(0, sunR) - 0.45;
  const sunPos = new THREE.Vector3(Math.cos(sunTh) * sunR, 0.22, Math.sin(sunTh) * sunR);
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(false), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
  }));
  sunGlow.position.copy(sunPos);
  sunGlow.scale.set(1.6, 1.6, 1);
  galaxy.add(sunGlow);
  const sunDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff5d8 })
  );
  sunDot.position.copy(sunPos);
  galaxy.add(sunDot);
  const sunLbl = labelSprite('太阳系 · 猎户臂', 20, 0.62, '#e2f5fb');
  sunLbl.position.copy(sunPos).add(new THREE.Vector3(0, 0.78, 0));
  galaxy.add(sunLbl);

  // ---- 10) 银心标记与旋臂标签 ----
  const coreLbl = labelSprite('银心（人马座 A*）', 19, 0.58, '#ffe3bd');
  coreLbl.position.set(0, 2.5, 0);
  galaxy.add(coreLbl);
  const armLabels = [];
  GALAXY_ARM_NAMES.forEach((name, arm) => {
    const r = 12.4;
    const th = galaxyArmTheta(arm, r);
    const sp = labelSprite(name, 16, 0.46, '#a9c8de');
    sp.position.set(Math.cos(th) * r, 0.5, Math.sin(th) * r);
    galaxy.add(sp);
    armLabels.push({ sp, name });
  });

  return {
    canvas, renderer, scene, camera, galaxy, sunPos, sunLocal: sunPos.clone(),
    sunGlow, sunDot, sunLbl, coreLbl, armLabels, stats, focusKey: null,
    sizeMats, softSprites, glows
  };
}

const _glv = new THREE.Vector3();
function fitGalaxyLabels(v) {
  const cam = v.camera.position;
  const dCore = cam.length();
  const fScale = d => clamp(d / 14, 0.45, 1);
  fitLabel(v.coreLbl, dCore, 0.030 * fScale(dCore));
  v.sunGlow.getWorldPosition(_glv);
  const dSun = cam.distanceTo(_glv);
  fitLabel(v.sunLbl, dSun, 0.032 * fScale(dSun));
  for (const l of v.armLabels) {
    l.sp.getWorldPosition(_glv);
    const dArm = cam.distanceTo(_glv);
    fitLabel(l.sp, dArm, 0.024 * fScale(dArm));
    l.sp.visible = dCore < 50;
  }
  // 星点/星云随相机距离缩放：远景保持细腻点状，近看不会变成巨大光斑
  const k = clamp(dCore / 32, 0.05, 1);
  for (const m of v.sizeMats) m.mat.size = m.base * k * 0.55;
  for (const sp of v.softSprites) sp.sp.scale.set(sp.sx * k, sp.sy * k, 1);
  const kg = clamp(dCore / 32, 0.22, 1);
  for (const g of v.glows) g.sp.scale.set(g.base * kg, g.base * kg, 1);
}

function galaxyMarkerPx(v, key) {
  const p = key === 'sun' ? v.sunGlow.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0, 0);
  p.project(v.camera);
  const rect = v.canvas.getBoundingClientRect();
  return {
    x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
    w: rect.width, h: rect.height
  };
}

function updateGalaxyFocusDOM(v) {
  const card = el('galaxyFocusCard');
  if (!card) return;
  const key = v.focusKey;
  if (!key || !GALAXY_CARDS[key]) { card.hidden = true; return; }
  card.hidden = false;
  const info = GALAXY_CARDS[key];
  card.innerHTML = `<div class="focus-title">${info.title} <small>${info.sub}</small></div><div class="focus-grid">`
    + info.rows.map(([k, val]) => `<span>${k}</span><b>${val}</b>`).join('') + `</div>`;
  if (immersiveKey === 'galaxy') {
    const t = el('immersiveTitle');
    if (t) t.textContent = `② 银河系级别 · ${info.title}`;
  }
}

function setGalaxyFocus(v, key) {
  if (!GALAXY_CARDS[key]) return;
  v.focusKey = key;
  st.galaxyFocusKey = key;
  const rig = v.rig;
  if (rig) {
    if (key === 'sun') {
      rig.minDist = 1.0;
      rig.tDist = 4.0;
      rig.tEl = Math.max(rig.tEl, 0.38);
    } else if (key === 'core') {
      rig.target.set(0, 0, 0);
      rig.minDist = 8;
      rig.tDist = 13;
    } else {
      rig.target.set(0, 0, 0);
    }
  }
  const rb = el('galaxyFocusReset');
  if (rb) rb.hidden = false;
  const im = el('immersiveFocusReset');
  if (im) im.hidden = false;
  updateGalaxyFocusDOM(v);
}

function clearGalaxyFocus(v) {
  v.focusKey = null;
  st.galaxyFocusKey = null;
  galaxyViewIdx = 0;
  if (v.rig) {
    const r = v.rig;
    const p = GALAXY_VIEW_PRESETS[0];
    r.target.set(0, 0, 0);
    r.minDist = 11;
    r.maxDist = 130;
    r.az = r.tAz = p.az;
    r.el = r.tEl = p.el;
    r.dist = r.tDist = p.dist;
  }
  const btn = el('galaxyViewToggle');
  if (btn) btn.textContent = `视角：${GALAXY_VIEW_PRESETS[0].name} ⇄`;
  const igv = el('immersiveGalaxyView');
  if (igv) igv.textContent = `视角：${GALAXY_VIEW_PRESETS[0].name} ⇄`;
  const rb = el('galaxyFocusReset');
  if (rb) rb.hidden = true;
  const im = el('immersiveFocusReset');
  if (im && !st.solarFocusKey) im.hidden = true;
  const card = el('galaxyFocusCard');
  if (card) card.hidden = true;
  if (immersiveKey === 'galaxy') {
    const t = el('immersiveTitle');
    if (t) t.textContent = IMMERSIVE_TITLES.galaxy;
  }
}

function pickGalaxyAt(v, clientX, clientY) {
  const s = galaxyMarkerPx(v, 'sun');
  if (Math.hypot(clientX - s.x, clientY - s.y) < 20) { setGalaxyFocus(v, 'sun'); return 'sun'; }
  const c = galaxyMarkerPx(v, 'core');
  if (Math.hypot(clientX - c.x, clientY - c.y) < 22) { setGalaxyFocus(v, 'core'); return 'core'; }
  setGalaxyFocus(v, 'milkyway');
  return 'milkyway';
}

function bindGalaxyPick(v) {
  const c = v.canvas;
  let downX = 0, downY = 0, downT = 0, moved = false, pickTimer = 0;
  c.addEventListener('pointerdown', e => {
    downX = e.clientX; downY = e.clientY; downT = performance.now(); moved = false;
  });
  c.addEventListener('pointermove', e => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) moved = true;
  });
  c.addEventListener('pointerup', e => {
    if (moved || performance.now() - downT > 700) return;
    const cx = e.clientX, cy = e.clientY;
    clearTimeout(pickTimer);
    pickTimer = setTimeout(() => pickGalaxyAt(v, cx, cy), 230);
  });
  c.addEventListener('dblclick', () => clearTimeout(pickTimer));
}

let galaxyViewIdx = 0;
function toggleGalaxyView() {
  const v = st.views && st.views.galaxy;
  if (!v) return;
  galaxyViewIdx = (galaxyViewIdx + 1) % GALAXY_VIEW_PRESETS.length;
  const p = GALAXY_VIEW_PRESETS[galaxyViewIdx];
  if (v.focusKey) clearGalaxyFocus(v);
  const r = v.rig;
  if (r) {
    r.tAz = p.az;
    r.tEl = p.el;
    r.tDist = p.dist;
    r.target.set(0, 0, 0);
  }
  const btn = el('galaxyViewToggle');
  if (btn) btn.textContent = `视角：${p.name} ⇄`;
  const igv = el('immersiveGalaxyView');
  if (igv) igv.textContent = `视角：${p.name} ⇄`;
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
  solarFocusKey: null,
  galaxyFocusKey: null,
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
  makeRig(st.views.solar, { minDist: 6, maxDist: 260, minEl: -1.45, maxEl: 1.45 });
  for (const v of Object.values(st.views)) bindControls(v);
  bindSolarPick(st.views.solar);
  bindGalaxyPick(st.views.galaxy);
  applySolarMode(st.views.solar, 'compressed');
  const scaleBtn = el('solarScaleToggle');
  if (scaleBtn) scaleBtn.addEventListener('click', () => toggleSolarMode());
  const focusResetBtn = el('solarFocusReset');
  if (focusResetBtn) focusResetBtn.addEventListener('click', () => clearSolarFocus(st.views.solar));
  const gViewBtn = el('galaxyViewToggle');
  if (gViewBtn) gViewBtn.addEventListener('click', toggleGalaxyView);
  const igViewBtn = el('immersiveGalaxyView');
  if (igViewBtn) igViewBtn.addEventListener('click', toggleGalaxyView);
  const gFocusResetBtn = el('galaxyFocusReset');
  if (gFocusResetBtn) gFocusResetBtn.addEventListener('click', () => clearGalaxyFocus(st.views.galaxy));
  const immFocusResetBtn = el('immersiveFocusReset');
  if (immFocusResetBtn) immFocusResetBtn.addEventListener('click', () => {
    if (immersiveKey === 'galaxy') clearGalaxyFocus(st.views.galaxy);
    else clearSolarFocus(st.views.solar);
  });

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
    const vsT = st.views && st.views.solar;
    const modeLabel = vsT ? (SOLAR_SCALE_MODES[vsT.mode] || {}).label : '';
    sRead.textContent = `推演时刻 ${ds} · 日地距离 ${g.rAU.toFixed(3)} AU（约 ${Math.round(g.distKm).toLocaleString('zh-CN')} km）· 月相 ${name} ${(g.illum * 100).toFixed(0)}% · 太阳系：八大行星 + 冥王星按真实黄经（${modeLabel}）`;
  }
  const vsLive = st.views && st.views.solar;
  if (vsLive && vsLive.focusKey) updateSolarFocusDOM(vsLive);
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

  // ② 银河系：三维棒旋星系旋转（太阳系标记随旋臂一起绕银心）
  const gPhi = TAU * frac(yearFrac(anchorMs) + sec * SCALE_SPEEDS.galaxyMyrPerSec / GALACTIC_MODEL.orbitalPeriodMyr);
  const vg = v.galaxy;
  resizeView(vg);
  vg.galaxy.rotation.y = gPhi;
  vg.galaxy.updateMatrixWorld(true);
  if (vg.focusKey === 'sun') {
    const cg = Math.cos(gPhi), sg = Math.sin(gPhi);
    const sl = vg.sunLocal;
    vg.rig.target.set(sl.x * cg + sl.z * sg, sl.y, -sl.x * sg + sl.z * cg);
  }
  fitGalaxyLabels(vg);
  applyRig(vg);
  vg.renderer.render(vg.scene, vg.camera);

  // ③ 太阳系：真实历表位置 + 太阳光照
  const simMs = anchorMs + st.elapsedMs * (SCALE_SPEEDS.solarDaysPerSec * DAY_MS / 1000);
  const simDate = new Date(simMs);
  const vs = v.solar;
  resizeView(vs);
  const g = updateSolar(vs, simDate, vs.mode);
  if (vs.focusKey) {
    if (vs.focusKey === 'Sun') vs.rig.target.set(0, 0, 0);
    else {
      const fb = vs.bodies.find(b => b.def.key === vs.focusKey);
      if (fb) vs.rig.target.copy(fb.group.position);
    }
  }
  applyRig(vs);
  vs.renderer.render(vs.scene, vs.camera);

  if (now - st.lastTextAt > 250) {
    updateText(simDate, g);
    st.lastTextAt = now;
  }
  st.debug = {
    galaxyAngle: vg.galaxy.rotation.y,
    galaxyFocus: vg.focusKey,
    galaxyStats: vg.stats,
    galaxyArmLabels: vg.armLabels.map(l => l.name),
    universePhase: pU,
    solarSimMs: simMs,
    solarMode: vs.mode,
    solarFocus: vs.focusKey,
    cometR: vs.comet ? vs.comet.rAU : null,
    moons: vs.bodies.reduce((n, b) => n + b.moons.length, 0),
    belts: {
      asteroids: vs.belt.geometry.attributes.position.count,
      kuiper: vs.kuiper.geometry.attributes.position.count
    },
    planets: vs.bodies.map(b => ({
      name: b.def.name,
      pos: [+b.group.position.x.toFixed(3), +b.group.position.y.toFixed(3), +b.group.position.z.toFixed(3)],
      rAU: g && g.planets && g.planets[b.def.key] ? +g.planets[b.def.key].rAU.toFixed(4) : null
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
          target: v.rig.target ? [+v.rig.target.x.toFixed(2), +v.rig.target.y.toFixed(2), +v.rig.target.z.toFixed(2)] : [0, 0, 0],
          minDist: v.rig.minDist, maxDist: v.rig.maxDist
        } : null])) : null,
        solarMode: st.views && st.views.solar ? st.views.solar.mode : null,
        solarFocus: st.views && st.views.solar ? st.views.solar.focusKey : null,
        galaxyFocus: st.views && st.views.galaxy ? st.views.galaxy.focusKey : null,
        galaxyView: GALAXY_VIEW_PRESETS[galaxyViewIdx].name,
        galaxyStats: st.debug.galaxyStats || null,
        galaxyArmLabels: st.debug.galaxyArmLabels || [],
        moons: st.debug.moons || 0,
        belts: st.debug.belts || null,
        cometR: st.debug.cometR != null ? st.debug.cometR : null,
        immersive: immersiveKey
      };
    },
    // 供 E2E：把太阳系天体 / 银河系标记投影为屏幕坐标，便于模拟真实点击
    project(key) {
      if (key === 'galaxySun' || key === 'galaxyCore') {
        const vg = st.views && st.views.galaxy;
        if (!vg) return null;
        const p = key === 'galaxySun' ? vg.sunGlow.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0, 0);
        p.project(vg.camera);
        const rc = vg.canvas.getBoundingClientRect();
        return {
          x: rc.left + (p.x * 0.5 + 0.5) * rc.width,
          y: rc.top + (-p.y * 0.5 + 0.5) * rc.height,
          w: rc.width, h: rc.height
        };
      }
      const v = st.views && st.views.solar;
      if (!v) return null;
      let p;
      if (key === 'Sun') p = new THREE.Vector3(0, 0, 0);
      else {
        const b = v.bodies.find(x => x.def.key === key);
        if (!b) return null;
        p = b.group.position.clone();
      }
      p.project(v.camera);
      const rect = v.canvas.getBoundingClientRect();
      return {
        x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
        w: rect.width, h: rect.height
      };
    }
  };
}
