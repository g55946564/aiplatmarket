'use strict';
/*
 가상화폐·주식·선물 뉴스 수집 — GET /api/paper/market-news
 ───────────────────────────────────────────────────────────────
 • 1순위: 네이버 검색 API(뉴스). 환경변수에 아이디·시크릿이 있으면 사용합니다 (이름은 아래 NAVER_ID / NAVER_SECRET 줄 참고).
 • 2순위(네이버 키가 없거나 호출 실패 시): 구글뉴스 RSS(키 없음).
 • 제목·출처·원문 링크·발행시각만 사용합니다. 기사 본문은 복사·저장하지 않고, 화면에는 제목과 원문 링크만 보여 줍니다.
 • 10분 캐시(네이버 일일 호출 한도 보호). 수집 실패 시 직전 성공 결과를 내려주고, 그것도 없으면 빈 articles 를 내려 화면은 안내 문구를 유지합니다.
 • 의존성 없음(Node 18+ 내장 fetch).

 연결(index.js):
   const { handler } = require('./routes/paper-market-news');
   app.get('/api/paper/market-news', handler);
*/
const NAVER_ID = process.env.NAVER_CLIENT_ID || process.env.NAVER_SEARCH_CLIENT_ID || process.env.NAVER_API_ID || '';
const NAVER_SECRET = process.env.NAVER_CLIENT_SECRET || process.env.NAVER_SEARCH_CLIENT_SECRET || process.env.NAVER_API_SECRET || '';
const QUERIES = {
  crypto:  { label: '가상화폐', q: '비트코인 OR 이더리움 OR 가상자산 OR 암호화폐', nq: '비트코인|이더리움|가상자산|암호화폐' },
  stock:   { label: '주식',     q: '코스피 OR 코스닥 OR 증시 OR 뉴욕증시', nq: '코스피|코스닥|증시|뉴욕증시' },
  futures: { label: '선물',     q: '지수선물 OR 코스피200선물 OR 나스닥선물 OR 원유선물 OR 금선물', nq: '지수선물|코스피200선물|나스닥선물|원유선물|금선물' }
};
const DISCLAIMER = '본 뉴스는 투자 권유가 아니며, 투자 판단과 그에 따른 손익의 책임은 투자자 본인에게 있습니다.';
const TTL = 10 * 60 * 1000, MAX_ITEMS = 7;
let cache = { at: 0, data: null };

const decode = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function parseRss(xml){
  const items = [];
  for(const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)){
    const b = m[1], tag = n => { const r = b.match(new RegExp('<' + n + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + n + '>')); return r ? decode(r[1]) : ''; };
    const source = tag('source');
    let title = tag('title');
    if(source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));   // "제목 - 매체명" 에서 매체명 분리
    const link = tag('link');
    if(!title || !/^https?:\/\//i.test(link)) continue;
    const t = Date.parse(tag('pubDate'));
    items.push({ title, source: source || '구글뉴스', link, time: isNaN(t) ? null : new Date(t).toISOString() });
  }
  return items;
}
const ago = iso => { if(!iso) return ''; const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전'; };

function toArticle(label, items){
  if(!items.length) return null;
  const top = items[0];
  return { kicker: label + ' 뉴스', title: top.title, dek: `${top.source} · ${ago(top.time)}`, byline: '출처: ' + top.source, figcaption: '',
    pullQuote: DISCLAIMER, url: top.link, external: true,
    body: ['제목을 누르면 해당 언론사의 원문으로 이동합니다.', DISCLAIMER],
    subs: items.slice(1, MAX_ITEMS).map(i => ({ kicker: i.source, title: i.title, body: ago(i.time), url: i.link })) };
}

async function fetchRss(q){
  const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:1d') + '&hl=ko&gl=KR&ceid=KR:ko';
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try{
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KMKNewsBot/1.0)' } });
    if(!r.ok) throw new Error('RSS HTTP ' + r.status);
    return parseRss(await r.text());
  } finally { clearTimeout(t); }
}

/* 네이버 검색 API(뉴스): 제목의 <b> 태그·HTML 엔티티를 정리하고, 출처는 원문 주소의 도메인으로 표시 */
async function fetchNaver(nq){
  const url = 'https://openapi.naver.com/v1/search/news.json?query=' + encodeURIComponent(nq) + '&display=15&sort=date';
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try{
    const r = await fetch(url, { signal: ctl.signal, headers: { 'X-Naver-Client-Id': NAVER_ID, 'X-Naver-Client-Secret': NAVER_SECRET } });
    if(!r.ok) throw new Error('Naver HTTP ' + r.status);
    return parseNaver(await r.json());
  } finally { clearTimeout(t); }
}
function parseNaver(j){
  const seen = new Set(), out = [];
  for(const it of (j && j.items) || []){
    const title = decode(it.title), link = String(it.originallink || it.link || '');
    if(!title || !/^https?:\/\//i.test(link) || seen.has(title)) continue;
    seen.add(title);
    let host = ''; try{ host = new URL(link).hostname.replace(/^www\./, ''); }catch(e){}
    const t = Date.parse(it.pubDate);
    out.push({ title, source: host || '네이버뉴스', link, time: isNaN(t) ? null : new Date(t).toISOString() });
  }
  return out;
}
async function fetchItems(v){
  if(NAVER_ID && NAVER_SECRET){
    try{ const a = await fetchNaver(v.nq); if(a.length) return a; }
    catch(e){ console.warn('[market-news] 네이버 실패 → 구글뉴스로 대체:', e.message); }
  }
  return fetchRss(v.q);
}

async function getMarketArticles(){
  if(cache.data && Date.now() - cache.at < TTL) return cache.data;
  const articles = {};
  await Promise.all(Object.entries(QUERIES).map(async ([k, v]) => {
    try{ const a = toArticle(v.label, await fetchItems(v)); if(a) articles[k] = a; }
    catch(e){ console.warn('[market-news] 수집 실패:', k, e.message); if(cache.data && cache.data.articles[k]) articles[k] = cache.data.articles[k]; }
  }));
  const data = { updatedAt: new Date().toISOString(), articles };
  if(Object.keys(articles).length) cache = { at: Date.now(), data };
  return data;
}

async function handler(req, res){
  try{ res.set('Cache-Control', 'public, max-age=300'); res.json(await getMarketArticles()); }
  catch(e){ console.error('[market-news]', e); res.status(200).json({ updatedAt: null, articles: {} }); }
}
module.exports = { handler, getMarketArticles, parseRss, parseNaver, toArticle };
