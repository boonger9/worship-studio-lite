// 성경 구절 찾기: 교회 드라이브 '예배스튜디오/성경' 폴더의 성경 본문 파일에서 장절을 찾아 화면용 글로 만듭니다.
// 성경 본문(개역개정 등)은 저작권이 있어 이 프로그램에 넣지 않습니다. 교회가 가진 파일을 씁니다.
//
// 알아보는 파일
//  1) 베들레헴 성경 자료(.bdf): 폴더째 넣으면 됨. 번역마다 1~7번 파일 (예: kornkrv1.bdf … kornkrv7.bdf = 개역개정)
//     한글 완성형(CP949) 글, 한 줄에 한 절: "01창 1:1 태초에 하나님이…" (앞 두 자리 = 책 번호)
//  2) 그 밖의 '한 줄에 한 절' 글 파일(.txt): "창1:1 태초에…", "창세기 1:1 태초에…", "Gen 1:1 In the…" 모두 됨 (UTF-8·CP949 저절로)

/* 66권: [번호, 이름, 약칭들…] (약칭은 개역개정 표기 + 흔히 쓰는 것) */
const BOOKS = [
  [1, "창세기", "창", "gen"], [2, "출애굽기", "출", "exo", "ex"], [3, "레위기", "레", "lev"], [4, "민수기", "민", "num"], [5, "신명기", "신", "deu", "deut"],
  [6, "여호수아", "수", "josh", "jos"], [7, "사사기", "삿", "judg", "jdg"], [8, "룻기", "룻", "ruth", "rut"], [9, "사무엘상", "삼상", "1sam", "1sa"], [10, "사무엘하", "삼하", "2sam", "2sa"],
  [11, "열왕기상", "왕상", "1ki", "1kgs"], [12, "열왕기하", "왕하", "2ki", "2kgs"], [13, "역대상", "대상", "1ch", "1chr"], [14, "역대하", "대하", "2ch", "2chr"], [15, "에스라", "스", "ezra", "ezr"],
  [16, "느헤미야", "느", "neh"], [17, "에스더", "에", "esth", "est"], [18, "욥기", "욥", "job"], [19, "시편", "시", "ps", "psa", "psalm"], [20, "잠언", "잠", "prov", "pro"],
  [21, "전도서", "전", "eccl", "ecc"], [22, "아가", "아", "song", "sos"], [23, "이사야", "사", "isa"], [24, "예레미야", "렘", "jer"], [25, "예레미야애가", "애", "lam"],
  [26, "에스겔", "겔", "ezek", "eze"], [27, "다니엘", "단", "dan"], [28, "호세아", "호", "hos"], [29, "요엘", "욜", "joel"], [30, "아모스", "암", "amos"],
  [31, "오바댜", "옵", "obad", "oba"], [32, "요나", "욘", "jonah", "jon"], [33, "미가", "미", "mic"], [34, "나훔", "나", "nah"], [35, "하박국", "합", "hab"],
  [36, "스바냐", "습", "zeph", "zep"], [37, "학개", "학", "hag"], [38, "스가랴", "슥", "zech", "zec"], [39, "말라기", "말", "mal"],
  [40, "마태복음", "마", "matt", "mat", "mt"], [41, "마가복음", "막", "mark", "mk"], [42, "누가복음", "눅", "luke", "lk"], [43, "요한복음", "요", "john", "jn"], [44, "사도행전", "행", "acts", "act"],
  [45, "로마서", "롬", "rom"], [46, "고린도전서", "고전", "1cor", "1co"], [47, "고린도후서", "고후", "2cor", "2co"], [48, "갈라디아서", "갈", "gal"], [49, "에베소서", "엡", "eph"],
  [50, "빌립보서", "빌", "phil", "php"], [51, "골로새서", "골", "col"], [52, "데살로니가전서", "살전", "1thess", "1th"], [53, "데살로니가후서", "살후", "2thess", "2th"], [54, "디모데전서", "딤전", "1tim", "1ti"],
  [55, "디모데후서", "딤후", "2tim", "2ti"], [56, "디도서", "딛", "titus", "tit"], [57, "빌레몬서", "몬", "phlm", "phm"], [58, "히브리서", "히", "heb"], [59, "야고보서", "약", "jas", "jam"],
  [60, "베드로전서", "벧전", "1pet", "1pe"], [61, "베드로후서", "벧후", "2pet", "2pe"], [62, "요한일서", "요일", "1john", "1jn"], [63, "요한이서", "요이", "2john", "2jn"], [64, "요한삼서", "요삼", "3john", "3jn"],
  [65, "유다서", "유", "jude"], [66, "요한계시록", "계", "rev"],
];
const NAME = new Map();
BOOKS.forEach(([n, full, ...abbr]) => {
  [full, full.replace(/(서|기|복음)$/, ""), ...abbr].forEach((k) => { if (k && !NAME.has(k.toLowerCase())) NAME.set(k.toLowerCase(), n); });
});
NAME.set("나훔", 34); NAME.set("시편", 19); NAME.set("요한계시록", 66); NAME.set("계시록", 66); NAME.set("애가", 25);
export const bookName = (n) => (BOOKS[n - 1] || [])[1] || "";
export const bookAbbr = (n) => (BOOKS[n - 1] || [])[2] || "";   // 개역개정 약칭 (고후)
const bookNo = (s) => NAME.get(String(s || "").replace(/\s+/g, "").toLowerCase()) || 0;

/** "고린도후서 4:7-10", "고후 4:7~10", "요 3장 16절", "시편 23편", "롬 8:28-9:2", "요한복음 3:16, 18" → {book, ch, v, ch2, v2, more:[[ch,v,v2]…]} 또는 null */
export function parseRef(text) {
  let t = String(text || "").replace(/[()（）\[\]]/g, " ").replace(/[～〜~∼‐‑‒–—―－]/g, "-").replace(/[：∶︰꞉;]/g, ":").replace(/\s+/g, " ").trim();
  t = t.replace(/(\d+)\s*(?:장|편)\s*(\d+)\s*(?:절)?\s*-\s*(\d+)\s*절/g, "$1:$2-$3")   // "7장 1-12절", "7장 1절-12절"
    .replace(/(\d+)\s*(?:장|편)\s*(\d+)\s*절/g, "$1:$2").replace(/(\d+)\s*절/g, "$1").replace(/(\d+)\s*(?:장|편)/g, "$1");
  // 앞에서부터 '책 이름 + 숫자'를 찾되, 책 이름이 아닌 것("성경봉독", 괄호 속 "신290p"의 '신' 앞에 진짜 장절이 있으면 그것)은 건너뜀
  const RE = /([1-3]?\s?[가-힣A-Za-z]+)\s*\.?\s*(\d{1,3})(?:\s*:\s*(\d{1,3}))?(?:\s*-\s*(\d{1,3})(?:\s*:\s*(\d{1,3}))?)?((?:\s*,\s*\d{1,3}(?:\s*-\s*\d{1,3})?)*)/g;
  let m = null, book = 0;
  for (const x of t.matchAll(RE)) {
    const w = x[1].replace(/\s+/g, "");
    for (let k = 0; k < w.length && !book; k++) book = bookNo(w.slice(k));   // "성경봉독고린도후서" → "고린도후서"
    if (book) { m = x; break; }
  }
  if (!m) return null;
  const ch = +m[2], v = m[3] ? +m[3] : 0;
  let ch2 = ch, v2 = v;
  if (m[4] && m[5]) { ch2 = +m[4]; v2 = +m[5]; }          // 8:28-9:2
  else if (m[4]) { if (v) v2 = +m[4]; else { ch2 = +m[4]; } } // 4:7-10 또는 23-24장
  const more = [];
  if (v && m[6]) for (const part of m[6].split(",").map((x) => x.trim()).filter(Boolean)) {
    const [a, b] = part.split("-").map((x) => +x.trim()); more.push([ch2, a, b || a]);
  }
  return { book, ch, v, ch2, v2, more };
}
/** 장절을 보기 좋게: "고린도후서 4:7-10" */
export function refLabel(r) {
  if (!r) return "";
  let s = `${bookName(r.book)} ${r.ch}`;
  if (r.v) s += `:${r.v}`;
  if (r.ch2 !== r.ch) s += `-${r.ch2}${r.v2 ? ":" + r.v2 : ""}`; else if (r.v2 && r.v2 !== r.v) s += `-${r.v2}`;
  for (const [, a, b] of r.more || []) s += `, ${a}${b !== a ? "-" + b : ""}`;
  return s;
}

/* ---------- 번역(파일 묶음) ---------- */
const KNOWN = {
  kornkrv: "개역개정", korhrv: "개역한글", kornksv: "새번역", kornrsv: "새번역", kornkcb: "공동번역 개정판", korktv: "바른성경",
  korhkjv: "킹제임스 흠정역", korkkjv: "한글킹제임스", korklb: "현대인의 성경", kortkv: "현대어성경", kordob: "우리말성경", koreasy: "쉬운성경", korcath: "가톨릭성경",
};
export const DEFAULT_BIBLE = "kornkrv";
const isBibleFile = (f) => /\.(bdf|txt|csv)$/i.test(f.name || "") && !/목록|readme|list/i.test(f.name || "");
/** 성경 폴더 파일 목록 → 번역 목록 [{key, name, files:[{id,name,part}]}] (개역개정 먼저) */
export function bibleVersions(files = []) {
  const map = new Map();
  for (const f of files.filter(isBibleFile)) {
    const base = f.name.replace(/\.[^.]+$/, "");
    const bdf = /\.bdf$/i.test(f.name) && base.match(/^([A-Za-z]+)(\d)$/);
    const key = (bdf ? bdf[1] : base).toLowerCase().replace(/[^a-z0-9가-힣]/g, "").slice(0, 20) || "bible";
    const k = /^[a-z0-9]+$/.test(key) ? key : "t" + Math.abs([...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36).slice(0, 8);
    if (!map.has(k)) map.set(k, { key: k, name: KNOWN[k] || (/^eng/.test(k) ? k.slice(3).toUpperCase() : base), files: [] });
    map.get(k).files.push({ id: f.id, name: f.name, part: bdf ? +bdf[2] : 0 });
  }
  return [...map.values()].sort((a, b) => (a.key === DEFAULT_BIBLE ? -1 : b.key === DEFAULT_BIBLE ? 1 : /^kor/.test(a.key) === /^kor/.test(b.key) ? a.name.localeCompare(b.name, "ko") : /^kor/.test(a.key) ? -1 : 1));
}
/** 베들레헴 7묶음: 이 책이 든 파일 번호 */
const PART_FIRST = [1, 5, 11, 18, 24, 40, 44];
const partOf = (book) => { let p = 1; PART_FIRST.forEach((b, i) => { if (book >= b) p = i + 1; }); return p; };

/* ---------- 파일 읽기 (한 번 읽은 것은 기억) ---------- */
const parsed = new Map();   // 파일 id → Promise<Map("책:장:절" → 본문)>
function decode(bytes) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder("euc-kr").decode(bytes); }
}
/** 글 → Map. 한 줄에 한 절: [책번호]약칭|이름 장:절 본문 */
export function parseBibleText(text) {
  const out = new Map();
  let lastBook = 0;
  for (const raw of String(text || "").replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/^(\d{1,2})?\s*([1-3]?\s?[가-힣A-Za-z]+)?\.?\s*(\d{1,3})\s*[:장]\s*(\d{1,3})\s*절?[\s,\t]+(.+)$/);
    if (!m) continue;
    // 베들레헴처럼 앞에 두 자리 책 번호가 있으면 그것을, 아니면 이름('1 John'·'요한일서'·'요일')으로
    const book = (m[1] && m[1].length === 2 && +m[1] >= 1 && +m[1] <= 66 ? +m[1] : 0) || (m[1] && m[2] && bookNo(m[1] + m[2])) || (m[2] && bookNo(m[2])) || lastBook;
    if (!book) continue;
    lastBook = book;
    out.set(`${book}:${+m[3]}:${+m[4]}`, m[5].replace(/^[\t ,"]+|"$/g, "").trim());
  }
  return out;
}
/* 받은 성경 파일은 이 브라우저에 보관(IndexedDB) → 다음부터는 드라이브에서 다시 받지 않아 바로 찾음 (파일을 바꾸면 id가 달라져 새로 받음) */
const IDB = "wsl-bible";
function idb() {
  return new Promise((ok, no) => {
    if (typeof indexedDB === "undefined") return no(new Error("no idb"));
    const rq = indexedDB.open(IDB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore("files");
    rq.onsuccess = () => ok(rq.result); rq.onerror = () => no(rq.error);
  });
}
async function idbGet(id) { try { const db = await idb(); return await new Promise((ok) => { const r = db.transaction("files").objectStore("files").get(id); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); }); } catch (e) { return null; } }
async function idbPut(id, text) { try { const db = await idb(); db.transaction("files", "readwrite").objectStore("files").put(text, id); } catch (e) { /* 보관 못 해도 그대로 */ } }
function loadFile(id) {
  if (!parsed.has(id)) parsed.set(id, (async () => {
    let text = await idbGet(id);
    if (typeof text !== "string") {
      const { callGas } = await import("./drive.js");   // (드라이브 다리는 쓸 때만 불러옴)
      const f = await callGas("file", { id, raw: true });
      if (typeof f.base64 !== "string") throw new Error("성경 파일을 받지 못했습니다.");
      const bin = atob(f.base64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      text = decode(bytes); idbPut(id, text);
    }
    return parseBibleText(text);
  })().catch((e) => { parsed.delete(id); throw e; }));
  return parsed.get(id);
}
/** 미리 불러 두기: 그 번역의 성경 파일을 차례로 받아 둠 (발표자 화면을 열 때). 그 뒤로는 장절을 치면 곧바로 */
export async function prefetch(versions, key = DEFAULT_BIBLE) {
  const ver = (versions || []).find((v) => v.key === key) || (versions || [])[0]; if (!ver) return;
  for (const f of ver.files) { try { await loadFile(f.id); } catch (e) { /* 다음 파일 */ } }
}
/** 이 번역에서 책이 든 파일들 (먼저 볼 것부터) */
function filesFor(version, book) {
  const fs = [...version.files];
  if (fs.some((f) => f.part)) { const p = partOf(book); fs.sort((a, b) => (a.part === p ? -1 : b.part === p ? 1 : a.part - b.part)); }
  return fs;
}

/**
 * 장절 → 화면용 본문. 한 줄에 한 절 "7 우리가 이 보배를…"
 * versions: bibleVersions() 결과, key: 고른 번역
 * 돌려줌 { title: "고린도후서 4:7-10", body, count } . 못 찾으면 Error
 */
export async function lookup(refText, versions, key = DEFAULT_BIBLE) {
  const r = typeof refText === "string" ? parseRef(refText) : refText;
  if (!r) throw new Error("장절을 알아보지 못했습니다. 예) 고린도후서 4:7-10, 요 3:16");
  if (!versions || !versions.length) throw new Error("드라이브 '예배스튜디오/성경' 폴더에 성경 파일이 없습니다.");
  const ver = versions.find((v) => v.key === key) || versions[0];
  const want = [];   // [장, 절부터, 절까지(0=끝까지)]
  if (!r.v) for (let c = r.ch; c <= r.ch2; c++) want.push([c, 1, 0]);
  else if (r.ch2 === r.ch) want.push([r.ch, r.v, r.v2 || r.v]);
  else { want.push([r.ch, r.v, 0]); for (let c = r.ch + 1; c < r.ch2; c++) want.push([c, 1, 0]); want.push([r.ch2, 1, r.v2 || 999]); }
  for (const [c, a, b] of r.more || []) want.push([c, a, b]);
  for (const f of filesFor(ver, r.book)) {
    const map = await loadFile(f.id);
    if (!map.has(`${r.book}:${r.ch}:${r.v || 1}`)) continue;
    const lines = [], multiCh = want.length > 1 && new Set(want.map((w) => w[0])).size > 1;
    for (const [c, a, b] of want) {
      for (let v = a; v <= (b || 999); v++) {
        const t = map.get(`${r.book}:${c}:${v}`);
        if (t == null) { if (!b || b === 999) break; continue; }   // 장 끝
        lines.push(`${multiCh ? c + ":" : ""}${v} ${t}`);
      }
    }
    if (lines.length) return { title: refLabel(r), body: lines.join("\n"), count: lines.length, version: ver.name };
  }
  throw new Error(`${ver.name}에서 ${refLabel(r)}을(를) 찾지 못했습니다.`);
}
