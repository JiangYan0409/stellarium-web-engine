// Open-Meteo 天气层：与天文引擎完全解耦。
// 重要：只在“现实模式”下获取/展示当前天气；探索模式不把当前天气冒充历史或未来实测。

const CODE = {
  0: '晴朗', 1: '大致晴朗', 2: '局部多云', 3: '阴天',
  45: '雾', 48: '雾凇', 51: '毛毛雨', 53: '中等毛毛雨', 55: '强毛毛雨',
  61: '小雨', 63: '中雨', 65: '大雨', 71: '小雪', 73: '中雪', 75: '大雪',
  80: '阵雨', 81: '中等阵雨', 82: '强阵雨', 95: '雷暴',
  96: '雷暴伴冰雹', 99: '强雷暴伴冰雹'
};

function windDir(d) {
  const a = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  if (d == null) return '—';
  return a[Math.round((d % 360) / 45) % 8];
}

export async function fetchCurrentWeather(lat, lon) {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=' + encodeURIComponent(lat)
    + '&longitude=' + encodeURIComponent(lon)
    + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,'
    + 'precipitation,weather_code,cloud_cover,wind_speed_10m,'
    + 'wind_direction_10m,visibility,pressure_msl'
    + '&timezone=auto';

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  const c = j.current;
  if (!c) throw new Error('响应中缺少 current 字段');

  return {
    temp: c.temperature_2m,
    feels: c.apparent_temperature,
    humidity: c.relative_humidity_2m,
    cloud: c.cloud_cover,
    wind: c.wind_speed_10m,
    windDirection: c.wind_direction_10m,
    rain: c.precipitation,
    visibility: c.visibility,
    pressure: c.pressure_msl,
    code: c.weather_code,
    label: CODE[c.weather_code] || '天气状况',
    time: c.time,
    timezone: j.timezone
  };
}

export function renderWeather(w, els) {
  els.temp.textContent = Number(w.temp).toFixed(1) + '°C';
  els.feels.textContent = '体感 ' + Number(w.feels).toFixed(1) + '°C';
  els.cloud.textContent = w.cloud + '%';
  els.humidity.textContent = w.humidity + '%';
  els.wind.textContent = Number(w.wind).toFixed(1) + ' km/h';
  els.windDir.textContent = '风向 ' + windDir(w.windDirection);
  els.rain.textContent = w.rain + ' mm';
  els.visibility.textContent = w.visibility == null ? '暂无' : (w.visibility / 1000).toFixed(1) + ' km';
  els.pressure.textContent = w.pressure + ' hPa';
}

export function clearWeather(els) {
  for (const key of ['temp', 'cloud', 'humidity', 'wind', 'rain', 'visibility', 'pressure']) {
    els[key].textContent = '—';
  }
  els.feels.textContent = '体感 —';
  els.windDir.textContent = '风向 —';
}
