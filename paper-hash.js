// 지면보기 편집자 비밀번호 해시 만들기 (내 컴퓨터에서 실행 — 비밀번호는 어디에도 저장되지 않습니다)
//   사용법:  PS D:\aiplatmarket> node paper-hash.js 'news-paper-edit-2026-k12'
//   출력된 scrypt$... 값을 Render 환경변수 PAPER_EDITOR_PW_HASH 에 그대로 붙여 넣으세요.
const c = require('crypto');
const pw = process.argv[2];
if (!pw || pw.length < 10) { console.log('사용법: node paper-hash.js "새비밀번호"   (비밀번호는 10자 이상을 권장합니다)'); process.exit(1); }
const salt = c.randomBytes(16), N = 16384, r = 8, p = 1;
console.log('scrypt$' + N + '$' + r + '$' + p + '$' + salt.toString('base64') + '$' + c.scryptSync(pw, salt, 64, { N, r, p }).toString('base64'));
