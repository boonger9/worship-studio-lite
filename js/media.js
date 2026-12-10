// 예배 화면에 쓰는 악보·교독문 그림 (Realtime Database: media/{예배날짜}/{그림 열쇠}/{쪽 번호})
// 예배 준비에서 드라이브 파일을 그림으로 바꿔 올려 두면, 송출·성도 폰은 Apps Script 없이 여기서 읽습니다.
import { rtdb, ref, get, set, remove } from "./firebase.js";

const mem = new Map();   // 주소 → Promise<dataURL>

export const mediaPath = (deckId, mkey, n) => `media/${deckId}/${mkey}/${n}`;

/** 그림 하나 읽기 (한 번 읽은 것은 기억). 이 기기 저장소에도 이번 주 것만 보관 → 인터넷이 끊겨도 보임 */
export function getMedia(path) {
  if (!mem.has(path)) {
    const k = "wsl:m:" + path;
    let cached = null;
    try { cached = sessionStorage.getItem(k); } catch (e) {}
    mem.set(path, cached ? Promise.resolve(cached) : get(ref(rtdb, path)).then((s) => {
      const v = s.val() || "";
      try { if (v) sessionStorage.setItem(k, v); } catch (e) {}
      return v;
    }).catch(() => { mem.delete(path); return ""; }));
  }
  return mem.get(path);
}

/** 그림 열쇠: 찬송 h12 · 교독 r115 · 복음송가 g<파일 번호 줄임> */
export function mediaKeyFor(it, files) {
  if (it.type === "hymn") return "h" + (+it.no) + "-" + shortHash(files.map((f) => f.id).join(","));
  if (it.type === "responsive") return "r" + (+it.no) + "-" + shortHash(files.map((f) => f.id).join(","));
  return "g" + shortHash(files.map((f) => f.id).join(","));
}
function shortHash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

/** 미리 만든 PPT·PDF 그림 열쇠 (올릴 때마다 새로) */
export const pptKey = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export async function uploadMedia(deckId, mkey, urls) {
  await remove(ref(rtdb, `media/${deckId}/${mkey}`));
  for (let i = 0; i < urls.length; i++) await set(ref(rtdb, mediaPath(deckId, mkey, i)), urls[i]);
  await set(ref(rtdb, `mediaIndex/${deckId}`), true);
}

/** 3주 넘은 예배의 그림은 지움 (무료 저장 공간 아끼기) */
export async function cleanOldMedia(today) {
  try {
    const ids = Object.keys((await get(ref(rtdb, "mediaIndex"))).val() || {});
    const cut = new Date(Date.parse(today) - 21 * 864e5).toISOString().slice(0, 10);
    for (const id of ids) if (id < cut) { await remove(ref(rtdb, "media/" + id)); await remove(ref(rtdb, "mediaIndex/" + id)); }
  } catch (e) { console.warn("옛 그림 정리 건너뜀", e); }
}

/** "1-2, 4" → [0,1,3] (쪽 고르기). 비우면 전부 */
export function pickPages(pick, total) {
  const s = String(pick || "").trim();
  if (!s) return Array.from({ length: total }, (_, i) => i);
  const out = [];
  for (const part of s.split(/[,\s]+/)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/); if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= total && !out.includes(i - 1)) out.push(i - 1);
  }
  return out.length ? out : Array.from({ length: total }, (_, i) => i);
}
