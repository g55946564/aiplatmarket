'use strict';
/*
 날씨·환율 중계(프록시) — 브라우저에서 외부 API 직접 호출이 막힌 환경(CSP·광고차단·사내망 등)의 대비책
   GET /api/paper/weather?lat=37.45&lon=126.70   → Open-Meteo 응답 그대로(서버 10분 캐시)
   GET /api/paper/fx                              → 한국수출입은행 매매기준율(공식 고시, 영업일 11시경 갱신) / 키가 없거나 실패하면 open.er-api.com
                                                  (서버 30분 캐시)
 • 환율 정확도: 한국수출입은행 Open API 인증키(무료 신청)를 환경변수에 등록하면 '고시 매매기준율'을 사용합니다.
   환경변수 이름은 아래 KEXIM_KEY 줄 참고(다르면 이름만 바꾸세요). 실시간 시세가 아니라 영업일 1회 고시값입니다.
 GET /api/paper/coins                           → 업비트 KRW 마켓 시세(BTC·ETH·XRP·SOL·DOGE) (서버 10초 캐시, 키 불필요)
 GET /api/paper/stocks                          → 코스피·코스닥 지수 + 주요 종목 전 영업일 종가 (공공데이터포털 '금융위원회' 오픈API, 인증키 필요, 30분 캐시)
   · 환경변수 DATA_GO_KR_KEY (또는 PUBLIC_DATA_KEY / DATA_GO_KR_SERVICE_KEY) 에 '일반 인증키'를 등록. 없으면 {available:false} 로 응답해 화면이 안내 문구를 표시.
   · 실시간 시세가 아니라 영업일 다음 날 제공되는 종가 데이터입니다. 실시간이 필요하면 증권사 오픈API 등 별도 계약이 필요합니다.
 • 화면은 먼저 외부 API를 직접 호출하고, 실패하면 이 주소로 다시 시도합니다. 이 라우트가 없어도 화면은 정상(오류 안내만 표시).
 • 의존성 없음(Node 18+ 내장 fetch). 위도·경도는 한국 범위만 허용(남용 방지).

 연결(index.js):
   const w = require('./routes/paper-widgets');
   app.get('/api/paper/weather', w.weather);
   app.get('/api/paper/fx', w.fx);
*/
const KEXIM_KEY = process.env.KOREAEXIM_AUTHKEY || process.env.KEXIM_AUTHKEY || process.env.EXIM_AUTHKEY || process.env.KOREAEXIM_API_KEY || '';
const DATA_KEY = process.env.DATA_GO_KR_KEY || process.env.PUBLIC_DATA_KEY || process.env.DATA_GO_KR_SERVICE_KEY || '';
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
/* ── 가상화폐: 업비트 공개 시세(KRW 마켓). 서버가 10초 캐시로 대신 호출 → 브라우저의 호출 횟수 제한(Origin 헤더) 회피 ── */
const COIN_MARKETS = ['KRW-BTC', 'KRW-ETH', 'KRW-XRP', 'KRW-SOL', 'KRW-DOGE'];
async function coins(req, res){
  try{ res.set('Cache-Control', 'public, max-age=5'); res.json(await cached('coins', 10 * 1000, 'https://api.upbit.com/v1/ticker?markets=' + COIN_MARKETS.join(','))); }
  catch(e){ console.warn('[paper-widgets] coins 실패:', e.message); res.status(502).json({ error: 'upstream failed' }); }
}

/* ── 주식: 공공데이터포털 금융위원회 지수시세·주식시세(전 영업일 종가) ── */
const STOCKS = [['005930', '삼성전자'], ['000660', 'SK하이닉스'], ['035420', 'NAVER'], ['005380', '현대차'], ['035720', '카카오']];
const dgKey = () => /%[0-9A-Fa-f]{2}/.test(DATA_KEY) ? DATA_KEY : encodeURIComponent(DATA_KEY);   // 인코딩/디코딩 키 모두 허용
const items = j => { const it = j && j.response && j.response.body && j.response.body.items && j.response.body.items.item; return Array.isArray(it) ? it : it ? [it] : []; };
async function dg(url){
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try{ const r = await fetch(url, { signal: ctl.signal }); if(!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
async function fetchStocks(){
  const base = 'https://apis.data.go.kr/1160100/service/';
  const idxUrl = (name, ymd) => base + 'GetMarketIndexInfoService/getStockMarketIndex?serviceKey=' + dgKey() + '&resultType=json&numOfRows=1&pageNo=1&basDt=' + ymd + '&idxNm=' + encodeURIComponent(name);
  let ymd = '', kospi = null;
  for(let back = 0; back <= 7 && !kospi; back++){                    // 휴일·미제공일은 건너뛰고 가장 최근 영업일을 찾음
    ymd = kstYmd(back).replace(/-/g, '');
    kospi = items(await dg(idxUrl('코스피', ymd)))[0] || null;
  }
  if(!kospi) throw new Error('최근 7일 지수 데이터 없음');
  const kosdaq = items(await dg(idxUrl('코스닥', ymd)))[0];
  const idx = [kospi, kosdaq].filter(Boolean).map(o => ({ name: o.idxNm, value: num(o.clpr), diff: num(o.vs), rate: num(o.fltRt) }));
  const stocks = (await Promise.all(STOCKS.map(async ([code, name]) => {
    try{
      const o = items(await dg(base + 'GetStockSecuritiesInfoService/getStockPriceInfo?serviceKey=' + dgKey() + '&resultType=json&numOfRows=1&pageNo=1&basDt=' + ymd + '&likeSrtnCd=' + code))[0];
      return o ? { name, code, price: num(o.clpr), diff: num(o.vs), rate: num(o.fltRt) } : null;
    }catch(e){ return null; }
  }))).filter(Boolean);
  return { available: true, date: ymd.slice(0, 4) + '-' + ymd.slice(4, 6) + '-' + ymd.slice(6), label: '전 영업일 종가 기준 · 금융위원회 시세정보(공공데이터포털)', indices: idx, stocks };
}
async function stocks(req, res){
  if(!DATA_KEY) return res.json({ available: false, reason: 'no_key' });
  const c = cache.get('stocks');
  if(c && Date.now() - c.at < 30 * 60 * 1000) return res.json(c.data);
  try{ const data = await fetchStocks(); cache.set('stocks', { at: Date.now(), data }); res.set('Cache-Control', 'public, max-age=600'); res.json(data); }
  catch(e){ console.warn('[paper-widgets] stocks 실패:', e.message); if(c) return res.json(c.data); res.status(502).json({ error: 'upstream failed' }); }
}
module.exports = { weather, fx, coins, stocks, fetchKexim, fetchStocks };
