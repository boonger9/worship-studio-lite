// 교회 설정 (Realtime Database: church) — 이름, 로고 주소, 바탕색
// 교회마다 다른 값은 코드에 넣지 않고 여기(데이터베이스)에 저장합니다.
import { configured, rtdb, ref, onValue, set } from "./firebase.js";

const CACHE = "wsl:church";
export const DEFAULT_CHURCH = { name: "우리 교회", logo: "", color: "#101b33" };

let church = { ...DEFAULT_CHURCH };
try { church = { ...church, ...JSON.parse(localStorage.getItem(CACHE) || "{}") }; } catch (e) {}
const listeners = new Set();

/* ---------- 모드: 베이직 · 프로 (화면에 보이는 이름. 2026-12-14 '간단판·전체판'에서 바꿈) ----------
 church/edition = "simple"(베이직) | "full"(프로). 비어 있으면 프로(이미 쓰던 교회는 그대로).
 베이직이면 <html class="simple"> → studio.css가 .full-only(유튜브·콘티·찬양팀·성도 폰 등)를 숨기고 .simple-only를 보임.
 기능을 지우지 않고 숨기기만 하므로, 설정에서 프로로 바꾸면 그대로 다 돌아옴 */
export const isSimple = (c = church) => c.edition === "simple";
function applyEdition() { try { document.documentElement.classList.toggle("simple", isSimple()); } catch (e) { /* 화면 없음 */ } }
applyEdition();

export const getChurch = () => church;
let saved;   // 데이터베이스에 실제로 저장된 값 (아직 못 읽었으면 undefined, 없으면 null)
/** 데이터베이스에 저장된 교회 설정 그대로 (처음 설치인지 알아볼 때). 아직 못 읽었으면 undefined */
export const savedChurch = () => saved;

/** 교회 설정이 바뀔 때마다 fn(church). 인터넷이 끊겨도 마지막 값을 먼저 줌 */
export function watchChurch(fn) {
  listeners.add(fn); fn(church);
  return () => listeners.delete(fn);
}

if (configured) {
  onValue(ref(rtdb, "church"), (snap) => {
    saved = snap.val() || null;
    church = { ...DEFAULT_CHURCH, ...(saved || {}) };
    try { localStorage.setItem(CACHE, JSON.stringify(church)); } catch (e) {}
    applyEdition();
    applyBg(church.color || DEFAULT_CHURCH.color);
    listeners.forEach((fn) => fn(church));
  }, () => {});
}

/* ---------- 슬라이드 바탕 (발표자 화면에서 고름) ----------
 단색은 밋밋해서, 색마다 은은한 빛·그라데이션·보케·빛줄기·결(질감)을 겹친 바탕을 CSS로 그립니다. (그림 파일 없음 → 저작권 걱정 없음)
 데이터베이스에는 church/color(#rrggbb) 하나만 저장하고, 그 색이 아래 견본의 색이면 그 견본의 바탕을, 아니면 그 색으로 기본 바탕을 만듭니다.
 글자가 흰색이므로 모두 어두운 바탕 + 가장자리 어둡게(비네트)로 글씨가 잘 보이게 합니다. */
const hex = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => `rgba(${hex(h).join(",")},${a})`;
const NOISE = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .07 0'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>") 0 0 / 300px 300px`;
const VIGNETTE = `radial-gradient(ellipse 85% 75% at 50% 45%, transparent 55%, rgba(0,0,0,.55) 100%)`;
const STYLES = {
  // 위에서 번지는 은은한 빛 두 갈래 (오로라)
  aurora: (a, b) => [VIGNETTE, `radial-gradient(70% 60% at 18% 0%, ${rgba(a, .55)}, transparent 70%)`, `radial-gradient(60% 60% at 92% 100%, ${rgba(b, .45)}, transparent 70%)`, `linear-gradient(160deg, rgba(255,255,255,.04), transparent 40%)`],
  // 부드러운 빛망울 (보케)
  bokeh: (a, b) => [VIGNETTE,
    ...[[12, 22, 70], [28, 70, 46], [45, 15, 34], [63, 78, 60], [78, 30, 52], [88, 66, 38], [55, 48, 24], [8, 82, 40], [94, 12, 30], [36, 88, 28]]
      .map(([x, y, r], k) => `radial-gradient(circle at ${x}% ${y}%, ${rgba(k % 2 ? b : a, k % 3 ? .22 : .32)} 0 ${r}px, ${rgba(k % 2 ? b : a, 0)} ${r * 2.2}px)`),
    `radial-gradient(80% 70% at 50% 0%, ${rgba(a, .28)}, transparent 70%)`],
  // 위에서 내려오는 빛줄기
  rays: (a, b) => [VIGNETTE, `repeating-conic-gradient(from 160deg at 50% -20%, ${rgba(b, .045)} 0deg 3deg, transparent 3deg 9deg)`, `radial-gradient(60% 70% at 50% -5%, ${rgba(b, .55)}, transparent 70%)`, `radial-gradient(90% 60% at 50% 110%, ${rgba(a, .35)}, transparent 70%)`],
  // 비단결 같은 사선 띠
  silk: (a, b) => [VIGNETTE, `linear-gradient(115deg, transparent 20%, ${rgba(b, .18)} 35%, transparent 48%, ${rgba(a, .22)} 62%, transparent 78%)`, `linear-gradient(115deg, transparent 50%, rgba(255,255,255,.05) 58%, transparent 66%)`, `radial-gradient(80% 80% at 80% 10%, ${rgba(a, .35)}, transparent 70%)`],
  // 여러 색이 번지는 메시 그라데이션
  mesh: (a, b, c) => [VIGNETTE, `radial-gradient(55% 55% at 10% 15%, ${rgba(a, .55)}, transparent 70%)`, `radial-gradient(50% 55% at 90% 25%, ${rgba(b, .45)}, transparent 70%)`, `radial-gradient(60% 60% at 60% 100%, ${rgba(c || a, .4)}, transparent 70%)`],
  // 무대 조명 (가운데 위에서 한 줄기)
  stage: (a, b) => [`radial-gradient(ellipse 90% 80% at 50% 50%, transparent 45%, rgba(0,0,0,.7) 100%)`, `radial-gradient(38% 75% at 50% -10%, ${rgba(b, .45)}, transparent 75%)`, `linear-gradient(to top, ${rgba(a, .35)}, transparent 35%)`],
  // 밤하늘 별빛
  stars: (a, b) => [VIGNETTE,
    ...Array.from({ length: 26 }, (_, k) => { const x = (k * 37 + 11) % 100, y = (k * 61 + 7) % 100, r = 1.5 + (k % 4); return `radial-gradient(circle at ${x}% ${y}%, rgba(255,255,255,${.35 + (k % 3) * .2}) 0 ${r}px, transparent ${r + 2}px)`; }),
    `radial-gradient(70% 60% at 80% 0%, ${rgba(b, .4)}, transparent 70%)`, `radial-gradient(60% 50% at 10% 100%, ${rgba(a, .35)}, transparent 70%)`],
};
/** [이름, 저장할 색(바탕 밑색), 모양, 빛 색1, 빛 색2, 빛 색3]. 절기 먼저 */
export const SLIDE_THEMES = [
  ["대림절", "#1c0f33", "aurora", "#7b4bb7", "#3d6bd6"],
  ["성탄절", "#1a1206", "bokeh", "#f2c45a", "#ffe3a3"],
  ["주현절", "#0d2216", "rays", "#2f7a4a", "#f5d77a"],
  ["사순절", "#200d27", "silk", "#8a4a9e", "#c08ad1"],
  ["고난주간", "#160407", "stage", "#7a1424", "#b3384a"],
  ["부활절", "#221c0c", "rays", "#8a6d24", "#fff2c6"],
  ["성령강림절", "#220606", "mesh", "#e2462f", "#f59e0b", "#8b1a1a"],
  ["창조절", "#0a2117", "aurora", "#2fa36b", "#1d6f8a"],
  ["기본 남색", "#101b33", "aurora", "#3557a8", "#6a4fb3"],
  ["별빛 밤하늘", "#070d1f", "stars", "#24346e", "#4b5fb8"],
  ["새벽", "#121a33", "mesh", "#3b5bb5", "#c0567f", "#e0a36b"],
  ["깊은 바다", "#06202b", "silk", "#127a8a", "#4cc3d9"],
  ["숲의 빛", "#0b1d12", "rays", "#1f6b3a", "#b7e08a"],
  ["포도주", "#1f0912", "silk", "#7d1f3d", "#c0587a"],
  ["로열 블루", "#081633", "stage", "#1f4fb3", "#7aa7ff"],
  ["차콜", "#16181d", "silk", "#3a404c", "#8a93a6"],
  ["블랙", "#050505", "stage", "#222222", "#555555"],
  ["모카", "#1d140e", "mesh", "#6b4a2f", "#a8753f", "#3d2a1c"],
  ["라벤더", "#1b1630", "aurora", "#7f6ad1", "#c39be0"],
  ["에메랄드", "#06231d", "mesh", "#118c6c", "#38c79a", "#0b5a6b"],
  ["노을", "#1e0d18", "mesh", "#d9663a", "#8a2f7a", "#f2b25c"],
  ["금빛 보케", "#120f0a", "bokeh", "#c9a24b", "#7a5a22"],
  ["푸른 보케", "#071226", "bokeh", "#2f6fd6", "#62b0ff"],
  ["진홍 빛줄기", "#1c0508", "rays", "#6b0f1a", "#e05a6a"],
];
export const SLIDE_COLORS = SLIDE_THEMES.map((t) => [t[0], t[1]]);
/** 바탕색 → 겹친 바탕(CSS background 여러 겹) */
export function slideLayers(color) {
  const t = SLIDE_THEMES.find((x) => x[1].toLowerCase() === String(color || "").toLowerCase());
  const [style, a, b, c] = t ? [t[2], t[3], t[4], t[5]] : ["aurora", lighten(color, .45), lighten(color, .25)];
  return [...STYLES[style](a, b, c), NOISE].join(", ");
}
function lighten(h, k) { const [r, g, b] = hex(/^#[0-9a-f]{6}$/i.test(h || "") ? h : "#14213d"); const f = (v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0"); return "#" + f(r) + f(g) + f(b); }
function applyBg(color) {
  document.documentElement.style.setProperty("--slide-bg", color);
  document.documentElement.style.setProperty("--slide-layers", slideLayers(color));
}

export async function saveChurch(c) {
  const clean = {
    name: String(c.name || "").trim().slice(0, 40) || DEFAULT_CHURCH.name,
    logo: String(c.logo || "").trim().slice(0, 300000),
    color: /^#[0-9a-fA-F]{6}$/.test(c.color || "") ? c.color : DEFAULT_CHURCH.color,
  };
  // 성경 번역 (예배 준비에서 고름. 예: kornkrv = 개역개정). 고른 적이 있을 때만 (옛 보안 규칙과 부딪히지 않게)
  const bible = String(c.bible || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);
  if (bible) clean.bible = bible;
  // 모드(베이직·프로): 고른 적이 있을 때만 (옛 보안 규칙과 부딪히지 않게)
  if (c.edition === "simple" || c.edition === "full") clean.edition = c.edition;
  await set(ref(rtdb, "church"), clean);
}

/** 로고 그림 파일 → 작게 줄인 그림 글자(data:) (데이터베이스에 바로 저장. 가로·세로 최대 600) */
/** 그림 파일 → 저장할 로고(data URL). 가로세로 600px 이하, 30만 자 이하 */
export async function logoFromFile(file) {
  return (await logoVariants(file)).list.find((x) => x.key === "orig").url;
}
function canvasUrl(c, transparent) {
  let out = c.toDataURL("image/webp", 0.9);
  if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/png");
  if (out.length > 280000 && !transparent) out = c.toDataURL("image/jpeg", 0.85);
  if (out.length > 280000 && transparent) out = c.toDataURL("image/webp", 0.75);
  return out.length > 280000 ? "" : out;
}
/**
 * 로고를 슬라이드 바탕과 어울리게: 테두리에 깔린 흰(또는 한 가지 색) 바탕을 가장자리부터 지워 투명하게 만들고,
 * 어두운 배경에서도 보이도록 밝게 바꾼 것들을 함께 만듦. 어느 교회 로고든 자동 (사람 손 필요 없음)
 * → { list: [{ key, name, tip, url }], best, note }
 */
export async function logoVariants(file) {
  if (!/^image\//.test(file.type)) throw new Error("그림 파일(jpg·png)을 골라 주세요.");
  const src = URL.createObjectURL(file);
  let im;
  try { im = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("그림을 읽지 못했습니다.")); i.src = src; }); }
  finally { URL.revokeObjectURL(src); }
  const k = Math.min(1, 600 / Math.max(im.naturalWidth, im.naturalHeight));
  const W = Math.max(1, Math.round(im.naturalWidth * k)), H = Math.max(1, Math.round(im.naturalHeight * k));
  const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const c0 = mk(W, H), g0 = c0.getContext("2d"); g0.drawImage(im, 0, 0, W, H);
  const orig = canvasUrl(c0, true);
  if (!orig) throw new Error("그림이 너무 큽니다. 더 작은 그림을 골라 주세요.");
  const list = [{ key: "orig", name: "원본 그대로", tip: "고른 그림을 그대로 씁니다", url: orig }];
  const d = g0.getImageData(0, 0, W, H), px = d.data;
  // 1) 바탕색 찾기: 테두리 점들의 가운데 값
  const border = [];
  for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) border.push(y * W, y * W + W - 1);
  const alphaEdge = border.filter((i) => px[i * 4 + 3] < 40).length / border.length;
  const med = (ch) => { const v = border.map((i) => px[i * 4 + ch]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const bg = [med(0), med(1), med(2)];
  const dist = (i) => Math.hypot(px[i * 4] - bg[0], px[i * 4 + 1] - bg[1], px[i * 4 + 2] - bg[2]);
  const uniform = border.filter((i) => dist(i) < 40).length / border.length;
  let note = "";
  if (alphaEdge < 0.5) {
    if (uniform < 0.6) note = "그림 바탕이 한 가지 색이 아니라서 바탕을 저절로 빼지 못했습니다. 바탕이 흰색인 로고 파일을 쓰시면 더 깔끔합니다.";
    else {
      // 2) 가장자리에서부터 바탕색과 비슷한 점만 따라가며 지움 (로고 안쪽의 흰 글씨·무늬는 그대로)
      const LO = 28, HI = 70, seen = new Uint8Array(W * H), q = [];
      for (const i of border) if (!seen[i] && dist(i) < HI) { seen[i] = 1; q.push(i); }
      while (q.length) {
        const i = q.pop(), e = dist(i);
        const a = e <= LO ? 0 : Math.round(255 * (e - LO) / (HI - LO));
        if (a === 0) px[i * 4 + 3] = 0;
        else {   // 반쯤 걸친 가장자리: 바탕색이 섞인 만큼 빼서 테두리에 흰 띠가 안 남게
          const f = a / 255;
          for (let ch = 0; ch < 3; ch++) px[i * 4 + ch] = Math.max(0, Math.min(255, Math.round((px[i * 4 + ch] - bg[ch] * (1 - f)) / f)));
          px[i * 4 + 3] = Math.min(px[i * 4 + 3], a);
          continue;   // 걸친 점 너머로는 더 가지 않음
        }
        const x = i % W, y = (i / W) | 0;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1])
          if (j >= 0 && !seen[j] && dist(j) < HI) { seen[j] = 1; q.push(j); }
      }
    }
  }
  if (alphaEdge >= 0.5 || (uniform >= 0.6)) {
    // 3) 빈 테두리 잘라 내기
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) {
      x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(W - 1, x1 + 2); y1 = Math.min(H - 1, y1 + 2);
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      const variant = (fn) => {
        const c = mk(w, h), g = c.getContext("2d"), o = g.createImageData(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const si = ((y + y0) * W + x + x0) * 4, di = (y * w + x) * 4;
          const r = px[si], gg = px[si + 1], b = px[si + 2], a = px[si + 3];
          const [R, G, B] = fn(r, gg, b);
          o.data[di] = R; o.data[di + 1] = G; o.data[di + 2] = B; o.data[di + 3] = a;
        }
        g.putImageData(o, 0, 0); return canvasUrl(c, true);
      };
      // 어두운 무채색(검은 글씨 등)이 얼마나 있나 → 어두운 바탕에서 안 보일 것
      let dark = 0, solid = 0;
      for (let i = 0; i < W * H; i++) { if (px[i * 4 + 3] < 128) continue; solid++; const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; if ((r + g + b) / 3 < 100 && Math.max(r, g, b) - Math.min(r, g, b) < 60) dark++; }
      const darkShare = solid ? dark / solid : 0;
      const lift = (r, g, b) => {   // 어두운 무채색만 흰색으로 (빨강·파랑 같은 색은 그대로)
        const m = (r + g + b) / 3, sat = Math.max(r, g, b) - Math.min(r, g, b);
        if ((sat < 60 && m < 150) || (m < 90 && sat < 110)) { const t = 255 - m * 0.25; return [t, t, t]; }
        return [r, g, b];
      };
      const clear = variant((r, g, b) => [r, g, b]), bright = variant(lift), white = variant(() => [255, 255, 255]);
      if (darkShare > 0.08 && bright) list.unshift({ key: "bright", name: "바탕 빼고 글자 밝게", tip: "검은 글씨는 흰색으로, 색깔 있는 부분은 그대로", url: bright });
      if (clear) list.splice(darkShare > 0.08 ? 1 : 0, 0, { key: "clear", name: "바탕만 빼기", tip: "흰 바탕만 투명하게, 색은 그대로", url: clear });
      if (white) list.splice(list.length - 1, 0, { key: "white", name: "모두 흰색", tip: "로고 모양 전체를 흰색으로 (어두운 바탕에 가장 또렷)", url: white });
    }
  }
  return { list, best: list[0].key, note };
}

/** 슬라이드 바탕색만 바꿈 (발표자 화면에서). 송출 창·성도 폰·리모컨에 바로 반영 */
export async function saveSlideColor(color) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color || "")) return;
  await saveChurch({ ...church, color });
}

// 처음 그릴 때 (이 기기에 저장해 둔 교회 설정으로 바로)
applyBg(church.color || DEFAULT_CHURCH.color);
