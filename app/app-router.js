/* 앱 관련 경로 모음: index.js에서 require('./app-router')(app); 한 줄로 연결 */
const fs = require('fs');
const path = require('path');

const FEATURED = path.join(__dirname, 'data', 'promo-featured.json');
const ASSETLINKS = path.join(__dirname, 'assetlinks.json'); // Play 등록 후 서명 지문으로 작성
const DISCLOSURE = ['ad', 'partner', 'own'];

const isHttps = (u, max) => typeof u === 'string' && u.length <= max && /^https:\/\/\S+$/.test(u);
const validDate = (s) => !s || !isNaN(Date.parse(s));

function loadFeatured() {
  try { const a = JSON.parse(fs.readFileSync(FEATURED, 'utf8')); return Array.isArray(a) ? a : []; }
  catch (e) { return []; }
}

module.exports = function (app) {
  // 도메인 인증: 파일이 없으면 HTML이 아니라 404 JSON으로 응답
  app.get('/.well-known/assetlinks.json', (req, res) => {
    fs.readFile(ASSETLINKS, 'utf8', (err, txt) => {
      if (err) return res.status(404).json({ error: 'not configured' });
      res.type('application/json').send(txt);
    });
  });

  // 제휴·추천 앱 영역: 공개 필드만 하나씩 지정해서 응답 (SECURITY.md 원칙 1)
  app.get('/api/promo/public/featured', (req, res) => {
    const now = Date.now();
    const items = loadFeatured()
      .filter((d) => d && /^[A-Za-z0-9-]{1,40}$/.test(d.id || '')
        && DISCLOSURE.includes(d.disclosure)
        && isHttps(d.linkUrl, 500)
        && (!d.imageUrl || isHttps(d.imageUrl, 500))
        && validDate(d.startAt) && validDate(d.endAt)
        && (!d.startAt || Date.parse(d.startAt) <= now)
        && (!d.endAt || Date.parse(d.endAt) >= now))
      .map((d) => ({
        id: d.id,
        title: String(d.title || '').slice(0, 30),
        description: String(d.description || '').slice(0, 80),
        imageUrl: d.imageUrl || '',
        linkUrl: d.linkUrl,
        disclosure: d.disclosure,
        order: Number(d.order) || 0,
        startAt: d.startAt || null,
        endAt: d.endAt || null,
      }))
      .sort((a, b) => a.order - b.order);
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ items });
  });
};
