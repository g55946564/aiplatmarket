'use strict';
/*
 날씨·환율 중계(프록시) — 브라우저에서 외부 API 직접 호출이 막힌 환경(CSP·광고차단·사내망 등)의 대비책
   GET /api/paper/weather?lat=37.45&lon=126.70   → Open-Meteo 응답 그대로(서버 10분 캐시)
   GET /api/paper/fx                              → 한국수출입은행 매매기준율(공식 고시, 영업일 11시경 갱신) / 키가 없거나 실패하면 open.er-api.com
                                                  (서버 30분 캐시)
 • 환율 정확도: 한국수출입은행 Open API 인증키(무료 신청)를 환경변수에 등록하면 '고시 매매기준율'을 사용합니다.
   환경변수 이름은 아래 KEXIM_KEY 줄 참고(다르면 이름만 바꾸세요). 실시간 시세가 아니라 영업일 1회 고시값입니다.
 • 화면은 먼저 외부 API를 직접 호출하고, 실패하면 이 주소로 다시 시도합니다. 이 라우트가 없어도 화면은 정상(오류 안내만 표시).
 • 의존성 없음(Node 18+ 내장 fetch). 위도·경도는 한국 범위만 허용(남용 방지).

 연결(index.js):
   const w = require('./routes/paper-widgets');
   app.get('/api/paper/weather', w.weather);
   app.get('/api/paper/fx', w.fx);
*/
const KEXIM_KEY = process.env.KOREAEXIM_AUTHKEY || process.env.KEXIM_AUTHKEY || process.env.EXIM_AUTHKEY || process.env.KOREAEXIM_API_KEY || '';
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
/* 한국수출입은행 현재환율 API: 영업일 오전 11시경부터 당일 값이 제공되고, 휴일·11시 이전에는 빈 배열 → 최대 7일 전까지 거슬러 올라감 */
const kstYmd = back => new Date(Date.now() + 9 * 3600e3 - back * 86400e3).toISOString().slice(0, 10);
const num = v => Number(String(v == null ? '' : v).replace(/,/g, ''));
async function fetchKexim(){
  for(let back = 0; back <= 7; back++){
    const ymd = kstYmd(back);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    let arr;
    try{
      const r = await fetch('https://www.koreaexim.go.kr/site/program/financial/exchangeJSON?authkey=' + encodeURIComponent(KEXIM_KEY) + '&searchdate=' + ymd.replace(/-/g, '') + '&data=AP01', { signal: ctl.signal });
      if(!r.ok) throw new Error('KEXIM HTTP ' + r.status);
      arr = await r.json();
    } finally { clearTimeout(t); }
    if(!Array.isArray(arr) || !arr.length) continue;                       // 휴일 또는 아직 미고시
    if(arr[0].result && Number(arr[0].result) !== 1) throw new Error('KEXIM result ' + arr[0].result);   // 3: 인증키 오류, 4: 일일 한도 초과
    const pick = (unit, name, flag) => { const o = arr.find(x => x.cur_unit === unit); const v = o && num(o.deal_bas_r || o.kftc_deal_bas_r); return v ? { code: unit, name, flag, value: v } : null; };
    const rows = [pick('USD', '미국 USD', '🇺🇸'), pick('JPY(100)', '일본 JPY(100엔)', '🇯🇵'), pick('EUR', '유럽 EUR', '🇪🇺'), pick('CNH', '중국 CNY', '🇨🇳')].filter(Boolean);
    if(rows.length) return { source: 'koreaexim', label: '한국수출입은행 매매기준율', date: ymd, rows };
  }
  throw new Error('KEXIM 최근 7일 데이터 없음');
}
async function fx(req, res){
  const c = cache.get('fx');
  if(c && Date.now() - c.at < 30 * 60 * 1000){ res.set('Cache-Control', 'public, max-age=600'); return res.json(c.data); }
  let data = null;
  if(KEXIM_KEY){ try{ data = await fetchKexim(); } catch(e){ console.warn('[paper-widgets] 수출입은행 환율 실패 → er-api 대체:', e.message); } }
  try{
    if(!data) data = await cached('fx-er', 30 * 60 * 1000, 'https://open.er-api.com/v6/latest/USD');
    cache.set('fx', { at: Date.now(), data }); res.set('Cache-Control', 'public, max-age=600'); res.json(data);
  }catch(e){ if(c) return res.json(c.data); console.warn('[paper-widgets] fx 실패:', e.message); res.status(502).json({ error: 'upstream failed' }); }
}
module.exports = { weather, fx, fetchKexim };
