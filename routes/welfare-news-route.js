// ※ 메인 개발창이 원본(welfare-news-route.js)에서 3곳만 고쳐 설치했습니다: ① 주소 해석 오류로 서버가 종료되지 않게 try/catch ② 도메인 추출 함수 host() ③ 캐시 상한 50개 + http(s) 링크만 허용
// 메인 서버(Express, Node 18+)에 붙여넣기: app.use('/api/welfare-news', require('./welfare-news-route'));
const E = process.env, c = new Map(), clean = s => String(s || '').replace(/<[^>]+>|&quot;|&#39;/g, '');
const host = u => { try { return new URL(u).hostname.replace('www.', ''); } catch (e) { return ''; } };   // [메인 수정 1/3] 주소가 이상해도 서버가 죽지 않게
const j = (u, o) => fetch(u, o).then(r => r.ok ? r.json() : {}).catch(() => ({}));
module.exports = require('express').Router().get('/', async (q, s) => { try {   // [메인 수정 2/3] 비동기 오류를 잡아 빈 목록으로 응답(처리되지 않은 오류로 서버가 종료되는 것을 방지)
  const k = String(q.query.kw || q.query.q || '복지').slice(0, 60), h = c.get(k);
  if (h && Date.now() - h.t < 6e5) return s.json({ items: h.d });
  const [n, g] = await Promise.all([
    j('https://openapi.naver.com/v1/search/news.json?display=10&sort=date&query=' + encodeURIComponent(k), { headers: { 'X-Naver-Client-Id': E.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': E.NAVER_CLIENT_SECRET } }),
    j(`https://www.googleapis.com/customsearch/v1?key=${E.GOOGLE_SEARCH_API_KEY}&cx=${E.GOOGLE_SEARCH_CX}&dateRestrict=d7&num=10&q=${encodeURIComponent(k + ' 뉴스')}`)]);
  const d = [...(n.items || []).map(i => ({ title: clean(i.title), source: host(i.originallink || i.link), date: i.pubDate, link: i.originallink || i.link })),
    ...(g.items || []).map(i => ({ title: clean(i.title), source: i.displayLink, date: (i.pagemap?.metatags?.[0] || {})['article:published_time'], link: i.link }))]
    .filter(x => x.title && /^https?:\/\//i.test(String(x.link || '')))   // [메인 수정] 제목·http(s) 주소가 없는 항목은 제외(javascript: 등 차단)
    .filter((x, i, a) => a.findIndex(y => y.title.slice(0, 25) === x.title.slice(0, 25)) === i)
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)).slice(0, 12);
  c.set(k, { t: Date.now(), d }); if (c.size > 50) c.delete(c.keys().next().value);   // [메인 수정 3/3] 캐시가 무한히 커지지 않게 상한 50개
  s.json({ items: d });
} catch (e) { console.warn('[welfare-news]', e.message); s.json({ items: [] }); } });
