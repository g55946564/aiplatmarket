/* AI통합홍보센터 — 앱 설치(홈 화면 아이콘) 인식용 최소 서비스 워커
   캐시를 하지 않고 모든 요청을 그대로 네트워크로 전달하므로 화면 내용이 낡아지지 않습니다. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) { e.respondWith(fetch(e.request)); });
