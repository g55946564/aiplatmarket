'use strict';
/*
 메뉴별 최신 뉴스 자동 수집 — GET /api/paper/category-news            (전체 메뉴)
                              GET /api/paper/category-news?cat=welfare,sports   (일부 메뉴)
 ─────────────────────────────────────────────────────────────────────────────
 • 1순위: 네이버 검색 API(뉴스) — 환경변수의 아이디·시크릿 사용(이름은 아래 NAVER_ID / NAVER_SECRET 줄 참고).
 • 2순위(키 없음·호출 실패): 구글뉴스 RSS(키 없음).
 • 제목·출처·원문 링크·발행시각만 사용합니다. 기사 본문은 복사·저장하지 않고, 화면에는 제목과 원문 링크만 보여 줍니다.
 • 15분 캐시(만료돼도 직전 결과를 먼저 내려주고 뒤에서 갱신) → 방문자가 많아도 네이버 호출은 15분에 메뉴 수만큼만.
   메뉴 수 ≈ 40개 → 하루 약 3,800회(네이버 검색 API 일일 한도 25,000회 이내).
 • 한국복지신문㊉(/welfare) 기사 연동(선택): 환경변수 WELFARE_FEED_URL 에 한국복지신문 쪽 목록 API 주소를 넣으면,
   그 기사들이 사회·복지 하위 메뉴 맨 앞에 '한국복지신문㊉' 출처로 섞이고 화면에서 /welfare 로 연결됩니다.
   기대 형식: {"items":[{"title":"…","url":"/welfare/기사주소","category":"child","time":"2026-12-05T09:00:00+09:00"}]}
   category = welfare|child|senior|disabled|vulnerable|gov|private  (생략하면 welfare)
 • 메뉴별 검색어는 아래 CATS 에서 수정하세요(nq = 네이버용, | 는 OR).
 • 의존성 없음(Node 18+ 내장 fetch).

 연결(index.js):
   const news = require('./routes/paper-news-feed');
   app.get('/api/paper/category-news', news.handler);
*/
const NAVER_ID = process.env.NAVER_CLIENT_ID || process.env.NAVER_SEARCH_CLIENT_ID || process.env.NAVER_API_ID || '';
const NAVER_SECRET = process.env.NAVER_CLIENT_SECRET || process.env.NAVER_SEARCH_CLIENT_SECRET || process.env.NAVER_API_SECRET || '';

const DISCLAIMER = '본 뉴스는 투자 권유가 아니며, 투자 판단과 그에 따른 손익의 책임은 투자자 본인에게 있습니다.';
/* key = 화면 메뉴 키(data-tab). fin:true 는 투자 유의 문구를 붙임 */
const CATS = {
  headline:    { label: '오늘의 헤드라인', nq: '소상공인|소비자|상생' },
  store:       { label: '상생 스토어',     nq: '상생 스토어|소상공인 매장|전통시장' },
  benefit:     { label: '소비자 혜택',     nq: '소비자 혜택|할인 행사|환급|지원금 신청' },
  welfare:     { label: '사회·복지',       nq: '복지|사회복지|돌봄|취약계층' },
  local:       { label: '내고장뉴스',      nq: '인천|부평|계양|서구청|지역 소식' },
  education:   { label: '교육·특강',       nq: '교육|특강|평생교육|진로' },
  culture:     { label: '문화예술·뮤직',   nq: '문화예술|공연|전시|축제' },
  science:     { label: '과학',            nq: '과학|연구개발|신기술' },
  sports:      { label: '스포츠·건강',     nq: '스포츠|건강|생활체육' },
  global:      { label: '글로벌 뉴스',     nq: '국제|글로벌 경제|해외' },
  incident:    { label: '사건·사고',       nq: '사건|사고|화재|안전' },
  ai:          { label: 'AI',              nq: '인공지능|생성형 AI|AI 서비스' },
  ingredient:  { label: '식자재',          nq: '식자재|식재료 가격|물가' },
  agrifish:    { label: '농수산물',        nq: '농수산물|수산물|농산물 가격' },
  localspecial:{ label: '지역특산품',      nq: '지역특산품|특산물|지역 브랜드' },
  matjip:      { label: '맛집',            nq: '맛집|외식|식당 창업' },
  meotjip:     { label: '멋집',            nq: '핫플레이스|카페 명소|인기 매장' },
  goodstore:   { label: '더착한 가게',     nq: '착한가격업소|착한가게' },
  goodproduct: { label: '더착한 상품',     nq: '착한 소비|공정무역|친환경 제품' },
  realestate:  { label: '부동산·상가',     nq: '부동산|상가 임대|전월세' },
  interior:    { label: '인테리어',        nq: '인테리어|리모델링' },
  fashion:     { label: '패션',            nq: '패션|의류 산업' },
  mobility:    { label: '모빌리티·교통',   nq: '모빌리티|전기차|대중교통' },
  finance:     { label: '금융·세무',       nq: '금융|세금|세무|대출 금리', fin: true },
  crypto:      { label: '가상화폐',        nq: '비트코인|이더리움|가상자산|암호화폐', fin: true },
  stock:       { label: '주식',            nq: '코스피|코스닥|증시|뉴욕증시', fin: true },
  futures:     { label: '선물',            nq: '지수선물|코스피200선물|나스닥선물|원유선물|금선물', fin: true },
  environment: { label: '환경·에너지',     nq: '환경|에너지|탄소중립|재활용' },
  jobs:        { label: '사업·취업',       nq: '창업|취업|채용|일자리' },
  /* 디지털 복지신문(/welfare) 전용 */
  welfare_child:      { label: '아동·청소년 복지', nq: '소년소녀가장|아동복지|청소년 복지|결식아동' },
  welfare_senior:     { label: '노인복지',        nq: '노인복지|독거노인|어르신 돌봄|경로당' },
  welfare_disabled:   { label: '장애인복지',      nq: '장애인복지|장애인 일자리|장애인 자립|보조기기' },
  welfare_vulnerable: { label: '취약계층 복지',   nq: '취약계층|저소득층|위기가구|복지 사각지대' },
  welfare_gov:        { label: '정부지원정보',    nq: '복지 지원금|복지 공모사업|보조금 신청|복지 정책' },
  welfare_private:    { label: '민간복지·후원',   nq: '사회공헌|기업 후원|나눔 기부|복지재단' }
};
const WELFARE_FEED_URL = process.env.WELFARE_FEED_URL || '';
const WELFARE_KEY = { welfare: 'welfare', child: 'welfare_child', senior: 'welfare_senior', disabled: 'welfare_disabled', vulnerable: 'welfare_vulnerable', gov: 'welfare_gov', private: 'welfare_private' };
const OWN_NAME = '한국복지신문㊉';
const TTL = 15 * 60 * 1000, MAX_SUBS = 7, POOL = 5;
let store = { at: 0, data: {}, busy: null };

const SRC = { 'yna.co.kr': '연합뉴스', 'newsis.com': '뉴시스', 'news1.kr': '뉴스1', 'hankyung.com': '한국경제', 'mk.co.kr': '매일경제', 'sedaily.com': '서울경제',
  'edaily.co.kr': '이데일리', 'mt.co.kr': '머니투데이', 'fnnews.com': '파이낸셜뉴스', 'chosun.com': '조선일보', 'joongang.co.kr': '중앙일보', 'donga.com': '동아일보',
  'hani.co.kr': '한겨레', 'khan.co.kr': '경향신문', 'hankookilbo.com': '한국일보', 'kmib.co.kr': '국민일보', 'seoul.co.kr': '서울신문', 'munhwa.com': '문화일보',
  'kbs.co.kr': 'KBS', 'imbc.com': 'MBC', 'sbs.co.kr': 'SBS', 'ytn.co.kr': 'YTN', 'jtbc.co.kr': 'JTBC', 'etnews.com': '전자신문', 'zdnet.co.kr': 'ZDNet Korea',
  'newswire.co.kr': '뉴스와이어', 'incheonilbo.com': '인천일보', 'kyeongin.com': '경인일보', 'ichannel.co.kr': '인천in', 'korea.kr': '정책브리핑', 'welfarenews.net': '복지뉴스' };
const srcName = host => { host = String(host || '').replace(/^www\./, ''); const k = Object.keys(SRC).find(d => host === d || host.endsWith('.' + d)); return k ? SRC[k] : host; };

const decode = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const kstClock = d => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(11, 16);
const ago = iso => { if(!iso) return ''; const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전'; };

function parseRss(xml){
  const items = [];
  for(const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)){
    const b = m[1], tag = n => { const r = b.match(new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '>')); return r ? decode(r[1]) : ''; };
    const source = tag('source'); let title = tag('title');
    if(source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    const link = tag('link'); if(!title || !/^https?:\/\//i.test(link)) continue;
    const t = Date.parse(tag('pubDate'));
    items.push({ title, source: source || '구글뉴스', link, time: isNaN(t) ? null : new Date(t).toISOString() });
  }
  return items;
}
function parseNaver(j){
  const seen = new Set(), out = [];
  for(const it of (j && j.items) || []){
    const title = decode(it.title), link = String(it.originallink || it.link || '');
    if(!title || !/^https?:\/\//i.test(link) || seen.has(title)) continue; seen.add(title);
    let host = ''; try{ host = new URL(link).hostname; }catch(e){}
    const t = Date.parse(it.pubDate);
    out.push({ title, source: srcName(host) || '네이버뉴스', link, time: isNaN(t) ? null : new Date(t).toISOString() });
  }
  return out;
}
async function getJson(url, opt){
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try{ const r = await fetch(url, Object.assign({ signal: ctl.signal }, opt)); if(!r.ok) throw new Error('HTTP ' + r.status); return r; }
  finally { clearTimeout(t); }
}
async function fetchNaver(nq){
  const r = await getJson('https://openapi.naver.com/v1/search/news.json?query=' + encodeURIComponent(nq) + '&display=15&sort=date',
    { headers: { 'X-Naver-Client-Id': NAVER_ID, 'X-Naver-Client-Secret': NAVER_SECRET } });
  return parseNaver(await r.json());
}
async function fetchRss(nq){
  const q = nq.split('|').join(' OR ');
  const r = await getJson('https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:2d') + '&hl=ko&gl=KR&ceid=KR:ko', { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KMKNewsBot/1.0)' } });
  return parseRss(await r.text());
}
async function fetchItems(c){
  if(NAVER_ID && NAVER_SECRET){
    try{ const a = await fetchNaver(c.nq); if(a.length) return a; }
    catch(e){ console.warn('[category-news] 네이버 실패 → 구글뉴스 대체:', c.label, e.message); }
  }
  return fetchRss(c.nq);
}
function toArticle(c, items, at){
  if(!items.length) return null;
  const top = items[0], note = c.fin ? DISCLAIMER : c.label + ' 분야 최신 뉴스입니다. 제목을 누르면 언론사 원문으로 이동합니다.';
  return { kicker: c.label, title: top.title, dek: top.source + ' · ' + ago(top.time), byline: '출처: ' + top.source,
    figcaption: '자동 수집 · ' + kstClock(at) + ' 기준', pullQuote: note, url: top.link, external: true, auto: true,
    body: ['제목을 누르면 해당 언론사의 원문으로 이동합니다.', note],
    subs: items.slice(1, MAX_SUBS).map(i => ({ kicker: i.source, title: i.title, body: ago(i.time), url: i.link })) };
}
/* 한국복지신문㊉ 자체 기사 → 메뉴 키별 목록 (주소는 /welfare 로 시작하거나 aiplatmarket.com/welfare 여야 함) */
async function fetchOwn(){
  if(!WELFARE_FEED_URL) return {};
  try{
    const j = await (await getJson(WELFARE_FEED_URL)).json(), by = {};
    for(const it of (j && j.items) || []){
      const url = String(it.url || ''), key = WELFARE_KEY[it.category || 'welfare'];
      if(!key || !it.title || !/^\/welfare(?:[\/#?]|$)|^https?:\/\/(?:www\.)?aiplatmarket\.com\/welfare(?:[\/#?]|$)/i.test(url)) continue;
      const t = Date.parse(it.time);
      (by[key] = by[key] || []).push({ title: decode(it.title), source: OWN_NAME, link: url, time: isNaN(t) ? null : new Date(t).toISOString() });
    }
    Object.keys(by).forEach(k => by[k].sort((a, b) => String(b.time).localeCompare(String(a.time))));
    return by;
  }catch(e){ console.warn('[category-news] 한국복지신문 목록 실패(무시):', e.message); return {}; }
}
async function refresh(){
  const at = new Date(), keys = Object.keys(CATS), next = Object.assign({}, store.data), own = await fetchOwn();
  let i = 0;
  await Promise.all(Array.from({ length: POOL }, async () => {
    while(i < keys.length){
      const k = keys[i++];
      try{ const a = toArticle(CATS[k], (own[k] || []).concat(await fetchItems(CATS[k]).catch(e => { if(!(own[k] || []).length) throw e; return []; })), at); if(a) next[k] = a; }
      catch(e){ console.warn('[category-news] 수집 실패:', k, e.message); }     // 실패한 메뉴는 직전 결과 유지
    }
  }));
  store = { at: Date.now(), data: next, busy: null };
}
async function getAll(){
  const fresh = Date.now() - store.at < TTL;
  if(!fresh && !store.busy){ store.busy = refresh().catch(e => { console.error('[category-news]', e); store.busy = null; }); }
  if(!store.at || !Object.keys(store.data).length) await store.busy;      // 첫 요청만 기다림, 이후엔 직전 결과를 즉시 반환
  return store.data;
}
async function handler(req, res){
  try{
    const all = await getAll(), want = String(req.query.cat || '').split(',').map(s => s.trim()).filter(k => CATS[k]);
    const articles = {}; (want.length ? want : Object.keys(all)).forEach(k => { if(all[k]) articles[k] = all[k]; });
    res.set('Cache-Control', 'public, max-age=120');
    res.json({ updatedAt: store.at ? new Date(store.at).toISOString() : null, articles });
  }catch(e){ console.error('[category-news]', e); res.status(200).json({ updatedAt: null, articles: {} }); }
}
module.exports = { handler, getAll, parseRss, parseNaver, toArticle, CATS };
