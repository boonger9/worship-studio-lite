// 아이폰 느낌 공통 도우미 ① 그림 글자(이모지) → 아이폰식 선 아이콘 ② 큰 제목 내비게이션 바(스크롤하면 작은 제목으로 접힘).
// ① 화면에 나오는 글 속 기호를 저절로 <i class="i i-…">로 바꿈
// (예배 슬라이드·주보 그림·입력칸 안의 글은 건드리지 않음). 아이콘 모양은 css/studio.css 의 .i-이름
const MAP = {
  "⚠": "warn t-warn", "✔": "check t-ok", "✓": "check t-ok", "✅": "check-c t-ok", "✕": "x", "❌": "x-c t-bad", "⛔": "x-c t-bad",
  "🩺": "health", "📰": "news", "📜": "scroll", "▶": "play", "◀": "play-l", "📺": "tv", "🔈": "speaker", "🔊": "speaker", "🔇": "mute",
  "📄": "doc", "⚙": "gear", "✏": "pencil", "📝": "pencil", "📂": "folder", "📁": "folder", "↔": "swap", "↻": "refresh", "↺": "refresh",
  "🖨": "print", "📱": "phone", "🎼": "music", "🎵": "music", "⏳": "hourglass", "📖": "book", "💡": "bulb", "📋": "copy",
  "⛪": "church", "🖼": "image", "💾": "save", "🔍": "search", "🔎": "search", "📢": "megaphone", "⏸": "pause", "🎨": "palette",
  "🔤": "textsize", "📤": "upload", "⬇": "download", "👀": "eye", "👁": "eye", "🌙": "moon", "👤": "person", "🏠": "home", "↩": "undo",
  "📊": "grid", "📍": "pin", "🖥": "slides", "🎛": "slides", "🎞": "slides", "⏮": "skip-b", "⏭": "skip-f", "📲": "expand", "⛶": "expand",
  "⤢": "shrink", "▦": "grid", "🕹": "remote", "🔗": "link", "📷": "image", "🗑": "trash", "➕": "plus", "＋": "plus", "📅": "doc", "🎤": "people",
  "👥": "people", "🙏": "people", "📚": "book", "🎹": "music", "🎶": "music", "📌": "pin", "🔄": "refresh", "🔁": "refresh", "⭐": "dot",
};
const DROP = new Set(["👋", "🎉", "😊", "🙂", "️"]);
const KEYS = Object.keys(MAP).concat([...DROP]).sort((a, b) => b.length - a.length);
const RE = new RegExp("(" + KEYS.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")️?\\s?", "g");
const SKIP = "script,style,textarea,input,select,option,title,code,.stage,.sl,.th,.sw,.pv-page,.hx-pages,.crop,.lv-screen,#screen,[contenteditable],.no-icons";

function fixText(node) {
  const t = node.nodeValue;
  if (!t || !RE.test(t)) return;
  RE.lastIndex = 0;
  const p = node.parentElement;
  if (!p || p.closest(SKIP)) return;
  const frag = document.createDocumentFragment();
  let last = 0, m;
  while ((m = RE.exec(t))) {
    if (m.index > last) frag.appendChild(document.createTextNode(t.slice(last, m.index)));
    const k = m[1];
    if (!DROP.has(k)) {
      const i = document.createElement("i"); i.className = "i i-" + MAP[k]; i.setAttribute("aria-hidden", "true");
      frag.appendChild(i);
      if (/\s$/.test(m[0])) frag.appendChild(document.createTextNode(" "));
    }
    last = m.index + m[0].length;
  }
  if (last < t.length) frag.appendChild(document.createTextNode(t.slice(last)));
  p.replaceChild(frag, node);
}
function walk(root) {
  if (root.nodeType === 3) return fixText(root);
  if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const list = []; while (w.nextNode()) list.push(w.currentNode);
  list.forEach(fixText);
}
/** <option>·창 제목은 아이콘을 못 넣으므로 기호만 뺌 */
function plain(s) { RE.lastIndex = 0; return s.replace(RE, "").replace(/^\s+/, ""); }
function fixOptions(root) { (root.querySelectorAll ? root.querySelectorAll("option") : []).forEach((o) => { const v = plain(o.textContent); if (v !== o.textContent) o.textContent = v; }); }
function fixTitle() { const v = plain(document.title); if (v !== document.title) document.title = v; }

/* ② 내비게이션 바: 화면 맨 위 첫 줄의 [← 홈]과 제목(h1)을 찾아
   위에 반투명 막대(꺾쇠 + 이전 화면 이름 · 가운데 작은 제목)를 만듦. 큰 제목이 스크롤로 가려지면 작은 제목이 나타남 */
function navBar() {
  if (document.querySelector(".nb")) return;
  const page = document.querySelector("main.page"); if (!page) return;
  const head = page.querySelector(":scope > .row, :scope > .hd"); if (!head) return;
  const h1 = head.querySelector("h1"); if (!h1) return;
  const back = head.querySelector('a.btn[href="index.html"]');
  const nb = document.createElement("nav"); nb.className = "nb"; nb.setAttribute("aria-label", "화면 위 막대");
  nb.innerHTML = `<span class="nb-l"></span><b class="nb-title"></b><span class="nb-r"></span>`;
  if (back) {
    const a = document.createElement("a"); a.className = "nb-back"; a.href = back.getAttribute("href");
    a.innerHTML = `<i class="i i-chev-l" aria-hidden="true"></i>홈`; a.setAttribute("aria-label", "홈으로");
    nb.querySelector(".nb-l").appendChild(a); back.remove();
  }
  const gear = document.getElementById("gear"); if (gear && head.contains(gear)) nb.querySelector(".nb-r").appendChild(gear);
  head.classList.add("nb-large");
  const title = () => { const t = h1.textContent.replace(/\s+/g, " ").trim(); nb.querySelector(".nb-title").textContent = t; h1.querySelectorAll(".i").forEach((x) => x.remove()); };
  title(); new MutationObserver(title).observe(h1, { childList: true, characterData: true, subtree: true });
  document.body.prepend(nb); document.body.classList.add("has-nb");
  // 큰 제목이 막대 뒤로 들어가면 작은 제목 + 유리 재질
  const io = new IntersectionObserver(([e]) => nb.classList.toggle("small", !e.isIntersecting), { rootMargin: "-56px 0px 0px 0px", threshold: 0 });
  io.observe(h1);
}

function start() {
  walk(document.body); fixOptions(document.body); fixTitle(); try { navBar(); } catch (e) {}
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") { fixText(m.target); continue; }
      m.addedNodes.forEach((n) => { walk(n); if (n.nodeType === 1) { if (n.tagName === "OPTION") fixOptions(n.parentElement || n); else fixOptions(n); } });
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  const tt = document.querySelector("title"); if (tt) new MutationObserver(fixTitle).observe(tt, { childList: true, characterData: true, subtree: true });
}
if (document.body) start(); else addEventListener("DOMContentLoaded", start);
