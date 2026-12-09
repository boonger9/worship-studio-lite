// Firebase 연결 · 로그인 · 관리자 확인 공통 모듈
// 이 저장소는 Firebase 중 Authentication(구글 로그인)과 Realtime Database 두 가지만 씁니다.
import { firebaseConfig } from "../firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getDatabase, ref, onValue, get, set, update, remove, onDisconnect,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import { checkFresh } from "./fresh.js";

/** firebase-config.js를 채웠는가? */
export const configured = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.databaseURL);

export const app = configured ? initializeApp(firebaseConfig) : null;
export const auth = configured ? getAuth(app) : null;
export const rtdb = configured ? getDatabase(app) : null;

export { ref, onValue, get, set, update, remove, onDisconnect, onAuthStateChanged };

/** 이메일 → 데이터베이스 열쇠 (점은 쓸 수 없어 쉼표로). 보안 규칙의 replace('.', ',')와 같아야 함 */
export const emailKey = (email) => String(email || "").toLowerCase().replace(/\./g, ",");

function friendlyAuthError(e) {
  const code = e && e.code ? e.code : "";
  if (code.includes("popup-blocked")) return "팝업이 차단되었습니다. 주소창 오른쪽의 팝업 차단 표시를 눌러 허용해 주세요.";
  if (code.includes("popup-closed")) return "로그인 창이 닫혔습니다. 다시 눌러 주세요.";
  if (code.includes("unauthorized-domain")) return "이 주소가 Firebase에 등록되지 않았습니다. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 이 사이트 주소를 추가해 주세요.";
  if (code.includes("operation-not-allowed")) return "Firebase에서 Google 로그인이 꺼져 있습니다. Authentication → 로그인 방법 → Google을 켜 주세요.";
  if (code.includes("network")) return "인터넷 연결을 확인해 주세요.";
  return "로그인에 실패했습니다: " + (e && e.message ? e.message : code);
}

export async function login() {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { throw new Error(friendlyAuthError(e)); }
}
export const logout = () => signOut(auth);

/** 이 계정이 관리자인가? (admins/<이메일 열쇠> == true) */
export async function checkAdmin(user) {
  if (!user || !user.emailVerified) return false;
  try { return (await get(ref(rtdb, "admins/" + emailKey(user.email)))).val() === true; }
  catch (e) { return false; }
}

/** 아직 관리자가 한 명도 없는가? (setup/claimed가 없으면 처음) */
export async function isUnclaimed() {
  try { return !(await get(ref(rtdb, "setup/claimed"))).exists(); }
  catch (e) { return false; }
}

/** 처음 로그인한 사람이 관리자가 됨. 보안 규칙이 '아직 아무도 없을 때'만 허락함 */
export async function claimAdmin(user) {
  try {
    await update(ref(rtdb), { ["admins/" + emailKey(user.email)]: true, "setup/claimed": true });
  } catch (e) {
    if (/permission/i.test(String(e && (e.code || e.message)))) throw new Error("이미 관리자가 정해졌거나, 보안 규칙(database.rules.json)을 아직 게시하지 않았습니다.");
    throw e;
  }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** 설치가 덜 됐을 때 보여 줄 안내 */
export function notConfiguredHTML() {
  return `<div class="gate-card"><h1>설치가 아직 끝나지 않았습니다</h1>
    <p>GitHub 저장소의 <b>firebase-config.js</b> 파일에 교회 Firebase 설정값을 붙여 넣어 주세요.<br>
    자세한 순서는 저장소의 <b>docs/설치안내.md</b> → <b>2단계 (2-5, 2-6)</b>에 있습니다.<br>2~3분 전에 저장했다면 조금 기다린 뒤 새로 고쳐 주세요.</p></div>`;
}

/**
 * 관리자만 쓰는 화면(발표자·리모컨·준비)에서 사용.
 * gateEl: 로그인 안내를 보여 줄 요소, onReady(user): 관리자로 확인되면 한 번 호출
 */
export function requireAdmin(gateEl, onReady) {
  if (!configured) { gateEl.hidden = false; gateEl.innerHTML = notConfiguredHTML(); return; }
  let started = false;
  onAuthStateChanged(auth, async (user) => {
    if (user && await checkAdmin(user)) {
      gateEl.hidden = true;
      if (!started) { started = true; onReady(user); checkFresh(); }
      return;
    }
    gateEl.hidden = false;
    gateEl.innerHTML = `<div class="gate-card">
        <h1>예배 스튜디오</h1>
        ${user ? `<p class="warn">${esc(user.email)} 계정은 아직 관리자가 아닙니다.<br>
          처음 설치했다면 <a href="index.html">홈 화면</a>에서 관리자로 정하고,<br>아니면 관리자에게 이 이메일을 추가해 달라고 하세요.</p>`
          : `<p>방송 담당자의 구글 계정으로 로그인해 주세요.</p>`}
        <button class="btn primary big" id="gate-login">Google로 로그인</button>
        ${user ? `<button class="btn" id="gate-logout">다른 계정으로 바꾸기</button>` : ""}
        <p class="err" id="gate-err" role="alert"></p>
      </div>`;
    gateEl.querySelector("#gate-login").onclick = async () => {
      const err = gateEl.querySelector("#gate-err");
      err.textContent = "";
      try { if (user) await logout(); await login(); } catch (e) { err.textContent = e.message; }
    };
    const out = gateEl.querySelector("#gate-logout");
    if (out) out.onclick = () => logout();
  });
}
