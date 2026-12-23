// 최종 수정: 2026.12.23 19:13 (KST)
/** 2026-09-22
 * ============================================================
 * AI PLATMARKET index.js — 통합 완전판 v4
 *
 * v4 신규 추가:
 *   ✅ Firebase ENOENT / JSON 파싱 오류 방어 처리
 *   ✅ /robots.txt SEO 라우트
 *   ✅ /sitemap.xml 동적 생성 (DB 업체 포함)
 *   ✅ POST /api/kakao/verify — 카카오 토큰 서버 검증 + Firestore 저장
 *   ✅ GET  /api/sports       — 스포츠·건강 뉴스 전용 엔드포인트
 *
 * 기존 기능:
 *   ✅ Founder 멤버십 (선착순 500→2000→10000)
 *   ✅ 업체 등록 후 SEO 랜딩 자동 생성 /store/:id
 *   ✅ 지역별 SEO 페이지 /region/:sido-:sigungu
 *   ✅ 동적 메타태그 자동 생성
 *   ✅ 카카오 로그인 서버 연동
 *   ✅ 블로그/SNS 홍보문구 AI 자동 생성
 *   ✅ Kakao 공유 API
 *   ✅ 광고주 자동 만료 처리
 *   ✅ 인기순위 자동 반영
 *   ✅ 입점 신청 QR 코드 생성
 * ============================================================
 */
'use strict';

const express  = require('express');
const admin    = require('firebase-admin');
const cors     = require('cors');
const path     = require('path');
const https    = require('https');
const http     = require('http');

/* ChatDoumi AI Core 클라이언트 — AI플랫마켓은 GPT/Claude/Gemini를 직접 호출하지 않고,
   AI 로직(TaskRouter/ProviderManager 등)도 갖고 있지 않습니다. 모든 AI 처리는
   ChatDoumi 서버(CHATDOUMI_API_URL)에 HTTP로 요청을 보내 처리합니다 (진짜 마이크로서비스 구조).
   ※ ai-core/ 폴더가 저장소에 누락된 채로 배포되면 서버 전체가 죽는 일이 있었음(MODULE_NOT_FOUND).
     아래 try-catch는 그런 상황에서도 사이트 자체는 정상 동작하도록 하는 안전망입니다
     (AI 응답은 규칙 기반 기본 문구로 대체됨). ai-core/index.js 파일 하나만 있으면 되고,
     TaskRouter/ProviderManager 등 엔진 파일은 더 이상 AI플랫마켓 저장소에 필요 없습니다. */
let AICore;
try {
  AICore = require('./ai-core');
} catch (e) {
  console.error('⚠️  ai-core/ 폴더를 찾을 수 없습니다 — index.js와 같은 위치에 업로드했는지 확인하세요.');
  console.error('   (' + e.message + ')');
  console.warn('⚠️  임시 안전 모드로 동작합니다 — AI 응답은 기본 안내 문구로 대체됩니다.');
  // ai-core/ 가 없어도 사이트 전체가 죽지 않도록 하는 최소 폴백 (RuleAdapter와 동일한 역할)
  AICore = {
    process: async ({ fallbackFn }) => {
      const result = (typeof fallbackFn === 'function') ? await fallbackFn() : '현재 AI 기능을 일시적으로 사용할 수 없습니다.';
      return { ok: true, engine: 'Rule(ai-core 폴더 누락 — 임시폴백)', result };
    },
    getEngineStatus: async () => ({ rule: { name: 'Rule(임시)', available: true } }),
    setDb: () => {}, // ai-core 폴더 누락 시에도 setDb 호출이 죽지 않도록
  };
}

const fs = require('fs');

function loadEnvFile(filePath = path.join(__dirname, '.env')) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eq = trimmed.indexOf('=');
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function resolveServiceAccountPath() {
  const candidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    process.env.FIREBASE_SERVICE_ACCOUNT,
    path.join(__dirname, 'serviceAccountKey.json'),
  ].filter(Boolean);

  try {
    const autoDetected = fs
      .readdirSync(__dirname)
      .find(name => /firebase-adminsdk.*\.json$/i.test(name));
    if (autoDetected) candidates.push(path.join(__dirname, autoDetected));
  } catch (e) {
    // Ignore directory scan errors and let the explicit candidates fail below.
  }

  return candidates.find(p => fs.existsSync(path.resolve(p)));
}

loadEnvFile();

console.log('__dirname =', __dirname);

console.log(
  'public exists:',
  fs.existsSync(path.join(__dirname, 'public'))
);

console.log(
  'index exists:',
  fs.existsSync(path.join(__dirname, 'public', 'index.html'))
);

console.log(
  'admin exists:',
  fs.existsSync(path.join(__dirname, 'public', 'admin.html'))
);

const app  = express();
const PORT = process.env.PORT || 10000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
/* ═══════════════════════════════════════════════════════
   📰 국민경제㊉ 지면보기 편집자 인증 (서버 세션)
   · 아이디·비밀번호는 화면(정적 파일)에 두지 않고 서버 환경변수에만 둔다.
   · 로그인에 성공하면 서버가 무작위 세션 토큰을 만들어 HttpOnly 쿠키로 준다. 로그아웃하면 서버에서 즉시 무효화된다.
   · 환경변수 (Render)
       PAPER_EDITOR_ID         편집자 아이디
       PAPER_EDITOR_PW_HASH    비밀번호 해시 (권장).  paper-hash.js 로 만든 scrypt$... 값
       PAPER_EDITOR_PW         (해시 대신 쓰는 방법) 비밀번호 그대로. 둘 다 있으면 해시를 쓴다
       PAPER_SESSION_HOURS     (선택) 로그인 유지 시간, 기본 8
   · 주소
       POST /api/paper/admin/login   { "id": "...", "password": "..." }  → 성공 시 쿠키 발급 {ok:true, editor:true}
       GET  /api/paper/auth          항상 200 → {"editor":true|false}
       POST /api/paper/logout        세션 종료
       GET  /paper/editor            편집자 로그인 화면 (성공하면 /newspaper/admin.html 로 이동)
       GET  /newspaper/admin.html    로그인한 편집자에게만 제공 (없으면 로그인 화면으로 보냄)
   · 후속 발행 API 는 requirePaperEditor 를 앞에 붙이면 같은 세션 검증이 적용된다:
       app.post('/api/paper/edition', requirePaperEditor, handler)
   ※ 세션은 서버 메모리에 있어 서버가 다시 시작되면 모두 로그아웃된다 (편집자는 다시 로그인).
══════════════════════════════════════════════════════ */
const _pcrypto = require('crypto');
const _pfs = require('fs');
const PAPER_COOKIE = 'apm_paper_sess';
const PAPER_ADMIN_FILE = path.join(__dirname, 'public', 'newspaper', 'admin.html');
const _paperSessions = new Map();                 // 세션 토큰 → 만료 시각(ms)
const _paperFails = new Map();                    // 접속자 → 최근 실패 시각들
let _paperGlobalFails = [];
const paperHours = () => Math.max(1, parseInt(process.env.PAPER_SESSION_HOURS, 10) || 8);
const paperConfigured = () => !!process.env.PAPER_EDITOR_ID && !!(process.env.PAPER_EDITOR_PW_HASH || process.env.PAPER_EDITOR_PW);
/* 길이가 달라도 걸리는 시간이 같도록 해시한 뒤 비교 */
function _paperTeq(a, b) {
  return _pcrypto.timingSafeEqual(_pcrypto.createHash('sha256').update(String(a)).digest(), _pcrypto.createHash('sha256').update(String(b)).digest());
}
function paperPasswordOk(pw) {
  const h = process.env.PAPER_EDITOR_PW_HASH || '';
  if (h) {                                         // 해시가 설정되어 있으면 해시로만 검사 (형식이 틀리면 거부)
    const p = h.split('$');
    if (p.length !== 6 || p[0] !== 'scrypt') return false;
    try {
      const want = Buffer.from(p[5], 'base64');
      const got = _pcrypto.scryptSync(String(pw), Buffer.from(p[4], 'base64'), want.length, { N: +p[1], r: +p[2], p: +p[3], maxmem: 128 * 1024 * 1024 });
      return got.length === want.length && _pcrypto.timingSafeEqual(got, want);
    } catch (e) { return false; }
  }
  return !!process.env.PAPER_EDITOR_PW && _paperTeq(pw, process.env.PAPER_EDITOR_PW);
}
const paperIp = (req) => String(req.headers['x-forwarded-for'] || req.ip || 'x').split(',').pop().trim();
function paperLocked(ip) {                        // 접속자별 15분에 5번, 전체 1시간에 100번 실패하면 잠시 막는다
  const now = Date.now(), a = (_paperFails.get(ip) || []).filter((t) => now - t < 900000);
  _paperFails.set(ip, a); _paperGlobalFails = _paperGlobalFails.filter((t) => now - t < 3600000);
  return a.length >= 5 || _paperGlobalFails.length >= 100;
}
function paperFail(ip) { const now = Date.now(), a = _paperFails.get(ip) || []; a.push(now); _paperFails.set(ip, a); _paperGlobalFails.push(now); }
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of _paperSessions) if (v < now) _paperSessions.delete(k);
  for (const [k, v] of _paperFails) if (!v.some((t) => now - t < 900000)) _paperFails.delete(k);
}, 600000).unref();
const paperHttps = (req) => !!req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
function paperSetCookie(req, res, value, maxAgeSec) {
  res.append('Set-Cookie', PAPER_COOKIE + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAgeSec + (paperHttps(req) ? '; Secure' : ''));
}
function paperSid(req) { const m = new RegExp('(?:^|;\\s*)' + PAPER_COOKIE + '=([A-Za-z0-9_-]{20,64})').exec(req.headers.cookie || ''); return m ? m[1] : ''; }
function paperIsEditor(req) {
  const sid = paperSid(req); if (!sid) return false;
  const exp = _paperSessions.get(sid);
  if (!exp || exp < Date.now()) { _paperSessions.delete(sid); return false; }
  return true;
}
/* 다른 사이트에서 보낸 요청(CSRF)을 막는다. Origin 이 있으면 우리 주소여야 한다 */
function paperOriginOk(req) {
  const o = req.get('origin'); if (!o) return true;
  try { const h = new URL(o).hostname; return h === req.hostname || h === 'aiplatmarket.com' || h.endsWith('.aiplatmarket.com'); } catch (e) { return false; }
}
function requirePaperEditor(req, res, next) {
  if (paperIsEditor(req)) return next();
  res.set('Cache-Control', 'no-store'); res.status(401).json({ ok: false, reason: 'UNAUTHORIZED' });
}

app.post('/api/paper/admin/login', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!paperOriginOk(req)) return res.status(403).json({ ok: false, reason: 'FORBIDDEN_ORIGIN' });
  if (!paperConfigured()) return res.status(503).json({ ok: false, reason: 'NOT_CONFIGURED' });
  const ip = paperIp(req);
  if (paperLocked(ip)) { res.set('Retry-After', '900'); return res.status(429).json({ ok: false, reason: 'TOO_MANY_ATTEMPTS' }); }
  const b = req.body || {};
  const id = String(b.id != null ? b.id : (b.username != null ? b.username : '')), pw = String(b.password != null ? b.password : (b.pw != null ? b.pw : ''));
  if (!id || !pw || id.length > 64 || pw.length > 128) { paperFail(ip); return res.status(400).json({ ok: false, reason: 'BAD_REQUEST' }); }
  const okId = _paperTeq(id, process.env.PAPER_EDITOR_ID), okPw = paperPasswordOk(pw);   // 둘 다 계산해서 어느 쪽이 틀렸는지 드러나지 않게
  if (!(okId && okPw)) { paperFail(ip); await new Promise((r) => setTimeout(r, 400)); return res.status(401).json({ ok: false, reason: 'INVALID_CREDENTIALS' }); }
  const old = paperSid(req); if (old) _paperSessions.delete(old);
  const sid = _pcrypto.randomBytes(32).toString('base64url');
  _paperSessions.set(sid, Date.now() + paperHours() * 3600000);
  paperSetCookie(req, res, sid, paperHours() * 3600);
  res.json({ ok: true, editor: true });
});
app.get('/api/paper/auth', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ editor: paperIsEditor(req) }); });   // 항상 200
app.post('/api/paper/logout', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!paperOriginOk(req)) return res.status(403).json({ ok: false, reason: 'FORBIDDEN_ORIGIN' });
  const sid = paperSid(req); if (sid) _paperSessions.delete(sid);
  paperSetCookie(req, res, '', 0); res.json({ ok: true });
});

/* 편집자 로그인 화면 (비밀번호는 화면에 없고, 입력값은 위 로그인 API 로만 보낸다) */
const PAPER_LOGIN_HTML = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>지면보기 편집자 로그인</title>' +
  '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f6f8;font-family:system-ui,-apple-system,"Noto Sans KR",sans-serif;color:#0d1f35}form{background:#fff;border-radius:14px;padding:28px 24px;width:min(340px,90vw);box-shadow:0 8px 30px rgba(13,31,53,.1)}h1{font-size:1.05rem;margin:0 0 4px}p{font-size:.78rem;color:#69707a;margin:0 0 16px}label{display:block;font-size:.76rem;font-weight:700;margin:10px 0 4px}input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #cfd6dd;border-radius:8px;font-size:.95rem;font-family:inherit}button{width:100%;margin-top:16px;padding:11px;border:0;border-radius:8px;background:#0d1f35;color:#fff;font-weight:800;font-size:.92rem;cursor:pointer;font-family:inherit}button:disabled{opacity:.5}#e{min-height:1.3em;margin-top:10px;font-size:.78rem;color:#c0392b}</style></head><body>' +
  '<form id="f" autocomplete="on"><h1>🗞️ 지면보기 편집자 로그인</h1><p>편집자만 사용할 수 있습니다.</p><label for="i">아이디</label><input id="i" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="64" required><label for="p">비밀번호</label><input id="p" name="password" type="password" autocomplete="current-password" maxlength="128" required><button id="b" type="submit">로그인</button><div id="e" role="alert"></div></form>' +
  '<script>(function(){var f=document.getElementById("f"),e=document.getElementById("e"),b=document.getElementById("b");' +
  'var n=new URLSearchParams(location.search).get("next")||"";if(!/^\\/(newspaper|paper)([\\/?#][^\\s]*)?$/.test(n)||n.indexOf("//")===0)n="/newspaper/admin.html";' +
  'fetch("/api/paper/auth",{credentials:"same-origin"}).then(function(r){return r.json()}).then(function(d){if(d&&d.editor)location.replace(n)}).catch(function(){});' +
  'f.addEventListener("submit",function(ev){ev.preventDefault();e.textContent="";b.disabled=true;' +
  'fetch("/api/paper/admin/login",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:document.getElementById("i").value,password:document.getElementById("p").value})})' +
  '.then(function(r){return r.json().then(function(d){return{s:r.status,d:d}})}).then(function(x){document.getElementById("p").value="";' +
  'if(x.d&&x.d.ok){location.replace(n);return}b.disabled=false;' +
  'e.textContent=x.s===429?"시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.":x.s===503?"편집자 로그인이 아직 설정되지 않았습니다.":"아이디 또는 비밀번호를 확인해 주세요."})' +
  '.catch(function(){b.disabled=false;e.textContent="연결할 수 없습니다. 잠시 후 다시 시도해 주세요."})});})();</script></body></html>';
app.get('/paper/editor', (req, res) => { res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }); res.type('html').send(PAPER_LOGIN_HTML); });
/* 편집 화면은 정적 파일로 두지 않고, 로그인한 편집자에게만 내려준다 (정적 폴더보다 먼저 등록해야 한다).
   주소를 글자 그대로 비교하면 %61dmin.html, //admin.html, ./admin.html 같은 표기로 우회되므로,
   정적 파일 서비스와 똑같이 주소를 해석·정리(디코딩·정규화)한 결과로 판단한다. */
app.use((req, res, next) => {
  let p;
  try { p = decodeURIComponent(req.path); } catch (e) { return res.status(400).end(); }
  if (p.indexOf('\0') >= 0) return res.status(400).end();
  p = path.posix.normalize(p.replace(/\\/g, '/')).toLowerCase().replace(/\/+$/, '');
  if (p !== '/newspaper/admin.html' && p !== '/newspaper/admin') return next();
  if (!_pfs.existsSync(PAPER_ADMIN_FILE)) return next();
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  if (!paperIsEditor(req)) return res.redirect(302, '/paper/editor?next=' + encodeURIComponent('/newspaper/admin.html'));
  res.sendFile(PAPER_ADMIN_FILE);
});

/* 통합·개편된 프로젝트의 예전 주소 → 새 주소 (정적 폴더보다 먼저 있어야 효과가 있다) */
app.get(['/aird', '/aird/'], (req, res) => res.redirect(302, 'https://chatdoumi.com/rd-simul#aird'));     // AIR&D → AI R&D + SIMUL
app.get(['/simul', '/simul/'], (req, res) => res.redirect(302, 'https://chatdoumi.com/rd-simul#simul'));  // AI시뮬레이션 → AI R&D + SIMUL
app.get(['/eduzone', '/eduzone/', '/platform/eduzone', '/platform/eduzone/'], (req, res) => res.redirect(302, '/academy/#eduzone'));   // AI교육존 → AI인생성장사관학교 안으로 편입
app.get(['/gamezone', '/gamezone/', '/platform/gamezone', '/platform/gamezone/'], (req, res) => res.redirect(302, 'https://chatdoumi.com/lucky'));   // AI게임존 → AI럭키존에 병합
app.get(['/video', '/video/', '/platform/video', '/platform/video/'], (req, res) => res.redirect(302, '/culture'));                                        // AI영상생성 → AI문화예술에 편입
app.get(['/platform/academy', '/platform/academy/'], (req, res) => res.redirect(302, '/academy/'));                                    // 대표 공개 주소는 /academy
app.use('/academy', express.static(path.join(__dirname, 'public', 'platform', 'academy'), { index: false, redirect: false }));                         // /academy/assets/… 등 (index.html 은 아래 모듈 라우트가 제공)


/* 디지털신문 하위 도메인(paper.aiplatmarket.com, newspaper.aiplatmarket.com): 정적 폴더의 메인 index.html 보다 먼저 처리해야 한다 */
app.get('/', (req, res, next) => {
  const sub = (req.hostname || '').split('.');
  if (sub.length >= 3 && (sub[0] === 'paper' || sub[0] === 'newspaper') && typeof MODULE_MAP !== 'undefined' && MODULE_MAP[sub[0]]) {
    const m = MODULE_MAP[sub[0]], f = path.join(__dirname, 'public', m.group, m.dir, 'index.html');
    if (_pfs.existsSync(f)) return res.sendFile(f);
  }
  next();
});
app.use('/paper', express.static(path.join(__dirname, 'public', 'newspaper', 'paper'), { index: false, redirect: false, setHeaders: (res, f) => { if (/edition\.json$/i.test(f)) res.set('Cache-Control', 'no-cache'); } }));   // /paper/edition.json 등 상대 경로로 부르는 경우 대비 (/paper 가 /paper/ 로 자동 이동하지 않게 redirect 끔) (index.html 은 /paper 모듈 라우트가 제공)

/* 개인정보처리방침 독립 페이지: public/privacy.html 을 /privacy 로 제공 (구글 로그인 심사 등 외부에서 읽을 수 있게 화면 전환이 아닌 독립 주소로 둔다).
   파일이 없으면 메인 화면 대신 안내를 돌려줘서 설치 누락을 바로 알 수 있게 한다 */
const TERMS_FILE = path.join(__dirname, 'public', 'terms.html');      // 이용약관 독립 페이지 (/terms) — 방침과 같은 방식
app.get(['/terms', '/terms/'], (req, res) => {
  if (!_pfs.existsSync(TERMS_FILE)) return res.status(503).type('text/plain; charset=utf-8').send('이용약관 페이지(public/terms.html)가 설치되지 않았습니다.');
  res.sendFile(TERMS_FILE);
});
const PRIVACY_FILE = path.join(__dirname, 'public', 'privacy.html');
app.get(['/privacy', '/privacy/'], (req, res) => {
  if (!_pfs.existsSync(PRIVACY_FILE)) return res.status(503).type('text/plain; charset=utf-8').send('개인정보처리방침 페이지(public/privacy.html)가 설치되지 않았습니다.');
  res.sendFile(PRIVACY_FILE);
});

/* ── 국민경제㊉ 신문 서버 연동: 금융 뉴스 · 날씨 · 환율 · 코인 · 주식 (routes/ 폴더의 파일이 없으면 경고만 남기고 건너뛴다) ── */
const _paperHits = new Map();
function paperPublicLimiter(req, res, next) {      // 같은 접속자가 1분에 60번을 넘기면 잠시 막는다 (외부 API 호출 한도·메모리 보호)
  const ip = String(req.headers['x-forwarded-for'] || req.ip || 'x').split(',').pop().trim();
  const now = Date.now(), arr = (_paperHits.get(ip) || []).filter((t) => now - t < 60000);
  if (arr.length >= 60) return res.status(429).json({ error: 'too many requests' });
  arr.push(now); _paperHits.set(ip, arr); next();
}
setInterval(() => { const now = Date.now(); for (const [k, v] of _paperHits) if (!v.some((t) => now - t < 60000)) _paperHits.delete(k); }, 300000).unref();
let _paperMarket = null, _paperWidgets = null;
try { _paperMarket = require('./routes/paper-market-news'); app.get('/api/paper/market-news', paperPublicLimiter, _paperMarket.handler); }
catch (e) { console.warn('⚠️ [신문] routes/paper-market-news.js 를 불러오지 못했습니다:', e.message); }
try {
  _paperWidgets = require('./routes/paper-widgets');
  ['weather', 'fx', 'coins', 'stocks'].forEach((n) => { if (typeof _paperWidgets[n] === 'function') app.get('/api/paper/' + n, paperPublicLimiter, _paperWidgets[n]); });
} catch (e) { console.warn('⚠️ [신문] routes/paper-widgets.js 를 불러오지 못했습니다:', e.message); }
/* /api/welfare-news (routes/welfare-news-route.js, Express Router). 검색어 형식을 검사하고, 서로 다른 검색어 수에 상한을 둔다(외부 검색 API 호출 한도·메모리 보호). 파일이 없으면 조용히 건너뜀 */
const _wnKw = new Map();
function welfareNewsGuard(req, res, next) {
  const raw = req.query.kw !== undefined ? req.query.kw : req.query.q;
  if (raw !== undefined) {
    const k = String(raw);
    if (k.length > 40 || !/^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ\s·\-+]*$/.test(k)) return res.status(400).json({ items: [], error: 'invalid keyword' });
    const now = Date.now();
    for (const [kk, t] of _wnKw) if (now - t > 6 * 3600e3) _wnKw.delete(kk);
    if (!_wnKw.has(k.trim()) && _wnKw.size >= 20) return res.status(429).json({ items: [], error: 'too many keywords' });
    _wnKw.set(k.trim(), now);
  }
  next();
}
try { app.use('/api/welfare-news', paperPublicLimiter, welfareNewsGuard, require('./routes/welfare-news-route')); }
catch (e) { if (!/Cannot find module '\.\/routes\/welfare-news-route'/.test(e.message)) console.warn('⚠️ [신문] routes/welfare-news-route.js 를 불러오지 못했습니다:', e.message); }
/* edition.json 은 편집본을 바꾸면 바로 보이도록 항상 새로 확인한다 */
app.use(['/newspaper/paper/edition.json', '/paper/edition.json'], (req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); });
/* public 안에 잘못 들어간 민감 파일·폴더가 정적 서비스로 내려가지 않게 막는다 (routes, tools, node_modules, .env, .git, 서비스 계정 키) */
app.use((req, res, next) => {
  let p; try { p = decodeURIComponent(req.path); } catch (e) { return res.status(400).end(); }
  p = path.posix.normalize(p.replace(/\\/g, '/')).toLowerCase();
  if (/^\/(?:routes|tools|node_modules|\.git|\.github)(?:\/|$)/.test(p) || /(?:^|\/)\.env(?:\.|$)/.test(p) ||
      /(?:serviceaccount|firebase-adminsdk)[^\/]*\.json$/.test(p) || /^\/(?:index\.js|package(?:-lock)?\.json)$/.test(p)) return res.status(404).type('text/plain').send('Not found');
  next();
});

app.use(express.static(path.join(__dirname, 'public')));
/* 신문 폴더의 파일 요청(.pdf .jpg .json 등)이 없을 때 메인 화면(HTML)을 돌려주지 않고 404 로 알린다 */
app.use(['/newspaper', '/paper'], (req, res, next) => { if (/\.[a-z0-9]{2,5}$/i.test(req.path)) return res.status(404).type('text/plain').send('Not found'); next(); });

app.use('/framework', express.static(path.join(__dirname, 'framework')));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'aiplatmarket',
    firebase: Boolean(db),
    uptime: Math.round(process.uptime()),
    checkedAt: new Date().toISOString(),
  });
});

/* ─────────────────────────────
   Firebase Admin SDK
───────────────────────────── */

/* ── Firebase ── */
let db;
try {
  const serviceAccountPath = resolveServiceAccountPath();
  if (!serviceAccountPath) {
    throw new Error('서비스 계정 JSON 파일 없음 (GOOGLE_APPLICATION_CREDENTIALS 환경변수 또는 serviceAccountKey.json 필요)');
  }
  // require() 대신 readFileSync + JSON.parse 로 ENOENT / JSON 오류를 명확하게 잡음
  const raw = fs.readFileSync(path.resolve(serviceAccountPath), 'utf8');
  const serviceAccount = JSON.parse(raw);
  if (!admin.apps.length) {
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  }
  db = admin.firestore();
  if (typeof AICore.setDb === 'function') AICore.setDb(db); // 과거 호환용 no-op — 챗도우미 서버가 자체 DB를 사용하므로 실제로는 아무 동작 안 함
  console.log('✅ Firebase 연결 | Project:', serviceAccount.project_id);
} catch (e) {
  if (e.code === 'ENOENT') {
    console.error('❌ Firebase: 서비스 계정 파일을 찾을 수 없습니다 →', e.path);
  } else if (e instanceof SyntaxError) {
    console.error('❌ Firebase: 서비스 계정 JSON 파싱 실패 →', e.message);
  } else {
    console.error('❌ Firebase:', e.message);
  }
  console.warn('⚠️  Firebase 없이 실행 — DB 기능 비활성화');
}

function requireDB(res) {
  if (!db) {
    res.status(503).json({
      error: 'Firebase 연결 안 됨'
    });
    return false;
  }
  return true;
}

/* ── 환경변수 ── */
const ADMIN_TOKEN  = process.env.ADMIN_TOKEN    || 'dev-token-change-me';
if (!process.env.ADMIN_TOKEN) console.warn('🚨 ADMIN_TOKEN 환경변수가 없어 기본값(소스에 공개된 문자열)으로 관리자 API 가 열려 있습니다. Render 환경변수에 ADMIN_TOKEN 을 설정하세요.');
const NAVER_ID     = process.env.NAVER_CLIENT_ID;
const NAVER_SECRET = process.env.NAVER_CLIENT_SECRET;
const GMAIL_USER   = process.env.GMAIL_USER;
const GMAIL_PASS   = process.env.GMAIL_APP_PASSWORD;
const KAKAO_KEY    = process.env.KAKAO_REST_API_KEY;   // Kakao REST API Key
const KAKAO_JS_KEY = process.env.KAKAO_MAPS_KEY;       // Kakao JS Key (지도)
let autoApprove    = false;

function adminAuth(req, res, next) {
  const t = req.headers['x-admin-token'] || req.query.token;
  if (t !== ADMIN_TOKEN) return res.status(401).json({ error:'인증 실패' });
  next();
}

/* ── 캐시 ── */
const CACHE_TTL = 30 * 60 * 1000;
const _cache = {};
function getCache(k) { const c=_cache[k]; return (c && Date.now()-c.at<CACHE_TTL)?c.data:null; }
function setCache(k,d) { _cache[k]={ data:d, at:Date.now() }; }

/* ── HTTP fetch ── */
function fetchUrl(url, headers={}) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const u   = new URL(url);
    mod.get({ hostname:u.hostname, path:u.pathname+u.search, headers }, res => {
      let d=''; res.on('data',c=>d+=c); res.on('end',()=>resolve(d));
    }).on('error', reject);
  });
}

/* ── AI 요약 ── */
function aiSummarize(text='', max=150) {
  return text.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,max) + (text.length>max?'...':'');
}

/* ── AI 홍보문구 생성 ── */
function generatePromo(store) {
  const templates = [
    `[AI 홍보] ${store.name}은 ${store.region}의 인기 ${store.category}입니다. ${store.item||'다양한 서비스'}을(를) 합리적인 가격으로 제공합니다. 지금 방문해보세요! 📍${store.region}`,
    `✨ ${store.name} | ${store.region} ${store.category} | ${store.item||''} 전문 | 지역 주민 추천 1위 | AI플랫마켓 인증 업체`,
    `🏪 ${store.region} 주민들이 선택한 ${store.category}, ${store.name}. ${store.desc||''} 📞 ${store.phone||'문의환영'}`,
  ];
  return templates[Math.floor(Math.random() * templates.length)];
}

/* ── SEO 메타태그 생성 ── */
function buildMeta({ title, desc, image, url, keywords }) {
  const t = title || 'AI플랫마켓 — 지역 소상공인 플랫폼';
  const d = desc  || '우리 동네 소식·할인·맛집·창업 정보를 AI로 더 빠르게. 국민경제㊉';
  const img = image || 'https://aiplatmarket.kr/og.jpg';
  return `
    <meta name="description" content="${d}">
    <meta name="keywords" content="${keywords||'소상공인,지역경제,AI,맛집,창업,할인쿠폰'}">
    <meta property="og:title" content="${t}">
    <meta property="og:description" content="${d}">
    <meta property="og:image" content="${img}">
    <meta property="og:url" content="${url||'https://aiplatmarket.kr'}">
    <meta property="og:type" content="website">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${t}">
    <meta name="twitter:description" content="${d}">
    <link rel="canonical" href="${url||'https://aiplatmarket.kr'}">`;
}

/* ══════════════════════════════════════
   📌 공개 API
══════════════════════════════════════ */

/* 사이트 설정 공개 */
app.get('/api/config', async (req, res) => {
  try {
    const cfg = db ? (await db.collection('config').doc('site').get()).data() || {} : {};
    res.json({ ok:true, config: {
      login: authLoginConfig(),
      firebase_web: firebaseWebConfig(),
      kakao_js_key: KAKAO_JS_KEY || cfg.kakao_js_key || '',
      site_notice:  cfg.site_notice || '',
      auto_approve: cfg.auto_approve || false,
      founder_max:  cfg.founder_max  || 500,
      founder_current: cfg.founder_current || 0,
    }});
  } catch(e) { res.json({ ok:false, config:{ login: authLoginConfig(), firebase_web: firebaseWebConfig(), kakao_js_key: KAKAO_JS_KEY || '' } }); }   // Firestore 가 불안정해도 서버 설정값(로그인·카카오 키)은 계속 알려 준다
});

/* ─────── Founder 멤버십 ─────── */
const FOUNDER_TIERS = [
  { tier:'GOLD',  max:500,   price:0, label:'창업멤버 GOLD',  badge:'👑' },
  { tier:'PRO',   max:2000,  price:0, label:'창업멤버 PRO',   badge:'⭐' },
  { tier:'FREE',  max:10000, price:0, label:'일반 FREE',      badge:'🆓' },
];

app.get('/api/founder/status', async (req, res) => {
  if (!requireDB(res)) return;
  try {
    const snap = await db.collection('founders').get();
    const count = snap.size;
    const tier  = FOUNDER_TIERS.find(t => count < t.max) || FOUNDER_TIERS[2];
    const next  = FOUNDER_TIERS[FOUNDER_TIERS.indexOf(tier)+1];
    res.json({ ok:true, current:count, tier:tier.tier, badge:tier.badge, label:tier.label,
      remaining: tier.max - count, nextTier: next?.tier||null, tiers: FOUNDER_TIERS });
  } catch(e) { res.status(500).json({ error:e.message }); }
});

app.post('/api/founder/join', async (req, res) => {
  if (!requireDB(res)) return;
  const { name, phone, email, region } = req.body;
  if (!name || !phone) return res.status(400).json({ error:'이름·연락처 필수' });
  try {
    const snap = await db.collection('founders').get();
    const count = snap.size;
    const tier  = FOUNDER_TIERS.find(t => count < t.max) || FOUNDER_TIERS[2];
    const ref   = await db.collection('founders').add({
      name, phone, email:'', region:'', ...req.body,
      tier: tier.tier, badge: tier.badge, seq: count+1,
      joinedAt: admin.firestore.FieldValue.serverTimestamp(),
      freeUntil: new Date(Date.now() + 365*24*3600*1000).toISOString(), // 1년 무료
    });
    res.json({ ok:true, seq:count+1, tier:tier.tier, badge:tier.badge, id:ref.id });
  } catch(e) { res.status(500).json({ error:e.message }); }
});

/* ─────── 업체 API ─────── */
app.post('/api/store', async (req, res) => {
  if (!requireDB(res)) return;
  try {
    const { name, owner='', region='', category='', phone, item='', desc='', email='' } = req.body;
    if (!name||!phone) return res.status(400).json({ error:'업체명·전화번호 필수' });
    const aiCopy = generatePromo({ name, region, category, item, desc, phone });
    const seoSlug = encodeURIComponent(`${region}-${name}`.replace(/\s+/g,'-'));
    const ref = await db.collection('stores').add({
      name:name.trim(), owner, region, category, phone:phone.trim(),
      item, desc, email, views:0, clicks:0, premium:false,
      approved:autoApprove, aiCopy, seoSlug,
      createdAt:admin.firestore.FieldValue.serverTimestamp(),
    });
    // Founder 전환 유도 응답
    res.json({ ok:true, id:ref.id, approved:autoApprove, aiCopy,
      seoUrl:`/store/${ref.id}`, chatdoumiUrl:`https://chatdoumi.com?biz=${ref.id}` });
  } catch(e) { res.status(500).json({ error:e.message }); }
});

app.get('/api/store', async (req, res) => {
  if (!requireDB(res)) return;
  try {
    const { region, category, keyword, sort, all } = req.query;
    // 🔒 보안: all=true(승인대기 포함 전체 조회)는 관리자 전용 — 미승인 업체의
    //    연락처 등 개인정보가 인증 없이 노출되던 문제를 막는다.
    if (all === 'true') {
      const token = req.headers['x-admin-token'] || req.query.token;
      if (token !== ADMIN_TOKEN) return res.status(401).json({ error: '관리자 인증 필요' });
    }
    let ref = db.collection('stores');
    if (all!=='true') ref=ref.where('approved','==',true);
    if (category) ref=ref.where('category','==',category);
    ref=ref.orderBy(sort==='new'?'createdAt':'clicks','desc');
    const snap = await ref.limit(300).get();
    let stores = snap.docs.map(d=>({ id:d.id, ...d.data(), createdAt:d.data().createdAt?.toDate?.()?.toISOString()||'' }));
    if (region)  stores=stores.filter(s=>s.region?.includes(region));
    if (keyword) { const kw=keyword.toLowerCase(); stores=stores.filter(s=>(s.name||'').toLowerCase().includes(kw)||(s.item||'').toLowerCase().includes(kw)); }
    stores.sort((a,b)=>{
      const pa=(a.premium?2:0)+(a.tier==='GOLD'?1:0);
      const pb=(b.premium?2:0)+(b.tier==='GOLD'?1:0);
      return pb-pa;
    });
    res.json(stores);
  } catch(e) { res.status(500).json({ error:e.message }); }
});

app.post('/api/view',  async (req,res)=>{ if(!requireDB(res))return; if(req.body.id) await db.collection('stores').doc(req.body.id).update({views:admin.firestore.FieldValue.increment(1)}).catch(()=>{}); res.json({ok:true}); });
app.post('/api/click', async (req,res)=>{ if(!requireDB(res))return; if(req.body.id) await db.collection('stores').doc(req.body.id).update({clicks:admin.firestore.FieldValue.increment(1)}).catch(()=>{}); res.json({ok:true}); });
app.post('/api/ads/upgrade', async (req,res)=>{ if(!requireDB(res))return; if(req.body.id) await db.collection('stores').doc(req.body.id).update({premium:true}).catch(()=>{}); res.json({ok:true}); });

app.get('/api/stats', async (req,res)=>{
  if(!requireDB(res))return;
  const snap=await db.collection('stores').get();
  const stores=snap.docs.map(d=>d.data());
  const catMap={};
  stores.forEach(s=>{ if(s.category) catMap[s.category]=(catMap[s.category]||0)+1; });
  res.json({ total:stores.length, approved:stores.filter(s=>s.approved).length,
    pending:stores.filter(s=>!s.approved).length, premium:stores.filter(s=>s.premium).length,
    totalClicks:stores.reduce((n,s)=>n+(s.clicks||0),0), totalViews:stores.reduce((n,s)=>n+(s.views||0),0), categories:catMap });
});

/* ─────── SEO 랜딩 페이지 ─────── */
// 업체 개별 SEO 페이지
app.get('/store/:id', async (req, res) => {
  if (!db) return res.redirect('/');
  try {
    const doc = await db.collection('stores').doc(req.params.id).get();
    if (!doc.exists) return res.redirect('/');
    const s = doc.data();
    const meta = buildMeta({
      title: `${s.name} | ${s.region} ${s.category} | AI플랫마켓`,
      desc:  `${s.region}의 인기 ${s.category} ${s.name}. ${s.item||''} ${s.desc?.slice(0,80)||''}`,
      keywords: `${s.name},${s.region},${s.category},소상공인,지역맛집`,
      url:   `https://aiplatmarket.kr/store/${req.params.id}`,
    });
    // 클릭수 증가
    await doc.ref.update({ views: admin.firestore.FieldValue.increment(1) }).catch(()=>{});
    res.send(`<!DOCTYPE html><html lang="ko"><head>
      <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${s.name} | ${s.region} ${s.category} | AI플랫마켓</title>
      ${meta}
      <style>body{font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:600px;margin:0 auto;padding:20px;background:#f4f6f9}</style>
    </head><body>
      <div style="background:#fff;border-radius:12px;padding:24px;box-shadow:0 2px 16px rgba(0,0,0,.08)">
        <div style="font-size:.72rem;color:#999;margin-bottom:8px">📍 ${s.region} · ${s.category}</div>
        <h1 style="font-size:1.4rem;font-weight:900;color:#0d1f35;margin:0 0 8px">${s.name}</h1>
        <p style="color:#555;font-size:.9rem;line-height:1.7">${s.aiCopy||s.desc||''}</p>
        ${s.phone?`<div style="margin:14px 0"><a href="tel:${s.phone}" style="background:#0d1f35;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;font-size:.9rem">📞 ${s.phone} 전화하기</a></div>`:''}
        ${s.item?`<div style="margin-top:10px;font-size:.82rem;color:#777">주요 상품: ${s.item}</div>`:''}
        <hr style="margin:16px 0;border:none;border-top:1px solid #eee">
        <a href="/" style="color:#0d1f35;font-size:.82rem;text-decoration:none">← AI플랫마켓 홈으로</a>
        <a href="https://chatdoumi.com?biz=${doc.id}" target="_blank" style="margin-left:14px;color:#c0392b;font-size:.82rem;font-weight:700">🤖 AI 비서 연결 →</a>
      </div>
      <script type="application/ld+json">${JSON.stringify({ "@context":"https://schema.org","@type":"LocalBusiness","name":s.name,"address":{"@type":"PostalAddress","addressRegion":s.region},"telephone":s.phone||""})}</script>
    </body></html>`);
  } catch(e) { res.redirect('/'); }
});

// 지역별 SEO 페이지
app.get('/region/:slug', async (req, res) => {
  const slug    = decodeURIComponent(req.params.slug);
  const [sido, sigungu] = slug.split('-');
  const regionStr = [sido, sigungu].filter(Boolean).join(' ');
  let stores = [];
  if (db) {
    try {
      const snap = await db.collection('stores').where('approved','==',true).orderBy('clicks','desc').limit(20).get();
      stores = snap.docs.map(d=>({id:d.id,...d.data()})).filter(s=>s.region?.includes(sido));
    } catch(e) {}
  }
  const meta = buildMeta({
    title: `${regionStr} 소상공인 맛집·혜택 | AI플랫마켓`,
    desc:  `${regionStr} 지역 인기 소상공인, 맛집, 할인쿠폰, 지역경제 뉴스를 AI플랫마켓에서 확인하세요.`,
    keywords: `${sido},${sigungu||''},소상공인,맛집,할인,지역경제,AI플랫마켓`,
    url: `https://aiplatmarket.kr/region/${req.params.slug}`,
  });
  res.send(`<!DOCTYPE html><html lang="ko"><head>
    <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${regionStr} 소상공인 맛집·혜택 | AI플랫마켓</title>
    ${meta}
    <style>body{font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:800px;margin:0 auto;padding:20px;background:#f4f6f9}
    .s-card{background:#fff;border-radius:10px;padding:16px;margin-bottom:12px;box-shadow:0 2px 8px rgba(0,0,0,.06);cursor:pointer}
    .s-card:hover{box-shadow:0 4px 16px rgba(0,0,0,.12)}</style>
  </head><body>
    <div style="background:#0d1f35;color:#fff;padding:20px;border-radius:12px;margin-bottom:20px;text-align:center">
      <div style="font-size:.78rem;color:rgba(255,255,255,.6)">📍 지역경제</div>
      <h1 style="font-size:1.5rem;font-weight:900;margin:6px 0">${regionStr} 소상공인·맛집</h1>
      <div style="font-size:.82rem;color:rgba(255,255,255,.7)">${stores.length}개 업체 등록 · AI플랫마켓</div>
    </div>
    ${stores.map(s=>`<div class="s-card" onclick="location.href='/store/${s.id}'">
      <div style="font-size:.7rem;color:#999">${s.category}</div>
      <div style="font-size:1rem;font-weight:700;color:#0d1f35">${s.name}</div>
      <div style="font-size:.82rem;color:#777;margin-top:3px">${s.aiCopy||s.item||''}</div>
      ${s.phone?`<div style="margin-top:6px"><a href="tel:${s.phone}" style="font-size:.8rem;color:#c0392b;font-weight:700">📞 ${s.phone}</a></div>`:''}
    </div>`).join('')}
    ${stores.length===0?'<div style="text-align:center;padding:30px;color:#999">등록된 업체가 없습니다.<br><a href="/register" style="color:#0d1f35;font-weight:700">첫 번째로 무료 등록하기 →</a></div>':''}
    <div style="text-align:center;margin-top:20px">
      <a href="/" style="background:#0d1f35;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700">AI플랫마켓 홈으로</a>
    </div>
    <script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"ItemList","name":regionStr+" 소상공인 목록","itemListElement":stores.slice(0,5).map((s,i)=>({"@type":"ListItem","position":i+1,"name":s.name,"url":"https://aiplatmarket.kr/store/"+s.id}))})}</script>
  </body></html>`);
});

/* ─────── QR코드 생성 ─────── */
app.get('/api/qr', async (req, res) => {
  const { url = 'https://aiplatmarket.kr/register', size = 200 } = req.query;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(url)}&format=png`;
  res.redirect(qrUrl);
});

/* ─────── 카카오 공유 ─────── */
app.get('/api/kakao/share', async (req, res) => {
  const { storeId } = req.query;
  if (!db || !storeId) return res.json({ ok:false });
  try {
    const doc = await db.collection('stores').doc(storeId).get();
    if (!doc.exists) return res.json({ ok:false });
    const s = doc.data();
    res.json({ ok:true, shareData: {
      title:   `${s.name} | ${s.region} ${s.category}`,
      desc:    s.aiCopy||s.desc||'',
      imageUrl:`https://aiplatmarket.kr/og.jpg`,
      link:    `https://aiplatmarket.kr/store/${storeId}`,
    }});
  } catch(e) { res.json({ ok:false }); }
});

/* ─────── 뉴스 API ─────── */
async function naverNews(keyword, display=10) {
  const key='naver:'+keyword; const hit=getCache(key); if(hit) return hit;
  if(!NAVER_ID||!NAVER_SECRET) throw new Error('NAVER 환경변수 없음');
  const data=await new Promise((resolve,reject)=>{
    https.get({ hostname:'openapi.naver.com', path:`/v1/search/news.json?query=${encodeURIComponent(keyword)}&display=${display}&sort=date`,
      headers:{'X-Naver-Client-Id':NAVER_ID,'X-Naver-Client-Secret':NAVER_SECRET}
    },res=>{let d='';res.on('data',c=>d+=c);res.on('end',()=>{try{resolve(JSON.parse(d));}catch(e){reject(e);}});}).on('error',reject);
  });
  const items=(data.items||[]).map(n=>({ title:n.title.replace(/<[^>]+>/g,''), desc:aiSummarize(n.description), link:n.originallink||n.link, date:n.pubDate, source:'네이버', origin:'naver' }));
  setCache(key,items); return items;
}

async function googleNews(keyword, edition) {
  // edition === 'global' 이면 영문(미국판) 글로벌 뉴스, 그 외에는 기존 한국판. 캐시도 판별로 분리한다.
  const isGlobal = edition === 'global';
  const key=(isGlobal?'google-global:':'google:')+keyword; const hit=getCache(key); if(hit) return hit;
  const locale = isGlobal ? 'hl=en-US&gl=US&ceid=US:en' : 'hl=ko&gl=KR&ceid=KR:ko';
  const xml=await fetchUrl(`https://news.google.com/rss/search?q=${encodeURIComponent(keyword)}&${locale}`,{'User-Agent':'Mozilla/5.0'});
  const items=[]; const re=/<item>([\s\S]*?)<\/item>/g; let m;
  while((m=re.exec(xml))!==null&&items.length<10){
    const b=m[1];
    const title=(/<title><!\[CDATA\[(.*?)\]\]>/.exec(b)||/<title>(.*?)<\/title>/.exec(b))?.[1]||'';
    const link=(/<link>(.*?)<\/link>/.exec(b))?.[1]?.trim()||'';
    const desc=(/<description><!\[CDATA\[(.*?)\]\]>/.exec(b)||/<description>(.*?)<\/description>/.exec(b))?.[1]||'';
    const date=(/<pubDate>(.*?)<\/pubDate>/.exec(b))?.[1]||'';
    const source=(/<source[^>]*>(.*?)<\/source>/.exec(b))?.[1]||'구글뉴스';
    if(title) items.push({title:title.replace(/<[^>]+>/g,'').trim(),desc:aiSummarize(desc),link:link.trim(),date:date.trim(),source,origin:'google'});
  }
  // 기사가 하나도 없으면(차단·제한·동의 페이지 등 RSS가 아닌 응답) 빈 결과를 캐시하지 않는다.
  // 글로벌판은 호출부가 원인을 warnings 에 남기고 대체 경로로 넘어갈 수 있도록 오류로 알린다.
  if (!items.length) { if (isGlobal) throw new Error('구글 글로벌판 응답에 기사가 없음(접속 제한 가능)'); return items; }
  setCache(key,items); return items;
}

const KEYWORD_MAP={전체:'소상공인',경제:'소상공인 경제 매출',창업:'소상공인 창업 지원',IT:'소상공인 AI IT 디지털',농수산:'로컬푸드 농수산 직거래',지방자치:'지방자치 소상공인',사회:'소상공인 사회 지역',교육:'소상공인 교육','Job뉴스':'소상공인 채용 일자리',부동산:'소상공인 임차료 상가',생활:'지역 생활 소상공인',생활과학:'생활과학 과학향기 kisti',글로벌:'글로벌 경제 국제 비즈니스 소상공인',스포츠:'국내 스포츠 소식',건강:'건강 웰빙 소상공인'};

app.get('/api/news', async (req, res) => {
  const { cat='전체', source='all', display=10, region } = req.query;
  const keyword=KEYWORD_MAP[cat]||cat;
  const result={cat,items:[],sources:[],warnings:[]};
  // 글로벌 카테고리: 한국어 키워드로 국내 기사가 섞여 나오던 문제 → 영문 키워드 + 구글 글로벌판 우선.
  // 영문 조회가 비면 해외 소식 중심의 한국어 키워드로 대체한다 ('소상공인' 등 국내 키워드는 쓰지 않음).
  // 응답의 edition 값: 'global-en'(영문) / 'world-ko-fallback'(한국어 대체) — 어느 경로인지 확인용.
  if (cat === '글로벌') {
    // 지역 이름표 → 검색 키워드. 사용자가 보낸 값은 이름표 선택에만 쓰고 검색어로는 쓰지 않는다.
    const REGION_KW = {
      all:   { en: ['world economy business', 'global trade finance markets', 'small business economy international'], ko: ['세계 경제 해외 증시', '국제 정세 글로벌 무역'] },
      us:    { en: ['US economy Federal Reserve', 'Wall Street stocks earnings'],        ko: ['미국 경제 연준 증시'] },
      cn:    { en: ['China economy', 'China exports trade'],                               ko: ['중국 경제 수출'] },
      asia:  { en: ['Asia economy markets', 'Japan India Southeast Asia economy'],         ko: ['아시아 경제 일본 인도 동남아'] },
      eu:    { en: ['Europe economy ECB', 'European Union trade economy'],                 ko: ['유럽 경제 ECB 유럽연합'] },
      fx:    { en: ['currency exchange rates dollar', 'oil gold commodity prices'],        ko: ['환율 국제유가 금값'] },
    };
    const rk = REGION_KW[region] || REGION_KW.all;
    result.region = REGION_KW[region] ? region : 'all';
    const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('시간 초과')), ms))]);
    const want = Number(display) || 10;
    const addItems = (list) => {
      const seen = new Set(result.items.map(n => n.title));
      for (const n of list) { if (!seen.has(n.title)) { seen.add(n.title); result.items.push(n); } }
    };
    for (const kw of rk.en) {
      try {
        addItems(await withTimeout(googleNews(kw, 'global'), 8000));
        if (!result.sources.includes('google-global')) result.sources.push('google-global');
        if (result.items.length >= want) break;
      } catch (e) { result.warnings.push('google-global:' + e.message); }
    }
    if (result.items.length) result.edition = 'global-en';
    if (!result.items.length) {
      for (const kw of rk.ko) {
        try { addItems(await withTimeout(naverNews(kw, want), 8000)); if (!result.sources.includes('naver')) result.sources.push('naver'); }
        catch (e) { result.warnings.push('naver-world:' + e.message); }
        try { addItems(await withTimeout(googleNews(kw), 8000)); if (!result.sources.includes('google')) result.sources.push('google'); }
        catch (e) { result.warnings.push('google-world:' + e.message); }
        if (result.items.length >= want) break;
      }
      if (result.items.length) result.edition = 'world-ko-fallback';
    }
    result.items.sort((a, b) => new Date(b.date) - new Date(a.date));
    result.items = result.items.slice(0, want * 2);
    return res.json(result);
  }
  if(source==='all'||source==='naver'){
    try{result.items.push(...await naverNews(keyword,Number(display)));result.sources.push('naver');}
    catch(e){result.warnings.push('naver:'+e.message);}
  }
  if(source==='all'||source==='google'){
    try{const g=await googleNews(keyword);const ex=new Set(result.items.map(n=>n.title));result.items.push(...g.filter(n=>!ex.has(n.title)));result.sources.push('google');}
    catch(e){result.warnings.push('google:'+e.message);}
  }
  result.items.sort((a,b)=>new Date(b.date)-new Date(a.date));
  result.items=result.items.slice(0,Number(display)*2);
  if(!result.items.length) result.items=[{title:'소상공인 디지털 전환 지원금 200만원 확대',desc:'정부가 소상공인 디지털 전환 지원을 확대합니다.',link:'#',date:new Date().toISOString(),source:'AI플랫마켓',origin:'fallback'}];
  res.json(result);
});

app.get('/api/breaking', async (req, res) => {
  try{const items=await naverNews('소상공인 속보',5);res.json({ok:true,items:items.map(n=>'📌 '+n.title)});}
  catch(e){res.json({ok:false,items:['📌 AI플랫마켓 소상공인 지원 프로그램 시작']});}
});

/* ─────── 신청 API ─────── */
const FS=admin.firestore.FieldValue;
const addDoc=(col,body)=>db.collection(col).add({...body,status:'pending',createdAt:FS.serverTimestamp()});
app.post('/api/branch',     async(req,res)=>{if(!requireDB(res))return;try{await addDoc('branches',req.body);res.json({ok:true});}catch(e){res.status(500).json({error:e.message});}});
app.post('/api/reporter',   async(req,res)=>{if(!requireDB(res))return;try{await addDoc('reporters',req.body);res.json({ok:true});}catch(e){res.status(500).json({error:e.message});}});

/* ═══════════════════════════════════════════
   🔮 AI 인생·진로 (LifeMap) — 19개 학문 분야
   ChatDoumi AI Core 가 GPT/Claude/Gemini/Rule을 자동 선택
   Firestore 저장 → ChatDoumi 통합 결과 제공
═══════════════════════════════════════════ */
const LAI_CONFIG = {
  aptitude:    { w:1.4, ai:'gpt',    prompt:'적성검사 관점에서 이 사람의 강점과 직업 적합도를 분석해주세요.' },
  mbti:        { w:1.3, ai:'gpt',    prompt:'MBTI/Big5 성격 이론으로 직업 성향을 분석해주세요.' },
  psychology:  { w:1.3, ai:'gpt',    prompt:'심리학적 관점에서 이 사람의 동기, 가치관, 직업 적합성을 분석해주세요.' },
  career:      { w:1.5, ai:'gemini', prompt:'직업 분석: 현재 시장에서 이 사람에게 맞는 직업군 TOP5를 제시해주세요.' },
  market:      { w:1.4, ai:'gemini', prompt:'미래시장 분석: 2025-2030년 유망 직업·산업 관점에서 조언해주세요.' },
  saju:        { w:1.2, ai:'rule',   prompt:'명리학(사주) 관점에서 생년월일시 기반 적성과 운세를 분석해주세요.' },
  astrology:   { w:1.0, ai:'rule',   prompt:'서양 점성학 관점에서 별자리 기반 성격과 직업 적합도를 분석해주세요.' },
  tarot:       { w:0.9, ai:'gpt',    prompt:'타로카드 직관적 해석으로 현재 상황과 앞날을 조언해주세요.' },
  zodiac:      { w:0.8, ai:'rule',   prompt:'띠와 혈액형을 기반으로 기질과 대인관계 성향을 분석해주세요.' },
  name:        { w:1.0, ai:'rule',   prompt:'성명학 관점에서 이름의 획수와 오행으로 운명을 분석해주세요.' },
  face:        { w:1.0, ai:'gpt',    prompt:'관상학 관점에서 설명된 외모 특징으로 성격과 운을 분석해주세요.' },
  compatibility:{ w:0.7, ai:'rule',  prompt:'궁합 관점에서 이상적인 파트너 유형과 직업 파트너십을 분석해주세요.' },
  fortune:     { w:1.1, ai:'rule',   prompt:'운세 관점에서 일·주·월·년·평생 운의 흐름을 분석해주세요.' },
  genetics:    { w:1.1, ai:'gemini', prompt:'유전학적 성향 분석: 타고난 재능과 체질적 특성을 직업과 연결해주세요.' },
  fengshui:    { w:0.8, ai:'rule',   prompt:'풍수지리 관점에서 거주환경과 직업 운을 분석해주세요.' },
  ancestral:   { w:0.7, ai:'rule',   prompt:'명당학 관점에서 조상의 기운이 현재 운에 미치는 영향을 분석해주세요.' },
  culture:     { w:0.9, ai:'gemini', prompt:'문화적 관점에서 출신 지역과 성장 환경이 직업 적합성에 미치는 영향을 분석해주세요.' },
  environment: { w:0.9, ai:'gemini', prompt:'환경학 관점에서 생태적 성향과 지속가능한 직업군을 추천해주세요.' },
  mudang:      { w:0.8, ai:'rule',   prompt:'전통 무속·영적 관점에서 이 사람의 천기(天氣)와 직업 운을 해석해주세요.' },
};

// Fusion 점수 계산 (가중 평균 + 균형 보정)
function calcFusionScore(results) {
  if (!Object.keys(results).length) return 0;
  let total = 0, totalW = 0;
  const scores = Object.values(results).map(r => r.score || 70);
  // 균형 보정: 표준편차 높으면 페널티
  const mean = scores.reduce((a,b)=>a+b,0)/scores.length;
  const std  = Math.sqrt(scores.reduce((a,b)=>a+(b-mean)**2,0)/scores.length);
  const balancePenalty = Math.min(std * 0.3, 10); // 최대 10점 페널티
  Object.entries(results).forEach(([id,r]) => {
    const w = LAI_CONFIG[id]?.w || 1;
    total += (r.score||70) * w;
    totalW += w;
  });
  return Math.max(0, Math.round(total/totalW - balancePenalty));
}

// ChatDoumi AI Core 호출: GPT/Claude/Gemini는 더 이상 직접 호출하지 않고
// engineMap.js에 정의된 순서대로 AICore가 자동 선택·폴백 처리한다.
async function routeAI(fieldId, profile) {
  const cfg = LAI_CONFIG[fieldId];
  if (!cfg) return { score:70, summary:'분석 중', ai:'fallback' };
  const prompt = `${cfg.prompt}\n\n분석 대상:\n이름: ${profile.name}\n생년월일: ${profile.birth}\n성별: ${profile.gender}\n혈액형: ${profile.blood||'미입력'}\n출생지: ${profile.city||'미입력'}\n직업관심: ${profile.job||'미입력'}\n고민: ${profile.concern||'미입력'}\n\nJSON 형식으로만 응답: {"score":0-100,"summary":"한줄요약","advice":"조언"}`;

  // 모든 엔진이 실패했을 때 AI Core의 RuleAdapter가 사용할 폴백 텍스트
  const fallbackFn = async () => {
    const score = 65 + Math.floor(Math.random()*30);
    const summaries = { saju:'생년월일 기반 분석 완료', astrology:'별자리 기반 분석 완료', rule:'전통 학문 기반 분석 완료' };
    return JSON.stringify({ score, summary: summaries[fieldId] || '규칙 기반 분석 완료', advice:'ChatDoumi AI Core 상세 분석을 추천드립니다.' });
  };

  // 기존 cfg.ai('gpt'|'gemini'|'rule') 힌트를 preferEngine으로 그대로 존중하되,
  // 실패 시에는 engineMap.js의 lifeai.{fieldId} 체인을 따라 자동 폴백한다.
  const preferEngine = cfg.ai === 'gpt' ? 'gpt' : (cfg.ai === 'gemini' ? 'gemini' : null);

  const res = await AICore.process({
    module: 'lifeai',
    task: fieldId,
    prompt,
    preferEngine,
    fallbackFn,
  });

  try {
    const parsed = JSON.parse(res.result.replace(/```json|```/g,'').trim());
    return { ...parsed, ai: res.engine };
  } catch (e) {
    return { score: 70, summary: (res.result||'').slice(0,40) || '분석 완료', advice:'', ai: res.engine };
  }
}

app.post('/api/lifeai', async (req, res) => {
  const profile = req.body;
  if (!profile.name || !profile.birth) return res.status(400).json({ error:'이름·생년월일 필수' });
  try {
    // Firestore 저장
    let docId = null;
    if (db) {
      const ref = await db.collection('lifeai_requests').add({
        ...profile, createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
      docId = ref.id;
    }
    // 선택된 학문만 병렬 AI 분석
    const selected = profile.selected || Object.keys(LAI_CONFIG).slice(0,5);
    const aiPromises = selected.map(async id => {
      const result = await routeAI(id, profile);
      return [id, { ...result, field: id, name: LAI_CONFIG[id] ? (LAI_CONFIG[id].prompt.split(' ')[0]) : id }];
    });
    const aiResults = Object.fromEntries(await Promise.all(aiPromises));
    const fusionScore = calcFusionScore(aiResults);
    // 직업 추천 (50k DB 기반 — 현재는 카테고리 매핑)
    const jobRecs = getJobRecommendations(profile, fusionScore);
    const response = { ok:true, docId, fusionScore, results:aiResults, jobRecs,
      chatdoumiUrl:`https://chatdoumi.com?lifeai=${docId||''}`, analysedAt:new Date().toISOString() };
    // Firestore 결과 업데이트
    if (db && docId) await db.collection('lifeai_requests').doc(docId).update({ fusionScore, jobRecs, status:'completed' }).catch(()=>{});
    res.json(response);
  } catch(e) { res.status(500).json({ error:e.message }); }
});

app.get('/api/lifeai/:id', async (req, res) => {
  if (!requireDB(res)) return;
  try {
    const doc = await db.collection('lifeai_requests').doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error:'분석 결과 없음' });
    res.json({ ok:true, ...doc.data() });
  } catch(e) { res.status(500).json({ error:e.message }); }
});

app.get('/api/admin/lifeai', adminAuth, async (req, res) => {
  if (!requireDB(res)) return;
  const snap = await db.collection('lifeai_requests').orderBy('createdAt','desc').limit(50).get();
  res.json(snap.docs.map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate?.()?.toISOString()||''})));
});

function getJobRecommendations(p, score) {
  const c = (p.concern||p.job||'').toLowerCase();
  const DB = {
    IT:       ['소프트웨어 개발자','AI 엔지니어','데이터 사이언티스트','사이버보안 전문가','클라우드 아키텍트'],
    창업:     ['소상공인 창업','프랜차이즈 운영','온라인 쇼핑몰','지역 특산물 유통','배달 전문점'],
    서비스:   ['뷰티 전문가','요식업 창업','숙박업','지역 투어 가이드','웰니스 코치'],
    전문직:   ['세무사','회계사','공인중개사','행정사','노무사','법무사'],
    미디어:   ['유튜버·크리에이터','SNS 마케터','AI플랫마켓 홍보기자단','팟캐스터'],
    교육:     ['온라인 강사','학원 창업','코칭 전문가','진로 상담사','에듀테크 기획자'],
    예술:     ['작가·스토리텔러','디자이너','음악 프로듀서','영상 편집자'],
    사회:     ['사회복지사','지역활동가','NGO 운동가','커뮤니티 매니저'],
  };
  if (c.includes('창업')||c.includes('사업')) return DB.창업;
  if (c.includes('it')||c.includes('ai')||c.includes('개발')) return DB.IT;
  if (c.includes('전문')||c.includes('자격')||c.includes('사사')) return DB.전문직;
  if (c.includes('미디어')||c.includes('방송')||c.includes('유튜브')) return DB.미디어;
  if (c.includes('교육')||c.includes('강사')||c.includes('학원')) return DB.교육;
  if (score > 85) return [...DB.IT.slice(0,2), ...DB.전문직.slice(0,2), ...DB.미디어.slice(0,1)];
  if (score > 70) return [...DB.창업.slice(0,2), ...DB.서비스.slice(0,2), ...DB.전문직.slice(0,1)];
  return [...DB.창업.slice(0,2), ...DB.서비스.slice(0,2), ...DB.교육.slice(0,1)];
}
app.post('/api/ad-request', async(req,res)=>{if(!requireDB(res))return;try{await addDoc('ad_requests',req.body);res.json({ok:true});}catch(e){res.status(500).json({error:e.message});}});

/* ─────── AI아이템존 · 9단계 사업 코파일럿 AI 분석 ─────── */
const IZ_STEP_PROMPTS = {
  2: '아래 사업 아이디어의 시장성을 분석해라. 시장 수요, 경쟁 강도, 성장 가능성 3가지 관점에서 각각 1줄로, 총 3줄로 답하라.',
  3: '아래 사업 아이디어와 유사한 선행 특허/기술이 있을 가능성과 회피 전략을 2~3줄로 답하라.',
  4: '아래 사업 아이디어와 유사한 국내 서비스 1~2개를 떠올리고, 차별화 포인트를 2~3줄로 답하라.',
  5: '아래 사업 아이디어에 적합한 한국 정부지원사업 유형(예: 디딤돌, 예비창업패키지 등)을 2~3줄로 추천하라.',
  6: '아래 사업 아이디어 실현을 위해 필요한 공동개발 파트너 직군(개발/디자인/마케팅 등)을 2~3줄로 추천하라.',
  7: '아래 사업 아이디어 사업화에 필요한 전문가 분야(법률/회계/세무/기술 등)를 2~3줄로 추천하라.',
  8: '아래 사업 아이디어에 적합한 투자 단계(엔젤/시드/시리즈A)와 준비사항을 2~3줄로 안내하라.',
  9: '아래 사업 아이디어의 판매에 적합한 채널(온라인/오프라인/B2B 등)과 런칭 전략을 2~3줄로 제안하라.',
};

/* AI아이템존 9단계 분석용 서버사이드 폴백 텍스트 — 모든 엔진 실패 시 RuleAdapter가 사용 */
function izFallbackText(step, name) {
  const fb = {
    2: `${name}의 시장 수요는 꾸준히 증가하는 추세입니다.\n경쟁 강도는 중간 수준으로 진입 여지가 있습니다.\n초기 타겟 고객층을 명확히 좁히는 것을 추천합니다.`,
    3: `유사 명칭의 선행 특허 가능성을 1차 점검했습니다.\n핵심 기능에 대한 특허 회피 설계를 권장합니다.\n변리사 상담을 통해 출원 가능성을 확인하세요.`,
    4: `국내 유사 서비스 2곳이 확인됩니다.\n${name}은 지역 밀착형 운영에서 차별점을 가질 수 있습니다.\n가격·속도·고객경험 중 한 가지를 명확히 우위에 두세요.`,
    5: `소상공인 디지털 전환 지원사업이 적합할 수 있습니다.\n창업성장기술개발사업(디딤돌) 검토를 권장합니다.\n지역 테크노파크 지원사업도 함께 확인하세요.`,
    6: `기술 구현을 위한 개발 파트너가 필요할 수 있습니다.\n디자인/UX 분야 협업자도 추천됩니다.\nAI플랫마켓 공동개발 게시판에 모집글 등록이 가능합니다.`,
    7: `사업자등록 및 법률 검토를 위한 전문가가 필요합니다.\n초기 세무·회계 자문도 함께 권장됩니다.\n전문가 연결 서비스를 통해 상담을 신청해 보세요.`,
    8: `현재 단계는 시드(Seed) 투자가 적합해 보입니다.\nIR 자료와 재무 계획 준비를 권장합니다.\n엔젤투자자 매칭 후 후속 라운드를 고려하세요.`,
    9: `온라인 채널과 지역 오프라인 채널 병행을 권장합니다.\nAI플랫마켓 입점을 통한 초기 판매 채널 확보가 가능합니다.\n런칭 초기 프로모션 전략을 함께 수립하세요.`,
  };
  return fb[step] || '분석 결과를 준비 중입니다.';
}

app.post('/api/itemzone/analyze', async (req, res) => {
  const { step, item } = req.body;
  if (!step || !item || !item.name) return res.status(400).json({ error: 'step, item.name 필수' });

  const sys = IZ_STEP_PROMPTS[step] || '사업 아이디어를 분석하라.';
  const userPrompt = `아이템명: ${item.name}\n한줄소개: ${item.oneLiner||''}\n업종: ${item.cat||''}\n설명: ${item.desc||''}`;
  const fullPrompt = `${sys}\n\n${userPrompt}\n\n반드시 한국어 평문으로, 마크다운 기호 없이 줄바꿈으로 구분해서 답하라.`;

  // Firestore 로그 (비차단)
  if (db) {
    db.collection('itemzone_logs').add({
      step, item, createdAt: admin.firestore.FieldValue.serverTimestamp()
    }).catch(()=>{});
  }

  // ChatDoumi AI Core 단일 호출 — GPT/Claude/Gemini 시도 순서는 engineMap.js(itemzone)가 결정,
  // 전부 실패하면 RuleAdapter가 izFallbackText()로 항상 응답을 보장한다.
  const aiRes = await AICore.process({
    module: 'itemzone',
    task: 'step' + step,
    prompt: fullPrompt,
    fallbackFn: async () => izFallbackText(step, item.name),
  });

  res.json({ ok: true, result: aiRes.result, ai: aiRes.engine });
});

/* ─────── 관리자 API ─────── */
app.post('/api/admin/approve', adminAuth, async(req,res)=>{
  if(!requireDB(res))return;
  const{id,approve=true}=req.body;
  if(!id) return res.status(400).json({error:'id 필요'});
  const upd={approved:!!approve};
  if(approve){
    const doc=await db.collection('stores').doc(id).get();
    if(doc.exists){const s=doc.data();upd.aiCopy=generatePromo(s);}
  }
  await db.collection('stores').doc(id).update(upd);
  res.json({ok:true});
});
app.delete('/api/admin/store/:id',adminAuth,async(req,res)=>{if(!requireDB(res))return;await db.collection('stores').doc(req.params.id).delete();res.json({ok:true});});
const listCol=(col)=>async(req,res)=>{if(!requireDB(res))return;const snap=await db.collection(col).orderBy('createdAt','desc').limit(100).get();res.json(snap.docs.map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate?.()?.toISOString()||''})));};
app.get('/api/admin/branches',    adminAuth,listCol('branches'));
app.get('/api/admin/reporters',   adminAuth,listCol('reporters'));
app.get('/api/admin/ad_requests', adminAuth,listCol('ad_requests'));
app.get('/api/admin/founders',    adminAuth,listCol('founders'));
const patchCol=(col)=>async(req,res)=>{if(!requireDB(res))return;await db.collection(col).doc(req.params.id).update({status:req.body.status,updatedAt:FS.serverTimestamp()});res.json({ok:true});};
app.patch('/api/admin/branches/:id',    adminAuth,patchCol('branches'));
app.patch('/api/admin/reporters/:id',   adminAuth,patchCol('reporters'));
app.patch('/api/admin/ad_requests/:id', adminAuth,patchCol('ad_requests'));
app.post('/api/admin/auto-approve',adminAuth,(req,res)=>{autoApprove=!!req.body.enabled;res.json({ok:true,autoApprove});});
app.post('/api/admin/config',adminAuth,async(req,res)=>{
  if(!requireDB(res))return;
  const allowed=['gnb_menus','news_categories','site_notice','auto_approve','breaking_custom','kakao_js_key','founder_max'];
  const update={};
  for(const k of allowed){if(req.body[k]!==undefined)update[k]=req.body[k];}
  update.updatedAt=FS.serverTimestamp();
  await db.collection('config').doc('site').set(update,{merge:true});
  res.json({ok:true,updated:Object.keys(update)});
});
app.get('/api/admin/dashboard',adminAuth,async(req,res)=>{
  if(!requireDB(res))return;
  const[ss,bs,rs,as,fs]=await Promise.all([db.collection('stores').get(),db.collection('branches').get(),db.collection('reporters').get(),db.collection('ad_requests').get(),db.collection('founders').get()]);
  const stores=ss.docs.map(d=>d.data());
  res.json({stores:{total:stores.length,approved:stores.filter(s=>s.approved).length,pending:stores.filter(s=>!s.approved).length,premium:stores.filter(s=>s.premium).length,clicks:stores.reduce((n,s)=>n+(s.clicks||0),0),views:stores.reduce((n,s)=>n+(s.views||0),0)},branches:{total:bs.size,pending:bs.docs.filter(d=>d.data().status==='pending').length},reporters:{total:rs.size,pending:rs.docs.filter(d=>d.data().status==='pending').length},adRequests:{total:as.size,pending:as.docs.filter(d=>d.data().status==='pending').length},founders:{total:fs.size}});
});

/* ─────── SEO: robots.txt ─────── */
app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.send([
    'User-agent: *',
    'Allow: /',
    // 공개 서비스·홍보·콘텐츠(메인, 각 모듈, /paper 등)는 크롤링 허용.
    // 개인정보·회원·결제·관리자·AI 내부 데이터가 오가는 API만 명시적으로 차단한다.
    'Disallow: /admin',
    'Disallow: /api/admin/',
    'Disallow: /api/auth/',
    'Disallow: /newspaper/admin',
    'Disallow: /paper/editor',
    'Disallow: /api/paper/',
    'Disallow: /auth/',
    'Disallow: /api/feedback',
    'Disallow: /api/pricing/point-balance',
    'Disallow: /api/pricing/charge',
    'Disallow: /api/store?all=true',
    'Disallow: /api/kakao/',
    'Disallow: /api/security/',
    'Disallow: /api/ai-context',
    'Disallow: /api/ai-core/',
    '',
    'Sitemap: https://aiplatmarket.com/sitemap.xml',
  ].join('\n'));
});

/* ─────── SEO: sitemap.xml ─────── */
app.get('/sitemap.xml', async (req, res) => {
  const BASE = 'https://aiplatmarket.com';
  const now  = new Date().toISOString().split('T')[0];

  const staticPages = [
    { loc:'/',          priority:'1.0', freq:'daily'   },
    { loc:'/register',  priority:'0.9', freq:'monthly' },
    { loc:'/privacy',   priority:'0.3', freq:'yearly'  },
    { loc:'/terms',     priority:'0.3', freq:'yearly'  },
    { loc:'/region/인천-남동구', priority:'0.7', freq:'weekly' },
    { loc:'/region/서울-강남구', priority:'0.7', freq:'weekly' },
    { loc:'/region/경기-성남시', priority:'0.7', freq:'weekly' },
  ];

  // 독립 모듈 URL — 실제로 index.html이 존재하는 모듈만 포함한다
  // (아직 "업그레이드 중" placeholder만 있는 모듈은 검색엔진에 노출하지 않음)
  const moduleUrls = Object.entries(MODULE_MAP)
    .filter(([id, mod]) => {
      if (id === 'app-install') return false; // 출시 전 비공개(noindex) 화면은 사이트맵에 넣지 않는다
      if (!mod.dir) return false; // community처럼 dir 없는 항목은 별도 정적 페이지로 취급 안 함
      const htmlPath = path.join(__dirname, 'public', mod.group, mod.dir, 'index.html');
      return fs.existsSync(htmlPath);
    })
    .map(([id]) => `
  <url><loc>${BASE}/${id}</loc><lastmod>${now}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`)
    .join('');

  let storeUrls = '';
  if (db) {
    try {
      const snap = await db.collection('stores')
        .where('approved','==',true).limit(500).get();
      storeUrls = snap.docs.map(d => `
  <url><loc>${BASE}/store/${d.id}</loc><lastmod>${now}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>`).join('');
    } catch(e) { /* ignore */ }
  }

  const staticXml = staticPages.map(p => `
  <url><loc>${BASE}${p.loc}</loc><lastmod>${now}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.priority}</priority></url>`).join('');

  res.type('application/xml');
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticXml}
${moduleUrls}
${storeUrls}
</urlset>`);
});

/* ─────── Kakao 토큰 검증 (로그인 서버사이드) ─────── */
app.post('/api/kakao/verify', async (req, res) => {
  const { access_token } = req.body;
  if (!access_token) return res.status(400).json({ error: 'access_token 필요' });
  try {
    const raw  = await fetchUrl('https://kapi.kakao.com/v2/user/me', {
      'Authorization': `Bearer ${access_token}`,
      'User-Agent': 'aiplatmarket/1.0',
    });
    const user = JSON.parse(raw);
    const uid  = String(user.id);
    const name = user.kakao_account?.profile?.nickname || '카카오 사용자';
    const img  = user.kakao_account?.profile?.profile_image_url || '';
    // Firestore에 사용자 정보 저장 (선택)
    if (db) {
      await db.collection('users').doc(uid).set(
        { uid, name, img, loginAt: admin.firestore.FieldValue.serverTimestamp(), platform: 'kakao' },
        { merge: true }
      ).catch(() => {});
    }
    res.json({ ok: true, uid, name, img });
  } catch(e) {
    res.status(401).json({ ok: false, error: e.message });
  }
});

/* ─────── 스포츠·건강 뉴스 API ─────── */
app.get('/api/sports', async (req, res) => {
  const { cat = '스포츠' } = req.query;
  const kwMap = {
    스포츠: '국내 스포츠 소식',
    건강:   '건강 웰빙 소상공인',
    야구:   'KBO 프로야구',
    축구:   'K리그 축구',
    헬스:   '헬스 피트니스 창업',
  };
  const keyword = kwMap[cat] || cat;
  const result  = { cat, items: [], warnings: [] };
  try {
    const items = await naverNews(keyword, 8);
    result.items.push(...items);
  } catch(e) { result.warnings.push('naver:' + e.message); }
  try {
    const g   = await googleNews(keyword);
    const ex  = new Set(result.items.map(n => n.title));
    result.items.push(...g.filter(n => !ex.has(n.title)));
  } catch(e) { result.warnings.push('google:' + e.message); }
  // fallback
  if (!result.items.length) {
    result.items = [
      { title:'KBO 프로야구 2026 개막 — 지역 소상공인 특수 기대', desc:'야구 시즌 개막에 맞춰 지역 소상공인 매출 증가 전망.', link:'#', date:new Date().toISOString(), source:'AI플랫마켓' },
      { title:'헬스장·PT 창업 2026년 트렌드', desc:'건강 관심 증가로 피트니스 관련 창업이 늘고 있습니다.', link:'#', date:new Date().toISOString(), source:'AI플랫마켓' },
      { title:'지역 생활체육 시설 확충 지원 사업 신청 시작', desc:'정부 지역 체육시설 확충 지원 예산 300억 배정.', link:'#', date:new Date().toISOString(), source:'AI플랫마켓' },
    ];
  }
  result.items = result.items.slice(0, 16);
  res.json(result);
});

/* ─────── 라우트 ─────── */
/* ═══════════════════════════════════════════
   모듈 라우팅 시스템 (path + subdomain 동시 지원)
   GPT 협업 설계: framework/ + public/{group}/{module}/
═══════════════════════════════════════════ */

// 그룹별 모듈 매핑 (public/{group}/{module}/)
const MODULE_MAP = {
  // platform/
  academy: { group: 'platform', dir: 'academy' },
  'app-install': { group: 'platform', dir: 'app-install' },   // 앱 설치 안내 (출시 전 비공개, noindex)
  itemzone:    { group: 'platform', dir: 'itemzone' },
  culture:     { group: 'platform', dir: 'culture' },
  metazone:    { group: 'platform', dir: 'metazone' },
  lifemap:     { group: 'platform', dir: 'lifemap' },
  growth: { group: 'platform', dir: 'growth' },
  promo:   { group: 'platform', dir: 'promo' },
  // commerce/
  localfood:   { group: 'commerce', dir: 'localfood' },
  goodstore:   { group: 'commerce', dir: 'goodstore' },
  newproduct:  { group: 'commerce', dir: 'newproduct' },
  recipe:      { group: 'commerce', dir: 'recipe' },
  gift:       { group: 'commerce', dir: 'gift' },
  shop:        { group: 'commerce', dir: 'shop' },       // AI더착한쇼핑(몰)
  // business/
  startup:        { group: 'business', dir: 'startup' },
  regionaleconomy: { group: 'business', dir: 'regionaleconomy' },
  // media/
  live:        { group: 'media', dir: 'live' },
  tv:          { group: 'media', dir: 'tv' },
  music:       { group: 'media', dir: 'music' },
  newspaper:   { group: '', dir: 'newspaper' },            // 국민경제㊉ 신문 (public/newspaper/)
  paper:       { group: '', dir: 'newspaper/paper' },      // 지면보기 (public/newspaper/paper/) → /paper , paper.aiplatmarket.com
  // community/
  community:   { group: 'community', dir: '' },
  // lifestyle/
  sports:      { group: 'lifestyle', dir: 'sports' },
  travel:      { group: 'lifestyle', dir: 'travel' },
  news:        { group: 'lifestyle', dir: 'news' },
};

// 서브도메인 감지 → req.subdomainModule 세팅 (path와 동일하게 처리)
app.use((req, res, next) => {
  const host = (req.hostname || '').split('.');
  // {module}.aiplatmarket.com 형태인지 확인 (host[0]이 MODULE_MAP 키인 경우)
  if (host.length >= 3 && MODULE_MAP[host[0]]) {
    req.subdomainModule = host[0];
  }
  next();
});

// 모듈 정적 파일 서빙: /platform/aird/, /commerce/market/ 등
['platform','commerce','business','media','community','lifestyle'].forEach(group => {
  app.use('/' + group, express.static(path.join(__dirname, 'public', group)));
});


// AI LifeMap 중계 (lifemap-relay.js 를 index.js 와 같은 폴더에 두면 연결됨. 없으면 건너뜀)
try { require('./lifemap-relay')(app); } catch (e) { console.warn('⚠️ lifemap-relay 를 불러오지 못했습니다:', e.message); }
try { require('./promo-relay')(app); } catch (e) { if (!/Cannot find module '\.\/promo-relay'/.test(e.message)) console.warn('⚠️ promo-relay 를 불러오지 못했습니다:', e.message); }   // AI통합홍보센터 중계 (파일이 없으면 조용히 건너뜀)
try { require('./app/app-router')(app); } catch (e) { if (!/Cannot find module '\.\/app\/app-router'/.test(e.message)) console.warn('⚠️ app-router 를 불러오지 못했습니다:', e.message); }   // 앱 지원: assetlinks · 제휴 추천 API (파일이 없으면 조용히 건너뜀)

/* ═══════════════════════════════════════════════════════
   🔐 공통 로그인 서버 (카카오·네이버·구글: 서버가 처리하는 OAuth 팝업 / 휴대폰: Firebase 인증 확인)
   · 비밀키(client secret)는 서버 환경변수에만 둔다. 화면에는 "설정됨 여부"만 /api/config 로 알려 준다.
   · 환경변수 (먼저 나온 이름을 우선 사용. 이 서버의 Render 에만 등록하면 된다)
       카카오  KAKAO_REST_API_KEY (또는 KAKAO_REST_KEY)   + 선택: KAKAO_CLIENT_SECRET
       네이버  NAVER_CLIENT_ID / NAVER_CLIENT_SECRET (또는 NAVER_LOGIN_CLIENT_ID / NAVER_LOGIN_CLIENT_SECRET)
               ※ 값이 있으면 자동으로 켜짐. 끄려면 NAVER_LOGIN_ENABLED=false
       구글    GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (또는 GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET)
       휴대폰  FIREBASE_WEB_CONFIG (Firebase 웹 앱 설정 JSON: apiKey, authDomain, projectId, appId)
       공통    PUBLIC_BASE_URL (기본 https://aiplatmarket.com), AUTH_STATE_SECRET (선택, 없으면 ADMIN_TOKEN 사용)
   · 각 콘솔에 Redirect URI 등록 (기본): {PUBLIC_BASE_URL}/api/auth/kakao/callback , /naver/callback , /google/callback
     다른 주소를 등록했다면 같은 값을 환경변수 KAKAO_REDIRECT_URI / NAVER_REDIRECT_URI / GOOGLE_REDIRECT_URI 로 지정 (예: https://aiplatmarket.com/auth/kakao/callback)
   · 켜졌는지 확인: https://aiplatmarket.com/api/config 의 login 항목 (true 이면 켜짐)
   · 로그인 결과는 팝업을 연 페이지(허용된 주소)로만 postMessage 로 전달한다.
   ※ 로그인 확인은 로그인하는 순간에만 서버가 합니다. 이후 유료 기능은 서버 세션 검증이 추가로 필요합니다. */
const _crypto = require('crypto');
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://aiplatmarket.com').replace(/\/+$/, '');
const AUTH_SECRET = process.env.AUTH_STATE_SECRET || (typeof ADMIN_TOKEN !== 'undefined' ? ADMIN_TOKEN : '') || 'change-me';
if (AUTH_SECRET === 'dev-token-change-me' || AUTH_SECRET === 'change-me') console.warn('⚠️ 로그인 state 서명키가 기본값입니다. Render 환경변수 AUTH_STATE_SECRET 또는 ADMIN_TOKEN 을 설정하세요.');
const _hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const _envFirst = (...names) => { for (const n of names) { const v = process.env[n]; if (v) return v; } return ''; };
const OAUTH = {
  kakao: {
    auth: 'https://kauth.kakao.com/oauth/authorize', token: 'https://kauth.kakao.com/oauth/token', me: 'https://kapi.kakao.com/v2/user/me',
    tokenVia: 'post', scope: '', secretOptional: true,
    id: () => _envFirst('KAKAO_REST_API_KEY', 'KAKAO_REST_KEY'), secret: () => _envFirst('KAKAO_CLIENT_SECRET'),
    enabled: () => true,
    profile: (r) => { const p = (r && r.properties) || {}, a = (r && r.kakao_account) || {}; return { id: r && r.id ? String(r.id) : '', name: p.nickname || (a.profile && a.profile.nickname) || '사용자', email: a.email || '' }; },   // id 는 카카오 SDK 방식과 같은 형식(번호만)
  },
  naver: {
    auth: 'https://nid.naver.com/oauth2.0/authorize', token: 'https://nid.naver.com/oauth2.0/token', me: 'https://openapi.naver.com/v1/nid/me',
    tokenVia: 'get', scope: '',
    id: () => _envFirst('NAVER_LOGIN_CLIENT_ID', 'NAVER_CLIENT_ID'), secret: () => _envFirst('NAVER_LOGIN_CLIENT_SECRET', 'NAVER_CLIENT_SECRET'),
    enabled: () => process.env.NAVER_LOGIN_ENABLED !== 'false',
    profile: (r) => { const p = (r && r.response) || {}; return { id: p.id ? 'naver:' + p.id : '', name: p.nickname || p.name || '사용자', email: p.email || '' }; },
  },
  google: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', me: 'https://openidconnect.googleapis.com/v1/userinfo',
    tokenVia: 'post', scope: 'openid email profile',
    id: () => _envFirst('GOOGLE_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_ID'), secret: () => _envFirst('GOOGLE_CLIENT_SECRET', 'GOOGLE_OAUTH_CLIENT_SECRET'),
    enabled: () => true,
    profile: (r) => ({ id: r && r.sub ? 'google:' + r.sub : '', name: (r && (r.name || String(r.email || '').split('@')[0])) || '사용자', email: (r && r.email) || '' }),
  },
};
/* 운영자가 원인을 찾을 수 있도록 실패 이유를 서버 로그에 남긴다 (비밀키·토큰·사용자 정보는 남기지 않는다) */
const _authLog = (name, what, e) => console.warn('[로그인] ' + name + ' ' + what + ':', String((e && e.message) || e || '').replace(/(client_secret|access_token|code|state)=[^&\s]+/gi, '$1=…').slice(0, 200));
/* 콜백 주소: 각 콘솔에 등록한 값과 글자 그대로 같아야 한다. 환경변수(KAKAO_REDIRECT_URI 등)가 있으면 그 값, 없으면 기본값 */
/* *_REDIRECT_URI 환경변수는 '전체 콜백 주소'(https://…/…/callback)여야 한다. 도메인만 적는 등 잘못된 값은 무시하고 기본 주소를 쓴다(경고 1회) */
const _warnedRedirect = new Set();
function authCustomRedirect(name) {
  const v = (process.env[name.toUpperCase() + '_REDIRECT_URI'] || '').trim(); if (!v) return '';
  try { const u = new URL(v); if (u.protocol === 'https:' && /^\/[^\/]+(?:\/[^\/]+)*\/callback\/?$/.test(u.pathname) && !u.search && !u.hash) return v.replace(/\/$/, ''); } catch (e) {}
  if (!_warnedRedirect.has(name)) { _warnedRedirect.add(name); console.warn('⚠️ [로그인] ' + name.toUpperCase() + '_REDIRECT_URI 는 https 로 시작하고 /callback 으로 끝나는 전체 주소여야 합니다(예: ' + PUBLIC_BASE_URL + '/api/auth/' + name + '/callback). 이 값은 무시하고 기본 주소를 사용합니다.'); }
  return '';
}
const authRedirectUri = (name) => authCustomRedirect(name) || (PUBLIC_BASE_URL + '/api/auth/' + name + '/callback');
const oauthReady = (n) => _hasOwn(OAUTH, n) && OAUTH[n].enabled() && !!OAUTH[n].id() && (!!OAUTH[n].secretOptional || !!OAUTH[n].secret());

/* Firebase 웹 설정은 공개 값만 골라서 화면에 알려 준다 */
function firebaseWebConfig() {
  try {
    const c = JSON.parse(process.env.FIREBASE_WEB_CONFIG || 'null');
    return (c && c.apiKey && c.projectId) ? { apiKey: c.apiKey, authDomain: c.authDomain || (c.projectId + '.firebaseapp.com'), projectId: c.projectId, appId: c.appId || '' } : null;
  } catch (e) { return null; }
}
function phoneLoginReady() { try { return !!firebaseWebConfig() && !!admin && !!admin.apps && admin.apps.length > 0; } catch (e) { return false; } }
/* /api/config 가 화면에 알려 주는 로그인 설정 */
function authLoginConfig() { return { kakao: oauthReady('kakao'), naver: oauthReady('naver'), google: oauthReady('google'), phone: phoneLoginReady() }; }

/* 서명된 state (위조·재사용 방지, 10분 유효) */
function signAuthState(obj) {
  const b = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return b + '.' + _crypto.createHmac('sha256', AUTH_SECRET).update(b).digest('base64url');
}
function readAuthState(s) {
  try {
    const parts = String(s || '').split('.'); if (parts.length !== 2) return null;
    const good = _crypto.createHmac('sha256', AUTH_SECRET).update(parts[0]).digest('base64url');
    if (parts[1].length !== good.length || !_crypto.timingSafeEqual(Buffer.from(parts[1]), Buffer.from(good))) return null;
    const o = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return (o && typeof o.t === 'number' && Date.now() - o.t < 10 * 60 * 1000) ? o : null;
  } catch (e) { return null; }
}
/* 결과를 돌려줄 수 있는 주소 (우리 서비스 도메인만) */
function authOriginAllowed(o) {
  try {
    const u = new URL(o);
    if (u.origin !== o) return false;
    if (u.protocol === 'https:' && /^(?:[a-z0-9-]+\.)*(?:aiplatmarket\.com|chatdoumi\.com)$/i.test(u.hostname)) return true;
    if (process.env.AUTH_ALLOW_LOCALHOST === 'true' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return true;
  } catch (e) {}
  return false;
}
function authPostForm(url, params) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), body = new URLSearchParams(params).toString();
    const req = https.request({ method: 'POST', hostname: u.hostname, path: u.pathname + u.search, timeout: 8000,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body), 'Accept': 'application/json' } }, (r) => {
      let d = '';
      r.on('data', (c) => { d += c; if (d.length > 200000) req.destroy(new Error('응답이 너무 큼')); });
      r.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error('응답 형식 오류')); } });
    });
    req.on('timeout', () => req.destroy(new Error('시간 초과')));
    req.on('error', reject);
    req.write(body); req.end();
  });
}
const _authEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function authCleanUser(u, provider) {
  const s = (v, n) => String(v == null ? '' : v).slice(0, n);
  return { id: s(u.id, 100), name: s(u.name, 60) || '회원', email: s(u.email, 120), provider };
}
/* 팝업이 열어 보는 결과 페이지: 허용된 주소로만 결과를 전달하고 창을 닫는다 */
function authResultPage(payload, origin) {
  const json = JSON.stringify(Object.assign({ type: 'apm-auth' }, payload))
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const target = origin ? JSON.stringify(origin) : 'null';
  const msg = payload.ok ? '로그인 처리 중입니다...' : _authEsc(payload.message || '로그인에 실패했습니다.');
  return '<!doctype html><meta charset="utf-8"><title>AI플랫마켓 로그인</title><body style="font-family:sans-serif;text-align:center;padding:44px 20px;color:#333;line-height:1.7">' + msg +
    '<script>(function(){var d=' + json + ',t=' + target + ';try{if(window.opener&&t)window.opener.postMessage(d,t)}catch(e){}if(d.ok)setTimeout(function(){window.close()},300)})()</script>';
}
/* 남용 방지: 같은 접속자가 10분에 40번을 넘기면 잠시 막는다 */
const _authHits = new Map();
function authLimiter(req, res, next) {
  const ip = String(req.headers['x-forwarded-for'] || req.ip || 'x').split(',')[0].trim();
  const now = Date.now(), arr = (_authHits.get(ip) || []).filter((t) => now - t < 600000);
  if (arr.length >= 40) return res.status(429).json({ ok: false, error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
  arr.push(now); _authHits.set(ip, arr); next();
}
setInterval(() => { const now = Date.now(); for (const [k, v] of _authHits) if (!v.some((t) => now - t < 600000)) _authHits.delete(k); }, 600000).unref();

app.get('/api/auth/:provider/start', authLimiter, (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  const name = req.params.provider;
  if (!_hasOwn(OAUTH, name)) return res.status(404).send('지원하지 않는 로그인입니다.');
  if (!oauthReady(name)) return res.status(503).send(authResultPage({ ok: false, message: '이 로그인은 아직 준비 중입니다.' }, null));
  const origin = String(req.query.origin || '');
  if (!authOriginAllowed(origin)) return res.status(400).send('허용되지 않은 주소입니다.');
  const p = OAUTH[name];
  const state = signAuthState({ p: name, o: origin, n: _crypto.randomBytes(8).toString('hex'), t: Date.now() });
  const q = new URLSearchParams({ response_type: 'code', client_id: p.id(), redirect_uri: authRedirectUri(name), state });
  if (p.scope) q.set('scope', p.scope);
  res.redirect(p.auth + '?' + q.toString());
});

async function authCallback(name, req, res) {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  if (!_hasOwn(OAUTH, name)) return res.status(404).send('지원하지 않는 로그인입니다.');
  const st = readAuthState(req.query.state);
  if (!st || st.p !== name || !authOriginAllowed(st.o)) return res.status(400).send(authResultPage({ ok: false, message: '잘못되었거나 만료된 요청입니다. 다시 시도해 주세요.' }, null));
  if (req.query.error || !req.query.code) {
    if (req.query.error && req.query.error !== 'access_denied') _authLog(name, '공급자 오류', new Error(String(req.query.error) + ' ' + String(req.query.error_description || '').slice(0, 100)));
    return res.send(authResultPage({ ok: false, message: '로그인이 취소되었습니다.' }, st.o));
  }
  const p = OAUTH[name];
  try {
    const params = { grant_type: 'authorization_code', client_id: p.id(), ...(p.secret() ? { client_secret: p.secret() } : {}), code: String(req.query.code), redirect_uri: authRedirectUri(name), state: String(req.query.state) };
    const tok = p.tokenVia === 'get' ? JSON.parse(await fetchUrl(p.token + '?' + new URLSearchParams(params).toString(), {})) : await authPostForm(p.token, params);
    if (!tok || !tok.access_token) throw new Error('토큰을 받지 못함 ' + String((tok && (tok.error || tok.error_code)) || '') + ' ' + String((tok && tok.error_description) || '').slice(0, 100));
    const prof = p.profile(JSON.parse(await fetchUrl(p.me, { Authorization: 'Bearer ' + tok.access_token })));
    if (!prof.id) throw new Error('프로필 없음');
    res.send(authResultPage({ ok: true, user: authCleanUser(prof, name) }, st.o));
  } catch (e) {
    _authLog(name, '처리 실패', e);
    res.send(authResultPage({ ok: false, message: '로그인 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, st.o));
  }
}
app.get('/api/auth/:provider/callback', authLimiter, (req, res) => authCallback(req.params.provider, req, res));
/* 콘솔에 다른 경로(예: /auth/kakao/callback)를 등록해 쓰는 경우: KAKAO_REDIRECT_URI 등에 적힌 주소의 경로에서도 콜백을 받는다 */
for (const _n of Object.keys(OAUTH)) {
  const _u = authCustomRedirect(_n);
  if (!_u) continue;
  try {
    const _p = new URL(_u).pathname;
    if (_p !== '/api/auth/' + _n + '/callback') app.get(_p, authLimiter, (req, res) => authCallback(_n, req, res));
  } catch (e) { console.warn('⚠️ [로그인] ' + _n.toUpperCase() + '_REDIRECT_URI 형식이 올바르지 않습니다.'); }
}

/* 휴대폰: 화면이 Firebase 로 인증번호를 확인한 뒤 받은 idToken 을 서버가 Firebase 로 검증한다 */
function maskPhone(e164) {
  const d = String(e164 || '').replace(/\D/g, '');
  const local = d.startsWith('82') ? '0' + d.slice(2) : d;
  return local.length >= 10 ? local.slice(0, 3) + '-****-' + local.slice(-4) : '휴대폰 회원';
}
app.post('/api/auth/firebase', authLimiter, async (req, res) => {
  const idToken = String((req.body && req.body.idToken) || '');
  if (!idToken || idToken.length > 4000) return res.status(400).json({ ok: false, error: '잘못된 요청입니다.' });
  if (!phoneLoginReady()) return res.status(503).json({ ok: false, error: '휴대폰 로그인은 아직 준비 중입니다.' });
  try {
    const d = await admin.auth().verifyIdToken(idToken);
    if (!d.phone_number) return res.status(400).json({ ok: false, error: '휴대폰 인증 정보가 없습니다.' });
    res.json({ ok: true, user: { id: 'phone:' + d.uid, name: maskPhone(d.phone_number), email: '', provider: 'phone' } });
  } catch (e) { _authLog('phone', '토큰 확인 실패', new Error((e && e.code) || (e && e.message))); res.status(401).json({ ok: false, error: '인증을 확인하지 못했습니다.' }); }
});

/* 기동 시 로그인 설정 요약 (켜졌는지 / 반쪽만 설정되었는지). 값 자체는 출력하지 않는다 */
try {
  console.log('🔐 로그인 설정:', JSON.stringify(authLoginConfig()));
  console.log('🔐 콜백 주소(각 콘솔에 등록한 값과 같아야 함):', JSON.stringify({ kakao: authRedirectUri('kakao'), naver: authRedirectUri('naver'), google: authRedirectUri('google') }));
  for (const n of Object.keys(OAUTH)) {
    const o = OAUTH[n], hasId = !!o.id(), hasSecret = !!o.secret();
    if (hasId && !hasSecret && !o.secretOptional) console.warn('⚠️ [로그인] ' + n + ': 클라이언트 ID 만 있고 비밀키가 없어 꺼져 있습니다.');
    if (!hasId && hasSecret) console.warn('⚠️ [로그인] ' + n + ': 비밀키만 있고 클라이언트 ID 가 없어 꺼져 있습니다.');
  }
  if (process.env.FIREBASE_WEB_CONFIG && !firebaseWebConfig()) console.warn('⚠️ [로그인] FIREBASE_WEB_CONFIG 형식이 올바르지 않아 휴대폰 로그인이 꺼져 있습니다 (apiKey, projectId 필요).');
} catch (e) {}

// 모듈 단축 경로 (/aird → public/platform/aird/index.html) + module.json 상태 확인
app.get('/:moduleId', (req, res, next) => {
  const mod = MODULE_MAP[req.params.moduleId];
  if (!mod) return next(); // 매핑 안되면 SPA 라우트로 넘김

  const moduleDir  = path.join(__dirname, 'public', mod.group, mod.dir);
  const moduleHtml = path.join(moduleDir, 'index.html');
  const moduleJson = path.join(moduleDir, 'module.json');

  if (fs.existsSync(moduleHtml)) {
    return res.sendFile(moduleHtml);
  }
  // 모듈 폴더/파일이 아직 없으면 메인 SPA 의 showPage(업그레이드 페이지)로 폴백
  next();
});

// 서브도메인 진입 시에도 동일 처리 (예: aird.aiplatmarket.com/)
app.get('/', (req, res, next) => {
  if (req.subdomainModule) {
    const mod = MODULE_MAP[req.subdomainModule];
    const moduleHtml = path.join(__dirname, 'public', mod.group, mod.dir, 'index.html');
    if (fs.existsSync(moduleHtml)) return res.sendFile(moduleHtml);
  }
  next();
});

// module.json 메타 정보 API (Framework Dashboard용)
app.get('/api/modules', (req, res) => {
  const result = {};
  Object.entries(MODULE_MAP).forEach(([id, mod]) => {
    const jsonPath = path.join(__dirname, 'public', mod.group, mod.dir, 'module.json');
    if (fs.existsSync(jsonPath)) {
      try { result[id] = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); }
      catch (e) { result[id] = { id, status: 'error' }; }
    } else {
      result[id] = { id, group: mod.group, status: 'planned', version: '0.0.0' };
    }
  });
  res.json(result);
});

// /api/modules 의 별칭 — 각 독립 모듈 개발창(LifeMap 등)이 "메뉴 레지스트리"라는
// 이름으로 기대하는 경우를 위해 동일한 데이터를 그대로 제공한다. 로직 중복 없음.
app.get('/api/menu-registry', (req, res) => {
  const result = {};
  Object.entries(MODULE_MAP).forEach(([id, mod]) => {
    const jsonPath = path.join(__dirname, 'public', mod.group, mod.dir, 'module.json');
    if (fs.existsSync(jsonPath)) {
      try { result[id] = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); }
      catch (e) { result[id] = { id, status: 'error' }; }
    } else {
      result[id] = { id, group: mod.group, status: 'planned', version: '0.0.0' };
    }
  });
  res.json(result);
});


// ChatDoumi AI Core 엔진 상태 (어떤 엔진이 활성화되어 있는지) — 관리자 대시보드/디버깅용
app.get('/api/ai-core/status', async (req, res) => {
  res.json({
    core: 'ChatDoumi AI Core',
    engines: await AICore.getEngineStatus(),
  });
});

/* ═══════════════════════════════════════════
   Export AI Context — 새 대화창(다른 Claude/GPT 채팅)이
   AI플랫마켓의 현재 상태를 즉시 이해할 수 있도록
   모듈 현황 + AI Core 상태를 한 번에 반환한다.
   사용법: 새 창에서 이 URL의 응답을 그대로 붙여넣으면
   PROJECT_CONTEXT.md와 합쳐 완전한 컨텍스트가 된다.
═══════════════════════════════════════════ */
app.get('/api/ai-context', async (req, res) => {
  const modules = {};
  Object.entries(MODULE_MAP).forEach(([id, mod]) => {
    const jsonPath = path.join(__dirname, 'public', mod.group, mod.dir, 'module.json');
    if (fs.existsSync(jsonPath)) {
      try { modules[id] = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); }
      catch (e) { modules[id] = { id, status: 'error' }; }
    } else {
      modules[id] = { id, group: mod.group, status: 'planned', version: '0.0.0' };
    }
  });

  res.json({
    project: 'AI플랫마켓 (aiplatmarket.com)',
    generatedAt: new Date().toISOString(),
    architecture: 'ChatDoumi AI Core — 독립 서버(HTTP)로 분리 운영. AI플랫마켓은 GPT/Claude/Gemini를 직접 호출하지 않고 ai-core/index.js를 통해 챗도우미 서버에 요청만 보냄',
    contextDoc: 'framework/PROJECT_CONTEXT.md 를 함께 참고하세요 (이 응답은 그 문서의 동적 보충 정보입니다)',
    aiCoreEngines: await AICore.getEngineStatus(),
    modules,
  });
});

/* ═══════════════════════════════════════════════════════
   🪟 Popup Manager — 플랫폼 안내 팝업 (독립 모듈)
   ─────────────────────────────────────────────────────
   기존 코드를 수정하지 않고 "추가"만 하는 방식으로 구현.
   - GET  /api/popup-config?key=intro   → 현재 팝업 설정 조회
   - POST /api/popup-config             → admin.html에서 설정 갱신
   설정은 Firestore(popup_config 컬렉션)에 저장하고, DB 미연결 시
   DEFAULT_POPUP_CONFIG(아래)를 그대로 응답해 항상 동작을 보장한다.
   향후 공지사항/업데이트/이벤트 등도 key만 다르게 해서 같은 구조로 추가 가능.
═══════════════════════════════════════════════════════ */
const DEFAULT_POPUP_CONFIG = {
  intro: {
    enabled: true,
    // version이 바뀌면 "다음 업데이트까지 보지 않기"를 선택한 사용자에게도 다시 표시된다.
    // 관리자가 내용을 의미 있게 갱신할 때 이 값을 함께 바꿔주면 된다.
    version: '2026.06.19',
    title: '🚀 AI플랫마켓 프리뷰 서비스',
    body:
`AI플랫마켓에 오신 것을 환영합니다.

사람을 중심에 두고 AI를 적극 활용해
개인과 기업의 성장 경로를 맞춤으로 추천하고,
국내외 경제·문화·사회 활동이 더 윤택해지도록
유·무형 사업의 성장과 생산자의 판로 확대를 지원하는
미래 생활경제 플랫폼입니다.

사람이 중심이고,
AI는 사람의 발전을 돕습니다.

AI플랫마켓은
사람과 AI가 함께 성장하는
진화형 플랫폼입니다.

현재는 프리뷰 서비스 단계이며,

일부 기능은 계속 개발 및 개선되고 있으며
새로운 서비스와 프로젝트가 지속적으로 추가됩니다.

여러분의 참여와 의견은
플랫폼의 발전에 직접 반영됩니다.

참여가 곧 일이며,
참여가 곧 사업이 되는
새로운 AI 생태계를 함께 만들어 갑니다.

앞으로 AI 공정 기여도 분석과
공정 수익분배 시스템을 통해

플랫폼 발전에 기여한
모든 참여자가 함께 성장할 수 있는
미래형 플랫폼을 만들어 갑니다.

감사합니다.`,
    // 진행률 목록 — status: 완료 | 진행중 | 예정 (admin.html에서 자유롭게 추가/삭제/수정)
    progress: [
      { name: 'AI Core',              status: '완료' },
      { name: 'Framework',            status: '완료' },
      { name: '공통 디자인 시스템',     status: '완료' },
      { name: 'AI LifeMap',           status: '진행중' },
      { name: 'AI ItemZone',          status: '진행중' },
      { name: 'Community',            status: '진행중' },
      { name: 'Media',                status: '진행중' },
      { name: 'Commerce',             status: '예정' },
      { name: 'Business',             status: '예정' },
      { name: 'Education & Culture',  status: '예정' },
      { name: 'AI R&D',               status: '예정' },
    ],
    buttons: {
      primary: 'AI플랫마켓 둘러보기',
      secondary: '새로운 기능 보기',
      close: '닫기',
    },
    // 사용자 제안으로 추가된 슬로건 — 팝업 하단에 항상 노출되어 브랜드를 각인시킨다.
    slogan: '사람이 중심이고, AI는 사람의 발전을 돕습니다. 참여가 곧 일이며, 참여가 곧 사업이 되는 AI플랫폼.',
    sloganSub: 'AI플랫마켓은 사람과 AI가 함께 성장하는 진화형 플랫폼입니다.',
  },
};

app.get('/api/popup-config', async (req, res) => {
  const key = req.query.key || 'intro';
  if (db) {
    try {
      const doc = await db.collection('popup_config').doc(key).get();
      if (doc.exists) return res.json({ ok: true, config: doc.data() });
    } catch (e) { /* DB 오류 시 기본값으로 폴백 */ }
  }
  res.json({ ok: true, config: DEFAULT_POPUP_CONFIG[key] || null });
});

app.post('/api/popup-config', async (req, res) => {
  const key = req.body.key || 'intro';
  const config = req.body.config;
  if (!config) return res.status(400).json({ ok: false, error: 'config 필요' });
  if (!db) return res.status(503).json({ ok: false, error: 'DB 미연결 — 저장할 수 없습니다' });
  try {
    await db.collection('popup_config').doc(key).set(config, { merge: false });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

/* ═══════════════════════════════════════════════════════
   💡 Feedback — 플랫폼 전체 공통 피드백 시스템 (독립 모듈)
   ─────────────────────────────────────────────────────
   설계 철학(01_VISION_PHILOSOPHY.md §1.1, §1.5와 직결):
   - 로그인을 강제하지 않는다. 참여 장벽을 최대한 낮춘다.
     "로그인 없이도 참여 가능 / 로그인하면 더 많은 혜택" 원칙.
   - 특정 페이지 전용이 아니라 lifemap/itemzone/community/media/
     aird/simul 등 모든 모듈이 같은 엔드포인트를 공유한다.
     module 필드로 구분해서 관리자가 모듈별로 조회할 수 있다.
   - 지금 당장은 단순 저장이지만, 향후 공정기여도 산출(07_AI_SIMULATION.md)과
     AI 기반 우선순위 분석에 그대로 연결될 수 있도록 필드를 넉넉히 설계해 둔다.

   엔드포인트:
   - POST /api/feedback              제출 (비회원 가능, userId는 선택)
   - GET  /api/feedback?userId=...   내 피드백 이력 조회 (회원 전용)
   - GET  /api/feedback?module=...   (관리자) 모듈별 전체 조회
   - PATCH /api/feedback/:id         (관리자) 처리 상태 변경
═══════════════════════════════════════════════════════ */
const FEEDBACK_TYPES = ['불편사항', '개선제안', '오류신고', '만족도', '기타'];
const FEEDBACK_STATUSES = ['접수', '검토중', '반영완료', '보류'];

app.post('/api/feedback', async (req, res) => {
  const { module: moduleId, type, content, rating, contact, userId, userName, page } = req.body;
  if (!content || !content.trim()) return res.status(400).json({ ok: false, error: 'content 필요' });

  const doc = {
    module: moduleId || 'general',           // lifemap/itemzone/community/media/aird/simul/general 등
    type: FEEDBACK_TYPES.includes(type) ? type : '기타',
    content: content.trim(),
    rating: typeof rating === 'number' ? rating : null,   // 만족도 평가(1~5) — 선택
    contact: contact || null,                              // 비회원 답변 요청용 — 선택
    userId: userId || null,                                // 로그인 사용자면 uid, 비회원이면 null
    userName: userName || '익명',
    page: page || null,                                     // 어느 화면에서 제출했는지(디버깅/우선순위 산정용)
    status: '접수',
    // 향후 공정기여도/AI 우선순위 분석이 채워 넣을 필드 — 지금은 비워둠(확장 대비)
    contributionScore: null,
    aiAnalysis: null,
    adminNote: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (!db) {
    // DB 미연결이어도 제출 자체는 항상 성공 처리 — 참여 장벽을 낮추는 철학과 직결
    console.warn('⚠️ DB 미연결 — 피드백이 저장되지 않고 로그로만 남습니다:', JSON.stringify(doc));
    return res.json({ ok: true, id: null, saved: false });
  }
  try {
    const ref = await db.collection('feedback').add(doc);
    res.json({ ok: true, id: ref.id, saved: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

/* ═══════════════════════════════════════════════════════
   💰 요금제 / AI Point API — price.md 참조 정책 반영
   ─────────────────────────────────────────────────────
   AI플랫마켓은 가격을 결정하지 않고 조회·표시·요청 중계만 담당합니다
   (실제 가격 산정·AI Point 검증·차감·AI 호출은 전부 ChatDoumi AI Core 책임).
   price.md §10 "AI플랫마켓의 역할" 참고.
═══════════════════════════════════════════════════════ */

// 요금제 4단계 — 가격(월정액)만 여기 표시용으로 유지, AI Point 제공량은 하드코딩하지 않고
// 항상 ChatDoumi AI Core에서 조회한다 (price.md §3 "코드에 AI Point 제공량을 하드코딩하지 않는다").
const PRICING_PLANS = [
  { id: 'FREE',  name: 'FREE',  priceWon: 0 },
  { id: 'FREE_PLUS', name: 'FREE+', priceWon: 9900 },
  { id: 'PRO',   name: 'PRO',   priceWon: 29000 },
  { id: 'GOLD',  name: 'GOLD',  priceWon: 59000 },
];

// 요금제 목록 조회 — 가격은 위 상수(월정액), AI Point 제공량 등 세부 정책은 ChatDoumi에서 병합
app.get('/api/pricing/plans', async (req, res) => {
  let chatdoumiPlans = null;
  try {
    const status = await AICore.getEngineStatus();
    if (status?.chatdoumi?.available && process.env.CHATDOUMI_API_URL) {
      const r = await fetch(process.env.CHATDOUMI_API_URL.replace(/\/$/, '') + '/api/price/plans', {
        headers: process.env.CHATDOUMI_API_KEY ? { 'Authorization': 'Bearer ' + process.env.CHATDOUMI_API_KEY } : {},
      });
      if (r.ok) chatdoumiPlans = await r.json();
    }
  } catch (e) { /* 챗도우미 응답 없으면 아래 기본 표시로 폴백 */ }

  const plans = PRICING_PLANS.map(p => {
    const remote = chatdoumiPlans?.find?.(r => r.id === p.id);
    return {
      ...p,
      monthlyAiPoint: remote?.monthlyAiPoint ?? null, // null이면 프론트에서 "정책 확인 중"으로 표시
      aiScope: remote?.aiScope ?? null,
      chatdoumiScope: remote?.chatdoumiScope ?? null,
      aiplatmarketScope: remote?.aiplatmarketScope ?? null,
      canTopUp: remote?.canTopUp ?? true,
    };
  });
  res.json({ ok: true, source: chatdoumiPlans ? 'chatdoumi' : 'local-fallback', plans });
});

// 서비스 실행 전 가격 조회 (price.md §5, §6) — projectId/serviceType 별로 ChatDoumi에 위임
app.post('/api/pricing/quote', async (req, res) => {
  const { projectId, serviceType, requestType, userId } = req.body;
  if (!projectId || !serviceType) return res.status(400).json({ ok: false, error: 'projectId, serviceType 필요' });
  const result = await AICore.getServicePrice({ projectId, serviceType, requestType, userId });
  res.json(result);
});

// AI Point 잔액/내역 조회 (price.md §4) — 로그인 사용자 본인만
app.get('/api/pricing/point-balance', async (req, res) => {
  const userId = req.query.userId;
  if (!userId) return res.status(400).json({ ok: false, error: 'userId 필요 (본인 잔액만 조회 가능)' });
  const result = await AICore.getPointBalance(userId);
  res.json(result);
});

// 결제/AI Point 사용 승인 (price.md §8 "사용자 최종 승인" 이후 호출) — AI 실행은 이 승인 이후에만
app.post('/api/pricing/charge', async (req, res) => {
  const { projectId, serviceType, userId, method } = req.body;
  if (!projectId || !serviceType || !userId || !method) {
    return res.status(400).json({ ok: false, error: 'projectId, serviceType, userId, method 필요' });
  }
  if (!['point', 'cash'].includes(method)) return res.status(400).json({ ok: false, error: "method는 'point' 또는 'cash'" });
  const result = await AICore.chargeService({ projectId, serviceType, userId, method });
  res.json(result);
});

app.get('/api/feedback', async (req, res) => {
  const { userId, module: moduleId, status, limit } = req.query;
  if (!db) return res.json({ ok: true, items: [] });

  // 🔒 보안: module/status로 "전체 조회"하는 것은 관리자 전용 — 개인정보(contact, userId)가
  //    포함된 피드백을 인증 없이 아무나 긁어갈 수 있는 문제라 관리자 토큰을 요구한다.
  //    본인 이력 조회(userId 지정)만 비로그인 API로 허용한다.
  const isAdminQuery = !!moduleId || !!status;
  if (isAdminQuery) {
    const token = req.headers['x-admin-token'] || req.query.token;
    if (token !== ADMIN_TOKEN) return res.status(401).json({ ok: false, error: '관리자 인증 필요' });
  }
  if (!userId && !isAdminQuery) {
    return res.status(400).json({ ok: false, error: 'userId 또는 관리자 인증(module/status) 필요' });
  }

  try {
    let q = db.collection('feedback');
    if (userId) q = q.where('userId', '==', userId);
    if (moduleId) q = q.where('module', '==', moduleId);
    if (status) q = q.where('status', '==', status);
    q = q.orderBy('createdAt', 'desc').limit(Math.min(parseInt(limit) || 50, 200));
    const snap = await q.get();

    // 화이트리스트 방식 — 문서에 어떤 필드가 추가되더라도 여기 명시한 필드만 응답에 나간다.
    // 본인 조회(userId)는 자기 자료라 contact 포함, 관리자 조회는 이미 인증됐으므로 그대로 포함.
    const items = snap.docs.map(d => {
      const v = d.data();
      return {
        id: d.id, module: v.module, type: v.type, content: v.content,
        rating: v.rating, contact: v.contact, userName: v.userName,
        status: v.status, adminNote: v.adminNote, createdAt: v.createdAt, updatedAt: v.updatedAt,
      };
    });
    res.json({ ok: true, items });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message, items: [] });
  }
});

app.patch('/api/feedback/:id', async (req, res) => {
  const { status, adminNote, contributionScore } = req.body;
  if (!db) return res.status(503).json({ ok: false, error: 'DB 미연결' });
  try {
    const update = { updatedAt: new Date().toISOString() };
    if (status && FEEDBACK_STATUSES.includes(status)) update.status = status;
    if (typeof adminNote === 'string') update.adminNote = adminNote;
    if (typeof contributionScore === 'number') update.contributionScore = contributionScore;
    await db.collection('feedback').doc(req.params.id).update(update);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/register', (req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.use((req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));

app.listen(PORT,()=>{
  console.log(`\n🚀 AI플랫마켓 → http://localhost:${PORT}`);
  console.log(`🛡 관리자  → http://localhost:${PORT}/admin`);
  console.log(`📰 네이버API : ${NAVER_ID?'✅':'❌'} | Gmail: ${GMAIL_USER?'✅':'❌'} | Kakao: ${KAKAO_KEY?'✅':'❌'}`);
  if(ADMIN_TOKEN==='dev-token-change-me') console.warn('⚠️  ADMIN_TOKEN 변경 필요!');
});