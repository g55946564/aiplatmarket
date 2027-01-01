/* AI통합홍보센터 공통 노출 모듈 (P0) — 사용: <script src="/platform/promo/promo-display.js" data-project="main" data-src="/platform/promo/notices.json" defer></script>
   홍보센터가 만든 배포 JSON을 읽어 팝업·배너를 표시만 합니다. 실패하면 아무것도 표시하지 않습니다. */
(function () {
  var s = document.currentScript, P = s && s.dataset.project || 'main', SRC = s && s.dataset.src || '/platform/promo/notices.json', DAY = 864e5;
  function emit(t, it) { try { document.dispatchEvent(new CustomEvent('promo:event', { detail: { type: t, id: it.id, project: P } })); } catch (e) {} }
  function seen(id) { try { return JSON.parse(localStorage.getItem('promoSeen:' + id)) || 0; } catch (e) { return 0; } }
  function mark(id, until) { try { localStorage.setItem('promoSeen:' + id, JSON.stringify(until)); } catch (e) {} }
  function due(it) { var t = seen(it.id), n = Date.now(); if (it.freq === 'visit') return !(t > n); if (it.freq === 'once') return !t; return !(t > n); }
  function untilOf(it) { var n = Date.now(); return it.freq === 'once' ? 9e15 : it.freq === '3d' ? n + 3 * DAY : it.freq === '7d' ? n + 7 * DAY : it.freq === 'daily' ? n + DAY : 0; }
  function go(it) { emit('notice_click', it); if (it.link && /^https:\/\//i.test(it.link)) window.open(it.link, '_blank', 'noopener'); }
  function popup(it) {
    var o = document.createElement('div'); o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', it.title); o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:12px';
    var b = document.createElement('div'); b.style.cssText = 'background:#fff;border-radius:14px;max-width:min(92vw,520px);max-height:92vh;overflow:auto;padding:10px;text-align:center';
    if (it.img) { var im = document.createElement('img'); im.src = it.img; im.alt = it.alt || it.title; im.style.cssText = 'max-width:100%;max-height:70vh;border-radius:10px;cursor:' + (it.link ? 'pointer' : 'default'); im.onclick = function () { if (it.link) go(it); }; b.appendChild(im); }
    else { var t = document.createElement('p'); t.textContent = it.title; t.style.cssText = 'font:700 16px sans-serif;margin:16px'; b.appendChild(t); }
    function close(snooze) { if (snooze) mark(it.id, new Date().setHours(23, 59, 59, 999)); else mark(it.id, untilOf(it)); o.remove(); document.removeEventListener('keydown', k); emit(snooze ? 'notice_snooze' : 'notice_close', it); }
    function k(e) { if (e.key === 'Escape') close(false); }
    var r = document.createElement('div'); r.style.cssText = 'display:flex;justify-content:space-between;gap:8px;margin-top:8px'; [['오늘 하루 보지 않기', 1], ['닫기', 0]].forEach(function (a) { var c = document.createElement('button'); c.type = 'button'; c.textContent = a[0]; c.style.cssText = 'border:0;background:#eef2f6;border-radius:8px;padding:8px 12px;font:600 13px sans-serif;cursor:pointer'; c.onclick = function () { close(!!a[1]); }; r.appendChild(c); }); b.appendChild(r);
    o.onclick = function (e) { if (e.target === o) close(false); }; document.addEventListener('keydown', k); o.appendChild(b); document.body.appendChild(o); emit('notice_impression', it);
  }
  function banner(it) { var d = document.createElement('div'); d.style.cssText = 'background:#0d1f35;color:#fff;text-align:center;padding:8px 36px 8px 12px;font:600 13px sans-serif;position:relative;cursor:' + (it.link ? 'pointer' : 'default'); d.textContent = it.title; d.onclick = function () { if (it.link) go(it); }; var x = document.createElement('button'); x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', '닫기'); x.style.cssText = 'position:absolute;right:8px;top:4px;border:0;background:none;color:#fff;cursor:pointer;font-size:14px'; x.onclick = function (e) { e.stopPropagation(); mark(it.id, untilOf(it)); d.remove(); emit('notice_close', it); }; d.appendChild(x); document.body.insertBefore(d, document.body.firstChild); emit('notice_impression', it); }
  function run() { fetch(SRC + '?t=' + Math.floor(Date.now() / 6e4)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j || !j.items) return; var n = Date.now(), L = j.items.filter(function (it) { return (it.targets.indexOf('all') >= 0 || it.targets.indexOf(P) >= 0) && (!it.start || Date.parse(it.start) <= n) && (!it.end || Date.parse(it.end) >= n) && due(it); }).sort(function (a, b) { return (b.pri || 0) - (a.pri || 0); });
    var pop = L.filter(function (it) { return it.type === 'popup' || it.type === 'card' || it.type === 'event'; })[0]; if (pop) popup(pop);             /* 한 번에 팝업은 1개 */
    L.filter(function (it) { return it.type === 'banner' || it.type === 'notice'; }).slice(0, 2).forEach(banner);
  }).catch(function () {}); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
