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

export async function saveChurch(c) {
  const clean = {
    name: String(c.name || "").trim().slice(0, 40) || DEFAULT_CHURCH.name,
    logo: String(c.logo || "").trim().slice(0, 500),
    color: /^#[0-9a-fA-F]{6}$/.test(c.color || "") ? c.color : DEFAULT_CHURCH.color,
  };
  await set(ref(rtdb, "church"), clean);
}
