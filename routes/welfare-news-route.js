// 메인 서버(Express, Node 18+)에 붙여넣기: app.use('/api/welfare-news', require('./welfare-news-route'));
const E = process.env, c = new Map(), clean = s => String(s || '').replace(/<[^>]+>|&quot;|&#39;/g, '');
const j = (u, o) => fetch(u, o).then(r => r.ok ? r.json() : {}).catch(() => ({}));
module.exports = require('express').Router().get('/', async (q, s) => {
  const k = String(q.query.kw || q.query.q || '복지').slice(0, 60), h = c.get(k);
  if (h && Date.now() - h.t < 6e5) return s.json({ items: h.d });
  const [n, g] = await Promise.all([
    j('https://openapi.naver.com/v1/search/news.json?display=10&sort=date&query=' + encodeURIComponent(k), { headers: { 'X-Naver-Client-Id': E.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': E.NAVER_CLIENT_SECRET } }),
    j(`https://www.googleapis.com/customsearch/v1?key=${E.GOOGLE_SEARCH_API_KEY}&cx=${E.GOOGLE_SEARCH_CX}&dateRestrict=d7&num=10&q=${encodeURIComponent(k + ' 뉴스')}`)]);
  const d = [...(n.items || []).map(i => ({ title: clean(i.title), source: new URL(i.originallink || i.link).hostname.replace('www.', ''), date: i.pubDate, link: i.originallink || i.link })),
    ...(g.items || []).map(i => ({ title: clean(i.title), source: i.displayLink, date: (i.pagemap?.metatags?.[0] || {})['article:published_time'], link: i.link }))]
    .filter((x, i, a) => a.findIndex(y => y.title.slice(0, 25) === x.title.slice(0, 25)) === i)
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)).slice(0, 12);
  c.set(k, { t: Date.now(), d }); s.json({ items: d });
});
