// V2.0.2 宇宙尺度层：三尺度运转
// ① 宇宙级别：哈勃膨胀示意（星系彼此远离），随时间推演循环外流；
// ② 银河系级别：太阳绕银心，采用常用模型参数（8 kpc / 220 km·s⁻¹ / 230 Myr）；
// ③ 太阳系级别：按“推演时刻”调用 Astronomy Engine 真实历表（日地月几何）。
// 三景都以全局时间（现实时刻或探索时刻）为推演起点，并随现实时钟持续推演；
// 为了在屏幕上看清运转，各尺度按界面标注的“示意加速”运行，暂停全局时间时动画同步暂停。
// 只有太阳系级别为真实历表位置；银河系与宇宙级别为模型示意，不冒充实测。

import { GALACTIC_MODEL } from './cosmic-location.js?v=2.0.2';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const YEAR_MS = 365.2422 * DAY_MS;
const SQUASH = 0.40;          // 黄道/银道俯视的示意倾角投影
const UNIVERSE_DOTS = 28;
const GALAXY_ARMS = 2;
const ARM_SAMPLES = 22;

// 七政：日、月 + 五星；本图另加地球作为家园标记。
// 行星位置来自真实历表；轨道显示半径按 r = 60·a^0.4 压缩，否则木星/土星画不进一屏。
const SOLAR_R0 = 60;
const SOLAR_EXP = 0.40;
const SOLAR_PLANETS = [
  { name: '水星', key: 'Mercury', a: 0.387, r: 2.0, fill: '#c4d2df' },
  { name: '金星', key: 'Venus', a: 0.723, r: 2.3, fill: '#e8d3a0' },
  { name: '地球', key: 'Earth', a: 1.0, r: 3.6, fill: '#8fcbd2' },
  { name: '火星', key: 'Mars', a: 1.524, r: 2.1, fill: '#d9906e' },
  { name: '木星', key: 'Jupiter', a: 5.203, r: 2.8, fill: '#d8b47a' },
  { name: '土星', key: 'Saturn', a: 9.537, r: 2.5, fill: '#cbb98a' }
];
SOLAR_PLANETS.forEach(p => { p.rpx = SOLAR_R0 * Math.pow(p.a, SOLAR_EXP); });

const astro = () => (typeof window !== 'undefined' ? window.Astronomy : globalThis.Astronomy);
const norm360 = x => ((x % 360) + 360) % 360;

export const SCALE_SPEEDS = Object.freeze({
  solarDaysPerSec: 10,        // 太阳系：1 秒 ≈ 10 天（真实历表按此推演时刻计算）
  galaxyMyrPerSec: 5,         // 银河系：1 秒 ≈ 500 万年（模型轨道相位）
  universeGyrPerSec: 0.6      // 宇宙级：1 秒 ≈ 6 亿年（膨胀示意）
});

const st = {
  ready: false,
  anchorMs: null,
  lastDateMs: null,
  elapsedMs: 0,
  paused: false,
  lastFrame: 0,
  lastTextAt: 0,
  rafId: 0,
  orbitYear: null,
  dots: [],
  el: {}
};

const frac = x => ((x % 1) + 1) % 1;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const yearFrac = ms => frac(ms / YEAR_MS);

function init() {
  const svgU = document.getElementById('scaleUniverseSvg');
  const svgG = document.getElementById('scaleGalaxySvg');
  const svgS = document.getElementById('scaleSolarSvg');
  if (!svgU || !svgG || !svgS) return false;

  // ① 宇宙级别：中心“本星系群”，星系点随时间向外流动（哈勃膨胀示意）
  let dotsHtml = '';
  for (let i = 0; i < UNIVERSE_DOTS; i++) {
    const gold = i % 4 === 0;
    dotsHtml += `<circle class="u-dot" r="${gold ? 1.6 : 1.2}" fill="${gold ? '#e4ca98' : '#c7d6e2'}" opacity="0"/>`;
  }
  svgU.innerHTML = `
    <ellipse cx="180" cy="64" rx="150" ry="54" fill="none" stroke="#2c4459" stroke-dasharray="3 5"/>
    <ellipse cx="180" cy="64" rx="104" ry="37" fill="none" stroke="#1f3446" stroke-dasharray="1 5"/>
    <text x="14" y="16" font-size="8" fill="#91a2b4">可观测宇宙 · 星系彼此远离（哈勃膨胀示意）</text>
    ${dotsHtml}
    <circle cx="180" cy="64" r="3" fill="#e4ca98"/>
    <text x="180" y="79" text-anchor="middle" font-size="7" fill="#d9bd86">本星系群</text>`;
  st.dots = [...svgU.querySelectorAll('.u-dot')];

  // ② 银河系级别：旋臂 + 太阳轨道（8 kpc）+ 太阳系标记
  const orbitRx = 58, orbitRy = orbitRx * 0.36;
  svgG.innerHTML = `
    <ellipse cx="180" cy="64" rx="132" ry="47" fill="#0b1a29" stroke="#2c4459" stroke-dasharray="3 5"/>
    <ellipse cx="180" cy="64" rx="${orbitRx}" ry="${orbitRy.toFixed(1)}" fill="none" stroke="#8a7448" stroke-dasharray="2 4" opacity=".8"/>
    <path id="galaxyArms" fill="none" stroke="#6f8da6" stroke-width="1.3" stroke-linecap="round" opacity=".85"/>
    <ellipse cx="180" cy="64" rx="11" ry="4" fill="#e4ca98" opacity=".9"/>
    <circle id="galaxySun" cx="238" cy="64" r="3.4" fill="#8fcbd2" stroke="#e8f3f8" stroke-width=".7"/>
    <text id="galaxySunLabel" x="238" y="55" text-anchor="middle" font-size="8" fill="#bfe0e6">太阳系</text>
    <text x="180" y="79" text-anchor="middle" font-size="7" fill="#d9bd86">银心</text>
    <text x="14" y="16" font-size="8" fill="#91a2b4">银河系 · 太阳绕银心（模型推演）</text>`;

  // ③ 太阳系级别：七政（日月 + 五星）与地球的真实历表位置；轨道半径为示意压缩
  const orbitRings = SOLAR_PLANETS.map(p =>
    `<ellipse class="s-orbit" data-name="${p.name}" cx="180" cy="64" rx="${p.rpx.toFixed(1)}" ry="${(p.rpx * SQUASH).toFixed(1)}" fill="none" stroke="#22384a" stroke-width="0.8"/>`).join('');
  const planetEls = SOLAR_PLANETS.map(p => {
    const saturnRing = p.key === 'Saturn'
      ? `<ellipse cx="0" cy="0" rx="4.6" ry="1.4" fill="none" stroke="#cbb98a" stroke-width="0.6"/>` : '';
    return `<g class="s-planet" data-name="${p.name}">`
      + `<circle r="${p.r}" fill="${p.fill}" stroke="#081420" stroke-width="0.6"/>`
      + saturnRing
      + `<text y="${(-p.r - 3.2).toFixed(1)}" text-anchor="middle" font-size="8" fill="#aebfcd">${p.name.slice(0, 1)}</text>`
      + `</g>`;
  }).join('');
  svgS.innerHTML = `
    ${orbitRings}
    <circle cx="180" cy="64" r="13" fill="#e4ca98" opacity=".12"/>
    <circle cx="180" cy="64" r="6" fill="#e4ca98"/>
    <text x="180" y="82" text-anchor="middle" font-size="7" fill="#f1dfb9">太阳</text>
    <g id="solarMoonOrbit"><ellipse rx="14" ry="${(14 * SQUASH).toFixed(1)}" fill="none" stroke="#36556c" stroke-width="0.6" stroke-dasharray="1 2"/></g>
    ${planetEls}
    <circle id="solarMoon" r="1.5" fill="#e8eef5" opacity=".95"/>
    <text x="14" y="16" font-size="8" fill="#91a2b4">太阳系 · 七政（日月五星）与地球（真实历表推演）</text>`;

  st.el = {
    universeReadout: document.getElementById('scaleUniverseReadout'),
    galaxyReadout: document.getElementById('scaleGalaxyReadout'),
    solarReadout: document.getElementById('scaleSolarReadout'),
    clock: document.getElementById('scaleClock'),
    status: document.getElementById('cosmicStatus'),
    galaxyArms: document.getElementById('galaxyArms'),
    galaxySun: document.getElementById('galaxySun'),
    galaxySunLabel: document.getElementById('galaxySunLabel'),
    planets: [...svgS.querySelectorAll('.s-planet')],
    solarMoon: document.getElementById('solarMoon'),
    solarMoonOrbit: document.getElementById('solarMoonOrbit')
  };

  const layer = document.getElementById('layerCosmic');
  if (layer) layer.addEventListener('toggle', () => { if (layer.open) ensureLoop(); });
  st.ready = true;
  return true;
}

function updateText(simDate, g) {
  const sec = st.elapsedMs / 1000;
  if (st.el.universeReadout) {
    st.el.universeReadout.textContent = `推演 +${(sec * SCALE_SPEEDS.universeGyrPerSec * 10).toFixed(1)} 亿年 · 宇宙年龄约 138 亿年 · 可观测宇宙直径约 930 亿光年 · 哈勃膨胀使星系彼此远离（示意）`;
  }
  if (st.el.galaxyReadout) {
    st.el.galaxyReadout.textContent = `推演 +${(sec * SCALE_SPEEDS.galaxyMyrPerSec).toFixed(0)} 百万年 · 太阳距银心约 ${GALACTIC_MODEL.centerDistanceKpc.toFixed(1)} kpc（约 2.6 万光年）· 速度约 ${GALACTIC_MODEL.circularSpeedKms} km/s · 周期约 ${(GALACTIC_MODEL.orbitalPeriodMyr / 100).toFixed(1)} 亿年（模型参数）`;
  }
  if (st.el.solarReadout && g) {
    const pa = g.phaseAngle;
    const name = pa < 15 || pa > 345 ? '朔（新月）'
      : (Math.abs(pa - 180) < 15 ? '望（满月）' : (pa < 180 ? '盈' : '亏'));
    const ds = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(simDate);
    st.el.solarReadout.textContent = `推演时刻 ${ds} · 日地距离 ${g.rAU.toFixed(3)} AU（约 ${Math.round(g.distKm).toLocaleString('zh-CN')} km）· 月相 ${name} ${(g.illum * 100).toFixed(0)}% · 七政按真实黄经`;
  }
  if (st.el.clock) {
    st.el.clock.textContent = st.paused
      ? '推演已暂停（跟随全局时间暂停）'
      : `推演进行中 · 太阳系 1 秒 ≈ ${SCALE_SPEEDS.solarDaysPerSec} 天 · 银河系 1 秒 ≈ ${SCALE_SPEEDS.galaxyMyrPerSec} 百万年 · 宇宙级 1 秒 ≈ ${(SCALE_SPEEDS.universeGyrPerSec * 10).toFixed(0)} 亿年`;
  }
  if (st.el.status) st.el.status.textContent = st.paused ? '推演暂停' : '三尺度运转';
}

function draw(now) {
  const sec = st.elapsedMs / 1000;
  const anchorMs = st.anchorMs;

  // ① 宇宙级别：星系点沿径向向外流动，越靠外越淡，循环表示膨胀
  const pU = frac(yearFrac(anchorMs) + sec * SCALE_SPEEDS.universeGyrPerSec / 13.8);
  for (let i = 0; i < st.dots.length; i++) {
    const z = frac(pU + i * 0.6180339887);
    const ang = i * 2.39996323 + z * 0.55;
    const rr = 6 + z * 132;
    const x = 180 + Math.cos(ang) * rr;
    const y = 64 + Math.sin(ang) * rr * 0.34;
    const op = Math.sin(Math.PI * z);
    const dot = st.dots[i];
    dot.setAttribute('cx', x.toFixed(1));
    dot.setAttribute('cy', y.toFixed(1));
    dot.setAttribute('opacity', (op * 0.85).toFixed(2));
  }

  // ② 银河系级别：旋臂与太阳轨道同步角速度旋转（模型推演）
  const gPhi = TAU * frac(yearFrac(anchorMs)
    + sec * SCALE_SPEEDS.galaxyMyrPerSec / GALACTIC_MODEL.orbitalPeriodMyr);
  let armD = '';
  for (let arm = 0; arm < GALAXY_ARMS; arm++) {
    for (let k = 0; k <= ARM_SAMPLES; k++) {
      const u = k / ARM_SAMPLES;
      const rr = 9 + Math.pow(u, 0.85) * 106;
      const th = arm * Math.PI + gPhi + u * 2.35;
      const x = 180 + Math.cos(th) * rr;
      const y = 64 + Math.sin(th) * rr * 0.36;
      armD += (k === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
    }
  }
  if (st.el.galaxyArms) st.el.galaxyArms.setAttribute('d', armD.trim());
  const sunX = 180 + Math.cos(gPhi) * 58;
  const sunY = 64 + Math.sin(gPhi) * 58 * 0.36;
  if (st.el.galaxySun) {
    st.el.galaxySun.setAttribute('cx', sunX.toFixed(1));
    st.el.galaxySun.setAttribute('cy', sunY.toFixed(1));
  }
  if (st.el.galaxySunLabel) {
    st.el.galaxySunLabel.setAttribute('x', clamp(sunX, 26, 334).toFixed(1));
    st.el.galaxySunLabel.setAttribute('y', Math.max(24, sunY - 9).toFixed(1));
  }

  // ③ 太阳系级别：推演时刻 = 起点 + 已推演墙钟 × 10 天/秒；七政与地球位置取真实黄经
  const simMs = anchorMs + st.elapsedMs * (SCALE_SPEEDS.solarDaysPerSec * DAY_MS / 1000);
  const simDate = new Date(simMs);
  const A = astro();
  let g = null;
  if (A && A.HelioVector && A.Body && A.Rotation_EQJ_ECL) {
    try {
      const rotEcl = A.Rotation_EQJ_ECL();
      const lonOf = body => {
        const v = A.RotateVector(rotEcl, A.HelioVector(A.Body[body], simDate));
        return norm360(Math.atan2(v.y, v.x) / RAD);
      };
      const earthVec = A.HelioVector(A.Body.Earth, simDate);
      const rAU = Math.sqrt(earthVec.x * earthVec.x + earthVec.y * earthVec.y + earthVec.z * earthVec.z);
      const earthPos = { x: 180, y: 64 };
      for (let i = 0; i < SOLAR_PLANETS.length; i++) {
        const p = SOLAR_PLANETS[i];
        const lon = lonOf(p.key);
        const a = lon * RAD;
        const x = 180 + Math.cos(a) * p.rpx;
        const y = 64 - Math.sin(a) * p.rpx * SQUASH;
        if (p.key === 'Earth') { earthPos.x = x; earthPos.y = y; }
        const el = st.el.planets[i];
        if (el) el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      }
      const moonLon = A.EclipticGeoMoon(simDate).lon;
      const phaseAngle = A.MoonPhase(simDate);
      const mRad = moonLon * RAD;
      const mx = earthPos.x + Math.cos(mRad) * 14;
      const my = earthPos.y - Math.sin(mRad) * 14 * SQUASH;
      if (st.el.solarMoon) {
        st.el.solarMoon.setAttribute('cx', mx.toFixed(1));
        st.el.solarMoon.setAttribute('cy', my.toFixed(1));
      }
      if (st.el.solarMoonOrbit) {
        st.el.solarMoonOrbit.setAttribute('transform', `translate(${earthPos.x.toFixed(1)} ${earthPos.y.toFixed(1)})`);
      }
      g = {
        rAU,
        distKm: rAU * 149597870.7,
        phaseAngle,
        illum: (1 - Math.cos(phaseAngle * RAD)) / 2
      };
    } catch (err) {
      g = null;
    }
  }

  if (now - st.lastTextAt > 250) {
    updateText(simDate, g);
    st.lastTextAt = now;
  }
}

function frame(now) {
  st.rafId = 0;
  const layer = document.getElementById('layerCosmic');
  if (!layer || !layer.open) return;
  const dt = st.lastFrame ? Math.min(200, Math.max(0, now - st.lastFrame)) : 0;
  st.lastFrame = now;
  if (!st.paused) st.elapsedMs += dt;
  draw(now);
  st.rafId = requestAnimationFrame(frame);
}

function ensureLoop() {
  if (st.rafId) return;
  st.lastFrame = 0;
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
    st.lastTextAt = 0;
  }
  st.lastDateMs = ms;
  const paused = !!(opts && opts.paused);
  if (paused !== st.paused) {
    st.paused = paused;
    st.lastFrame = 0;
    st.lastTextAt = 0;
  }
  const layer = document.getElementById('layerCosmic');
  if (layer && layer.open) ensureLoop();
}
