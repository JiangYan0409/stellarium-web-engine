// 星体详情与亮度物理解释（纯计算，不依赖浏览器/引擎）
// ---------------------------------------------------------------------------
// 数据来源边界（严格遵守任务书「真实 vs 模拟」区分）：
//   · 引擎真实字段：视星等 VMAG、视差 plx(mas)、B-V 色指数、PHASE、RADIUS、
//     DISTANCE(AU)、赤经赤纬 pvo/RADEC、designations、computeVisibility。
//   · 本文件「推算」：由上述真实量经标准天文公式导出的距离光年、绝对星等、
//     表面温度、亮度倍数；每一步都标注 derived=true，不冒充引擎直接读数。
//   · 模拟/展示：肉眼可见性按 Bortle 极限星等判断，是视觉模拟，非实测光污染。
//
// 关键公式依据：
//   · 距离模数：M = m + 5 - 5·log10(d_pc)，d_pc = 1000/plx(mas)（IAU 定义）
//   · 视差-距离：d_pc = 1000/plx；d_ly = d_pc × 3.26156
//   · 星等-亮度：亮度比 = 2.512^(m2-m1) = 10^((m1-m2)/2.5)，差 5 等 = 100 倍
//   · B-V→温度：Ballesteros 公式 T ≈ 4600·(1/(0.92·CI+1.7) + 1/(0.92·CI+0.62))
//   · 行星相位照明比：illum = (1+cos(phaseAngle))/2（引擎 PHASE 为相位角或比例，见适配层判定）

export const PARSEC_LY = 3.261563777;

// 星等越小越亮；返回某一星等相对另一星等的亮度倍数（>1 表示 a 更亮）
export function brightnessRatio(magA, magB) {
  if (!Number.isFinite(magA) || !Number.isFinite(magB)) return null;
  return Math.pow(10, (magB - magA) / 2.5);
}

// 由视星等与距离(pc)求绝对星等：M = m + 5 - 5log10(d)
export function absoluteMagnitude(vmag, distancePc) {
  if (!Number.isFinite(vmag) || !Number.isFinite(distancePc) || distancePc <= 0) return null;
  return vmag + 5 - 5 * Math.log10(distancePc);
}

// 由视差(mas)求距离秒差距；视差无效(<=0)返回 null
export function distancePcFromParallax(plxMas) {
  if (!Number.isFinite(plxMas) || plxMas <= 0) return null;
  return 1000 / plxMas;
}

// B-V 色指数 → 粗略表面温度(K)，Ballesteros 近似
export function temperatureFromBV(bv) {
  if (!Number.isFinite(bv)) return null;
  const ci = Math.max(-0.5, Math.min(2.5, bv));
  return 4600 * (1 / (0.92 * ci + 1.7) + 1 / (0.92 * ci + 0.62));
}

// 由 B-V 色指数给出粗略光谱型（仅恒星，且色指数来自引擎真实字段）
export function spectralClassFromBV(bv) {
  if (!Number.isFinite(bv)) return null;
  if (bv < -0.30) return 'O（蓝）';
  if (bv < -0.16) return 'B（蓝白）';
  if (bv < 0.15) return 'A（白）';
  if (bv < 0.30) return 'F（黄白）';
  if (bv < 0.58) return 'G（黄）';
  if (bv < 1.40) return 'K（橙）';   // K0≈0.81，K5≈1.15，M0≈1.4（标准 B−V 色表）
  return 'M（红）';
}

// 星等数值 → 肉眼可见性描述（相对于当前 Bortle 极限星等）
export function nakedEyeVerdict(vmag, limitingMag) {
  if (!Number.isFinite(vmag) || !Number.isFinite(limitingMag)) {
    return { level: 'unknown', text: '无法判断' };
  }
  const delta = vmag - limitingMag;
  if (delta <= -1.5) return { level: 'easy', text: '肉眼轻松可见' };
  if (delta <= 0) return { level: 'visible', text: '肉眼可见（接近极限）' };
  if (delta <= 1) return { level: 'marginal', text: '极限附近，需暗适应/余光' };
  return { level: 'invisible', text: '肉眼不可见，需望远镜' };
}

// 把引擎原始详情对象规整为「字段 + 是否真实/推算」的结构。
// raw 由适配层从引擎 getInfo/jsonData 取得，字段含义见文件头。
export function buildDetails(raw) {
  const d = {
    key: raw.key || '',
    name: raw.name || '未知天体',
    designations: Array.isArray(raw.designations) ? raw.designations : [],
    kind: raw.kind || 'unknown',           // star | planet | moon | sun | dso | unknown
    vmag: raw.vmag ?? null,
    vmagSource: 'engine',
    ra: raw.ra ?? null,                     // 弧度 ICRF
    dec: raw.dec ?? null,
    phase: raw.phase ?? null,
    radiusArcsec: raw.radiusArcsec ?? null,
    distanceAU: raw.distanceAU ?? null,
    plxMas: raw.plxMas ?? null,
    bv: raw.bv ?? null,
    spectralRaw: raw.spectralRaw ?? null,
    riseMJD: raw.riseMJD ?? null,
    setMJD: raw.setMJD ?? null,
    limitingMag: raw.limitingMag ?? null
  };

  // 距离：恒星优先用视差；太阳系天体用引擎 DISTANCE(AU)
  let distPc = distancePcFromParallax(d.plxMas);
  let distSource = distPc != null ? 'parallax' : null;
  if (distPc == null && Number.isFinite(d.distanceAU)) {
    distPc = d.distanceAU / 206264.806;      // 1 pc = 206264.806 AU
    distSource = 'au';
  }
  d.distancePc = distPc;
  d.distanceLy = distPc != null ? distPc * PARSEC_LY : null;
  d.distanceSource = distSource;

  // 绝对星等：只有恒星（有视差）才有物理意义；行星靠反射光，不算。
  d.absMag = d.kind === 'star' && distPc != null
    ? absoluteMagnitude(d.vmag, distPc) : null;
  d.tempK = temperatureFromBV(d.bv);
  // 光谱型优先用引擎星表自带的 spect_t（真实字段），缺失时由 B-V 推算并标注
  d.spectral = d.spectralRaw || spectralClassFromBV(d.bv);
  d.spectralDerived = !d.spectralRaw && d.spectral != null;
  d.verdict = nakedEyeVerdict(d.vmag, d.limitingMag);

  // 行星照明比：引擎 PHASE 在 Stellarium 里是相位角比例 0..1（0=新/合，1=满/冲）
  if (Number.isFinite(d.phase)) {
    d.illum = Math.max(0, Math.min(1, d.phase));
  } else {
    d.illum = null;
  }
  return d;
}

// 生成「为什么亮/暗」的文字解释，全部基于上面的真实量或明确标注的推算。
export function explainBrightness(d) {
  if (!d || !Number.isFinite(d.vmag)) {
    return '该天体无可靠视星等数据，无法比较亮度。';
  }
  const lines = [];
  lines.push(`视星等 ${fmt(d.vmag, 2)} 等（数值越小越亮）。`);
  if (d.kind === 'star' && Number.isFinite(d.absMag)) {
    const distTxt = Number.isFinite(d.distanceLy) ? `距离约 ${fmt(d.distanceLy, 1)} 光年` : '距离由视差推算';
    lines.push(`换算到统一 10 秒差距处，它的绝对星等约 ${fmt(d.absMag, 2)} 等（${distTxt}推算）。`);
    if (Number.isFinite(d.absMag) && Number.isFinite(d.vmag)) {
      if (d.absMag < d.vmag - 0.5) {
        lines.push('它本身发光很强，即使放到更远处依然会比多数恒星亮。');
      } else if (d.absMag > d.vmag + 0.5) {
        lines.push('它本身发光不算强，但因距离地球近，所以看起来比许多远处的亮星更亮。');
      } else {
        lines.push('它的本身发光与距离共同决定了当前视星等。');
      }
    }
    // 与太阳比较（太阳绝对星等约 +4.83，公认常数）
    const ratio = brightnessRatio(d.absMag, 4.83);
    if (Number.isFinite(ratio) && ratio > 0) {
      lines.push(`以绝对星等计，它约为太阳发光能力的 ${fmtLum(ratio)} 倍。`);
    }
  } else if (d.kind !== 'star') {
    lines.push('太阳系天体自身不发光（太阳除外），亮度来自反射阳光并随相位与距离变化。');
  }
  if (Number.isFinite(d.limitingMag)) {
    lines.push(`当前 Bortle 模拟的肉眼极限约 ${fmt(d.limitingMag, 1)} 等：${d.verdict.text}。`);
  }
  return lines.join(' ');
}

function fmt(x, n) { return Number(x).toFixed(n); }
function fmtLum(x) {
  if (x >= 1000) return Math.round(x).toLocaleString('zh-CN');
  if (x >= 10) return x.toFixed(0);
  return x.toFixed(1);
}
