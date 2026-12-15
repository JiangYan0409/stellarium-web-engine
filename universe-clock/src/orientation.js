// 设备朝向 → 星空视线方向
// 物理推导：W3C DeviceOrientation 设备坐标系(x=屏幕右, y=屏幕上, z=屏幕外法线)
// 经 R = Rz(α)·Rx(β)·Ry(γ) 旋转到 ENU 世界坐标(x=东, y=北, z=上)。
// 用户举设备观星时视线沿设备 -z（穿过屏幕背面指向天空），即 R 第三列取负：
//   E = -(cosα·sinγ + sinα·sinβ·cosγ)
//   N = -(sinα·sinγ - cosα·sinβ·cosγ)
//   U = -(cosβ·cosγ)
// 方位角 azimuth = atan2(E, N)（0=北, 90=东, 顺时针）；仰角 altitude = asin(U)。
// 全部为纯函数，便于 Node 断言测试；不依赖浏览器或引擎。

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export function normalizeAzimuth(deg) {
  return ((deg % 360) + 360) % 360;
}

// 由 alpha/beta/gamma（度）计算视线方位角与仰角（度）。
// northHeading: 可选真北方位角（度）。若提供（来自 deviceorientationabsolute 或
// webkitCompassHeading），用它校正方位，避免 alpha 相对初始方向的漂移。
// lastAzimuth: 天顶/天底奇异时（|U|≈1）保留上一次的方位角。
export function lookDirection(alpha, beta, gamma, options = {}) {
  const { northHeading = null, lastAzimuth = null } = options;
  const a = alpha * D2R, b = beta * D2R, g = gamma * D2R;
  const E = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
  const N = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
  const U = -(Math.cos(b) * Math.cos(g));
  const altitude = Math.asin(Math.max(-1, Math.min(1, U))) * R2D;

  let azimuth;
  if (Math.abs(U) > 0.9995) {
    // 视线接近天顶/天底，方位角无物理意义，保留上次值
    azimuth = lastAzimuth == null ? 0 : lastAzimuth;
  } else if (northHeading != null && Number.isFinite(northHeading)) {
    // 用真北锚点校正：把几何算出的相对方位旋转到真北基准。
    // 几何方位与设备顶部真北的偏差 = 几何azimuth - 几何推算的设备顶部方位。
    // 设备顶部(y轴)在水平面的投影方位 = atan2(Ey, Ny)，其中
    //   Ey = -sinα·cosβ, Ny = cosα·cosβ  → 顶部方位 ≈ atan2(-sinα, cosα) = -α
    // 故偏差 = azimuth - (-α) = azimuth + α；校正后 = northHeading + (azimuth + α)。
    const geomAz = normalizeAzimuth(Math.atan2(E, N) * R2D);
    azimuth = normalizeAzimuth(northHeading + geomAz + alpha);
  } else {
    azimuth = normalizeAzimuth(Math.atan2(E, N) * R2D);
  }
  return { azimuth, altitude };
}

// 循环平滑器：方位角按最短弧插值（处理 0/360 环绕），仰角线性插值。
export class OrientationSmoother {
  constructor(factor = 0.25) {
    this.factor = Math.max(0.05, Math.min(1, factor));
    this.azimuth = null;
    this.altitude = null;
  }
  reset() { this.azimuth = null; this.altitude = null; }
  push(az, alt) {
    if (this.azimuth == null || this.altitude == null) {
      this.azimuth = az; this.altitude = alt;
    } else {
      const delta = ((az - this.azimuth + 540) % 360) - 180; // 最短弧
      this.azimuth = normalizeAzimuth(this.azimuth + delta * this.factor);
      this.altitude += (alt - this.altitude) * this.factor;
    }
    return { azimuth: this.azimuth, altitude: this.altitude };
  }
}
