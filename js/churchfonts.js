// 교회가 올린 주보 글꼴 (하고 싶은 교회만): 드라이브 예배스튜디오/주보글꼴 폴더
// - 글꼴 파일은 한 번 받으면 이 기기(IndexedDB)에 보관 → 다음부터 바로
// - 글꼴 파일 안의 이름표를 읽어, 주보에 쓰인 글꼴 이름과 맞으면 그 글꼴로 그림 (fonts.js planFonts)
import { callGas } from "./drive.js";
import { setChurchFonts, fontNames } from "./fonts.js";

const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const toB64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

let dbP = null;
function db() {
  if (!dbP) dbP = new Promise((ok, bad) => {
    const r = indexedDB.open("ws-church-fonts", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("f");
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
  });
  return dbP;
}
async function idb(mode, fn) {
  try { const d = await db(); return await new Promise((ok, bad) => { const t = d.transaction("f", mode), q = fn(t.objectStore("f")); q.onsuccess = () => ok(q.result); q.onerror = () => bad(q.error); }); }
  catch (e) { return undefined; }   // 사생활 보호 창 등: 보관 없이
}
const mem = new Map();
async function bytesOf(f) {
  const k = f.id + ":" + f.updated;
  if (mem.has(k)) return mem.get(k).bytes;
  const got = await idb("readonly", (s) => s.get(k));
  if (got) { mem.set(k, got); return got.bytes; }
  const bytes = fromB64((await callGas("file", { id: f.id, raw: true })).base64);
  const meta = await fontNames(bytes).catch(() => ({ names: [], weight: 400 }));
  const rec = { bytes, ...meta }; mem.set(k, rec);
  await idb("readwrite", (s) => s.put(rec, k));
  return bytes;
}
async function metaOf(f) {
  const k = f.id + ":" + f.updated;
  if (!mem.has(k)) { const got = await idb("readonly", (s) => s.get(k)); if (got) mem.set(k, got); else await bytesOf(f); }
  const r = mem.get(k) || {};
  return { names: r.names || [], weight: r.weight || 400 };
}

let listP = null, last = [];
/**
 * 교회 글꼴 목록 읽고 등록 (실패해도 주보는 무료 글꼴로 그대로 됨)
 * → [{ id, name, names, weight }]
 */
export function loadChurchFonts(force) {
  if (listP && !force) return listP;
  listP = (async () => {
    let files = [];
    try { files = (await callGas("fonts")).files || []; } catch (e) { files = []; }   // 다리가 옛 버전이면 없음
    const out = [];
    for (const f of files) {
      try { const m = await metaOf(f); out.push({ ...f, ...m, load: async () => (await bytesOf(f)).slice().buffer }); }
      catch (e) { console.warn("글꼴 건너뜀", f.name, e); }
    }
    setChurchFonts(out); last = out;
    return out;
  })();
  return listP;
}
export const churchFonts = () => last;

/** 핸드폰·컴퓨터에서 고른 글꼴 파일들을 교회 드라이브에 올림 → 올린 것 [{ name, names }] */
export async function uploadFonts(fileList, onStep = () => {}) {
  const done = [];
  for (const file of fileList) {
    if (!/\.(ttf|otf|woff2?|ttc)$/i.test(file.name)) throw new Error(`글꼴 파일(.ttf·.otf·.woff)만 올릴 수 있습니다: ${file.name}`);
    if (file.size > 28 * 1024 * 1024) throw new Error(`글꼴 파일이 너무 큽니다(${Math.round(file.size / 1048576)}MB): ${file.name}`);
    onStep(`${file.name} 올리는 중…`);
    const bytes = new Uint8Array(await file.arrayBuffer()), meta = await fontNames(bytes).catch(() => ({ names: [] }));
    await callGas("saveFont", { name: file.name, base64: toB64(bytes) });
    done.push({ name: file.name, names: meta.names });
  }
  await loadChurchFonts(true);
  return done;
}
