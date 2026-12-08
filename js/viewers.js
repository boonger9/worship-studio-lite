// 성도 폰 화면 (live.html) — 접속한 폰 세기, QR
// - live/viewers/<폰 번호> = { at } : 폰이 화면을 닫거나 인터넷이 끊기면 저절로 지워짐
import { rtdb, ref, onValue, set, onDisconnect } from "./firebase.js";
import qrcode from "./vendor/qrcode.mjs";
import { esc } from "./render.js";

/** Firebase 무료 요금제(Spark)는 동시에 100대까지 — 송출·리모컨 몫을 남기고 80명부터 경고 */
export const VIEWER_WARN = 80;

/** 성도 폰 화면 주소 (지금 사이트 기준) */
export const liveUrl = () => new URL("live.html", location.href).href.replace(/[?#].*$/, "");

/** 이 폰을 '보는 중'으로 알림 */
export function announceViewer() {
  let id = "";
  try { id = sessionStorage.getItem("wsl:viewer") || ""; } catch (e) {}
  if (!id) {
    id = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    try { sessionStorage.setItem("wsl:viewer", id); } catch (e) {}
  }
  const r = ref(rtdb, "live/viewers/" + id);
  onValue(ref(rtdb, ".info/connected"), (snap) => {
    if (snap.val() !== true) return;
    onDisconnect(r).remove().then(() => set(r, { at: Date.now() })).catch(() => {});
  });
}

/** 지금 보는 폰 수 → fn(숫자) (읽지 못하면 null) */
export function watchViewers(fn) {
  return onValue(ref(rtdb, "live/viewers"), (snap) => fn(Object.keys(snap.val() || {}).length), () => fn(null));
}

export function qrSvg(text, cell = 8) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: cell * 4, scalable: true });
}
export function qrDataUrl(text, cell = 12) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createDataURL(cell, cell * 4);
}

/** 발표자·리모컨 위쪽에 [📱 성도 폰 0명] 단추를 붙이고, 누르면 QR 창을 엶 */
export function mountViewerButton(host, { short = false } = {}) {
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "btn viewers-btn";
  btn.title = "성도들이 폰으로 예배 화면 보기 — QR 띄우기 · 지금 보는 사람 수";
  host.appendChild(btn);

  let count = 0;
  const paint = () => {
    btn.textContent = short ? `📱${count ?? "?"}` : `📱 성도 폰 ${count ?? "?"}명`;
    btn.classList.toggle("warn", (count || 0) >= VIEWER_WARN);
    const box = dlg.querySelector("#vw-count");
    box.innerHTML = count === null ? "접속 수를 읽지 못했습니다 (보안 규칙 게시를 확인해 주세요)"
      : `지금 <b>${count}명</b>이 보고 있습니다` +
        (count >= VIEWER_WARN ? `<div class="vw-warn">⚠ 무료 요금제는 동시에 100대까지입니다. 더 늘어나면 폰 리모컨이 연결되지 않을 수 있으니, 리모컨 대신 발표자 PC로 넘기세요.</div>` : "");
  };

  const url = liveUrl();
  const dlg = document.createElement("dialog");
  dlg.className = "vw-dlg";
  dlg.innerHTML = `<form method="dialog" class="vw-close"><button class="btn" aria-label="닫기">✕ 닫기</button></form>
    <h2>📱 성도 폰으로 예배 화면 보기</h2>
    <div class="vw-grid">
      <div class="vw-qr">${qrSvg(url)}</div>
      <div class="vw-side">
        <p><b>①</b> 성도들이 폰 카메라로 이 QR을 찍으면 예배 화면이 열립니다. (로그인 없음)</p>
        <p><b>②</b> 폰을 <b>가로로 눕히면</b> 글자가 크게 보입니다. 방송실에서 넘기면 폰도 같이 넘어갑니다.</p>
        <div class="vw-url"><input readonly value="${esc(url)}" aria-label="성도 폰 화면 주소"><button type="button" class="btn" data-copy>주소 복사</button></div>
        <div class="vw-row"><a class="btn" download="성도폰화면-QR.png" href="${qrDataUrl(url)}">⬇ QR 그림 저장</a><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">👀 미리 보기</a></div>
        <div class="vw-count" id="vw-count"></div>
      </div>
    </div>`;
  document.body.appendChild(dlg);
  watchViewers((c) => { count = c; paint(); });
  paint();

  btn.onclick = () => dlg.showModal();
  dlg.querySelector("[data-copy]").onclick = async (e) => {
    try { await navigator.clipboard.writeText(url); e.target.textContent = "✔ 복사됨"; }
    catch (er) { dlg.querySelector(".vw-url input").select(); e.target.textContent = "Ctrl+C로 복사"; }
    setTimeout(() => { e.target.textContent = "주소 복사"; }, 2500);
  };
}
