// 교회 설정 (Realtime Database: church) — 이름, 로고 주소, 바탕색
// 교회마다 다른 값은 코드에 넣지 않고 여기(데이터베이스)에 저장합니다.
import { configured, rtdb, ref, onValue, set } from "./firebase.js";

const CACHE = "wsl:church";
export const DEFAULT_CHURCH = { name: "우리 교회", logo: "", color: "#101b33" };

let church = { ...DEFAULT_CHURCH };
try { church = { ...church, ...JSON.parse(localStorage.getItem(CACHE) || "{}") }; } catch (e) {}
const listeners = new Set();

export const getChurch = () => church;

/** 교회 설정이 바뀔 때마다 fn(church). 인터넷이 끊겨도 마지막 값을 먼저 줌 */
export function watchChurch(fn) {
  listeners.add(fn); fn(church);
  return () => listeners.delete(fn);
}

if (configured) {
  onValue(ref(rtdb, "church"), (snap) => {
    church = { ...DEFAULT_CHURCH, ...(snap.val() || {}) };
    try { localStorage.setItem(CACHE, JSON.stringify(church)); } catch (e) {}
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
  await set(ref(rtdb, "church"), clean);
}

/** 로고 그림 파일 → 작게 줄인 그림 글자(data:) (데이터베이스에 바로 저장. 가로·세로 최대 600) */
export async function logoFromFile(file) {
  if (!/^image\//.test(file.type)) throw new Error("그림 파일(jpg·png)을 골라 주세요.");
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("그림을 읽지 못했습니다.")); i.src = url; });
    const k = Math.min(1, 600 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    let out = c.toDataURL("image/webp", 0.9);
    if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/png");
    if (out.length > 280000) out = c.toDataURL("image/jpeg", 0.85);
    if (out.length > 280000) throw new Error("그림이 너무 큽니다. 더 작은 그림을 골라 주세요.");
    return out;
  } finally { URL.revokeObjectURL(url); }
}

/** 슬라이드 바탕색만 바꿈 (발표자 화면에서). 송출 창·성도 폰·리모컨에 바로 반영 */
export async function saveSlideColor(color) {
  if (!/^#[0-9a-fA-F]{6}$/.test(color || "")) return;
  await saveChurch({ ...church, color });
}

// 처음 그릴 때 (이 기기에 저장해 둔 교회 설정으로 바로)
applyBg(church.color || DEFAULT_CHURCH.color);
