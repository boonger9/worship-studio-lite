// 설교 원고 → 주보: 교회 드라이브 '예배스튜디오/설교원고' 폴더에 설교자가 올린 원고(한글 hwp·hwpx, 워드 docx, 구글 문서)에서
// 설교 제목과 본문(장절)을 읽어 주보의 '설교'·'성경봉독' 자리에 넣습니다.
// 어느 원고를 쓸지: 파일·하위 폴더 이름에 그 주일 날짜가 있으면 그것 (1213, 12-13, 12.13, 2026-12-13, 12월 13일 …), 파일이 하나뿐이면 그것.
import { parseRef, refLabel, bookName, bookAbbr } from "./bible.js";

const DOC_MIME = "application/vnd.google-apps.document";
export const isSermonFile = (f) => /\.(hwpx?|docx?)$/i.test(f.name || "") || f.mime === DOC_MIME || /wordprocessingml|msword|hwp|haansoft|hancom/i.test(f.mime || "");

/** 그 날짜(주일)를 가리키는 이름인지: 점수 (0 = 아님) */
export function dateScore(name, date) {
  const [y, m, d] = date.split("-").map(Number), yy = String(y).slice(2), mm = String(m).padStart(2, "0"), dd = String(d).padStart(2, "0");
  const s = String(name || "").replace(/\s+/g, " ");
  const at = (re) => new RegExp(`(?<!\\d)${re}(?!\\d)`).test(s);
  if (at(`${y}\\s*[.\\-_/년]?\\s*${mm}\\s*[.\\-_/월]?\\s*${dd}`) || at(`${y}\\s*[.\\-_/년]\\s*${m}\\s*[.\\-_/월]\\s*${d}`)) return 5;
  if (at(`${yy}\\s*[.\\-_/]?\\s*${mm}\\s*[.\\-_/]?\\s*${dd}`)) return 4;
  if (at(`${m}\\s*월\\s*${d}\\s*일`) || at(`${mm}\\s*월\\s*${dd}\\s*일`)) return 4;
  if (at(`${mm}${dd}`) || at(`${m}\\s*[.\\-_/]\\s*${d}`) || at(`${mm}\\s*[.\\-_/]\\s*${dd}`)) return 3;
  return 0;
}
/** 설교원고 폴더 파일들 중 그 주일 원고. 돌려줌 { file, how } 또는 null */
export function pickSermon(files, date) {
  const list = (files || []).filter(isSermonFile);
  if (!list.length) return null;
  const scored = list.map((f) => ({ f, s: Math.max(dateScore(f.name, date), dateScore(f.dir || "", date)) })).filter((x) => x.s).sort((a, b) => b.s - a.s);
  if (scored.length) return { file: scored[0].f, how: "date" };
  if (list.length === 1 && !nameDate(list[0].name) && !nameDate(list[0].dir || "")) return { file: list[0], how: "only" };   // 날짜 없는 원고 하나
  return null;
}
/**
 * 주보 화면 [최신 설교 원고로 채우기]: 그 주일 원고(이름 속 날짜) → 없으면 그 주일 전까지 가장 가까운 날짜 원고 → 원고가 하나뿐이면 그것.
 * 돌려줌 { file, how: "date"|"latest"|"only" } 또는 null (고르기 목록을 보여 줌)
 */
export function latestSermon(files, date) {
  const exact = pickSermon(files, date); if (exact) return exact;
  const list = (files || []).filter(isSermonFile); if (!list.length) return null;
  const t = Date.parse(date + "T00:00:00Z"), y = +date.slice(0, 4);
  const back = (md) => { if (!md) return Infinity; let d = Date.parse(`${y}-${md}T00:00:00Z`); if (d > t + 864e5) d = Date.parse(`${y - 1}-${md}T00:00:00Z`); const days = (t - d) / 864e5; return days >= -1 && days <= 120 ? days : Infinity; };
  const best = list.map((f) => ({ f, d: Math.min(back(nameDate(f.name)), back(nameDate(f.dir || ""))) })).filter((x) => x.d < Infinity).sort((a, b) => a.d - b.d)[0];
  if (best) return { file: best.f, how: "latest" };
  return list.length === 1 ? { file: list[0], how: "only" } : null;
}
/** 이름 속 날짜 "12-13", "1213", "2026.12.13", "12월 13일" → "MM-DD" (없으면 "") */
export function nameDate(name) {
  const s = String(name || "");
  let m = s.match(/(?<!\d)(?:20)?\d{2}\s*[.\-_/년]?\s*(\d{1,2})\s*[.\-_/월]\s*(\d{1,2})\s*일?(?!\d)/) || s.match(/(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*일/)
    || s.match(/(?<!\d)(?:20\d{2}|\d{2})?(0[1-9]|1[0-2])([0-2]\d|3[01])(?!\d)/) || s.match(/(?<!\d)(\d{1,2})\s*[.\-_/]\s*(\d{1,2})(?!\d)/);
  if (!m) return "";
  const mo = +m[1], d = +m[2]; if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return "";
  return String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
}

/** 원고 글 줄들: 한글은 브라우저에서 열어 읽고(rhwp), 워드·구글 문서는 드라이브 다리가 문단을 줌 */
export async function sermonLines(file, { callGas, hwpLib }) {
  if (/\.hwpx?$/i.test(file.name || "") || /hwp|haansoft|hancom/i.test(file.mime || "")) {
    const H = await hwpLib();
    const bytes = H.fromB64((await callGas("file", { id: file.id, raw: true })).base64);
    const doc = await H.openHwp(bytes);
    try { return (await H.hwpLines(doc)).flatMap((t) => String(t || "").split(/\n/)); }
    finally { try { doc.free && doc.free(); } catch (e) { /* 그대로 */ } }
  }
  return (await callGas("docParagraphs", { id: file.id })).paragraphs || [];
}

/** 이 기기에서 고른 원고 파일(File) → 글 줄들. 한글(hwp·hwpx)·워드(docx)·글(txt) */
export async function sermonLinesFromFile(file, { hwpLib }) {
  const name = file.name || "", bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.hwpx?$/i.test(name)) {
    const H = await hwpLib(), doc = await H.openHwp(bytes);
    try { return (await H.hwpLines(doc)).flatMap((t) => String(t || "").split(/\n/)); }
    finally { try { doc.free && doc.free(); } catch (e) { /* 그대로 */ } }
  }
  if (/\.docx$/i.test(name) || bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const xml = await zipEntry(bytes, "word/document.xml");
    if (!xml) throw new Error("워드 파일을 읽지 못했습니다");
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), "application/xml");
    const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    return [...doc.getElementsByTagNameNS(W, "p")].map((p) => [...p.getElementsByTagNameNS(W, "t")].map((t) => t.textContent).join("")).filter((t) => t.trim());
  }
  if (/\.doc$/i.test(name)) throw new Error("옛 워드(.doc) 파일은 읽지 못합니다. 워드에서 .docx로 저장하거나 한글·구글 문서로 올려 주세요.");
  let text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if ((text.match(/\uFFFD/g) || []).length > 5) try { text = new TextDecoder("euc-kr").decode(bytes); } catch (e) { /* 그대로 */ }
  return text.split(/\r?\n/);
}
/** zip 안 파일 하나 (가운데 목록으로 찾고, 압축은 브라우저 내장으로 풂) */
async function zipEntry(u, want) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let e = u.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null;
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const nm = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
    if (nm === want) {
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u.subarray(start, start + csize);
      return method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    }
    p += 46 + nl + xl + cl;
  }
  return null;
}

const unquote = (s) => String(s || "").replace(/^[\s"'“”‘’「」『』《》<>〈〉\[\]]+|[\s"'“”‘’「」『』《》<>〈〉\[\]]+$/g, "").trim();
const NOT_TITLE = /(교회|예배|주보|설교|원고|기도회)\s*$|주일\s*(낮|오전|오후|저녁|대|1부|2부)?\s*예배|(목사|전도사|강도사|장로|권사|집사)\s*$|^\d|^\(|년\s*\d+\s*월|\d+\s*월\s*\d+\s*일|\d{4}\s*[.\-]\s*\d/;
/**
 * 원고 앞부분에서 설교 제목·본문.
 *  "제목: 들킨 게 아파요?" "본문: 고린도후서 7:1-12" 처럼 이름표가 있으면 그것,
 *  없으면 앞쪽 줄에서 장절 줄 = 본문, 장절·날짜·교회·이름이 아닌 첫 짧은 줄 = 제목
 * 돌려줌 { title, ref(parseRef 결과), refText } (못 찾은 것은 빈 값)
 */
export function sermonInfo(lines) {
  const ls = (lines || []).map((t) => String(t || "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 40);
  let title = "", ref = null, refText = "";
  for (const l of ls) {
    const t = l.match(/^(?:설\s*교\s*)?제\s*목\s*[:：]\s*(.+)$/); if (t && !title) title = unquote(t[1]);
    const b = l.match(/^(?:성\s*경\s*)?(?:본\s*문|말\s*씀|성\s*경|봉\s*독)\s*(?:말\s*씀)?\s*[:：]\s*(.+)$/);
    if (b && !ref) { const r = parseRef(b[1]); if (r) { ref = r; refText = b[1].trim(); } }
  }
  const head = ls.slice(0, 12);
  if (!ref) for (const l of head) {
    const r = parseRef(l);
    if (!(r && l.length <= 40 && (r.v || /^[가-힣0-9\s]{1,10}\d/.test(l)))) continue;
    ref = r;
    const out = l.replace(/[(（][^)）]*[)）]/g, "").trim();   // "너는 내 것이라 (사 43:1-7)": 괄호 밖은 제목
    if (parseRef(out) || out.length < 2) refText = l;
    break;
  }
  if (!title) for (const l of head) {
    if (l === refText || l.length < 2 || l.length > 40 || !/[가-힣A-Za-z]/.test(l)) continue;
    const out = l.replace(/[(（][^)）]*[)）]/g, "").trim(); if (parseRef(out) && parseRef(out).v || out.length < 2) continue;   // 장절만 있는 줄
    if (NOT_TITLE.test(l)) continue;
    title = unquote(l.replace(/\s*[(（][^)）]*\d+\s*[:：장]\s*\d*[^)）]*[)）]\s*/g, ""));   // "제목 (고후 7:1-12)" → 제목
    if (!ref) { const r2 = parseRef(l); if (r2 && r2.v) ref = r2; }
    if (title) break;
  }
  return { title, ref, refText };
}

/** 주보에 원래 적힌 모양 그대로 장절 쓰기: "고린도후서7:1~12" 꼴이면 새 장절도 그렇게 (약칭·띄어쓰기·물결·'장 절') */
export function refLike(old, r, abbrOf = bookAbbr) {
  if (!r) return "";
  const o = String(old || "");
  const word = (o.match(/[1-3]?\s?[가-힣A-Za-z]+(?=\s*\.?\s*\d)/) || [""])[0].replace(/\s+/g, "");
  const full = bookName(r.book), ab = abbrOf ? abbrOf(r.book) : "";
  const name = word && ab && word.length <= 2 && word !== full ? ab : full;
  const gap = /[가-힣A-Za-z]\s+\d/.test(o) ? " " : o ? "" : " ";
  const dash = /~/.test(o) ? "~" : /∼/.test(o) ? "∼" : /～/.test(o) ? "～" : "-";
  const jang = /\d\s*장\s*\d+\s*(?:[-~∼～]\s*\d+\s*)?절/.test(o);
  if (!r.v) return `${name}${gap}${r.ch}${jang ? "장" : ""}`;
  if (jang && r.ch === r.ch2 && !(r.more || []).length) return `${name}${gap}${r.ch}장 ${r.v}${r.v2 && r.v2 !== r.v ? dash + r.v2 : ""}절`;
  return refLabel(r).replace(/^\S+\s/, `${name}${gap}`).replace(/-/g, dash);
}

const sq = (s) => String(s || "").replace(/[\s·.|…‥]/g, "");
/**
 * 한글 주보(doc)에서 주일 낮 예배의 '설교' 줄 값(설교 제목)과 '성경봉독' 줄 값(장절) 자리.
 * H = js/hwp.js, O = js/order.js. 돌려줌 { sermon: { u, rest }, bible: { u, rest } } (못 찾은 것은 없음)
 */
export async function hwpSpots(doc, H, O) {
  const text = await O.hwpText(doc), sv = O.splitServices(text);
  const lines = sv.am || Object.values(sv)[0] || [];
  const want = {};
  for (const l of lines) {
    const p = O.parseLine(l); if (!p || !p.rest) continue;
    if (p.kind === "sermon" && !want.sermon) want.sermon = { l, rest: p.rest };
    if (p.kind === "bible" && !want.bible) want.bible = { l, rest: p.rest };
  }
  const out = {};
  for (const [k, w] of Object.entries(want)) {
    for (let pg = 0; pg < doc.pageCount() && !out[k]; pg++) {
      for (const row of O.rowsOf(H.pageChars(doc, pg))) {
        if (row.text !== w.l) continue;
        // 줄 글자들에서 값의 첫 글자를 찾아 그 자리의 '고칠 글 덩어리'
        const cs = row.cs.filter((c) => sq(c.ch)), joined = cs.map((c) => c.ch).join(""), at = joined.indexOf(sq(w.rest));
        if (at < 0) continue;
        const c = cs[at], u = H.unitAt(doc, pg, c.x + c.w / 2, c.y + c.hh / 2);
        if (u && sq(u.text) && (sq(w.rest).startsWith(sq(u.text)) || sq(u.text).startsWith(sq(w.rest)))) { out[k] = { u, rest: w.rest }; break; }
      }
    }
  }
  return out;
}
/** 주보에 넣을 값들: [{ k, u, v, label }] (원고에서 못 읽은 것은 빼고) */
export function sermonValues(spots, info) {
  const out = [];
  if (spots.sermon && info.title) {
    const old = spots.sermon.u.text, m = old.match(/[(（]([^)）]*\d[^)）]*)[)）]\s*$/);   // "제목(고후7:1-12)" 꼴이면 괄호 속 장절도 새로
    const v = info.title + (m && info.ref ? `(${refLike(m[1], info.ref)})` : "");
    out.push({ k: "sermon", u: spots.sermon.u, v, label: "📜 설교 제목" });
  }
  if (spots.bible && info.ref) out.push({ k: "bible", u: spots.bible.u, v: refLike(spots.bible.u.text, info.ref), label: "📜 성경봉독" });
  return out;
}

/**
 * 원고 속에서 인용한 성경 구절들 (나온 차례, 같은 것은 한 번, 설교 본문 main과 같은 것은 뺌).
 * 장과 절이 함께 있는 것만 ("요 3:16", "로마서 8장 28절", "(시 23:1-3)") — 낱말 속 우연한 숫자는 빼려고
 */
export function quotedRefs(lines, main, max = 20) {
  const text = (lines || []).join("\n"), out = [], seen = new Set();
  if (main) seen.add(refLabel(main));
  const RE = /([1-3]?[ \t]?[가-힣A-Za-z]{1,10})\s*\.?\s*(\d{1,3})\s*(?:[:：∶]|장\s*\d{1,3}\s*절|장\s*\d)\s*\d{0,3}/g;
  for (const m of text.matchAll(RE)) {
    const piece = text.slice(m.index, m.index + m[0].length + 24).split("\n")[0];
    const r = parseRef(piece); if (!r || !r.v) continue;
    // 찾은 책 이름이 이 자리의 낱말 끝에 붙어 있어야 함 ("감사합니다 3:16" 같은 엉뚱한 것 빼기: 책 이름 앞 글자가 한글이면 약칭은 안 됨)
    const word = m[1].replace(/\s+/g, ""), full = bookName(r.book), ab = bookAbbr(r.book);
    const tail = [full, full.replace(/(서|기|복음)$/, ""), ab].filter(Boolean).find((n) => word.endsWith(n));
    if (!tail) continue;
    if (tail.length <= 2 && word.length > tail.length && !/^(성경|본문|말씀)/.test(word.slice(0, word.length - tail.length))) continue;
    const label = refLabel(r); if (seen.has(label)) continue;
    seen.add(label); out.push(r);
    if (out.length >= max) break;
  }
  return out;
}
