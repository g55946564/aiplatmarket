'use strict';
/*
 날씨·환율 중계(프록시) — 브라우저에서 외부 API 직접 호출이 막힌 환경(CSP·광고차단·사내망 등)의 대비책
   GET /api/paper/weather?lat=37.45&lon=126.70   → Open-Meteo 응답 그대로(서버 10분 캐시)
   GET /api/paper/fx                              → open.er-api.com(USD 기준) 응답 그대로(서버 30분 캐시)
 • 화면은 먼저 외부 API를 직접 호출하고, 실패하면 이 주소로 다시 시도합니다. 이 라우트가 없어도 화면은 정상(오류 안내만 표시).
 • 의존성 없음(Node 18+ 내장 fetch). 위도·경도는 한국 범위만 허용(남용 방지).

 연결(index.js):
   const w = require('./routes/paper-widgets');
   app.get('/api/paper/weather', w.weather);
   app.get('/api/paper/fx', w.fx);
*/
const cache = new Map();
async function cached(key, ttl, url){
  const c = cache.get(key);
  if(c && Date.now() - c.at < ttl) return c.data;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try{
    const r = await fetch(url, { signal: ctl.signal });
    if(!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    cache.set(key, { at: Date.now(), data });
    return data;
  }catch(e){ if(c) return c.data; throw e; }       // 실패하면 직전 성공 값을 사용
  finally{ clearTimeout(t); }
}
async function weather(req, res){
  const lat = Number(req.query.lat), lon = Number(req.query.lon);
  if(!(lat >= 33 && lat <= 39 && lon >= 124 && lon <= 132)) return res.status(400).json({ error: 'invalid coordinates' });
  const la = lat.toFixed(2), lo = lon.toFixed(2);
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + la + '&longitude=' + lo +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=3';
  try{ res.set('Cache-Control', 'public, max-age=300'); res.json(await cached('w:' + la + ',' + lo, 10 * 60 * 1000, url)); }
  catch(e){ console.warn('[paper-widgets] weather 실패:', e.message); res.status(502).json({ error: 'upstream failed' }); }
}
async function fx(req, res){
  try{ res.set('Cache-Control', 'public, max-age=600'); res.json(await cached('fx', 30 * 60 * 1000, 'https://open.er-api.com/v6/latest/USD')); }
  catch(e){ console.warn('[paper-widgets] fx 실패:', e.message); res.status(502).json({ error: 'upstream failed' }); }
}
module.exports = { weather, fx };
