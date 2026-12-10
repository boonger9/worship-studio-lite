// 한글(hwp·hwpx) 주보를 원본 모양 그대로 틀로 쓰기
// 한글 파일을 브라우저 안에서 열고(rhwp, MIT, js/vendor/rhwp) {{표시}} 자리만 바꾼 뒤
// 쪽마다 그림으로 그려 PDF로 만들고, 고친 한글 파일(.hwp)도 함께 돌려줍니다.
// 서버나 한컴 프로그램이 필요 없고, 교회가 따로 손볼 것이 없습니다.
import init, { HwpDocument } from "./vendor/rhwp/rhwp.js";

export const isHwpName = (name) => /\.hwpx?$/i.test(String(name || ""));

let ready = null;
/** rhwp 준비 (처음 한 번, 약 11MB 내려받음. 그 뒤로는 브라우저가 기억) */
export function loadRhwp(wasm) {
  if (ready) return ready;
  if (!globalThis.measureTextWidth && typeof document !== "undefined") {
    // 글자 폭 재기 (rhwp가 줄 나눔을 계산할 때 씀)
    let ctx = null, last = "";
    globalThis.measureTextWidth = (font, text) => {
      if (!ctx) ctx = document.createElement("canvas").getContext("2d");
      if (font !== last) { ctx.font = font; last = font; }
      return ctx.measureText(text).width;
    };
  }
  ready = init({ module_or_path: wasm || new URL("./vendor/rhwp/rhwp_bg.wasm", import.meta.url) })
    .catch((e) => { ready = null; throw new Error("한글 파일 읽기 도구를 불러오지 못했습니다: " + (e.message || e)); });
  return ready;
}

export async function openHwp(bytes) {
  await loadRhwp();
  try { return new HwpDocument(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)); }
  catch (e) { throw new Error("한글 파일을 열지 못했습니다. 한글에서 다른 이름으로 저장(.hwp 또는 .hwpx)한 뒤 다시 올려 주세요. (" + (e.message || e) + ")"); }
}

/* hwpx(zip) 안의 파일 읽기: 압축 풀기는 브라우저 내장(DecompressionStream) */
async function unzip(bytes, want) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {};
  let e = bytes.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("hwpx 파일 모양이 아닙니다");
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true);
    const xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(bytes.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!want.test(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = bytes.subarray(start, start + size);
    out[name] = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  }
  return out;
}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unent = (t) => t.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) => k[0] === "#" ? String.fromCodePoint(k[1] === "x" ? parseInt(k.slice(2), 16) : +k.slice(1)) : ENT[k] ?? m);
/** 구역 XML → 문단 글자들 (글상자·표 칸 안의 문단도 하나씩, 문서 순서) */
function xmlParagraphs(xml) {
  const out = [], stack = [], re = /<(\/?)hp:(p|t)\b[^>]*?(\/?)>|<hp:(tab|lineBreak)\b[^>]*\/>|([^<]+)/g;
  let m, inT = false;
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) { if (inT && stack.length) stack[stack.length - 1].t += unent(m[5]); continue; }
    if (m[4]) { if (inT && stack.length) stack[stack.length - 1].t += m[4] === "tab" ? "\t" : "\n"; continue; }
    const close = m[1] === "/", self = m[3] === "/";
    if (m[2] === "p") {
      if (!close) { stack.push({ t: "", i: out.length }); out.push(""); if (self) out[stack.pop().i] = ""; }
      else { const p = stack.pop(); if (p) out[p.i] = p.t; }
    } else inT = !close && !self;
  }
  return out;
}
/** 문서의 모든 글줄 (글상자·표 칸 포함, 모든 쪽, 문서 순서) */
export async function hwpLines(doc) {
  const files = await unzip(doc.exportHwpx(), /^Contents\/section\d+\.xml$/);
  const td = new TextDecoder();
  return Object.keys(files).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]))
    .flatMap((k) => xmlParagraphs(td.decode(files[k])));
}

/** {{표시}} 이름들 */
export async function hwpFields(doc, lines) {
  const names = [], seen = new Set(), re = /\{\{\s*([^{}]{1,30}?)\s*\}\}/g;
  for (const line of lines || await hwpLines(doc)) { let m; while ((m = re.exec(line))) if (!seen.has(m[1])) { seen.add(m[1]); names.push(m[1]); } }
  return names;
}

const hits = (doc, q) => { try { return JSON.parse(doc.searchAllText(q, true, true)) || []; } catch (e) { return []; } };
/** 찾은 자리가 든 문단을 다루는 도구 (표 칸·글상자 안이든 본문이든 같은 모양으로) */
function para(doc, h) {
  const c = h.cellContext;
  if (c) {
    const a = [h.sec, c.parentPara, c.ctrlIdx, c.cellIdx, c.cellPara];
    return {
      len: () => doc.getCellParagraphLength(...a),
      text() { return doc.getTextInCell(...a, 0, this.len()); },
      ins: (o, t) => doc.insertTextInCell(...a, o, t),
      del: (o, n) => doc.deleteTextInCell(...a, o, n),
      lines: (o) => JSON.parse(doc.getLineInfoInCell(...a, o)).lineCount,
    };
  }
  return {
    len: () => doc.getParagraphLength(h.sec, h.para),
    text() { return doc.getTextRange(h.sec, h.para, 0, this.len()); },
    ins: (o, t) => doc.insertText(h.sec, h.para, o, t),
    del: (o, n) => doc.deleteText(h.sec, h.para, o, n),
    lines: (o) => JSON.parse(doc.getLineInfo(h.sec, h.para, o)).lineCount,
  };
}
const paraText = (doc, h) => para(doc, h).text();
/** 찾은 자리의 글자를 바꿈 (모양은 그 자리 글자 모양을 따름) */
function replaceAt(doc, h, len, text) {
  const p = para(doc, h), o = h.charOffset;
  if (!text) return void p.del(o, len);
  // 첫 글자 바로 뒤에 넣어 첫 글자의 모양(글꼴·크기·색·자간)을 이어받게 한 뒤, 원래 글자를 지움
  p.ins(o + 1, text);
  p.del(o, 1);
  if (len > 1) p.del(o + text.length, len - 1);
}

/**
 * 점선(·····) 줄 맞추기: 값 양옆의 점 개수를 늘리거나 줄여, 줄 수가 바뀌지 않고 줄 끝이 맞게.
 * at·n: 문단 안에서 값의 자리·길이, lines0: 바꾸기 전 줄 수
 */
const DOT = "·";
function fitDots(p, at, n, lines0) {
  const t = p.text();
  let l = at; while (l > 0 && t[l - 1] === " ") l--;
  let ls = l; while (ls > 0 && t[ls - 1] === DOT) ls--;
  let r = at + n; while (r < t.length && t[r] === " ") r++;
  let re = r; while (re < t.length && t[re] === DOT) re++;
  let L = l - ls, R = re - r;                // 왼쪽·오른쪽 점 개수
  if (L + R < 2) return;                     // 점선 줄이 아님
  const useL = L > 0, useR = R > 0;          // 원래 점이 있던 쪽만 고침
  const lines = () => p.lines(0);
  const delDot = (left) => { if (left) { p.del(l - 1, 1); l--; r--; re--; L--; } else { p.del(re - 1, 1); re--; R--; } };
  const addDot = (left) => { if (left) { p.ins(l, DOT); l++; r++; re++; L++; } else { p.ins(re, DOT); re++; R++; } };
  const side = (grow) => useL && useR ? (grow ? L <= R : L > R) : useL;
  for (let i = 0; i < 200 && lines() > lines0 && L + R > 2; i++) delDot(side(false));
  if (lines() > lines0) return;
  for (let i = 0; i < 200; i++) {            // 값이 짧아졌으면 점을 채워 줄 끝을 맞춤
    const left = side(true);
    addDot(left);
    if (lines() > lines0) { delDot(left); break; }
  }
}

const squash = (t) => String(t || "").replace(/[\s\u0000-\u001f\ufffc]+/g, "");
/** 글 안에서 q가 몇 번째로 나오는 자리인가 (0부터) */
const nth = (text, q, at) => { let k = 0, i = -1; while ((i = text.indexOf(q, i + 1)) >= 0 && i < at) k++; return k; };

/**
 * 표시 도우미: 이번 주 주보(doc)의 고른 자리를 {{이름}}으로 바꿈
 * marks: diffParagraphs가 준 [{ p, find, name }] (p는 hwpLines 기준 줄 번호)
 * 돌려줌: 바꾼 개수
 */
export function markHwp(doc, lines, marks) {
  const cur = lines.slice();          // 줄마다 지금 글자 (같은 줄에 표시가 여럿일 때)
  let done = 0;
  // 같은 줄은 뒤쪽 토막부터 (앞 글자 자리가 밀리지 않게)
  const order = marks.map((m) => ({ ...m, at: String(lines[m.p] || "").lastIndexOf(m.find) }))
    .filter((m) => m.find && m.at >= 0).sort((a, b) => a.p - b.p || b.at - a.at);
  const cache = new Map();
  for (const m of order) {
    const want = cur[m.p], key = squash(want);
    // 같은 글줄이 문서에 여러 번 있으면 몇 번째인지로 고름
    let k = 0; for (let j = 0; j < m.p; j++) if (squash(cur[j]) === key) k++;
    // 찾은 자리들을 문단별로 묶음 (같은 글줄인 문단만)
    const groups = new Map();
    for (const h of hits(doc, m.find)) {
      const g = h.sec + ":" + h.para + ":" + JSON.stringify(h.cellContext || null);
      if (!groups.has(g)) {
        let t = cache.get(g); if (t === undefined) { try { t = paraText(doc, h); } catch (e) { t = null; } cache.set(g, t); }
        groups.set(g, { t, list: [] });
      }
      groups.get(g).list.push(h);
    }
    const same = [...groups.entries()].filter(([, v]) => v.t != null && squash(v.t) === key);
    const pick = same[Math.min(k, same.length - 1)];
    if (!pick) continue;
    const h = pick[1].list[Math.min(nth(want, m.find, m.at), pick[1].list.length - 1)];
    const tag = "{{" + String(m.name).replace(/[{}]/g, "").slice(0, 30) + "}}";
    try { replaceAt(doc, h, h.length || m.find.length, tag); } catch (e) { continue; }
    cache.delete(pick[0]);
    cur[m.p] = want.slice(0, m.at) + tag + want.slice(m.at + m.find.length);
    done++;
  }
  return done;
}

/** {{이름}} 자리에 값 넣기. 채우지 않은 표시(fields 중 values에 없는 것)는 지움.
 *  여러 줄 값은 한 줄로 (한글 칸 모양을 지키려고. 여러 줄이 필요하면 광고1, 광고2…처럼 줄마다 표시) */
export function fillHwp(doc, values, fields = []) {
  const all = [...values];
  for (const f of fields) if (!values.some((v) => v[0] === f)) all.push([f, ""]);
  let n = 0;
  for (const [name, val] of all) {
    const v = String(val == null ? "" : val).replace(/\r/g, "").replace(/\s*\n\s*/g, " ");
    for (const q of ["{{" + name + "}}", "{{ " + name + " }}"]) {
      for (let guard = 0; guard < 50; guard++) {
        const h = hits(doc, q)[0]; if (!h) break;
        const p = para(doc, h);
        let lines0 = 1; try { lines0 = p.lines(0); } catch (e) {}
        replaceAt(doc, h, h.length || q.length, v);
        try { if (/·{2,}/.test(p.text())) fitDots(p, h.charOffset, v.length, lines0); } catch (e) {}
        n++;
      }
    }
  }
  return n;
}

/* ---------- 브라우저: 쪽 그림 → PDF ---------- */
let libP = null;
function loadPdfLib() {
  if (libP) return libP;
  libP = new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/pdf-lib.min.js", import.meta.url).href;
    s.onload = () => ok(window.PDFLib); s.onerror = () => { libP = null; bad(new Error("PDF 만들기 도구를 불러오지 못했습니다")); };
    document.head.appendChild(s);
  });
  return libP;
}

/** 쪽 하나를 canvas에 (scale 1 = 96dpi).
 *  SVG로 그려 그림으로 옮기는 쪽이 글자 자리가 더 정확함(글꼴이 없을 때 숫자가 겹치지 않음). 안 되면 canvas로 바로 그림 */
export async function renderPage(doc, i, scale = 1) {
  const c = document.createElement("canvas");
  try {
    const svg = doc.renderPageSvg(i);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const img = new Image(); img.src = url; await img.decode();
      const w = img.naturalWidth || +(svg.match(/width="([\d.]+)/) || [])[1], h = img.naturalHeight || +(svg.match(/height="([\d.]+)/) || [])[1];
      c.width = Math.round(w * scale); c.height = Math.round(h * scale);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      c.getContext("2d").getImageData(0, 0, 1, 1);   // 그림을 꺼낼 수 있는지 확인 (막히면 아래로)
      return c;
    } finally { URL.revokeObjectURL(url); }
  } catch (e) {
    doc.renderPageToCanvas(i, c, scale);
    return c;
  }
}

/** 모든 쪽을 그림으로 그려 PDF로 (인쇄용 약 250dpi) */
export async function hwpToPdf(doc, onProgress) {
  const { PDFDocument } = await loadPdfLib();
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const pdf = await PDFDocument.create();
  const n = doc.pageCount(), SCALE = 2.6;
  for (let i = 0; i < n; i++) {
    onProgress && onProgress(i + 1, n);
    const c = await renderPage(doc, i, SCALE);
    await new Promise((r) => setTimeout(r, 0));
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
    const img = await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const w = (c.width / SCALE) * 0.75, h = (c.height / SCALE) * 0.75;   // px(96dpi) → pt
    pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    c.width = c.height = 0;
  }
  return pdf.save();
}

/** 표시 도우미 결과에서 한글 파일 특유의 잡음(한 글자·쉼표·점선 조각) 빼기 */
export function cleanHwpDiffs(diffs) {
  const big = (t) => { const g = new Set(); t = t.replace(/\s+/g, ""); for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2)); return g; };
  return diffs.filter((d) => {
    const f = String(d.find || "").trim();
    if (!f || /^[\s·.,:;\-–~()\[\]'"‘’“”]+$/.test(f)) return false;
    return f.length >= 2 || /\d/.test(f);
  }).map((d) => {
    // 확실해 보이는 것만 미리 체크: 숫자·날짜끼리 바뀐 곳, 또는 앞뒤 글이 조금이라도 닮은 긴 글
    const f = String(d.find), b = String(d.before || "");
    const A = big(f), B = big(b);
    const sure = (/\d/.test(f) && /\d/.test(b)) || (f.length >= 4 && b.length >= 4 && [...A].some((g) => B.has(g)))
      || (f.replace(/\s/g, "").length >= 4 && /^(설교|설교제목|찬송|찬양|성경봉독|봉독|본문|대표기도|교독|성시교독)\d*$/.test(d.name));   // 짧은 조각("앞에서")은 빼고
    return { ...d, sure };
  });
}

/** base64 ↔ 바이트 (Apps Script와 주고받기) */
export const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export function toB64(bytes) {
  let s = ""; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
