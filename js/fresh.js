// 새 버전을 올린 직후 폰이 "새 화면 + 10분 전 옛 JS"를 섞어 쓰는 문제 막기
// (GitHub Pages는 파일을 10분 동안 브라우저에 저장함. 서비스 워커는 쓰지 않음)
// 서버의 js/version.js와 지금 쓰는 버전이 다르면 위에 띠를 띄우고, 누르면 파일을 새로 받아 다시 엶.
// 송출·성도 폰 화면은 예배 중에 저절로 바뀌면 안 되므로 관리자 화면에서만 부름.
import { APP_VERSION } from "./version.js";

let done = false;
export async function checkFresh() {
  if (done) return; done = true;
  try {
    const url = new URL("./version.js", import.meta.url).href;
    const t = await (await fetch(url + "?t=" + Date.now(), { cache: "no-store" })).text();
    const m = t.match(/APP_VERSION\s*=\s*"([^"]+)"/);
    if (!m || m[1] === APP_VERSION) return;
    const bar = document.createElement("div");
    bar.style.cssText = "position:fixed;left:0;right:0;top:0;z-index:300;background:#1e6fd9;color:#fff;padding:10px 14px;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;font-size:15px";
    bar.innerHTML = `새 버전이 나왔습니다. <button type="button" class="btn" style="background:#fff;color:#1e4f9a">↻ 새로 고침</button>`;
    bar.querySelector("button").onclick = async (e) => {
      e.target.disabled = true; e.target.textContent = "⏳ 받는 중…";
      const urls = performance.getEntriesByType("resource").map((r) => r.name)
        .filter((u) => u.startsWith(location.origin) && /\.(m?js|css)(\?|$)/.test(u));
      await Promise.all([...urls, location.href].map((u) => fetch(u, { cache: "reload" }).catch(() => {})));
      location.reload();
    };
    document.body.appendChild(bar);
  } catch (e) { /* 인터넷이 없으면 그냥 넘어감 */ }
}
