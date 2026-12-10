// 교회 설정 (Realtime Database: church) — 이름, 로고 주소, 바탕색
// 교회마다 다른 값은 코드에 넣지 않고 여기(데이터베이스)에 저장합니다.
import { configured, rtdb, ref, onValue, set } from "./firebase.js";

const CACHE = "wsl:church";
export const DEFAULT_CHURCH = { name: "우리 교회", logo: "", color: "#14213d" };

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
    document.documentElement.style.setProperty("--slide-bg", church.color || DEFAULT_CHURCH.color);
    listeners.forEach((fn) => fn(church));
  }, () => {});
}
document.documentElement.style.setProperty("--slide-bg", church.color || DEFAULT_CHURCH.color);

/** 발표자 화면 바탕색 견본 (글자가 흰색이라 어두운 색 위주). 절기색 먼저 */
export const SLIDE_COLORS = [
  ["대림절 (보라)", "#3b1f5c"], ["성탄절 (금빛)", "#6b4e12"], ["주현절 (초록)", "#1d4d2c"], ["사순절 (보라)", "#4a1f4f"],
  ["고난주간 (진홍)", "#5c0f1e"], ["부활절 (흰빛·금)", "#7a6326"], ["성령강림절 (빨강)", "#8a1c1c"], ["창조절·평상 (초록)", "#24503a"],
  ["기본 남색", "#14213d"], ["밤하늘", "#0b1530"], ["바다", "#0f3b5c"], ["하늘", "#1e5a8a"], ["청록", "#0f4f52"], ["숲", "#183d23"],
  ["올리브", "#4a4a1c"], ["갈색", "#4a2c17"], ["포도주", "#4d1027"], ["자주", "#5a1a4a"], ["남보라", "#2e2a6b"], ["진회색", "#2b2f36"],
  ["검정", "#000000"], ["숯", "#1a1a1a"], ["감색 그라데", "#1c2c4c"], ["가을 주황", "#7a3510"],
];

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
