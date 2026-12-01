import { withRequestTimeout } from "./requestTimeout";
/**
 * Weather client — Open-Meteo direct (free, no key, no proxy).
 * Geolocates via browser GPS, falls back to 北京.
 * Caches in localStorage, TTL 30 min (weather changes fast enough).
 */

// ── WMO weather code → Chinese description ──
const WMO_MAP: Record<number, { icon: string; desc: string }> = {
  0:  { icon: "☀️",  desc: "晴" },
  1:  { icon: "⛅",  desc: "多云" },
  2:  { icon: "⛅",  desc: "多云" },
  3:  { icon: "☁️",  desc: "多云" },
  45: { icon: "🌫️", desc: "雾" },
  48: { icon: "🌫️", desc: "雾" },
  51: { icon: "🌧️", desc: "毛毛雨" },
  53: { icon: "🌧️", desc: "毛毛雨" },
  55: { icon: "🌧️", desc: "毛毛雨" },
  61: { icon: "🌧️", desc: "雨" },
  63: { icon: "🌧️", desc: "雨" },
  65: { icon: "🌧️", desc: "雨" },
  71: { icon: "❄️",  desc: "雪" },
  73: { icon: "❄️",  desc: "雪" },
  75: { icon: "❄️",  desc: "雪" },
  80: { icon: "🌧️", desc: "阵雨" },
  81: { icon: "🌧️", desc: "阵雨" },
  82: { icon: "🌧️", desc: "阵雨" },
  95: { icon: "⛈️",  desc: "雷暴" },
  96: { icon: "⛈️",  desc: "雷暴" },
  99: { icon: "⛈️",  desc: "雷暴" },
};

function wmoInfo(code: number): { icon: string; desc: string } {
  return WMO_MAP[code] || { icon: "🌤️", desc: "天气未知" };
}

// ── Dressing advice ──
export function getDressingAdvice(temp: number, weatherCode: number): string {
  let advice = "";
  const W = weatherCode;

  if (temp < 5)      advice = "天气寒冷，建议穿羽绒服、厚毛衣、保暖内衣";
  else if (temp < 15) advice = "天气偏凉，建议穿大衣、薄羽绒服、加绒卫衣";
  else if (temp < 25) advice = "温度舒适，推荐穿单衣、衬衫、薄外套";
  else if (temp < 30) advice = "天气较热，建议穿短袖、短裤、裙子";
  else                advice = "天气炎热，推荐短袖、背心、清凉材质";

  // rain
  if (W >= 51 && W <= 65)  advice += "。🌂 今天有雨，记得带伞，穿防水鞋";
  if (W >= 80 && W <= 82)  advice += "。🌂 今天有阵雨，记得带伞，穿防水鞋";
  // snow
  if (W >= 71 && W <= 77)  advice += "。❄️ 下雪天，注意防滑，穿防滑雪地靴";
  // fog
  if (W === 45 || W === 48) advice += "。🌫️ 有雾，注意出行安全";
  // thunder
  if (W >= 95 && W <= 99)  advice += "。⛈️ 雷暴天气，尽量避免户外活动";

  return advice;
}

// ── Cache ──
const CACHE_KEY = "sk_weather2";
const CACHE_TTL = 30 * 60 * 1000; // 30 min

interface WeatherResult {
  temp: number;
  weatherCode: number;
  icon: string;
  desc: string;
  advice: string;
  city: string;
  lat: number;
  lon: number;
  locationFallback?: boolean;
}

function saveCache(data: { current: WeatherResult; forecast: ForecastDay[] }) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch (e) {
    console.warn("[天气缓存] 本地存储写入失败", e);
  }
}

function loadCache(): { current: WeatherResult; forecast: ForecastDay[] } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (Date.now() - entry.ts < CACHE_TTL) return entry.data;
  } catch { /* A corrupt cache is ignored; the live request below can recover. */ }
  return null;
}

// ── 中国主要城市经纬度范围表（即时兜底，无需网络） ──
interface CityBox {
  name: string;
  latMin: number; latMax: number;
  lonMin: number; lonMax: number;
}

const CITY_BOXES: CityBox[] = [
  // 直辖市
  { name: "北京", latMin: 39.4, latMax: 41.0, lonMin: 115.4, lonMax: 117.5 },
  { name: "上海", latMin: 30.7, latMax: 31.5, lonMin: 121.0, lonMax: 121.8 },
  { name: "天津", latMin: 38.5, latMax: 40.2, lonMin: 116.7, lonMax: 118.0 },
  { name: "重庆", latMin: 28.8, latMax: 30.5, lonMin: 105.5, lonMax: 107.5 },
  // 省会 + 主要城市
  { name: "广州", latMin: 22.5, latMax: 23.8, lonMin: 112.5, lonMax: 113.8 },
  { name: "深圳", latMin: 22.4, latMax: 22.9, lonMin: 113.7, lonMax: 114.6 },
  { name: "杭州", latMin: 29.8, latMax: 30.7, lonMin: 119.8, lonMax: 120.8 },
  { name: "南京", latMin: 31.2, latMax: 32.6, lonMin: 118.3, lonMax: 119.2 },
  { name: "成都", latMin: 30.2, latMax: 31.0, lonMin: 103.5, lonMax: 104.5 },
  { name: "武汉", latMin: 29.9, latMax: 31.4, lonMin: 113.7, lonMax: 115.0 },
  { name: "西安", latMin: 33.5, latMax: 34.5, lonMin: 108.5, lonMax: 109.5 },
  { name: "郑州", latMin: 34.1, latMax: 34.9, lonMin: 113.2, lonMax: 114.2 },
  { name: "长沙", latMin: 27.8, latMax: 28.7, lonMin: 112.5, lonMax: 113.5 },
  { name: "福州", latMin: 25.5, latMax: 26.6, lonMin: 118.8, lonMax: 119.8 },
  { name: "合肥", latMin: 31.3, latMax: 32.2, lonMin: 116.8, lonMax: 117.8 },
  { name: "南昌", latMin: 28.3, latMax: 29.0, lonMin: 115.5, lonMax: 116.2 },
  { name: "济南", latMin: 36.2, latMax: 37.0, lonMin: 116.5, lonMax: 117.5 },
  { name: "苏州", latMin: 30.9, latMax: 31.7, lonMin: 120.2, lonMax: 121.2 },
  { name: "无锡", latMin: 31.1, latMax: 31.9, lonMin: 119.8, lonMax: 120.7 },
  { name: "宁波", latMin: 29.4, latMax: 30.3, lonMin: 121.0, lonMax: 122.0 },
  { name: "青岛", latMin: 35.5, latMax: 36.5, lonMin: 120.0, lonMax: 121.0 },
  { name: "厦门", latMin: 24.2, latMax: 24.8, lonMin: 117.8, lonMax: 118.4 },
  { name: "昆明", latMin: 24.5, latMax: 25.5, lonMin: 102.2, lonMax: 103.2 },
  { name: "贵阳", latMin: 26.0, latMax: 27.0, lonMin: 106.2, lonMax: 107.2 },
  { name: "南宁", latMin: 22.3, latMax: 23.2, lonMin: 108.0, lonMax: 108.7 },
  { name: "海口", latMin: 19.5, latMax: 20.3, lonMin: 110.0, lonMax: 110.7 },
  { name: "石家庄", latMin: 37.6, latMax: 38.6, lonMin: 114.0, lonMax: 115.0 },
  { name: "太原", latMin: 37.4, latMax: 38.2, lonMin: 112.1, lonMax: 113.0 },
  { name: "沈阳", latMin: 41.3, latMax: 42.2, lonMin: 122.8, lonMax: 123.8 },
  { name: "长春", latMin: 43.4, latMax: 44.4, lonMin: 124.8, lonMax: 125.7 },
  { name: "哈尔滨", latMin: 45.2, latMax: 46.2, lonMin: 126.0, lonMax: 127.2 },
  { name: "兰州", latMin: 35.5, latMax: 36.5, lonMin: 103.2, lonMax: 104.2 },
  { name: "西宁", latMin: 36.2, latMax: 37.0, lonMin: 101.3, lonMax: 102.2 },
  { name: "呼和浩特", latMin: 40.3, latMax: 41.2, lonMin: 111.2, lonMax: 112.2 },
  { name: "乌鲁木齐", latMin: 43.3, latMax: 44.2, lonMin: 87.2, lonMax: 88.3 },
  { name: "拉萨", latMin: 29.3, latMax: 29.9, lonMin: 90.7, lonMax: 91.5 },
  { name: "银川", latMin: 38.0, latMax: 38.9, lonMin: 105.8, lonMax: 106.5 },
  { name: "东莞", latMin: 22.6, latMax: 23.2, lonMin: 113.5, lonMax: 114.2 },
  { name: "佛山", latMin: 22.6, latMax: 23.3, lonMin: 112.7, lonMax: 113.3 },
  { name: "珠海", latMin: 21.8, latMax: 22.5, lonMin: 113.2, lonMax: 113.8 },
  { name: "中山", latMin: 22.1, latMax: 22.8, lonMin: 113.1, lonMax: 113.7 },
  { name: "惠州", latMin: 22.5, latMax: 23.7, lonMin: 114.0, lonMax: 115.0 },
  { name: "常州", latMin: 31.2, latMax: 32.0, lonMin: 119.5, lonMax: 120.3 },
  { name: "南通", latMin: 31.5, latMax: 32.5, lonMin: 120.5, lonMax: 121.8 },
  { name: "徐州", latMin: 33.8, latMax: 34.8, lonMin: 116.5, lonMax: 117.9 },
  { name: "温州", latMin: 27.4, latMax: 28.4, lonMin: 120.2, lonMax: 121.2 },
  { name: "绍兴", latMin: 29.6, latMax: 30.3, lonMin: 120.2, lonMax: 121.0 },
  { name: "烟台", latMin: 36.5, latMax: 37.8, lonMin: 120.3, lonMax: 121.8 },
  { name: "潍坊", latMin: 36.2, latMax: 37.2, lonMin: 118.5, lonMax: 119.6 },
  { name: "大连", latMin: 38.4, latMax: 39.5, lonMin: 121.0, lonMax: 122.2 },
];

/** 根据经纬度即时匹配中国城市（无需网络） */
export function guessCity(lat: number, lon: number): string {
  for (const box of CITY_BOXES) {
    if (lat >= box.latMin && lat <= box.latMax && lon >= box.lonMin && lon <= box.lonMax) {
      return box.name;
    }
  }
  return "当前所在城市";
}

// ── Reverse geocode lat/lon → Chinese city name ──
// 5 秒硬性超时，超时或失败立即用 guessCity 兜底
async function reverseGeo(lat: number, lon: number): Promise<string> {
  // 先立即算兜底城市（保证一定有值）
  const fallback = guessCity(lat, lon);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=zh&zoom=10`;
    const r = await fetch(url, {
      headers: { "User-Agent": "StyleKeeper/1.0" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!r.ok) return fallback;
    const j = await r.json();
    const a = j.address;
    if (a) {
      const precise = a.city || a.town || a.county || a.state || a.province || "";
      if (precise) return precise;
    }
  } catch {
    // 超时、网络错误、AbortError — 全部走兜底
  }
  return fallback;
}

/**
 * 导出 reverseGeo 供组件后台重试
 * @param lat 纬度
 * @param lon 经度
 * @param currentCity 当前显示的城市（用于静默比对，避免闪烁）
 * @returns 精确城市名，失败或相同则返回 null
 */
export async function tryRefreshCity(lat: number, lon: number, currentCity: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=zh&zoom=12`;
    const r = await fetch(url, {
      headers: { "User-Agent": "StyleKeeper/1.0" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!r.ok) return null;
    const j = await r.json();
    const a = j.address;
    if (a) {
      const precise = a.city || a.town || a.county || a.suburb || a.state || a.province || "";
      if (!precise) return null;
      // 静默比对 — 完全相同或后缀细化跳过（如 "北京"→"北京市" 不更新），
      // 但兜底是粗糙名时允许细化（如 "北京"→"北京市西城区" 实际不走这里，见下方）
      if (precise === currentCity) return null;
      // 如果精确名与兜底名不同，静默更新（如 "北京"→"北京市朝阳区"）
      return precise;
    }
  } catch (e: unknown) {
    // AbortError 或网络错误 — 用 warn 而非 error
    if (!(e instanceof Error && e.name === "AbortError")) {
      console.warn("[后台静默更新] 请求失败:", e instanceof Error ? e.message : "网络异常");
    }
  }
  return null;
}

// ── Forecast ──
export interface ForecastDay {
  date: string;       // "2026-07-01"
  weatherCode: number;
  maxTemp: number;
  minTemp: number;
  icon: string;
  desc: string;
}

export async function getWeather(): Promise<{ current: WeatherResult; forecast: ForecastDay[] }> {
  // 1. cache hit
  const cached = loadCache();
  if (cached) {
    console.log("[天气请求] 命中缓存，daily 长度:", cached.forecast?.length || 0, JSON.stringify(cached.forecast?.map(f => ({date:f.date,desc:f.desc})) || []));
    return cached;
  }

  // 2. geolocate — 兜底北京
  let lat = 39.9042, lon = 116.4074, geoNote = "";
  try {
    const pos = await Promise.race([
      new Promise<GeolocationPosition>((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { timeout: 3000 })
      ),
      new Promise<GeolocationPosition>((_, rej) =>
        setTimeout(() => rej(new Error("timeout")), 4000)
      )
    ]);
    lat = Math.round(pos.coords.latitude * 100) / 100;
    lon = Math.round(pos.coords.longitude * 100) / 100;
  } catch {
    geoNote = "定位失败，已显示默认城市天气";
  }

  console.log("[天气请求] 开始请求天气数据，经纬度:", lat, ",", lon);

  // 3. 即时兜底城市名 — 绝不阻塞
  const fallbackCity = guessCity(lat, lon);

  // 4. Nominatim 后台获取（最多等 5 秒，超时就用兜底）
  const cityPromise = reverseGeo(lat, lon).catch(() => fallbackCity);

  // 5. fetch Open-Meteo — direct, no proxy, no key — with 5-day forecast
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=Asia/Shanghai&forecast_days=5`;
    const j = await withRequestTimeout(async (signal) => {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error("天气服务暂不可用");
      return response.json();
    }, 12000);
    const cw = j.current_weather;
    console.log("[天气请求] Open-Meteo 响应 daily 字段:", JSON.stringify(j.daily));
    if (cw && typeof cw.temperature === "number" && Number.isFinite(cw.temperature)) {
      // 等待逆地理（最多 5 秒），超时自动用兜底
      const city = await cityPromise;
      const info = wmoInfo(cw.weathercode);
      const current: WeatherResult = {
        temp: cw.temperature,
        weatherCode: cw.weathercode,
        icon: info.icon,
        desc: info.desc,
        advice: (geoNote ? geoNote + "。" : "") + getDressingAdvice(cw.temperature, cw.weathercode),
        city: geoNote ? `${fallbackCity}（默认）` : city,
        locationFallback: Boolean(geoNote),
        lat,
        lon,
      };

      // Parse 5-day forecast
      const forecast: ForecastDay[] = [];
      const daily = j.daily;
      if (daily && daily.time) {
        for (let i = 0; i < daily.time.length; i++) {
          const wc = daily.weathercode?.[i] ?? 0;
          const wi = wmoInfo(wc);
          forecast.push({
            date: daily.time[i],
            weatherCode: wc,
            maxTemp: Math.round(daily.temperature_2m_max?.[i] ?? current.temp),
            minTemp: Math.round(daily.temperature_2m_min?.[i] ?? current.temp),
            icon: wi.icon,
            desc: wi.desc,
          });
        }
      }

      console.log("[天气请求] 请求成功，daily 数组长度:", forecast.length, JSON.stringify(forecast.map(f => ({date:f.date,desc:f.desc,temp:f.maxTemp}))));

      const result = { current, forecast };
      saveCache(result);
      if (geoNote) console.warn(geoNote);
      return result;
    }
  } catch(e) {
    console.error("[天气请求] Open-Meteo 请求异常:", e);
  }

  throw new Error("天气暂不可用，请检查网络后重试");
}
