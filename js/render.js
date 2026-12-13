// 슬라이드 그리기: 1920×1080 무대를 그려서 담는 칸 크기에 맞게 확대/축소
import { getChurch } from "./church.js";
import { getMedia } from "./media.js";

const W = 1920, H = 1080;

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nl = (s) => esc(s).replace(/\n/g, "<br>");

/** 로고 그림이 있으면 그림, 없으면 교회 이름 글자 */
function logoHTML(cls = "") {
  const c = getChurch();
  return c.logo
    ? `<img class="${cls}" src="${esc(c.logo)}" alt="${esc(c.name)}" referrerpolicy="no-referrer">`
    : `<div class="logo-text ${cls}">${esc(c.name)}</div>`;
}

function slideHTML(s) {
  if (!s) return `<div class="sl sl-black"></div>`;
  switch (s.type) {
    case "black":
      return `<div class="sl sl-black"></div>`;
    case "logo":
      return `<div class="sl sl-logo">${logoHTML("logo-big")}</div>`;
    case "cover":
      return `<div class="sl sl-cover">
        ${logoHTML("cover-logo")}
        <div class="rule"><i></i></div>
        <div class="cover-title fit" data-max="120" data-min="60">${esc(s.title)}</div>
        <div class="cover-sub">${esc(s.subtitle || "")}</div></div>`;
    case "title":
      return `<div class="sl sl-title">
        ${s.section && s.section !== s.title ? `<div class="t-section">${esc(s.section)}</div>` : ""}
        <div class="t-main fit" data-max="140" data-min="64">${esc(s.title)}</div>
        ${s.subtitle ? `<div class="t-sub">${esc(s.subtitle)}</div>` : ""}</div>`;
    case "text":
      return `<div class="sl sl-text">
        <div class="x-head"><span>${esc(s.title || s.section || "")}</span><span class="x-page">${esc(s.page || "")}</span></div>
        <div class="x-body fit" data-max="76" data-min="40">${nl(s.body)}</div></div>`;
    case "lyric":
      return `<div class="sl sl-lyric">
        <div class="ly-head"><span>${esc(s.title || "")}</span><span>${esc(s.page || "")}</span></div>
        <div class="ly-body fit" data-max="96" data-min="48">${String(s.body || "").split("\n").map((l) => `<div>${esc(l)}</div>`).join("")}</div></div>`;
    case "image":
      // rtdb: 로 시작하면 데이터베이스에 올려 둔 악보 그림 (그린 뒤 따로 채움)
      return String(s.image).startsWith("rtdb:")
        ? `<div class="sl sl-image${s.score ? " sl-score" : ""}"><img data-rtdb="${esc(s.image.slice(5))}" alt="${esc(s.title || "")}"></div>`
        : `<div class="sl sl-image"><img src="${esc(s.image)}" alt="" referrerpolicy="no-referrer"></div>`;
    case "video":
      // 유튜브: 발표자·리모컨·성도 폰에서는 미리보기 그림만. 송출 화면은 이 위에 실제 영상을 띄움 (display.html)
      return `<div class="sl sl-video"><img src="https://i.ytimg.com/vi/${esc(s.vid)}/hqdefault.jpg" alt="" referrerpolicy="no-referrer">
        <div class="v-badge">▶</div><div class="v-title">${esc(s.title || "유튜브 영상")}</div></div>`;
    default:
      return `<div class="sl sl-title"><div class="t-main">${esc(s.title || "")}</div></div>`;
  }
}

/** 글자가 칸을 넘치면 최소 크기까지 줄임. 최소 크기에서도 넘치면 data-overflow 표시 */
function fitAll(stage) {
  stage.querySelectorAll(".fit").forEach((el) => {
    const max = +el.dataset.max || 80, min = +el.dataset.min || 36;
    let size = max;
    el.style.fontSize = size + "px";
    const box = el.parentElement;
    const tooBig = () => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2 || box.scrollHeight > box.clientHeight + 2;
    while (size > min && tooBig()) { size -= 2; el.style.fontSize = size + "px"; }
    el.toggleAttribute("data-overflow", tooBig());
  });
}

/**
 * container 안에 슬라이드를 그림. 반환값: draw(slide) 함수
 */
export function mountStage(container, opts = {}) {
  container.classList.add("stage-wrap");
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.style.width = W + "px";
  stage.style.height = H + "px";
  container.innerHTML = "";
  container.appendChild(stage);

  // opts.fill (성도 폰): 무대를 칸 모양 그대로 꽉 채움(좌우·위아래 검은 띠 없음). opts.width() = 무대 가로 폭(작을수록 글자가 큼)
  let lastWH = "";
  const scale = () => {
    const r = container.getBoundingClientRect();
    if (opts.fill && r.width > 0 && r.height > 0) {
      const w = Math.max(600, Math.round((opts.width && opts.width()) || W)), h = Math.round(w * r.height / r.width);
      stage.style.width = w + "px"; stage.style.height = h + "px";
      stage.style.transform = `translate(-50%, -50%) scale(${r.width / w})`;
      if (lastWH !== w + "x" + h) { lastWH = w + "x" + h; fitAll(stage); }
      return;
    }
    const k = Math.min(r.width / W, r.height / H) || 0.1;
    stage.style.transform = `translate(-50%, -50%) scale(${k})`;
  };
  new ResizeObserver(scale).observe(container);
  scale();

  let last = null;
  const draw = function (slide) {
    last = slide;
    stage.innerHTML = slideHTML(slide);
    stage.querySelectorAll("img[data-rtdb]").forEach((img) => getMedia(img.dataset.rtdb).then((u) => { if (u && img.isConnected) img.src = u; }));
    fitAll(stage);
    // 웹폰트가 늦게 오면 크기가 바뀌므로 폰트 준비 후 한 번 더 맞춤
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(() => fitAll(stage));
  };
  draw.redraw = () => draw(last);   // 교회 이름·로고가 바뀌었을 때
  draw.rescale = () => { lastWH = ""; scale(); };   // 성도 폰: 글자 크기를 바꿨을 때
  return draw;
}

/** 다음에 올 이미지들을 미리 받아 둠 (송출 중 끊김 방지) */
const preloaded = new Set();
export function preloadSlides(slides) {
  slides.forEach((s) => {
    const url = s && s.image;
    if (!url || preloaded.has(url)) return;
    preloaded.add(url);
    if (url.startsWith("rtdb:")) { getMedia(url.slice(5)); return; }
    const im = new Image(); im.referrerPolicy = "no-referrer"; im.src = url;
  });
}

export function slideLabel(s) {
  if (!s) return "";
  if (s.type === "lyric") return `찬양 ${s.title || ""} · “${String(s.body || "").split("\n")[0].slice(0, 24)}”${s.page ? " (" + s.page + ")" : ""}`;
  if (s.type === "video") return `▶ 영상 ${s.title || ""}`;
  if (s.type === "image" && s.ppt) return `PPT ${s.title || ""}${s.page ? " (" + s.page + ")" : ""}`;
  if (s.type === "image") return `${s.score ? "" : "그림 "}${s.title || ""}${s.page ? " (" + s.page + ")" : ""}`;
  if (s.type === "logo") return "교회 로고";
  if (s.type === "black") return "검은 화면";
  return `${s.title || s.section || ""}${s.page ? " (" + s.page + ")" : ""}`;
}
