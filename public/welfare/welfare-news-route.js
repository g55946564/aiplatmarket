// 메인 서버(Node/Express, Node 18+)에 추가: GET /api/welfare-news?q=구글검색어&kw=일반검색어
// 환경변수 이름은 Render 에 등록된 실제 이름으로 바꾸세요. (예: NAVER_CLIENT_ID / NAVER_CLIENT_SECRET)
// 사용: const welfareNews = require('./welfare-news-route'); app.use('/api/welfare-news', welfareNews);
const router = require('express').Router();
const cache = new Map(); // q → {t, d}
const strip = s => String(s || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

async function naver(kw) {
  const id = process.env.NAVER_CLIENT_ID, sec = process.env.NAVER_CLIENT_SECRET;
  if (!id || !sec) return [];
  const r = await fetch('https://openapi.naver.com/v1/search/news.json?display=10&sort=date&query=' + encodeURIComponent(kw),
    { headers: { 'X-Naver-Client-Id': id, 'X-Naver-Client-Secret': sec } });
  if (!r.ok) return [];
  const d = await r.json();
  return (d.items || []).map(i => ({ title: strip(i.title), source: host(i.originallink || i.link), date: i.pubDate, link: i.originallink || i.link }));
}
async function google(q) { // Google 뉴스 RSS (키 불필요)
  const r = await fetch('https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:7d') + '&hl=ko&gl=KR&ceid=KR:ko');
  if (!r.ok) return [];
  const x = await r.text(), out = [];
  for (const m of x.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const g = t => ((m[1].match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '');
    let t = strip(g('title')), i = t.lastIndexOf(' - ');
    out.push({ title: i > 0 ? t.slice(0, i) : t, source: strip(g('source')) || (i > 0 ? t.slice(i + 3) : ''), date: g('pubDate'), link: g('link') });
  }
  return out;
}
router.get('/', async (req, res) => {
  const q = String(req.query.q || '복지').slice(0, 120), kw = String(req.query.kw || q).slice(0, 60);
  const k = q + '|' + kw, c = cache.get(k);
  if (c && Date.now() - c.t < 5 * 60e3) return res.json({ items: c.d });
  const rs = await Promise.allSettled([naver(kw), google(q)]);
  const seen = new Set(), items = [];
  rs.forEach(r => (r.value || []).forEach(i => { const key = i.title.slice(0, 30); if (!seen.has(key)) { seen.add(key); items.push(i); } }));
  items.sort((a, b) => new Date(b.date) - new Date(a.date));
  const d = items.slice(0, 12);
  cache.set(k, { t: Date.now(), d });
  res.json({ items: d });
});
module.exports = router;
