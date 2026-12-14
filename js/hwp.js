// 한글(hwp·hwpx) 주보를 원본 모양 그대로 틀로 쓰기
// 한글 파일을 브라우저 안에서 열고(rhwp, MIT, js/vendor/rhwp) {{표시}} 자리만 바꾼 뒤
// 쪽마다 그림으로 그려 PDF로 만들고, 고친 한글 파일(.hwp)도 함께 돌려줍니다.
// 서버나 한컴 프로그램이 필요 없고, 교회가 따로 손볼 것이 없습니다.
import init, { HwpDocument } from "./vendor/rhwp/rhwp.js";
import { withFonts } from "./fonts.js";
export { planFonts, useFonts, saveChoice, FONTS, setTuned } from "./fonts.js";

export const isHwpName = (name) => /\.hwpx?$/i.test(String(name || ""));

let ready = null;
/** rhwp 준비 (처음 한 번, 약 11MB 내려받음. 그 뒤로는 브라우저가 기억) */
export function loadRhwp(wasm) {
  if (ready) return ready;
  if (!globalThis.measureTextWidth && typeof document !== "undefined") {
    // 글자 폭 재기 (rhwp가 줄 나눔을 계산할 때 씀)
    // 같은 글꼴·글자를 수없이 다시 재므로 기억해 둠 (글꼴을 새로 불러오면 hwpMeasureReset()으로 비움)
    let ctx = null, last = "", memo = new Map();
    globalThis.hwpMeasureReset = () => { memo = new Map(); };
    globalThis.measureTextWidth = (font, text) => {
      const k = font + "\u0001" + text; let w = memo.get(k);
      if (w !== undefined) return w;
      if (!ctx) ctx = document.createElement("canvas").getContext("2d");
      if (font !== last) { ctx.font = font; last = font; }
      w = ctx.measureText(text).width;
      if (memo.size > 300000) memo = new Map();
      memo.set(k, w); return w;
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
/** 구역 XML → 문단들 [{ t: 글자, box: 글상자 자리(없으면 null) }] (글상자·표 칸 안의 문단도 하나씩, 문서 순서) */
function xmlParagraphs(xml, sec) {
  const out = [], stack = [], boxes = [];
  const re = /<(\/?)hp:(p|t|rect|tbl)\b([^>]*?)(\/?)>|<hp:(pos|sz)\b([^>]*?)\/>|<hp:(tab|lineBreak)\b[^>]*\/>|([^<]+)/g;
  const attr = (a, k) => { const m = a.match(new RegExp("\\b" + k + '="(-?\\d+)"')); return m ? +m[1] : 0; };
  let m, inT = false;
  while ((m = re.exec(xml))) {
    if (m[8] !== undefined) { if (inT && stack.length) stack[stack.length - 1].t += unent(m[8]); continue; }
    if (m[7]) { if (inT && stack.length) stack[stack.length - 1].t += m[7] === "tab" ? "\t" : "\n"; continue; }
    if (m[5]) {   // 글상자의 크기·자리 (글상자 맨 끝쪽에 나옴)
      const bx = boxes[boxes.length - 1]; if (!bx || bx.tbl) continue;
      if (m[5] === "sz") { bx.w = attr(m[6], "width"); bx.h = attr(m[6], "height"); }
      else { bx.x = attr(m[6], "horzOffset"); bx.y = attr(m[6], "vertOffset"); bx.paper = /RelTo="(PAPER|PAGE)"/.test(m[6]) && !/treatAsChar="1"/.test(m[6]); }
      continue;
    }
    const close = m[1] === "/", self = m[4] === "/", tag = m[2];
    if (tag === "rect" || tag === "tbl") {
      if (self) continue;
      if (!close) boxes.push({ tbl: tag === "tbl", sec, n: 0 }); else boxes.pop();
    } else if (tag === "p") {
      const bx = boxes[boxes.length - 1];
      if (!close) { const item = { t: "", box: bx && !bx.tbl ? bx : null }; if (item.box) item.box.n++; stack.push(item); out.push(item); if (self) stack.pop(); }
      else stack.pop();
    } else inT = !close && !self;
  }
  return out;
}
async function hwpParas(doc) {
  const files = await unzip(doc.exportHwpx(), /^Contents\/section\d+\.xml$/);
  const td = new TextDecoder();
  return Object.keys(files).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]))
    .flatMap((k) => xmlParagraphs(td.decode(files[k]), parseInt(k.match(/\d+/)[0])));
}
/** 문서의 모든 글줄 (글상자·표 칸 포함, 모든 쪽, 문서 순서) */
export async function hwpLines(doc) { return (await hwpParas(doc)).map((x) => x.t); }

/**
 * 눈에 보이는 줄: 낱말마다 따로 놓인 작은 글상자들(예: "설 교" "·····" "질그릇" "속의" "보배")을
 * 같은 높이·가까운 자리끼리 이어 한 줄로. 나머지 문단은 그대로 한 줄.
 * 돌려줌: { lines(문단 글자들), rows: [{ text, pieces: [{ p(문단 번호), start, end, box }] }] }
 */
export async function hwpRows(doc) {
  const paras = await hwpParas(doc), lines = paras.map((x) => x.t);
  const loose = [], rows = [];
  paras.forEach((x, p) => {
    const b = x.box;
    if (b && b.paper && b.n === 1 && b.w && x.t.trim()) loose.push({ p, box: b, t: x.t.trim() });
    else rows.push({ key: p, pieces: [{ p, t: x.t, box: null }] });
  });
  loose.sort((u, v) => u.box.sec - v.box.sec || (u.box.y + u.box.h / 2) - (v.box.y + v.box.h / 2));
  const bands = [];
  for (const u of loose) {
    const cy = u.box.y + u.box.h / 2, last = bands[bands.length - 1];
    if (last && last.sec === u.box.sec && Math.abs(cy - last.cy) <= 300) last.items.push(u);
    else bands.push({ sec: u.box.sec, cy, items: [u] });
  }
  for (const band of bands) {
    band.items.sort((u, v) => u.box.x - v.box.x);
    let cur = null;
    for (const u of band.items) {
      const gap = cur ? u.box.x - cur.right : 0;
      // 4500 ≈ 16mm: 띄어 쓴 이름표("찬        양")는 잇고, 좌우 쪽은 나눔
      if (!cur || gap > 4500) { cur = { key: u.p, pieces: [], right: 0 }; rows.push(cur); }
      cur.pieces.push(u); cur.key = Math.min(cur.key, u.p); cur.right = Math.max(cur.right, u.box.x + u.box.w);
    }
  }
  rows.sort((r, q) => r.key - q.key);
  return {
    lines,
    rows: rows.map((r) => {
      let text = "";
      const pieces = r.pieces.map((u) => { if (text) text += " "; const start = text.length; text += u.t; return { p: u.p, t: u.t, start, end: text.length, box: u.box }; });
      return { text, pieces };
    }),
  };
}

const DOTS = /^[·.…\s]+$/;
/**
 * 줄(row) 단위로 찾은 바뀐 곳 → 문단(글상자) 단위 표시로
 * 여러 글상자에 걸치면 조각마다 책갈피를 달아 두고, 값을 넣을 때 알맹이 첫 글상자를 넓혀(양옆 점선 글상자 자리까지)
 * 그 안에 "점선 값 점선"을 넣고 나머지 글상자는 비움 → 값이 길어도 점선이 줄어들며 한 줄에 맞음
 */
export function rowMarks(rows, marks) {
  const out = [];
  for (const m of marks) {
    const row = rows[m.p]; if (!row) continue;
    const at = m.at != null ? m.at : row.text.indexOf(m.find), end = at + m.find.length;
    const ps = row.pieces;
    let i0 = ps.findIndex((u) => u.end > at), i1 = ps.length - 1;
    while (i1 > 0 && ps[i1].start >= end) i1--;
    if (i0 < 0 || i1 < i0) continue;
    if (ps.length === 1 || !ps[0].box) {          // 보통 문단: 그 안의 글자만
      out.push({ p: ps[0].p, find: m.find, at: at - ps[0].start, name: m.name });
      continue;
    }
    let l = i0, r = i1;
    while (l > 0 && DOTS.test(ps[l - 1].t)) l--;
    while (r < ps.length - 1 && DOTS.test(ps[r + 1].t)) r++;
    if (l === r && i0 === i1) {                    // 글상자 하나 안에서 끝남
      out.push({ p: ps[i0].p, find: m.find, at: Math.max(0, at - ps[i0].start), name: m.name, box: ps[i0].box });
      continue;
    }
    let host = i0; while (host < i1 && DOTS.test(ps[host].t)) host++;
    // 조각마다 책갈피: 알맹이 첫 조각 "{{이름}}", 나머지(양옆 점선 조각 포함) "{{이름}}#번호"
    // → 틀은 원본 그대로이고, 값이 바뀐 주에만 조각들을 합쳐 다시 씀 (fillHwp)
    for (let k = l; k <= r; k++) out.push({ p: ps[k].p, find: ps[k].t, at: 0, box: ps[k].box, name: m.name, bm: tagOf(m.name) + (k === host ? "" : "#" + (k - l + 1)), whole: true });
  }
  return out;
}

/** 문서에 쓰인 글꼴들 [{ name, alias, sample }] (쪽 그림에 실제로 쓰인 것만) */
export function docFonts(doc) {
  let plan = [];
  try { plan = (JSON.parse(doc.getDocumentFontSelectionPlan()).requests || []).map((r) => r.primary || []); } catch (e) { /* 없어도 됨 */ }
  const seen = new Map(), GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy)$/i;
  for (let i = 0; i < doc.pageCount(); i++) {
    const svg = doc.renderPageSvg(i);
    for (const m of svg.matchAll(/<text\b[^>]*font-family="([^"]*)"[^>]*>([^<]*)</g)) {
      const name = unent(m[1]).split(",")[0].trim().replace(/^['"]|['"]$/g, "");
      if (!name || GENERIC.test(name)) continue;
      if (!seen.has(name)) seen.set(name, { name, alias: [...new Set(plan.filter((p) => p.includes(name)).flat())].filter((n) => n !== name), sample: "" });
      const f = seen.get(name); if (f.sample.length < 12) f.sample += unent(m[2]).replace(/\s+/g, "");
    }
  }
  return [...seen.values()];
}

/** {{표시}} 이름들 */
export async function hwpFields(doc, lines) {
  const names = [], seen = new Set(), re = /\{\{\s*([^{}]{1,30}?)\s*\}\}/g;
  for (const line of lines || await hwpLines(doc)) { let m; while ((m = re.exec(line))) if (!seen.has(m[1])) { seen.add(m[1]); names.push(m[1]); } }
  for (const n of bookmarkFields(doc)) if (!seen.has(n)) { seen.add(n); names.push(n); }
  return names;
}

const hits = (doc, q) => { try { return JSON.parse(doc.searchAllText(q, true, true)) || []; } catch (e) { return []; } };
/** 찾은 자리가 든 문단을 다루는 도구 (표 칸·글상자 안이든 본문이든 같은 모양으로) */
function para(doc, h) {
  const c = h.cellContext;
  if (c && c.path) {
    // 표 칸 안의 표·글상자 (겹친 자리): 경로(path)로 다루는 rhwp 기능을 씀
    const s = h.sec, pp = c.parentPara, pj = JSON.stringify(c.path), cpi = c.cellPara;
    const rect = (o) => JSON.parse(doc.getCursorRectByPath(s, pp, pj, o));
    return {
      doc, h,
      len: () => doc.getCellParagraphLengthByPath(s, pp, pj),
      text() { return doc.getTextInCellByPath(s, pp, pj, 0, this.len()); },
      ins: (o, t) => doc.insertTextInCellByPath(s, pp, pj, o, t),
      del: (o, n) => doc.deleteTextInCellByPath(s, pp, pj, o, n),
      lines() {   // 줄 수 = 선택 네모들의 서로 다른 높이 수
        const n = this.len(); if (!n) return 1;
        const r = JSON.parse(doc.getSelectionRectsInCellByPath(s, pp, pj, cpi, 0, cpi, n));
        return new Set((Array.isArray(r) ? r : r.rects || []).map((q) => Math.round(q.y))).size || 1;
      },
      xAt: (o) => rect(o).x,
      yAt: (o) => rect(o).y,
      rect,
      sel: (a, e) => JSON.parse(doc.getSelectionRectsInCellByPath(s, pp, pj, cpi, a, cpi, e)),
      props: () => JSON.parse(doc.getCellParaPropertiesAtByPath(s, pp, pj)),
      charAt: (o) => JSON.parse(doc.getCellCharPropertiesAtByPath(s, pp, pj, o)),
      fmt: (a, e, o) => doc.applyCharFormatInCellByPath(s, pp, pj, a, e, JSON.stringify(o)),
      setProps: (o) => doc.applyParaFormatInCellByPath(s, pp, pj, JSON.stringify(o)),
    };
  }
  if (c) {
    const a = [h.sec, c.parentPara, c.ctrlIdx, c.cellIdx, c.cellPara];
    return {
      doc, h,
      len: () => doc.getCellParagraphLength(...a),
      text() { return doc.getTextInCell(...a, 0, this.len()); },
      ins: (o, t) => doc.insertTextInCell(...a, o, t),
      del: (o, n) => doc.deleteTextInCell(...a, o, n),
      lines: (o) => JSON.parse(doc.getLineInfoInCell(...a, o)).lineCount,
      xAt: (o) => JSON.parse(doc.getCursorRectInCell(...a, o)).x,
      yAt: (o) => JSON.parse(doc.getCursorRectInCell(...a, o)).y,
      rect: (o) => JSON.parse(doc.getCursorRectInCell(...a, o)),
      sel: (s, e) => JSON.parse(doc.getSelectionRectsInCell(a[0], a[1], a[2], a[3], a[4], s, a[4], e)),
      props: () => JSON.parse(doc.getCellParaPropertiesAt(...a)),
      charAt: (o) => JSON.parse(doc.getCellCharPropertiesAt(...a, o)),
      fmt: (s, e, o) => doc.applyCharFormatInCell(...a, s, e, JSON.stringify(o)),
      setProps: (o) => doc.applyParaFormatInCell(...a, JSON.stringify(o)),
    };
  }
  return {
    doc, h,
    len: () => doc.getParagraphLength(h.sec, h.para),
    text() { return doc.getTextRange(h.sec, h.para, 0, this.len()); },
    ins: (o, t) => doc.insertText(h.sec, h.para, o, t),
    del: (o, n) => doc.deleteText(h.sec, h.para, o, n),
    lines: (o) => JSON.parse(doc.getLineInfo(h.sec, h.para, o)).lineCount,
    xAt: (o) => JSON.parse(doc.getCursorRect(h.sec, h.para, o)).x,
    yAt: (o) => JSON.parse(doc.getCursorRect(h.sec, h.para, o)).y,
    rect: (o) => JSON.parse(doc.getCursorRect(h.sec, h.para, o)),
    sel: (s, e) => JSON.parse(doc.getSelectionRects(h.sec, h.para, s, h.para, e)),
    props: () => JSON.parse(doc.getParaPropertiesAt(h.sec, h.para)),
    charAt: (o) => JSON.parse(doc.getCharPropertiesAt(h.sec, h.para, o)),
    fmt: (s, e, o) => doc.applyCharFormat(h.sec, h.para, s, e, JSON.stringify(o)),
    setProps: (o) => doc.applyParaFormat(h.sec, h.para, JSON.stringify(o)),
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

/** 문단이 지금 몇 줄이고 끝이 어디인지 (점선 맞추기의 기준) */
function measure(p) {
  try { const n = p.len(); return { lines: p.lines(0), x: p.xAt(n) }; } catch (e) { return null; }
}
/**
 * 점선(·····) 줄 맞추기: 값 양옆의 점 개수를 늘리거나 줄여, 줄 수와 줄 끝 자리(ref.x)가 바꾸기 전과 같게.
 * → 오른쪽의 "다 같 이", "인 도 자" 같은 글이 늘 같은 자리에 옴. (점선은 줄바꿈이 안 되어 넘쳐도 한 줄로 보이므로 줄 끝 자리로 잼)
 * at·n: 문단 안에서 값의 자리·길이
 */
const DOT = "·";
function fitDots(p, at, n, ref) {
  if (!ref) return;
  const t = p.text();
  let l = at; while (l > 0 && t[l - 1] === " ") l--;
  let ls = l; while (ls > 0 && t[ls - 1] === DOT) ls--;
  let r = at + n; while (r < t.length && t[r] === " ") r++;
  // 값 뒤에 ')' ']' 같은 한두 글자가 남아 있어도 그 뒤 점선을 오른쪽 점으로 봄 (예: 찬송 "370장[...]")
  { let q = r; while (q < t.length && q - r < 2 && t[q] !== DOT && t[q] !== " ") q++; let q2 = q; while (q2 < t.length && t[q2] === " ") q2++; if (q > r && t[q2] === DOT) r = q2; }
  let re = r; while (re < t.length && t[re] === DOT) re++;
  let L = l - ls, R = re - r;                // 왼쪽·오른쪽 점 개수
  if (L + R < 2) return;                     // 점선 줄이 아님
  const useL = L > 0, useR = R > 0;          // 원래 점이 있던 쪽만 고침
  // 새로 넣는 점은 이 줄에 가장 많은 점 모양(장평·자간)을 따름 → 점 간격이 한쪽만 촘촘해지지 않게
  let dotFmt = null;
  try {
    const cnt = new Map();
    for (const i of [...Array(L).keys()].map((k) => ls + k).concat([...Array(R).keys()].map((k) => r + k))) {
      const c = p.charAt(i), k = ((c.ratios || [100])[0]) + "|" + ((c.spacings || [0])[0]);
      cnt.set(k, (cnt.get(k) || 0) + 1);
    }
    const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) { const [rt, sp] = best[0].split("|").map(Number); dotFmt = { ratios: Array(7).fill(rt), spacings: Array(7).fill(sp) }; }
  } catch (e) { dotFmt = null; }
  const shapeDot = (i) => { if (dotFmt) try { p.fmt(i, i + 1, dotFmt); } catch (e) { /* 그대로 */ } };
  const over = () => { const m = measure(p); return !m || m.lines > ref.lines || m.x > ref.x + 0.15; };
  let v0 = at;                               // 값의 시작 자리 (왼쪽 점이 줄고 늘면 따라 움직임)
  const delDot = (left) => { if (left) { p.del(l - 1, 1); l--; r--; re--; L--; v0--; } else { p.del(re - 1, 1); re--; R--; } };
  const addDot = (left) => { if (left) { p.ins(l, DOT); shapeDot(l); l++; r++; re++; L++; v0++; } else { p.ins(re, DOT); shapeDot(re); re++; R++; } };
  const side = (grow) => useL && useR ? (grow ? L <= R : L > R) : useL;
  // 점 하나의 폭을 재서 한 번에 여러 개 넣고 빼기 (자리 재기가 느려서 하나씩 재면 몇 초 걸림)
  const endX = () => { const m = measure(p); return m && m.lines <= ref.lines ? m.x : Infinity; };
  let x = endX();
  if (x > ref.x + 0.15 && L + R > 2) {
    delDot(side(false)); const x1 = endX(), w = x - x1; x = x1;
    if (w > 0.3 && isFinite(x)) { let k = Math.ceil((x - ref.x - 0.15) / w) - 1; while (k-- > 0 && L + R > 2) delDot(side(false)); x = endX(); }
  } else if (x < ref.x) {
    addDot(side(true)); const x1 = endX(), w = x1 - x; x = x1;
    if (w > 0.3 && isFinite(x)) { let k = Math.floor((ref.x + 0.15 - x) / w) - 1; while (k-- > 0) addDot(side(true)); x = endX(); }
  }
  for (let i = 0; i < 300 && x > ref.x + 0.15 && L + R > 2; i++) { delDot(side(false)); x = endX(); }
  if (over()) { squeeze(p, v0, n, over); if (over()) return; }   // 점을 다 줄여도 길면 글자 폭(장평)·자간을 줄여 맞춤
  for (let i = 0; i < 300; i++) {            // 값이 짧아졌으면 점을 채워 줄 끝을 맞춤
    const left = side(true);
    addDot(left);
    if (over()) { delDot(left); break; }
  }
  // 점 하나보다 작은 남은 틈: 점 몇 개의 자간을 1% 넓혀 줄 끝을 원래 자리에 딱 맞춤 (몇 개인지는 반씩 나눠 찾음)
  const [a0, a1] = useR ? [r, re] : [l - L, l];
  if (a1 <= a0) return;
  let s0 = 0; try { s0 = (p.charAt(a0).spacings || [0])[0]; } catch (e) { return; }
  const all = (v) => Array(7).fill(v);
  try {
    for (let lv = 1; lv <= 3; lv++) {
      const set = (c) => { if (c > 0) p.fmt(a0, a0 + c, { spacings: all(s0 + lv) }); if (c < a1 - a0) p.fmt(a0 + c, a1, { spacings: all(s0 + lv - 1) }); };
      let lo = 0, hi = a1 - a0;
      set(hi); if (!over()) { if (lv < 3) continue; return; }
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; set(mid); if (over()) hi = mid; else lo = mid; }
      set(lo); return;
    }
  } catch (e) { /* 그대로 */ }
}

/** 값이 너무 길 때: 한글에서 손으로 하듯 그 글자들의 장평(글자 폭)을 80%까지, 그래도 길면 자간을 -10%까지 줄임 */
function squeeze(p, at, n, over) {
  if (!(n > 0)) return;
  let c; try { c = p.charAt(at); } catch (e) { return; }
  const r0 = (c.ratios || [100])[0], s0 = (c.spacings || [0])[0], all = (v) => Array(7).fill(v);
  try {
    let r = r0, sp = s0;
    while (over() && r > Math.min(r0, 80)) p.fmt(at, at + n, { ratios: all(--r) });
    while (over() && sp > Math.min(s0, -10)) p.fmt(at, at + n, { spacings: all(--sp) });
    // 1%씩 줄이면 한 번에 몇 px씩 줄어듦 → 앞 글자부터 하나씩 1% 되돌려 줄 끝을 원래 자리에 딱 맞춤
    if (!over() && (r < r0 || sp < s0)) {
      const key = sp < s0 ? "spacings" : "ratios", back = sp < s0 ? sp + 1 : r + 1, now = sp < s0 ? sp : r;
      for (let i = at; i < at + n; i++) { p.fmt(i, i + 1, { [key]: all(back) }); if (over()) { p.fmt(i, i + 1, { [key]: all(now) }); break; } }
    }
  } catch (e) { /* 그대로 */ }
}

const squash = (t) => String(t || "").replace(/[\s\u0000-\u001f\ufffc]+/g, "");
/** 글 안에서 q가 몇 번째로 나오는 자리인가 (0부터) */
const nth = (text, q, at) => { let k = 0, i = -1; while ((i = text.indexOf(q, i + 1)) >= 0 && i < at) k++; return k; };

/**
 * 표시 도우미: 이번 주 주보(doc)의 고른 자리에 이름 붙은 블록 책갈피("{{이름}}")를 닮.
 * 글자는 하나도 바꾸지 않음 → 틀이 이번 주 주보와 똑같고, 값이 같으면 결과도 원본과 똑같음.
 * (한글 프로그램에서도 [입력 → 책갈피]로 보이고, 블록을 잡아 같은 이름으로 직접 달아도 됨)
 * marks: diffParagraphs가 준 [{ p, find, name }] (p는 hwpLines 기준 줄 번호)
 * 돌려줌: 바꾼 개수
 */
export function markHwp(doc, lines, marks) {
  const cur = lines.slice();
  let done = 0;
  // 같은 줄은 뒤쪽 토막부터 (앞 글자 자리가 밀리지 않게)
  const order = marks.map((m) => ({ ...m, at: m.at != null && String(lines[m.p] || "").startsWith(m.find, m.at) ? m.at : String(lines[m.p] || "").lastIndexOf(m.find) }))
    .filter((m) => m.find && m.at >= 0);
  const cache = new Map();
  for (const m of order) {
    if (m.box) { if (markBox(doc, m)) done++; continue; }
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
    if (!addMark(doc, h, h.charOffset, h.charOffset + (h.length || m.find.length), tagOf(m.name))) continue;
    done++;
  }
  return done;
}

/** 글상자 하나를 자리(x·y)로 찾아 표시: whole이 있으면 글상자 글 전체를 바꾸고, grow가 있으면 글상자를 넓힘 */
/** 글(find)이 든 글상자 가운데 자리(box.x·y)가 가장 가까운 것 */
function locate(doc, find, box, exact) {
  const key = squash(find);
  let best = null, bd = Infinity;
  for (const h of hits(doc, find)) {
    const c = h.cellContext; if (!c) continue;
    let t, sp; try { t = paraText(doc, h); sp = JSON.parse(doc.getShapeProperties(h.sec, c.parentPara, c.ctrlIdx)); } catch (e) { continue; }
    if (exact ? squash(t) !== key : !squash(t).includes(key)) continue;
    const d = Math.abs(sp.horzOffset - box.x) + Math.abs(sp.vertOffset - box.y) + (h.sec === box.sec ? 0 : 1e9);
    if (d < bd) { bd = d; best = { h, sp }; }
  }
  return best;
}
function markBox(doc, m) {
  const best = locate(doc, m.find, m.box, !!m.whole);
  if (!best) return false;
  const { h } = best;
  try {
    const p = para(doc, h);
    return m.whole ? addMark(doc, h, 0, p.len(), m.bm) : addMark(doc, h, h.charOffset, h.charOffset + (h.length || m.find.length), tagOf(m.name));
  } catch (e) { return false; }
}

/* ---------- 책갈피 표시 ---------- */
const tagOf = (name) => "{{" + String(name).replace(/[{}]/g, "").trim().slice(0, 30) + "}}";
const placeOf = (h) => { const c = h.cellContext; return c ? { section: h.sec, para: c.parentPara, cellPath: [[c.ctrlIdx, c.cellIdx, c.cellPara]] } : { section: h.sec, para: h.para, cellPath: [] }; };
function addMark(doc, h, start, end, name) {
  if (!(end > start)) return false;
  let y0 = null; try { y0 = para(doc, h).yAt(0); } catch (e) { /* 못 잼 */ }
  try {
    const ok = !!JSON.parse(doc.addBlockBookmark(JSON.stringify(placeOf(h)), start, h.cellContext ? h.cellContext.cellPara : h.para, end, name)).ok;
    if (ok && y0 != null) (doc.__y0 || (doc.__y0 = new Map())).set(name, y0);
    return ok;
  } catch (e) { return false; }
}
/**
 * 표시한 틀을 파일로. 책갈피를 단 문단은 다시 줄을 계산하면서 한글보다 1px 남짓 위아래로 움직일 수 있어,
 * 원래 높이와의 차이를 책갈피 이름 끝("@1.32")에 적어 두고 주보를 만들 때 그만큼 되돌림
 */
export async function templateBytes(doc, hwpx) {
  const out = () => hwpx ? doc.exportHwpx() : doc.exportHwp();
  const y0 = doc.__y0; if (!y0 || !y0.size) return out();
  const t = new HwpDocument(out());
  try {
    let list = []; try { list = JSON.parse(t.getBookmarks()) || []; } catch (e) { /* 없음 */ }
    for (const b of list) {
      if (!y0.has(b.name)) continue;
      const m = marksOf(t).find((x) => x.name === b.name); if (!m) continue;
      let d = 0; try { d = y0.get(b.name) - para(t, m.h).yAt(0); } catch (e) { continue; }
      if (Math.abs(d) >= 0.05) try { t.renameBookmarkAt(JSON.stringify(b.place), b.ctrlIdx, b.name + "@" + d.toFixed(2)); } catch (e) { /* 이름 그대로 */ }
    }
    return hwpx ? t.exportHwpx() : t.exportHwp();
  } finally { t.free && t.free(); }
}
/** 우리 표시 책갈피들 [{ name: "{{이름}}" 또는 "{{이름}}#2", h, start, end }] (한 문단 안의 블록만) */
function marksOf(doc) {
  let list = []; try { list = JSON.parse(doc.getBookmarks()) || []; } catch (e) { return []; }
  return list.filter((b) => b.kind === "block" && /^\{\{.+\}\}(#\d+)?(@-?[\d.]+)?$/.test(b.name) && b.place && (b.place.cellPath || []).length <= 1).map((b) => {
    const cp = (b.place.cellPath || [])[0];
    const h = cp ? { sec: b.place.section, para: b.place.para, cellContext: { parentPara: b.place.para, ctrlIdx: cp[0], cellIdx: cp[1], cellPara: cp[2] } } : { sec: b.place.section, para: b.place.para };
    const endPara = cp ? cp[2] : b.place.para;
    const dy = +((b.name.match(/@(-?[\d.]+)$/) || [])[1] || 0);
    return b.endPara != null && b.endPara !== endPara ? null : { name: b.name.replace(/@-?[\d.]+$/, ""), h, start: b.start, end: b.end, dy };
  }).filter(Boolean);
}
/** 책갈피로 단 표시 이름들 */
export function bookmarkFields(doc) {
  return [...new Set(marksOf(doc).filter((b) => !/#\d+$/.test(b.name)).map((b) => b.name.slice(2, -2)))];
}

/** 고치기 전 문단의 높이(첫 줄 y)를 기억 → settleHwp가 고친 뒤 같은 높이로 되돌림 */
function remember(doc, h, dy = 0) {
  if (doc.__quick) return null;   // 미리보기: 줄 높이 맞춤을 안 하니 잴 필요 없음
  const T = doc.__targets || (doc.__targets = new Map());
  const key = JSON.stringify([h.sec, h.para, h.cellContext || null]);
  if (T.has(key)) return T.get(key);
  try { T.set(key, { h, y: para(doc, h).yAt(0) + dy, off: 0 }); } catch (e) { /* 못 잼 */ }
  return T.get(key);
}
/**
 * 값을 넣어 줄을 다시 계산한 문단은 한글이 저장해 둔 높이와 1px 남짓 다를 수 있음 → 문단 위 간격으로 원래 높이에 맞춤.
 * 쪽 그림(PDF)을 그리기 직전에 부름. 한글 파일(.hwp)은 이것을 하기 전에 저장(한글이 알아서 다시 계산함)
 */
/**
 * 탭 자리 바로잡기 (그림 그리기용).
 * rhwp는 글상자 문단의 탭 자리가 '글상자 안쪽 너비'보다 멀면 그 탭 자리를 버리고 기본 탭(몇 글자 간격)으로 그림.
 * 한글은 그 탭 자리를 그대로 씀 → 새벽기도 표처럼 탭으로 줄 맞춘 칸이 앞 칸에 붙어 보임.
 * 고치기: 그런 글상자(왼쪽 정렬, 테두리·배경 없음)는 탭 자리가 들어갈 만큼만 너비를 늘리고 그 문단을 다시 배치.
 * (보이는 모습은 한글과 같아짐. 어느 교회 주보든 같은 방식으로 맞음) 돌려줌: 고친 문단 수
 */
export function fixTabs(doc) {
  const seen = new Set(), todo = [];
  for (let pg = 0; pg < doc.pageCount(); pg++) {
    let L; try { L = JSON.parse(doc.getPageTextLayout(pg)).runs || []; } catch (e) { continue; }
    for (const r of L) {
      const cp = r.cellPath || [];
      if (cp.length !== 1 || !r.text.includes("\t")) continue;
      const k = [r.secIdx, r.parentParaIdx, cp[0].controlIndex, cp[0].cellIndex, cp[0].cellParaIndex].join("|");
      if (seen.has(k)) continue; seen.add(k);
      todo.push({ sec: r.secIdx, para: r.parentParaIdx, cellContext: { parentPara: r.parentParaIdx, ctrlIdx: cp[0].controlIndex, cellIdx: cp[0].cellIndex, cellPara: cp[0].cellParaIndex } });
    }
  }
  let n = 0;
  for (const h of todo) {
    try {
      const c = h.cellContext;
      const sp = JSON.parse(doc.getShapeProperties(h.sec, c.parentPara, c.ctrlIdx));
      if (sp.lineType || sp.borderWidth) continue;          // 테두리가 보이면 늘리지 않음
      if (sp.fillType && sp.fillType !== "none") continue;
      const pp = JSON.parse(doc.getCellParaPropertiesAt(h.sec, c.parentPara, c.ctrlIdx, c.cellIdx, c.cellPara));
      if (!/^(left|justify)$/.test(pp.alignment || "left")) continue;
      const stops = (pp.tabStops || []).map((t) => t.position / 2);
      if (!stops.length) continue;
      const need = Math.ceil(Math.max(...stops) + (pp.marginLeftRaw || 0) + (pp.marginRightRaw || 0) + (sp.tbMarginLeft || 0) + (sp.tbMarginRight || 0)) + 75;
      if (!(sp.width < need)) continue;
      remember(doc, h);
      (doc.__origW || (doc.__origW = new Map())).set(hkeyOf(h), sp.width);
      doc.setShapeProperties(h.sec, c.parentPara, c.ctrlIdx, JSON.stringify({ width: need }));
      const p = para(doc, h); p.ins(0, " "); p.del(0, 1);   // 그 문단을 다시 배치하게
      n++;
    } catch (e) { /* 표 칸 등은 건너뜀 */ }
  }
  return n;
}

export function settleHwp(doc) {
  fixTabs(doc);
  const T = doc.__targets; if (!T) return 0;
  let n = 0;
  // get(): 지금 값, set(v): 바꿈 → y가 목표에 가까워지도록 몇 번 고쳐 봄 (값과 움직임이 비례한다고 보고 고쳐 잼). 나빠지면 되돌림
  const tune = (p, y, get, set, rate) => {
    const start = get(), err0 = Math.abs(y - p.y());
    for (let k = 0; k < 4; k++) {
      const y0 = p.y(), d = y - y0; if (Math.abs(d) < 0.05) break;
      const cur = get(), want = Math.max(0, Math.round(cur + d / rate)); if (want === cur) break;
      set(want); n++;
      const moved = p.y() - y0; if (Math.abs(moved) < 0.01) break;
      rate = moved / (want - cur); if (!(rate > 0)) break;
    }
    if (Math.abs(y - p.y()) > err0) set(start);
  };
  for (const { h, y, off } of T.values()) {
    try {
      const p = para(doc, h), c = h.cellContext;
      p.y = () => p.yAt(Math.min(off || 0, p.len()));   // 값의 첫 글자 높이로 잼
      if (Math.abs(y - p.y()) < 0.05) continue;
      let sp = null, box = false;
      if (c && !c.path && c.cellPara === 0) {
        try { doc.getTableDimensions(h.sec, c.parentPara, c.ctrlIdx); } catch (e) { try { sp = JSON.parse(doc.getShapeProperties(h.sec, c.parentPara, c.ctrlIdx)); box = sp && "tbMarginTop" in sp; } catch (e2) { /* 글상자 아님 */ } }
      }
      if (box) {   // 글상자 첫 문단: 글상자 안쪽 위 여백으로 (테두리는 그대로)
        const get = () => JSON.parse(doc.getShapeProperties(h.sec, c.parentPara, c.ctrlIdx)), put = (o) => doc.setShapeProperties(h.sec, c.parentPara, c.ctrlIdx, JSON.stringify({ ...get(), ...o }));
        tune(p, y, () => get().tbMarginTop, (v) => put({ tbMarginTop: v }), 1 / 75);
        // 위로 올려야 하는데 여백이 0이면: 테두리·배경 없는 글상자만 글상자째 올림
        if (Math.abs(y - p.y()) >= 0.05 && !sp.lineType && !sp.borderWidth && (!sp.fillType || sp.fillType === "none")) {
          const base = sp.vertOffset - 100000;
          tune(p, y, () => get().vertOffset - base, (v) => put({ vertOffset: base + v }), 1 / 75);
        }
      } else {     // 그 밖: 문단 위 간격으로
        tune(p, y, () => p.props().spacingBeforeRaw || 0, (v) => p.setProps({ spacingBefore: v }), 1 / 150);
      }
    } catch (e) { /* 이 문단은 그대로 */ }
  }
  doc.__targets = null;
  return n;
}

/** 책갈피 표시마다 지금 들어 있는 글 { 이름: 글 } (틀을 만든 주의 값 → 다음 주에 이어 씀) */
export function hwpFieldValues(doc) {
  const list = marksOf(doc), out = {};
  for (const name of bookmarkFields(doc)) {
    const tag = "{{" + name + "}}", main = list.find((b) => b.name === tag), more = list.filter((b) => b.name.startsWith(tag + "#"));
    try {
      const txt = (b) => para(doc, b.h).text().slice(b.start, b.end);
      if (!more.length) { out[name] = txt(main); continue; }
      const parts = [main, ...more].map((b) => { const c = b.h.cellContext; let sp = { horzOffset: 0, width: 0 }; try { sp = JSON.parse(doc.getShapeProperties(b.h.sec, c.parentPara, c.ctrlIdx)); } catch (e) { /* 순서만 */ } return { t: txt(b).trim(), sp }; })
        .sort((x, y) => x.sp.horzOffset - y.sp.horzOffset).filter((x) => x.t && !DOTS.test(x.t));
      // 붙어 있는 글상자는 붙여서, 떨어진 것은 한 칸 띄워서
      out[name] = parts.reduce((a, x, i) => !i ? x.t : a + (x.sp.horzOffset - (parts[i - 1].sp.horzOffset + parts[i - 1].sp.width) > GAP ? " " : "") + x.t, "");
    } catch (e) { /* 건너뜀 */ }
  }
  return out;
}
const GAP = 150;   // 1/7200인치 (2px)

/** 한 문단 안의 start~end 글을 v로: 앞뒤로 같은 글자는 그대로 두고(글자 모양 그대로) 다른 가운데만 바꿈 */
function editRange(doc, h, start, end, v) {
  const p = para(doc, h), old = p.text().slice(start, end);
  if (old === v) return false;
  let a = 0; while (a < old.length && a < v.length && old[a] === v[a]) a++;
  let z = 0; while (z < old.length - a && z < v.length - a && old[old.length - 1 - z] === v[v.length - 1 - z]) z++;
  const mid = v.slice(a, v.length - z), oldMid = old.length - a - z, at = start + a;
  if (oldMid > 0) replaceAt(doc, { ...h, charOffset: at }, oldMid, mid);
  else if (mid) p.ins(at, mid);
  return true;
}
/** 책갈피 표시 하나에 값 넣기 (점선 줄이면 줄 끝을 원래 자리에) */
function fillMark(doc, b, v) {
  const p = para(doc, b.h);
  if (p.text().slice(b.start, b.end) === v) return;
  remember(doc, b.h, b.dy);
  const ref = measure(p);
  if (!editRange(doc, b.h, b.start, b.end, v)) return;
  keepLines(p, b.start, v.length, ref);
}
/** 값을 넣은 뒤: 점선 줄이면 점선으로 줄 끝을 맞추고, 아니면 줄 수가 늘지 않게(표 칸이 커져 아래가 밀리지 않게) 장평·자간을 줄임 */
function keepLines(p, at, n, ref) {
  try {
    if (/·{2,}/.test(p.text())) return fitDots(p, at, n, ref);
    if (!ref) return;
    const lim = edgeOf(p, rightLimit(p));   // 글상자 오른쪽 끝·원래 주보 글의 오른쪽 끝을 넘으면(탭 칸 등) 그 안에 들게
    const bad = () => { const m = measure(p); return !m || m.lines > ref.lines || (lim != null && m.x > Math.max(lim, ref.x) + 0.5); };
    if (bad()) squeeze(p, at, n, bad);
  } catch (e) { /* 그대로 */ }
}
/** 원래 주보에서 글이 닿은 가장 오른쪽(쪽 왼쪽 단·오른쪽 단 따로). 처음 열 때(keepMarks) 잼 → 값이 길어져도 종이 바깥 여백으로 나가지 않게 */
function inkEdges(doc) {
  if (doc.__ink !== undefined) return;
  doc.__ink = null;
  try {
    let W = 0; const L = [];
    for (let pg = 0; pg < doc.pageCount(); pg++) { const cs = pageChars(doc, pg); for (const c of cs) if (c.ch.trim()) { L.push(c); W = Math.max(W, c.x + c.w); } }
    const mid = W / 2; let l = 0, r = 0;
    for (const c of L) { const e = c.x + c.w; if (c.x >= mid) r = Math.max(r, e); else if (e <= mid) l = Math.max(l, e); }
    doc.__ink = { mid, l, r };
  } catch (e) { doc.__ink = null; }
}
function edgeOf(p, lim) {
  const k = p.doc.__ink; if (!k) return lim;
  let x0; try { x0 = p.xAt(0); } catch (e) { return lim; }
  const e = x0 >= k.mid ? k.r : k.l; if (!(e > x0)) return lim;
  return lim == null ? e : Math.min(lim, e);
}
/** 글상자 문단의 오른쪽 끝(쪽 그림 px). 종이 기준 글상자만 (fixTabs가 넓히기 전 너비로) */
function rightLimit(p) {
  const c = p.h && p.h.cellContext; if (!c || c.path) return null;
  try {
    const sp = JSON.parse(p.doc.getShapeProperties(p.h.sec, c.parentPara, c.ctrlIdx));
    if (sp.horzRelTo !== "Paper") return null;
    const w = (p.doc.__origW && p.doc.__origW.get(hkeyOf(p.h))) || sp.width;
    let mr = 0; try { mr = p.props().marginRightRaw || 0; } catch (e) { /* 없음 */ }
    return (sp.horzOffset + w - (sp.tbMarginRight || 0) - mr) / 75;
  } catch (e) { return null; }
}
/** 여러 글상자에 걸친 표시: 값이 바뀐 주에만 알맹이 글상자를 넓혀 "점선 값 점선"으로, 나머지는 비움 */
function fillBoxes(doc, main, more, v, force) {
  const parts = [main, ...more].map((b) => {
    const c = b.h.cellContext, p = para(doc, b.h);
    let sp = null; try { sp = JSON.parse(doc.getShapeProperties(b.h.sec, c.parentPara, c.ctrlIdx)); } catch (e) { /* 표 칸 등 */ }
    return { b, c, p, sp, t: p.text() };
  });
  if (parts.some((x) => !x.c || !x.sp)) return fillMark(doc, main, v);
  parts.sort((x, y) => x.sp.horzOffset - y.sp.horzOffset);
  const core = parts.filter((x) => !DOTS.test(x.t));
  if (!force && squash(core.map((x) => x.t).join(" ")) === squash(v)) return;     // 같은 값이면 손대지 않음 (원본 그대로)
  const host = parts.find((x) => x.b === main), hi = parts.indexOf(host);
  const dotsL = parts.slice(0, hi).filter((x) => DOTS.test(x.t)), dotsR = parts.slice(hi + 1).filter((x) => DOTS.test(x.t));
  const dl = dotsL.map((x) => x.t).join("").replace(/\s/g, ""), dr = dotsR.map((x) => x.t).join("").replace(/\s/g, "");
  // 점선 조각의 글자 모양(가는 글꼴), 원래 줄 끝 자리(맨 오른쪽 조각의 글 끝)
  const dot = dotsL[0] || dotsR[0];
  let dotShape = null; if (dot) try { dotShape = JSON.parse(doc.getCellCharPropertiesAt(dot.b.h.sec, dot.c.parentPara, dot.c.ctrlIdx, dot.c.cellIdx, dot.c.cellPara, 0)).charShapeId; } catch (e) { /* 그대로 */ }
  let endX = -Infinity; for (const x of parts) try { endX = Math.max(endX, x.p.xAt(x.p.len())); } catch (e) { /* 건너뜀 */ }
  const x0 = Math.min(...parts.map((x) => x.sp.horzOffset)), x1 = Math.max(...parts.map((x) => x.sp.horzOffset + x.sp.width));
  const whole = (dl ? dl + " " : "") + v + (dr ? " " + dr : ""), c = host.c, h = main.h;
  const tg = remember(doc, h, main.dy); if (tg) tg.off = dl ? dl.length + 1 : 0;
  for (const x of parts) if (x !== host && x.p.len()) x.p.del(0, x.p.len());
  replaceAt(doc, { ...h, charOffset: 0 }, host.p.len(), whole);
  if (dotShape != null) { const t = host.p.text(), re = /·+/g; let d; while ((d = re.exec(t))) doc.setCharShapeIdInCell(h.sec, c.parentPara, c.ctrlIdx, c.cellIdx, c.cellPara, d.index, d.index + d[0].length, dotShape); }
  // 점선이 없고 왼쪽 정렬·테두리 없는 글상자면 오른쪽으로 여유를 둠(글이 조금 길어져도 줄이 넘어가지 않게)
  let al = "left"; try { al = host.p.props().alignment || "left"; } catch (e) { /* 그대로 */ }
  const room = !dl && !dr && /^(left|justify)$/.test(al) && !host.sp.lineType && !host.sp.borderWidth ? Math.round((x1 - x0) * 0.6) : 0;
  doc.setShapeProperties(h.sec, c.parentPara, c.ctrlIdx, JSON.stringify({ ...host.sp, horzOffset: x0, width: x1 - x0 + room }));
  try { host.p.ins(0, " "); host.p.del(0, 1); } catch (e) { /* 그대로 */ }   // 넓힌 너비로 글을 다시 배치 (안 하면 좁은 너비대로 글자가 겹쳐 그려짐)
  if (isFinite(endX) && (dl || dr)) fitDots(host.p, dl ? dl.length + 1 : 0, v.length, { lines: 1, x: endX });
  else try {
    const lim = edgeOf(host.p, null), endOk = () => { const m = measure(host.p); return m && (lim == null || m.x <= Math.max(lim, endX) + 0.5); };
    const bad = () => host.p.lines(0) > 1 || !endOk();
    if (bad()) squeeze(host.p, 0, whole.length, bad);
  } catch (e) { /* 그대로 */ }
}

/** {{이름}} 자리에 값 넣기. 채우지 않은 표시(fields 중 values에 없는 것)는 지움.
 *  여러 줄 값은 한 줄로 (한글 칸 모양을 지키려고. 여러 줄이 필요하면 광고1, 광고2…처럼 줄마다 표시) */
export function fillHwp(doc, values, fields = [], opts = {}) {
  const clean = (val) => String(val == null ? "" : val).replace(/\r/g, "").replace(/\s*\n\s*/g, " ").replace(/\t+/g, " ");
  // 책갈피 표시: 값이 있는 것만 (원본 글이 들어 있으므로 값이 없으면 그대로 둠)
  const vmap = new Map(values);
  doc.__quick = !!opts.quick;
  if (!opts.quick) for (const b of marksOf(doc)) if (b.dy) remember(doc, b.h, b.dy);   // 틀을 만들며 움직인 문단도 원래 높이로 (미리보기 quick은 건너뜀)
  for (const name of bookmarkFields(doc)) {
    if (!vmap.has(name)) continue;
    const tag = "{{" + name + "}}", list = marksOf(doc);
    const main = list.find((b) => b.name === tag); if (!main) continue;
    const more = list.filter((b) => b.name.startsWith(tag + "#"));
    try { more.length ? fillBoxes(doc, main, more, clean(vmap.get(name))) : fillMark(doc, main, clean(vmap.get(name))); } catch (e) { /* 이 칸은 건너뜀 */ }
  }
  const marked = new Set(bookmarkFields(doc));
  values = values.filter((v) => !marked.has(v[0])); fields = fields.filter((f) => !marked.has(f));
  const all = [...values];
  for (const f of fields) if (!values.some((v) => v[0] === f)) all.push([f, ""]);
  let n = 0;
  for (const [name, val] of all) {
    const v = String(val == null ? "" : val).replace(/\r/g, "").replace(/\s*\n\s*/g, " ").replace(/\t+/g, " ");
    for (const q of ["{{" + name + "}}", "{{ " + name + " }}"]) {
      for (let guard = 0; guard < 50; guard++) {
        const h = hits(doc, q)[0]; if (!h) break;
        const p = para(doc, h);
        remember(doc, h);
        const ref = measure(p);
        replaceAt(doc, h, h.length || q.length, v);
        keepLines(p, h.charOffset, v.length, ref);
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

/** 표·글상자 테두리 모서리 맞추기 (모든 문서 공통).
 *  그리기 도구가 테두리 선을 따로따로 그리면서 끝이 0.1~0.6px씩 모자라거나 삐져나와
 *  확대·인쇄하면 모서리가 어긋나 보임 → 가로선과 세로선이 만나는 끝을 서로의 바깥 가장자리에 딱 맞춤 */
export function fixBorders(svg) {
  const num = (e, k) => { const m = e.match(new RegExp("\\s" + k + '="(-?[\\d.]+)"')); return m ? +m[1] : NaN; };
  const col = (e, k) => (e.match(new RegExp("\\s" + k + '="([^"]*)"')) || [])[1];
  const segs = [];
  svg.replace(/<rect\b[^>]*\/>|<line\b[^>]*\/>/g, (e, at) => {
    let a, b, c, d, color;
    if (e.startsWith("<rect")) {
      color = col(e, "fill"); if (!color || color === "none" || /transform|stroke=/.test(e)) return e;
      a = num(e, "x"); c = num(e, "y"); b = a + num(e, "width"); d = c + num(e, "height");
    } else {
      color = col(e, "stroke"); const t = num(e, "stroke-width"); if (!color || !(t > 0) || /transform|dasharray|linecap/.test(e)) return e;
      const x1 = num(e, "x1"), x2 = num(e, "x2"), y1 = num(e, "y1"), y2 = num(e, "y2");
      if (Math.abs(y1 - y2) < 0.01) { a = Math.min(x1, x2); b = Math.max(x1, x2); c = y1 - t / 2; d = y1 + t / 2; }
      else if (Math.abs(x1 - x2) < 0.01) { a = x1 - t / 2; b = x1 + t / 2; c = Math.min(y1, y2); d = Math.max(y1, y2); }
      else return e;
    }
    if (![a, b, c, d].every(isFinite)) return e;
    const w = b - a, h = d - c, t = Math.min(w, h), L = Math.max(w, h);
    if (!(t > 0) || t > 4 || L < t * 4) return e;      // 가는 선만
    segs.push({ e, at, a, b, c, d, color, h: w > h, t });
    return e;
  });
  if (!segs.length) return svg;
  const H = segs.filter((s) => s.h), V = segs.filter((s) => !s.h);
  const gap = (v, lo, hi) => v < lo ? lo - v : v > hi ? v - hi : 0;
  const best = (list, ok, dist) => { let r = null, m = Infinity; for (const x of list) { if (!ok(x)) continue; const k = dist(x); if (k < m) { m = k; r = x; } } return r && { s: r, k: m }; };
  const out = segs.map((s) => ({ a: s.a, b: s.b, c: s.c, d: s.d }));
  const idx = new Map(segs.map((s, i) => [s, i]));
  for (const h of H) {         // 가로선 양끝 → 만나는 세로선의 바깥쪽 가장자리
    const cy = (h.c + h.d) / 2;
    for (const end of ["a", "b"]) {
      const x = h[end];
      const f = best(V, (v) => v.color === h.color && cy >= v.c - h.t && cy <= v.d + h.t, (v) => gap(x, v.a, v.b));
      if (!f || f.k > Math.max(h.t, f.s.t) * 1.5 + 0.5) continue;
      const v = f.s, mid = (v.a + v.b) / 2;
      if (end === "b" && mid > (h.a + h.b) / 2) out[idx.get(h)].b = v.b;
      if (end === "a" && mid < (h.a + h.b) / 2) out[idx.get(h)].a = v.a;
    }
  }
  for (const v of V) {         // 세로선 양끝 → 만나는 가로선의 바깥쪽 가장자리
    const cx = (v.a + v.b) / 2;
    for (const end of ["c", "d"]) {
      const y = v[end];
      const f = best(H, (h) => h.color === v.color && cx >= h.a - v.t && cx <= h.b + v.t, (h) => gap(y, h.c, h.d));
      if (!f || f.k > Math.max(v.t, f.s.t) * 1.5 + 0.5) continue;
      const h = f.s, mid = (h.c + h.d) / 2;
      if (end === "d" && mid > (v.c + v.d) / 2) out[idx.get(v)].d = h.d;
      if (end === "c" && mid < (v.c + v.d) / 2) out[idx.get(v)].c = h.c;
    }
  }
  const r = (n) => +n.toFixed(3);
  let k = 0;
  return svg.replace(/<rect\b[^>]*\/>|<line\b[^>]*\/>/g, (e, at) => {
    const s = segs[k]; if (!s || s.at !== at) return e; const o = out[k++];
    if (o.a === s.a && o.b === s.b && o.c === s.c && o.d === s.d) return e;
    return `<rect x="${r(o.a)}" y="${r(o.c)}" width="${r(o.b - o.a)}" height="${r(o.d - o.c)}" fill="${s.color}"/>`;
  });
}

/** 쪽 하나의 그림(SVG 글): 테두리 모서리를 맞추고 바꾼 글꼴을 넣은 것 */
export const pageSvg = (doc, i) => withFonts(fixBorders(doc.renderPageSvg(i)));
/** 쪽 크기(px, 96dpi) */
export function pageSize(svg) {
  const g = (k) => +((svg.match(new RegExp("<svg\\b[^>]*\\s" + k + '="([\\d.]+)')) || [])[1] || 0);
  return { w: g("width"), h: g("height") };
}

/**
 * 칸마다 주보 그림 위의 자리 [{ name, page, x, y, w, h }] (px, 쪽 왼쪽 위 기준)
 * → 주보 그림 위에 고칠 칸을 네모로 그려 줌. 줄이 나뉘면 줄마다 네모 하나
 */
export function fieldRects(doc, names) {
  // 쪽마다 글자 배치를 한 번에 받아(빠름) 칸 글자가 놓인 자리를 줄마다 네모로 묶음
  const runs = new Map();   // 문단 열쇠 → [{page, run}]
  const keyOf = (sec, pp, ctrl, cell, cp) => ctrl == null ? `${sec}|${pp}` : `${sec}|${pp}|${ctrl}|${cell}|${cp}`;
  for (let pg = 0; pg < doc.pageCount(); pg++) {
    let L; try { L = JSON.parse(doc.getPageTextLayout(pg)).runs || []; } catch (e) { continue; }
    for (const r of L) {
      const cp = r.cellPath || [];
      if (cp.length > 1) continue;
      const k = cp.length ? keyOf(r.secIdx, r.parentParaIdx, cp[0].controlIndex, cp[0].cellIndex, cp[0].cellParaIndex) : keyOf(r.secIdx, r.paraIdx);
      if (!runs.has(k)) runs.set(k, []);
      runs.get(k).push({ page: pg, r });
    }
  }
  const out = [];
  const add = (name, h, s, e) => {
    const c = h.cellContext, k = c ? keyOf(h.sec, c.parentPara, c.ctrlIdx, c.cellIdx, c.cellPara) : keyOf(h.sec, h.para);
    const lines = new Map();
    for (const { page, r } of runs.get(k) || []) {
      const n = [...r.text].length, a = Math.max(s, r.charStart), b = Math.min(e, r.charStart + n);
      if (b <= a || !r.charX) continue;
      const x0 = r.x + r.charX[a - r.charStart], x1 = r.x + r.charX[b - r.charStart];
      const lk = page + ":" + Math.round(r.y), l = lines.get(lk);
      if (!l) lines.set(lk, { page, x0, x1, y: r.y, h: r.h });
      else { l.x0 = Math.min(l.x0, x0); l.x1 = Math.max(l.x1, x1); l.y = Math.min(l.y, r.y); l.h = Math.max(l.h, r.h); }
    }
    for (const l of lines.values()) if (l.x1 - l.x0 >= 2) out.push({ name, page: l.page, x: l.x0, y: l.y, w: l.x1 - l.x0, h: l.h });
  };
  for (const b of marksOf(doc)) add(b.name.replace(/#\d+$/, "").slice(2, -2), b.h, b.start, b.end);
  for (const n of names || []) for (const q of ["{{" + n + "}}", "{{ " + n + " }}"]) for (const h of hits(doc, q)) add(n, h, h.charOffset, h.charOffset + (h.length || q.length));
  return out;
}

/** 쪽 하나를 canvas에 (scale 1 = 96dpi).
 *  SVG로 그려 그림으로 옮기는 쪽이 글자 자리가 더 정확함(글꼴이 없을 때 숫자가 겹치지 않음). 안 되면 canvas로 바로 그림 */
export async function renderPage(doc, i, scale = 1) {
  const c = document.createElement("canvas");
  try {
    const svg = pageSvg(doc, i);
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
export function cleanHwpDiffs(diffs, rows) {
  const big = (t) => { const g = new Set(); t = t.replace(/\s+/g, ""); for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2)); return g; };
  return diffs.filter((d) => {
    const f = String(d.find || "").trim();
    if (!f || /^[\s·.,:;\-–~()\[\]'"‘’“”]+$/.test(f)) return false;
    if (/\t/.test(f)) return false;                 // 탭 칸을 넘는 표시는 칸 자리를 무너뜨림
    // 줄 앞 번호("4. 2027년…"의 4)는 매주 바뀌는 칸이 아님
    const rt = rows && rows[d.p] && rows[d.p].text;
    if (rt && /^\d{1,2}$/.test(f) && /^[\s\-·]*$/.test(rt.slice(0, d.at || 0)) && /^[.)]/.test(rt.slice((d.at || 0) + f.length))) return false;
    return f.length >= 2 || /\d/.test(f);
  }).map((d) => {
    // 확실해 보이는 것만 미리 체크: 숫자·날짜끼리 바뀐 곳, 또는 앞뒤 글이 조금이라도 닮은 긴 글
    const f = String(d.find), b = String(d.before || "");
    const A = big(f), B = big(b);
    const sure = (/\d/.test(f) && /\d/.test(b)) || (f.length >= 4 && b.length >= 4 && [...A].some((g) => B.has(g)))
      || (f.replace(/\s/g, "").length >= 2 && /^(설교|설교제목|찬송|찬양|성경봉독|봉독|본문|대표기도|교독|성시교독)\d*$/.test(d.name));   // 짧은 조각("앞에서")은 빼고
    // 여러 글상자(표 칸처럼 늘어선 이름 등)에 걸친 줄 전체는 미리 체크하지 않음
    const row = rows && rows[d.p];
    const many = row && row.pieces.length > 1 && !row.pieces.some((u) => DOTS.test(u.t)) && row.pieces.filter((u) => u.end > d.at && u.start < d.at + f.length && !DOTS.test(u.t)).length > 2;
    return { ...d, sure: sure && !many };
  });
}

/** base64 ↔ 바이트 (Apps Script와 주고받기) */
export const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export function toB64(bytes) {
  let s = ""; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}

/* =====================================================================
 * 주보 아무 글이나 눌러 고치기 (칸 표시 없이)
 *  - 쪽 그림에서 누른 자리의 "한 덩어리 글"(점선·탭·넓은 틈으로 나뉜 조각)을 찾아 그 글만 바꿈
 *  - 점선 줄이면 점 개수를 늘리고 줄여 값이 가운데, 오른쪽 글("다 같 이")은 제자리
 *  - 낱말마다 따로 놓인 글상자 줄은 조각들을 한 글상자로 합쳐 씀
 * ===================================================================== */
const SEP_DOT = /[·…]/;
const hkeyOf = (h) => h.cellContext ? `${h.sec}|${h.cellContext.parentPara}|${h.cellContext.ctrlIdx}|${h.cellContext.cellIdx}|${h.cellContext.cellPara}` + (h.cellContext.path ? "|" + JSON.stringify(h.cellContext.path) : "") : `${h.sec}|${h.para}`;
/** 쪽의 글자들 [{ ch, x, w, y, hh, fs, fam, bold, color, ratio, h, off, key }] (y는 글자 위쪽) */
export function pageChars(doc, page) {
  const cache = doc.__chars || (doc.__chars = new Map());
  if (cache.has(page) && cache.get(page).ver === (doc.__ver || 0)) return cache.get(page).list;
  let L = []; try { L = JSON.parse(doc.getPageTextLayout(page)).runs || []; } catch (e) { /* 없음 */ }
  const out = [];
  for (const r of L) {
    const cp = r.cellPath || []; if (!r.charX) continue;
    // 표 칸 안에 또 든 표·글상자(헌금 명단·봉사 위원 표 등)는 경로(path)째 기억 → 그 자리도 눌러 고칠 수 있게
    const last = cp[cp.length - 1];
    const h = cp.length ? { sec: r.secIdx, para: r.parentParaIdx, cellContext: { parentPara: r.parentParaIdx, ctrlIdx: cp[0].controlIndex, cellIdx: cp[0].cellIndex, cellPara: last.cellParaIndex, ...(cp.length > 1 ? { path: cp.map((q) => ({ controlIndex: q.controlIndex, cellIndex: q.cellIndex, cellParaIndex: q.cellParaIndex })) } : {}) } } : { sec: r.secIdx, para: r.paraIdx };
    const key = hkeyOf(h), chars = [...r.text];
    chars.forEach((ch, i) => out.push({ ch, x: r.x + r.charX[i], w: (r.charX[i + 1] ?? r.charX[i]) - r.charX[i], y: r.y, hh: r.h, fs: r.fontSize, fam: r.fontFamily, bold: r.bold, color: r.textColor, ratio: r.ratio, h, off: r.charStart + i, key }));
  }
  cache.set(page, { ver: doc.__ver || 0, list: out });
  return out;
}
/** 눈에 보이는 한 줄의 이어진 글자들(chain): (x,y)에 가장 가까운 글자가 있는 줄에서, 큰 틈(쪽 가운데 등)으로 끊은 덩어리 */
function chainAt(chars, x, y) {
  let hit = null, bd = Infinity;
  for (const c of chars) {
    if (!c.ch.trim() && c.ch !== "\t") continue;
    const dx = x < c.x ? c.x - x : x > c.x + c.w ? x - c.x - c.w : 0, dy = y < c.y ? c.y - y : y > c.y + c.hh ? y - c.y - c.hh : 0;
    const d = dx + dy * 2; if (d < bd) { bd = d; hit = c; }
  }
  if (!hit || bd > 14) return null;
  const line = chars.filter((c) => Math.abs((c.y + c.hh / 2) - (hit.y + hit.hh / 2)) < Math.max(4, Math.min(c.hh, hit.hh) * 0.45)).sort((a, b) => a.x - b.x);
  let i = line.indexOf(hit), a = i, b = i;
  const far = (p, q) => q.x - (p.x + p.w) > Math.max(60, (p.fs || 13) * 4.5);
  while (a > 0 && !far(line[a - 1], line[a])) a--;
  while (b < line.length - 1 && !far(line[b], line[b + 1])) b++;
  return { hit, chars: line.slice(a, b + 1) };
}
/** 두 자리가 같은 표의 서로 다른 칸인지 (표 칸 안에 든 표도: 마지막 단계의 표가 같고 칸이 다름) */
function sameTableOtherCell(a, b) {
  const pa = a.cellContext, pb = b.cellContext; if (!pa || !pb || pa.parentPara !== pb.parentPara) return false;
  const P = (c) => c.path || [{ controlIndex: c.ctrlIdx, cellIndex: c.cellIdx, cellParaIndex: c.cellPara }];
  const x = P(pa), y = P(pb); if (x.length !== y.length) return false;
  for (let i = 0; i < x.length - 1; i++) if (x[i].controlIndex !== y[i].controlIndex || x[i].cellIndex !== y[i].cellIndex || x[i].cellParaIndex !== y[i].cellParaIndex) return false;
  const l = x.length - 1; return x[l].controlIndex === y[l].controlIndex && x[l].cellIndex !== y[l].cellIndex;
}
/** 줄 덩어리를 글 조각으로 나눔: 점선(점 3개 이상)·탭·넓은 틈이 경계. 낱글자만 띄어 놓은 것("다 같 이")은 한 조각 */
function segmentsOf(chain) {
  const cs = chain.chars, kind = cs.map(() => "t");
  // 점선: 점(·…) 또는 마침표가 이어진 것 (사이 빈칸 포함) 3개 이상
  for (let i = 0; i < cs.length;) {
    if (!(SEP_DOT.test(cs[i].ch) || cs[i].ch === ".")) { i++; continue; }
    let j = i, n = 0; while (j < cs.length && (SEP_DOT.test(cs[j].ch) || cs[j].ch === "." || cs[j].ch === " ")) { if (cs[j].ch !== " ") n++; j++; }
    if (n >= 3) for (let k = i; k < j; k++) kind[k] = "d";
    i = j;
  }
  cs.forEach((c, i) => { if (c.ch === "\t") kind[i] = "s"; });
  // 빈칸이 길게 이어진 곳(글자 3칸 넘게)도 경계: "수요 예배        사도행전 강해"
  for (let i = 0; i < cs.length;) {
    if (cs[i].ch !== " " || kind[i] !== "t") { i++; continue; }
    let j = i; while (j < cs.length && cs[j].ch === " " && kind[j] === "t") j++;
    const w = cs[j - 1].x + cs[j - 1].w - cs[i].x;
    const dashNext = j < cs.length && /[-–~]/.test(cs[j].ch) && (j + 1 >= cs.length || cs[j + 1].ch === " ");   // "고후9:1~5      - 신295p": '-' 앞 줄 맞춤 빈칸은 한 덩어리
    if (!dashNext && w > Math.max(3, (cs[i].fs || 13) * 2.6)) for (let k = i; k < j; k++) kind[k] = "w";
    i = j;
  }
  const segs = []; let cur = null;
  const close = () => { if (cur) { segs.push(cur); cur = null; } };
  cs.forEach((c, i) => {
    if (kind[i] !== "t") { close(); if (segs.length && segs[segs.length - 1].after == null) segs[segs.length - 1].after = kind[i]; return; }
    const prev = cur && cur.chars[cur.chars.length - 1];
    const otherCell = prev && sameTableOtherCell(prev.h, c.h);   // 같은 표의 다른 칸 (겹친 표도)
    const pp = cur && cur.chars[cur.chars.length - 2];
    const labelEnd = prev && /[:：]/.test(prev.ch) && prev.key !== c.key && !(pp && /\d/.test(pp.ch));   // "합 계:" 다음 글상자는 값 (장:절 "6:14"는 아님)
    if (prev && (otherCell || labelEnd || c.x - (prev.x + prev.w) > Math.max(9, (c.fs || 13) * 0.9))) close();
    if (!cur) cur = { chars: [], before: i > 0 ? kind[i - 1] : null };
    cur.chars.push(c);
  });
  close();
  // 낱글자 조각이 이어지면 한 조각으로 ("찬  양", "다 같 이")
  const one = (s) => s.chars.filter((c) => c.ch.trim()).length === 1;
  const out = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && one(s) && last.single && s.before !== "d") { last.chars.push(...s.chars); continue; }
    out.push({ ...s, single: one(s) });
  }
  // 한 글 안의 "인도, 설교: 류우진 목사" → 이름표("인도, 설교:")와 값으로 나눔
  const out2 = [];
  for (const s of out) {
    const t = s.chars.map((c) => c.ch).join(""), m = /^([^:：\d]{1,12}[:：])\s+\S/.exec(t);
    if (m && !s.single) { out2.push({ ...s, chars: s.chars.slice(0, m[1].length) }); out2.push({ ...s, chars: s.chars.slice(m[1].length), before: "t" }); }
    else out2.push(s);
  }
  return out2.map((s) => { const t = s.chars.map((c) => c.ch).join(""); return { ...s, text: t.trim() }; }).filter((s) => s.text);
}
/**
 * (x,y) 자리(쪽 그림 px)의 고칠 글 한 덩어리. idx를 주면 그 줄의 idx번째 조각(같은 칸을 다시 찾을 때)
 * 돌려줌: { page, x, y, idx, text, label, rect, style, parts:[{ h, start, end }] }
 */
export function unitAt(doc, page, x, y, idx) {
  const chain = chainAt(pageChars(doc, page), x, y); if (!chain) return null;
  const segs = segmentsOf(chain); if (!segs.length) return null;
  let k = idx;
  if (k == null || k >= segs.length) {
    k = segs.findIndex((s) => s.chars.includes(chain.hit));
    if (k < 0) {   // 점선을 눌렀으면 가장 가까운 조각
      let bd = Infinity; segs.forEach((s, i) => { const a = s.chars[0].x, b = s.chars[s.chars.length - 1].x; const d = x < a ? a - x : x > b ? x - b : 0; if (d < bd) { bd = d; k = i; } });
    }
  }
  const s = segs[k];
  // 앞뒤 빈칸 빼기
  let a = 0, b = s.chars.length - 1; while (a < b && !s.chars[a].ch.trim()) a++; while (b > a && !s.chars[b].ch.trim()) b--;
  const core = s.chars.slice(a, b + 1);
  const parts = [];
  for (const c of core) {
    let p = parts.find((q) => q.key === c.key);
    if (!p) { p = { key: c.key, h: c.h, start: c.off, end: c.off + 1, x: c.x }; parts.push(p); }
    p.start = Math.min(p.start, c.off); p.end = Math.max(p.end, c.off + 1); p.x = Math.min(p.x, c.x);
  }
  parts.sort((p, q) => p.x - q.x);
  // 점선 조각(양옆): 그 조각 바로 앞뒤의 점선 글자가 든 문단들
  const ci = chain.chars, i0 = ci.indexOf(core[0]), i1 = ci.indexOf(core[core.length - 1]);
  const dotParts = [];
  const grab = (from, step) => { for (let i = from; i >= 0 && i < ci.length; i += step) { const c = ci[i]; if (c.ch === " ") continue; if (!(SEP_DOT.test(c.ch) || c.ch === ".")) break; if (!dotParts.some((q) => q.key === c.key) && !parts.some((q) => q.key === c.key)) dotParts.push({ key: c.key, h: c.h }); } };
  grab(i0 - 1, -1); grab(i1 + 1, 1);
  const x0 = Math.min(...core.map((c) => c.x)), x1 = Math.max(...core.map((c) => c.x + c.w)), y0 = Math.min(...core.map((c) => c.y)), y1 = Math.max(...core.map((c) => c.y + c.hh));
  // 이름표: 바로 앞 조각이 "18일/금"·"합계:"처럼 이름표 모양이면 그것, 아니면 줄 맨 앞 조각("찬송")
  const near = k > 0 ? squash(segs[k - 1].text) : "";
  const lab = segs[0] === s ? "" : /^\d{1,2}일\/.$|[:：]$/.test(near) ? near.slice(0, 10) : squash(segs[0].text).slice(0, 10);
  const f = core.find((c) => c.ch.trim()) || core[0];
  return { page, x, y, idx: k, chars: core, text: core.map((c) => c.ch).join(""), label: lab, rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
    style: { fs: f.fs, fam: f.fam, bold: f.bold, color: f.color, ratio: f.ratio }, parts, dotParts, nseg: segs.length };
}
/** 한 덩어리 글을 v로 바꿈 (quick: 미리보기, 줄 높이 맞춤용 기록 안 함). 바꿨으면 true */
/** 원래 글이 "김 쌍 조  권 사"처럼 글자마다 띄어 쓴 모양이면 새 글도 그렇게 ("이경호 집사" → "이 경 호  집 사") */
export function spacedLike(old, v) {
  const t = String(old || "").trim(), words = t.split(/\s{2,}/);
  const spaced = t.length >= 3 && words.every((w) => /^(\S )+\S$|^\S$/.test(w)) && /\S \S/.test(t);
  if (!spaced || /\S \S /.test(v) || /\S\s{2,}\S/.test(v)) return v;
  return String(v).trim().split(/\s+/).map((w) => [...w].join(" ")).join("  ");
}
/** "고후6:1~13   - 신292p"처럼 칸 안에서 '-' 앞을 빈칸으로 줄 맞춘 글: 새 값의 '-'도 원래 '-' 자리에 오게 빈칸 수를 맞춤 */
function alignDash(doc, u, part, v, target) {
  const isD = (cs, i) => { if (!/[-–]/.test(cs[i].ch) || i < 1 || cs[i - 1].ch.trim()) return false; let j = i + 1; while (j < cs.length && cs[j].ch === " ") j++; return j > i + 1 && j < cs.length && !/\d/.test(cs[j].ch); };
  const ci = u.chars.findIndex((c, i) => isD(u.chars, i));
  const m = /(\s+)([-–])(?=\s+\D)/.exec(v); if (ci < 0 || !m || m.index === 0) return;
  const P = para(doc, part.h), t = P.text();
  let s0 = t.slice(part.start, part.start + v.length) === v ? part.start : t.indexOf(v); if (s0 < 0) return;
  if (target == null) target = u.chars[ci].x;
  const at = s0 + m.index;
  try {
    let n = m[1].length; const dash = () => P.xAt(at + n);
    const ref = measure(P), lim = edgeOf(P, rightLimit(P));
    const bad = () => { const q = measure(P); return !q || q.lines > ref.lines || (lim != null && q.x > Math.max(lim, ref.x) + 0.5); };
    const x0 = dash(); if (Math.abs(x0 - target) < 0.6) return;
    P.ins(at, " "); n++;
    const w = dash() - x0; if (!(w > 0.5)) { P.del(at, 1); return; }
    let k = Math.round((target - x0) / w) - 1;
    if (k > 0) { P.ins(at, " ".repeat(k)); n += k; } else if (k < 0) { k = Math.min(-k, n - 1); P.del(at, k); n -= k; }
    while (bad() && n > 1) { P.del(at, 1); n--; }
    // 빈칸 하나보다 작은 차이는 '-' 바로 앞 빈칸 하나의 자간으로 맞춤 (나빠지면 원래대로)
    const x1 = dash(), err = target - x1;
    if (Math.abs(err) >= 0.6 && n > 0) {
      const q = at + n - 1, all = (v2) => Array(7).fill(v2);
      const orig = P.charAt(q).spacings || all(0), s0 = orig[0];
      const sp = (v2) => P.fmt(q, q + 1, { spacings: all(v2) }), back = () => P.fmt(q, q + 1, { spacings: orig });
      const d = s0 > 30 ? -20 : 20; sp(s0 + d); const slope = (dash() - x1) / d;
      if (Math.abs(slope) > 0.01) {
        sp(Math.max(-50, Math.min(50, Math.round(s0 + err / slope))));
        if (bad() || Math.abs(target - dash()) >= Math.abs(err)) back();
      } else back();
    }
  } catch (e) { /* 그대로 */ }
}
/**
 * 표처럼 줄마다 "본문   - 신292p"가 놓인 칸: 같은 세로줄(시작 자리가 같은 칸들)의 '-'를 한 자리에 맞춤 (가장 오른쪽 '-'에).
 * 원본이 다른 글꼴 폭으로 빈칸을 넣어 맞춘 것이라, 이 컴퓨터 글꼴로 그리면 들쭉날쭉해짐 → 어느 교회 주보든 세로로 반듯하게.
 * page: 그 쪽만 (없으면 모든 쪽). 돌려줌: 고친 칸 수
 */
export function alignColumns(doc, page) {
  let n = 0;
  const pages = page == null ? [...Array(doc.pageCount()).keys()] : [page];
  for (const pg of pages) {
    const cs = pageChars(doc, pg), seen = new Set(), rows = [];
    for (let i = 1; i < cs.length - 1; i++) {
      const c = cs[i]; if (!/[-–]/.test(c.ch) || cs[i - 1].ch !== " ") continue;
      { let j = i + 1; while (j < cs.length && cs[j].ch === " ") j++; if (j === i + 1 || j >= cs.length || /\d/.test(cs[j].ch)) continue; }
      const u = unitAt(doc, pg, c.x + c.w / 2, c.y + c.hh / 2); if (!u || !u.chars.includes(c)) continue;
      const k = u.parts[0].key + "|" + u.parts[0].start; if (seen.has(k)) continue; seen.add(k);
      rows.push({ u, dx: c.x, x: u.rect.x, y: u.rect.y, h: u.rect.h });
    }
    rows.sort((a, b) => a.x - b.x || a.y - b.y);
    const groups = [];
    for (const r of rows) {
      const g = groups.find((q) => Math.abs(q[0].x - r.x) < 8 && q.some((o) => Math.abs(o.y - r.y) < Math.max(o.h, r.h) * 3.2));
      if (g) g.push(r); else groups.push([r]);
    }
    const todo = [];
    for (const g of groups) {
      if (g.length < 2) continue;
      const target = Math.max(...g.map((r) => r.dx));
      for (const r of g) if (target - r.dx >= 0.6) todo.push({ r, target });
    }
    // 한 문단에 여러 칸(탭으로 나눈 줄)이 있으면 뒤 칸부터 (앞 칸을 고치면 뒤 칸 자리가 밀리므로)
    todo.sort((a, b) => { const p = a.r.u.parts[0], q = b.r.u.parts[0]; return p.key < q.key ? -1 : p.key > q.key ? 1 : q.start - p.start; });
    {
      for (const { r, target } of todo) {
        const u = r.u, text = u.text;
        try {
          if (u.parts.length === 1) alignDash(doc, u, u.parts[0], text, target);
          else {   // 낱말마다 따로 놓인 글상자: 한 글상자로 합친 뒤 맞춤 (글은 그대로)
            const whole = (p) => { try { const t = para(doc, p.h).text(); return p.start === 0 && t.slice(p.end).trim() === ""; } catch (e) { return false; } };
            if (!u.parts.every(whole) || u.dotParts.length) continue;
            const mk = (p) => ({ h: p.h, start: 0, end: para(doc, p.h).len(), dy: 0 });
            fillBoxes(doc, mk(u.parts[0]), u.parts.slice(1).map(mk), text, true);
            alignDash(doc, u, { h: u.parts[0].h, start: 0 }, text, target);
          }
          n++;
        } catch (e) { /* 이 칸은 그대로 */ }
      }
    }
  }
  if (n) doc.__ver = (doc.__ver || 0) + 1;
  return n;
}
export function setUnit(doc, u, v, quick) {
  v = spacedLike(u.text, String(v ?? "").replace(/\r/g, "").replace(/\s*\n\s*/g, " ").replace(/\t+/g, " "));
  if (squash(u.text) === squash(v) && u.text.trim() === v.trim()) return false;
  doc.__quick = !!quick;
  try {
    const whole = (p) => { try { const t = para(doc, p.h).text(); return p.start === 0 && t.slice(p.end).trim() === "" ; } catch (e) { return false; } };
    if (u.parts.length === 1) {
      const p = u.parts[0];
      fillMark(doc, { h: p.h, start: p.start, end: p.end, dy: 0 }, v);
      alignDash(doc, u, p, v);
    } else if (!u.parts.some((p) => p.h.cellContext && p.h.cellContext.path) && u.parts.every(whole) && u.dotParts.every((d) => { try { return DOTS.test(para(doc, d.h).text()); } catch (e) { return false; } })) {
      // 낱말마다 따로 놓인 글상자: 조각(+양옆 점선 글상자)을 한 글상자로 합쳐 씀
      const mk = (p) => ({ h: p.h, start: 0, end: para(doc, p.h).len(), dy: 0 });
      fillBoxes(doc, mk(u.parts[0]), [...u.parts.slice(1), ...u.dotParts].map(mk), v);
      alignDash(doc, u, { h: u.parts[0].h, start: 0 }, v);
    } else {
      // 섞여 있으면: 첫 조각에 값을 넣고 나머지 조각의 글은 지움 (뒤에서부터)
      for (const p of u.parts.slice(1).reverse()) { const q = para(doc, p.h); q.del(p.start, p.end - p.start); }
      const p = u.parts[0]; fillMark(doc, { h: p.h, start: p.start, end: p.end, dy: 0 }, v);
    }
  } finally { doc.__quick = false; doc.__ver = (doc.__ver || 0) + 1; }
  return true;
}
/** 틀을 만들 때 움직인 문단(책갈피 이름 끝 "@1.32")을 원래 높이로 되돌리도록 기록 (주보 만들 때) */
export function keepMarks(doc) { inkEdges(doc); for (const b of marksOf(doc)) if (b.dy) remember(doc, b.h, b.dy); }
/** 저장용 한글 파일: 줄 높이를 맞춘 뒤(settle) 내보내므로 책갈피 이름 끝의 "@값"은 지움 (다음 주에 두 번 맞추지 않게) */
export function saveBytes(doc, hwpx) {
  let list = []; try { list = JSON.parse(doc.getBookmarks()) || []; } catch (e) { /* 없음 */ }
  for (const b of list) if (/@-?[\d.]+$/.test(b.name)) try { doc.renameBookmarkAt(JSON.stringify(b.place), b.ctrlIdx, b.name.replace(/@-?[\d.]+$/, "")); } catch (e) { /* 그대로 */ }
  return hwpx ? doc.exportHwpx() : doc.exportHwp();
}

/** 한 주가 지나면 저절로 바뀌는 글: 날짜(2026.11.29.), 호수(48호), 새벽기도 날짜(30일/월). 돌려줌: [{ what, from, to }] */
export function autoWeekly(doc, date, quick) {
  const T = new Date(date + "T00:00:00"), done = [];
  const lines = [];
  for (let pg = 0; pg < doc.pageCount(); pg++) {
    const chars = pageChars(doc, pg).filter((c) => c.ch !== "\t");
    const used = new Set();
    for (const c of chars) {
      if (used.has(c)) continue;
      const ch = chainAt(chars, c.x + c.w / 2, c.y + c.hh / 2); if (!ch) continue;
      ch.chars.forEach((q) => used.add(q));
      lines.push(ch.chars);
    }
  }
  const textOf = (cs) => cs.map((c) => c.ch).join("");
  // 1) 주보 날짜: 가장 먼저 나오는 '연.월.일'
  let d0 = null, weeks = 0;
  const reD = /(\d{4})(\s*[.\-\/년]\s*)(\d{1,2})(\s*[.\-\/월]\s*)(\d{1,2})/;
  const edits = [];   // [{ cs: [글자들], v }]
  for (const cs of lines) {
    const t = textOf(cs), m = reD.exec(t); if (!m) continue;
    const d = new Date(+m[1], +m[3] - 1, +m[5]);
    const days = Math.round((T - d) / 864e5);
    if (!(days > 0 && days <= 400 && days % 7 === 0)) continue;
    d0 = d; weeks = days / 7;
    const pad = (s, n) => s.length === 2 && n < 10 ? "0" + n : String(n);
    const at1 = m.index, at3 = at1 + m[1].length + m[2].length, at5 = at3 + m[3].length + m[4].length;
    edits.push({ cs: cs.slice(at1, at1 + 4), v: String(T.getFullYear()) }, { cs: cs.slice(at3, at3 + m[3].length), v: pad(m[3], T.getMonth() + 1) }, { cs: cs.slice(at5, at5 + m[5].length), v: pad(m[5], T.getDate()) });
    done.push({ what: "날짜", from: m[0], to: T.getFullYear() + m[2] + pad(m[3], T.getMonth() + 1) + m[4] + pad(m[5], T.getDate()) });
    break;
  }
  if (!d0) return done;
  // 2) 호수: '권'과 같은 줄의 'N호', 또는 짧은 줄의 'N호'
  for (const cs of lines) {
    const t = textOf(cs), m = /(\d{1,4})(\s*)호(?![가-힣])/.exec(t);
    if (!m || !(/권|제/.test(t) || squash(t).length <= 8)) continue;
    edits.push({ cs: cs.slice(m.index, m.index + m[1].length), v: String(+m[1] + weeks) });
    done.push({ what: "호수", from: m[1] + "호", to: (+m[1] + weeks) + "호" });
    break;
  }
  // 3) 새벽기도 날짜 'N일/요일': 주보 날짜(d0) 앞뒤 열흘 안의 그날로 보고 weeks주 뒤로
  const WD = "일월화수목금토";
  for (const cs of lines) {
    const t = textOf(cs), re = /(\d{1,2})일\s*\/\s*([일월화수목금토])/g; let m;
    while ((m = re.exec(t))) {
      const day = +m[1], wd = WD.indexOf(m[2]);
      let best = null;
      for (let k = -12; k <= 12; k++) { const c = new Date(d0.getTime() + k * 864e5); if (c.getDate() === day && c.getDay() === wd) { best = c; break; } }
      if (!best) continue;
      const nd = new Date(best.getTime() + weeks * 7 * 864e5);
      edits.push({ cs: cs.slice(m.index, m.index + m[1].length), v: String(nd.getDate()) });
      done.push({ what: "새벽기도 날짜", from: m[0], to: nd.getDate() + "일/" + m[2] });
    }
    // 같은 줄의 'N월' 머리글 (예: 새벽 5시 11월) → 첫 새벽기도 날의 달
  }
  for (const cs of lines) {
    const t = textOf(cs), m = /새벽\s*\d{1,2}\s*시\s*(\d{1,2})\s*월/.exec(t); if (!m) continue;
    const firstDawn = done.find((x) => x.what === "새벽기도 날짜"); if (!firstDawn) break;
    const dm = /(\d{1,2})일/.exec(firstDawn.from), day = +dm[1];
    let best = null; for (let k = -12; k <= 12; k++) { const c = new Date(d0.getTime() + k * 864e5); if (c.getDate() === day) { best = c; break; } }
    if (!best || best.getMonth() + 1 !== +m[1]) break;
    const nd = new Date(best.getTime() + weeks * 7 * 864e5), at = m.index + m[0].length - 1 - m[1].length;
    if (nd.getMonth() + 1 !== +m[1]) { edits.push({ cs: cs.slice(at, at + m[1].length), v: String(nd.getMonth() + 1) }); done.push({ what: "새벽기도 달", from: m[1] + "월", to: (nd.getMonth() + 1) + "월" }); }
    break;
  }
  // 바꾸기: 그 글자가 든 "한 덩어리 글"을 찾아 숫자만 바꾼 글로 (한 글자씩 놓인 글상자도 한 글상자로 합쳐 씀)
  const groups = [];
  for (const e of edits) {
    if (!e.cs.length) continue;
    const c = e.cs[0], pg = pageOfChar(doc, c);
    if (pg < 0) continue;
    let g = groups.find((x) => x.chars.includes(c));
    if (!g) {
      const u = unitAt(doc, pg, c.x + c.w / 2, c.y + c.hh / 2); if (!u || !u.chars.includes(c)) continue;
      g = { u, chars: u.chars, rep: [] }; groups.push(g);
    }
    g.rep.push({ from: g.chars.indexOf(e.cs[0]), to: g.chars.indexOf(e.cs[e.cs.length - 1]) + 1, v: e.v });
  }
  // 한 문단에 여러 덩어리가 있으면(탭으로 나눈 새벽기도 줄) 뒤쪽부터 바꿔야 앞 글자 자리가 안 밀림
  groups.sort((a, b) => { const p = a.u.parts[0], q = b.u.parts[0]; return p.key < q.key ? -1 : p.key > q.key ? 1 : q.start - p.start; });
  doc.__quick = !!quick;
  try {
    for (const g of groups) {
      const arr = g.chars.map((c) => c.ch);
      for (const r of g.rep.sort((a, b) => b.from - a.from)) if (r.from >= 0 && r.to > r.from) arr.splice(r.from, r.to - r.from, r.v);
      try { setUnit(doc, g.u, arr.join(""), quick); } catch (e) { /* 건너뜀 */ }
    }
  } finally { doc.__quick = false; doc.__ver = (doc.__ver || 0) + 1; }
  return done;
}

/** 고친 칸을 다시 찾기: 누른 자리·조각 번호로 찾고, 글이 짧아져 자리가 비었으면 그 문단(key)의 글자에서 찾음 */
export function findUnit(doc, e) {
  let u = unitAt(doc, e.page, e.x, e.y, e.idx);
  if (u && (!e.key || u.parts.some((p) => p.key === e.key))) return u;
  if (!e.key) return u;
  const cs = pageChars(doc, e.page).filter((c) => c.key === e.key && c.ch.trim());
  if (!cs.length) return u;
  const c = cs.reduce((a, b) => Math.abs(b.off - (e.off || 0)) < Math.abs(a.off - (e.off || 0)) ? b : a);
  u = unitAt(doc, e.page, c.x + c.w / 2, c.y + c.hh / 2);
  if (u) { e.x = c.x + c.w / 2; e.y = c.y + c.hh / 2; e.idx = u.idx; }
  return u;
}

function pageOfChar(doc, c) {
  for (let pg = 0; pg < doc.pageCount(); pg++) if (pageChars(doc, pg).includes(c)) return pg;
  return -1;
}

/** 띄어 쓴 이름("김 쌍 조  권 사")을 고치는 칸에는 보통 글("김쌍조 권사")로 보여 줌 (넣을 때 spacedLike가 다시 띄움) */
export function plainText(t) {
  const s = String(t || "").replace(/\t+/g, " ").replace(/(\S)\s{2,}([-–]\s)/g, "$1 $2").trim(), words = s.split(/\s{2,}/);
  const spaced = s.length >= 3 && words.every((w) => /^(\S )+\S$|^\S$/.test(w)) && /\S \S/.test(s);
  return spaced ? words.map((w) => w.replace(/ /g, "")).join(" ") : s;
}

/**
 * 이번 주 주보 준비: 열어 둔 한글 주보(doc)에
 *  ① 예전 방식 {{이름}} 값(named) → ② 지난주에 고쳤지만 주보를 만들지 않은 곳(pre) → ③ 날짜·호수·새벽기도 날짜(autoWeekly) → ④ 이번 주에 고친 곳(edits)
 * 차례로 넣음. st = { named: [[이름, 값]], pre: [고친 곳], edits: [고친 곳] }, 고친 곳 = { page, x, y, idx, key, off, v }
 * 돌려줌: { auto: autoWeekly 결과, missed: 자리를 못 찾은 고친 곳 수 }
 */
export async function prepDoc(doc, st, date, quick) {
  keepMarks(doc); fixTabs(doc);
  if (st.named && st.named.length) {
    let lit = []; try { const bm = new Set(bookmarkFields(doc)); lit = (await hwpFields(doc)).filter((n) => !bm.has(n)); } catch (e) { /* 없음 */ }
    try { fillHwp(doc, st.named.filter((v) => String(v[1] ?? "") !== ""), lit, { quick }); doc.__ver = (doc.__ver || 0) + 1; } catch (e) { /* 그대로 */ }
  }
  let missed = 0;
  const replay = (list) => { for (const e of list || []) { try { const u = findUnit(doc, e); if (!u) { missed++; continue; } setUnit(doc, u, e.v, quick); track(doc, e); } catch (er) { missed++; } } };
  replay(st.pre);
  let auto = []; try { auto = autoWeekly(doc, date, quick); } catch (e) { /* 그대로 */ }
  replay(st.edits);
  try { alignColumns(doc); } catch (e) { /* 그대로 */ }
  return { auto, missed };
}
/** 고친 뒤 그 칸을 다시 찾아 자리(key·off·x·y)를 새로 기억 (다음에 또 고치거나 다시 넣을 때 같은 칸을 찾게) */
export function track(doc, e) {
  const u = findUnit(doc, e); if (!u) return null;
  e.key = u.parts[0].key; e.off = u.parts[0].start; e.idx = u.idx;
  return u;
}
