// 파워포인트(.pptx) 주보를 원본 그대로 틀로 쓰기
// - 교회가 쓰는 PPT 파일을 브라우저 안에서 열어 매주 바뀌는 글자만 바꿉니다(글꼴·크기·색·자리는 원본 그대로).
// - 바꾼 글이 길어 줄이 넘치면, 교회가 손으로 하던 것처럼 그 글자만 조금씩 작게 해서 원래 줄에 맞춥니다.
// - 설교 요약·교회 소식처럼 통째로 바뀌는 글상자는 '긴 칸'으로, 원래 문단 모양(제목 줄·본문 줄)을 그대로 따라 채웁니다.
// - 고친 .pptx(파워포인트에서 열면 원본과 같은 모양)와, 쪽마다 그린 PDF를 함께 만듭니다.
// 서버·파워포인트 프로그램이 필요 없고, 교회가 따로 손볼 것이 없습니다.
import { withFonts } from "./fonts.js";
export { planFonts, useFonts, saveChoice, FONTS, setTuned } from "./fonts.js";

export const isPptxName = (name) => /\.pptx$/i.test(String(name || ""));
const NS = {
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  p: "http://schemas.openxmlformats.org/presentationml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
};
const EMU_PX = 9525;              // 1px(96dpi) = 9525 EMU
const PT_EMU = 12700;             // 1pt = 12700 EMU

/* ======================= zip 읽기·쓰기 (브라우저 내장 압축 사용) ======================= */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u) { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const pipe = async (u, s) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(s)).arrayBuffer());
const inflate = (u) => pipe(u, new DecompressionStream("deflate-raw"));
const deflate = (u) => pipe(u, new CompressionStream("deflate-raw"));

function readZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
  let e = bytes.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("파워포인트(.pptx) 파일 모양이 아닙니다. 파워포인트에서 [다른 이름으로 저장 → PowerPoint 프레젠테이션(.pptx)]으로 저장해 올려 주세요.");
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(bytes.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    out.push({ name, method, crc, usize, raw: bytes.subarray(start, start + csize) });
  }
  return out;
}
async function writeZip(entries) {
  const te = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const z of entries) {
    const nm = te.encode(z.name), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, z.method, true);
    h.setUint32(14, z.crc, true); h.setUint32(18, z.raw.length, true); h.setUint32(22, z.usize, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, z.raw);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, z.method, true);
    c.setUint32(16, z.crc, true); c.setUint32(20, z.raw.length, true); c.setUint32(24, z.usize, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nm);
    off += 30 + nm.length + z.raw.length;
  }
  const cs = cen.reduce((s, u) => s + u.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cs, true); end.setUint32(16, off, true);
  const all = [...parts, ...cen, new Uint8Array(end.buffer)], res = new Uint8Array(all.reduce((s, u) => s + u.length, 0));
  let k = 0; for (const u of all) { res.set(u, k); k += u.length; }
  return res;
}

/* ======================= 파일 묶음 ======================= */
const dirOf = (p) => p.slice(0, p.lastIndexOf("/") + 1);
function resolvePath(base, target) {
  if (target.startsWith("/")) return target.slice(1);
  const out = (dirOf(base) + target).split("/"), st = [];
  for (const s of out) { if (s === "..") st.pop(); else if (s !== ".") st.push(s); }
  return st.join("/");
}
const relsPath = (part) => dirOf(part) + "_rels/" + part.slice(part.lastIndexOf("/") + 1) + ".rels";
const kids = (el, ns, name) => el ? [...el.children].filter((c) => c.namespaceURI === NS[ns] && c.localName === name) : [];
const kid = (el, ns, name) => kids(el, ns, name)[0] || null;
/** 경로 따라 자식 찾기: path("p:spPr/a:xfrm") */
function at(el, path) { for (const s of path.split("/")) { if (!el) return null; const [ns, n] = s.split(":"); el = kid(el, ns, n); } return el; }
const num = (el, k, d = 0) => { const v = el && el.getAttribute(k); return v == null || v === "" ? d : +v; };

class Pptx {
  constructor(entries) { this.entries = entries; this.byName = new Map(entries.map((z) => [z.name, z])); this.docs = new Map(); this.bin = new Map(); }
  has(name) { return this.byName.has(name); }
  async bytes(name) {
    if (this.bin.has(name)) return this.bin.get(name);
    const z = this.byName.get(name); if (!z) return null;
    const u = z.method === 0 ? z.raw : await inflate(z.raw); this.bin.set(name, u); return u;
  }
  async load(name) {
    if (this.docs.has(name)) return this.docs.get(name);
    const u = await this.bytes(name); if (!u) return null;
    const d = new DOMParser().parseFromString(new TextDecoder().decode(u), "application/xml");
    if (d.getElementsByTagName("parsererror").length) throw new Error("파워포인트 파일 안의 " + name + "을(를) 읽지 못했습니다");
    this.docs.set(name, d); return d;
  }
  doc(name) { return this.docs.get(name) || null; }
  async rels(part) {
    const d = await this.load(relsPath(part)), m = new Map();
    if (d) for (const r of d.documentElement.children) m.set(r.getAttribute("Id"), { type: r.getAttribute("Type") || "", target: r.getAttribute("TargetMode") === "External" ? null : resolvePath(part, r.getAttribute("Target")) });
    return m;
  }
  /** 바뀐 XML을 다시 묶어 .pptx 바이트로 */
  async save(changed) {
    const te = new TextEncoder(), out = [];
    for (const z of this.entries) {
      if (changed.has(z.name) && this.docs.has(z.name)) {
        let s = new XMLSerializer().serializeToString(this.docs.get(z.name));
        if (!s.startsWith("<?xml")) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + s;
        const u = te.encode(s);
        out.push({ name: z.name, method: 8, crc: crc32(u), usize: u.length, raw: await deflate(u) });
      } else out.push(z);
    }
    for (const [name, u] of changed) if (u instanceof Uint8Array && !this.byName.has(name)) out.push({ name, method: 8, crc: crc32(u), usize: u.length, raw: await deflate(u) });
    return writeZip(out);
  }
}

/** .pptx 바이트 → 열린 문서 { pkg, slides:[{part, doc, layout, master, theme}], w, h(EMU) } */
export async function openPptx(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const pkg = new Pptx(readZip(u));
  const pres = await pkg.load("ppt/presentation.xml");
  if (!pres) throw new Error("파워포인트 파일 안에 슬라이드가 없습니다");
  const sz = at(pres.documentElement, "p:sldSz"), prels = await pkg.rels("ppt/presentation.xml");
  const deck = { pkg, w: num(sz, "cx", 9144000), h: num(sz, "cy", 6858000), slides: [], pres, defStyle: at(pres.documentElement, "p:defaultTextStyle") };
  const ts = [...prels.values()].find((r) => /tableStyles$/.test(r.type));
  deck.tableStyles = ts ? await pkg.load(ts.target) : null;
  for (const id of kids(at(pres.documentElement, "p:sldIdLst"), "p", "sldId")) {
    const rel = prels.get(id.getAttributeNS(NS.r, "id")); if (!rel || !rel.target) continue;
    const s = { part: rel.target, doc: await pkg.load(rel.target), rels: await pkg.rels(rel.target) };
    if (!s.doc) continue;
    if (s.doc.documentElement.getAttribute("show") === "0") s.hidden = true;
    const lay = [...s.rels.values()].find((r) => /slideLayout$/.test(r.type));
    if (lay) { s.layoutPart = lay.target; s.layout = await pkg.load(lay.target); s.layoutRels = await pkg.rels(lay.target);
      const ms = [...s.layoutRels.values()].find((r) => /slideMaster$/.test(r.type));
      if (ms) { s.masterPart = ms.target; s.master = await pkg.load(ms.target); s.masterRels = await pkg.rels(ms.target);
        const th = [...s.masterRels.values()].find((r) => /theme$/.test(r.type)); if (th) s.theme = await pkg.load(th.target); } }
    deck.slides.push(s);
  }
  if (!deck.slides.length) throw new Error("파워포인트 파일에 슬라이드가 없습니다");
  return deck;
}

/* ======================= 색 ======================= */
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h, s, l) {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p); };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
const PRST = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00", gray: "808080", grey: "808080" };
/** 색 요소(a:srgbClr 등의 부모) → { c: "#rrggbb", a: 0~1 } */
function color(el, ctx, phClr) {
  if (!el) return null;
  const c = [...el.children].find((x) => /Clr$/.test(x.localName) || x.localName === "scrgbClr");
  if (!c) return null;
  let hex = "000000";
  if (c.localName === "srgbClr") hex = c.getAttribute("val");
  else if (c.localName === "sysClr") hex = c.getAttribute("lastClr") || (c.getAttribute("val") === "window" ? "FFFFFF" : "000000");
  else if (c.localName === "prstClr") hex = PRST[c.getAttribute("val")] || "000000";
  else if (c.localName === "scrgbClr") hex = ["r", "g", "b"].map((k) => hex2(255 * Math.pow(num(c, k) / 100000, 1 / 2.2))).join("");
  else if (c.localName === "schemeClr") {
    let v = c.getAttribute("val");
    if (v === "phClr") hex = phClr ? phClr.c.slice(1) : "000000";
    else { v = (ctx.clrMap && ctx.clrMap[v]) || v; hex = (ctx.scheme && ctx.scheme[v]) || "000000"; }
  }
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0), a = 1;
  for (const m of c.children) {
    const v = num(m, "val") / 100000;
    if (m.localName === "alpha") a = v;
    else if (m.localName === "lumMod" || m.localName === "lumOff" || m.localName === "satMod") {
      const hsl = rgbToHsl(r, g, b);
      if (m.localName === "lumMod") hsl[2] *= v; else if (m.localName === "lumOff") hsl[2] += v; else hsl[1] *= v;
      hsl[2] = Math.max(0, Math.min(1, hsl[2])); hsl[1] = Math.max(0, Math.min(1, hsl[1]));
      [r, g, b] = hslToRgb(...hsl);
    } else if (m.localName === "tint") { r = r + (255 - r) * (1 - v); g = g + (255 - g) * (1 - v); b = b + (255 - b) * (1 - v); }
    else if (m.localName === "shade") { r *= v; g *= v; b *= v; }
  }
  return { c: "#" + hex2(r) + hex2(g) + hex2(b), a };
}

/* 슬라이드마다 테마·색 지도 */
function slideCtx(deck, s) {
  if (s.ctx) return s.ctx;
  const scheme = {}, th = s.theme && s.theme.documentElement;
  const cs = th && at(th, "a:themeElements/a:clrScheme");
  if (cs) for (const c of cs.children) { const v = color(c, {}, null); if (v) scheme[c.localName] = v.c.slice(1).toUpperCase(); }
  const clrMap = {};
  const cm = s.master && at(s.master.documentElement, "p:clrMap");
  if (cm) for (const a of cm.attributes) clrMap[a.name] = a.value;
  for (const d of [s.layout, s.doc]) { const o = d && at(d.documentElement, "p:clrMapOvr/a:overrideClrMapping"); if (o) for (const a of o.attributes) clrMap[a.name] = a.value; }
  const fonts = {};
  for (const [k, path] of [["mj", "a:themeElements/a:fontScheme/a:majorFont"], ["mn", "a:themeElements/a:fontScheme/a:minorFont"]]) {
    const f = th && at(th, path); if (!f) continue;
    const hang = kids(f, "a", "font").find((x) => x.getAttribute("script") === "Hang");
    fonts[k + "-lt"] = (at(f, "a:latin") || {}).getAttribute?.("typeface") || "";
    fonts[k + "-ea"] = (at(f, "a:ea") || {}).getAttribute?.("typeface") || (hang && hang.getAttribute("typeface")) || "";
    if (!fonts[k + "-ea"] && hang) fonts[k + "-ea"] = hang.getAttribute("typeface");
  }
  const fmt = th && at(th, "a:themeElements/a:fmtScheme");
  s.ctx = { deck, s, scheme, clrMap, fonts, fills: fmt ? [...(at(fmt, "a:fillStyleLst") || { children: [] }).children] : [], bgFills: fmt ? [...(at(fmt, "a:bgFillStyleLst") || { children: [] }).children] : [],
    lines: fmt ? [...(at(fmt, "a:lnStyleLst") || { children: [] }).children] : [] };
  return s.ctx;
}

/* ======================= 글자 모양 물려받기 ======================= */
const TITLE_PH = /^(title|ctrTitle)$/;
/** 자리표시자(제목·본문 칸)라면 레이아웃·마스터의 같은 자리 도형들 */
function placeholderChain(s, sp) {
  const ph = at(sp, "p:nvSpPr/p:nvPr/p:ph") || at(sp, "p:nvPicPr/p:nvPr/p:ph") || at(sp, "p:nvGraphicFramePr/p:nvPr/p:ph");
  if (!ph) return { ph: null, list: [] };
  const type = ph.getAttribute("type") || "body", idx = ph.getAttribute("idx");
  const find = (d) => {
    if (!d) return null;
    const all = [...d.getElementsByTagNameNS(NS.p, "sp")];
    const phOf = (x) => at(x, "p:nvSpPr/p:nvPr/p:ph");
    return all.find((x) => { const q = phOf(x); return q && idx != null && q.getAttribute("idx") === idx; })
      || all.find((x) => { const q = phOf(x); return q && (q.getAttribute("type") || "body") === type; })
      || (TITLE_PH.test(type) ? all.find((x) => { const q = phOf(x); return q && TITLE_PH.test(q.getAttribute("type") || ""); }) : null);
  };
  return { ph: { type, idx }, list: [find(s.layout), find(s.master)].filter(Boolean) };
}
/** 문단 수준(lvl)별 기본 모양 목록 (앞이 우선) */
function lstChain(ctx, sp, txBody, chain, inTable) {
  const L = [];
  const ls = txBody && at(txBody, "a:lstStyle"); if (ls) L.push(ls);
  for (const x of chain.list) { const l = at(x, "p:txBody/a:lstStyle"); if (l) L.push(l); }
  const m = ctx.s.master && ctx.s.master.documentElement;
  if (chain.ph && m) L.push(at(m, TITLE_PH.test(chain.ph.type) ? "p:txStyles/p:titleStyle" : /^(body|obj|subTitle)$/.test(chain.ph.type) || !chain.ph.type ? "p:txStyles/p:bodyStyle" : "p:txStyles/p:otherStyle"));
  else if (inTable && m) L.push(at(m, "p:txStyles/p:otherStyle"));
  if (ctx.deck.defStyle) L.push(ctx.deck.defStyle);
  return L.filter(Boolean);
}
const lvlP = (ls, lvl) => kid(ls, "a", `lvl${lvl + 1}pPr`) || (lvl === 0 ? kid(ls, "a", "defPPr") : null);

/** 문단 모양 값 */
function paraProps(pPr, L, lvl, nLocal = 1) {
  const srcL = [[pPr, true], ...L.map((l, k) => [lvlP(l, lvl), k < nLocal])].filter((x) => x[0]);
  const src = srcL.map((x) => x[0]);
  const attr = (k, d) => { for (const e of src) if (e.hasAttribute(k)) return e.getAttribute(k); return d; };
  const child = (name) => { for (const e of src) { const c = kid(e, "a", name); if (c) return c; } return null; };
  const spacing = (name) => { const c = child(name); if (!c) return null; const p = kid(c, "a", "spcPct"), t = kid(c, "a", "spcPts"); return p ? { pct: num(p, "val") / 100000 } : t ? { pts: num(t, "val") / 100 } : null; };
  // 글머리표: 가장 가까운 정의를 씀 (buNone이 있으면 없음)
  let bu = null;
  for (const e of src) {
    if (kid(e, "a", "buNone")) { bu = null; break; }
    const ch = kid(e, "a", "buChar"), an = kid(e, "a", "buAutoNum"), bl = kid(e, "a", "buBlip");
    if (ch || an || bl) { bu = { char: ch ? ch.getAttribute("char") : null, auto: an ? an.getAttribute("type") : null, start: an ? num(an, "startAt", 1) : 1 }; break; }
  }
  if (bu) { const f = child("buFont"), c = child("buClr"), sp = child("buSzPct"), spt = child("buSzPts"); bu.font = f && f.getAttribute("typeface"); bu.clr = c; bu.szPct = sp ? num(sp, "val") / 100000 : null; bu.szPts = spt ? num(spt, "val") / 100 : null; }
  const tabs = []; const tl = child("tabLst"); if (tl) for (const t of kids(tl, "a", "tab")) tabs.push({ pos: num(t, "pos"), algn: t.getAttribute("algn") || "l" });
  return {
    algn: attr("algn", "l"), marL: +attr("marL", 0), indent: +attr("indent", 0), defTab: +attr("defTabSz", 914400),
    latinLnBrk: attr("latinLnBrk", "0") === "1", eaLnBrk: attr("eaLnBrk", "1") !== "0",
    lnSpc: spacing("lnSpc"), spcBef: spacing("spcBef"), spcAft: spacing("spcAft"), bu, tabs, defRPr: srcL.map(([e, local]) => ({ el: kid(e, "a", "defRPr"), local })).filter((x) => x.el),
  };
}
/** 글자 모양 값 */
function runProps(rPr, pp, ctx, extra) {
  // 앞쪽이 우선: 글자 자체 → 글상자·자리표시자 기본 → (도형 스타일 글자색·글꼴) → 문서 기본
  const local = [rPr, ...pp.defRPr.filter((x) => x.local).map((x) => x.el)].filter(Boolean), deflt = pp.defRPr.filter((x) => !x.local).map((x) => x.el);
  const src = [...local, ...deflt];
  const attr = (k, d) => { for (const e of src) if (e.hasAttribute(k)) return e.getAttribute(k); return d; };
  const child = (name) => { for (const e of src) { const c = kid(e, "a", name); if (c) return c; } return null; };
  const face = (name, fb) => {
    let t = null; for (const e of local) { const c = kid(e, "a", name); if (c) { t = c.getAttribute("typeface"); break; } }
    if (!t && extra.fontRef) t = extra.fontRef[name === "latin" ? "lt" : "ea"];
    if (!t) for (const e of deflt) { const c = kid(e, "a", name); if (c) { t = c.getAttribute("typeface"); break; } }
    if (!t) t = fb;
    if (t && t.startsWith("+")) t = ctx.fonts[t.slice(1)] || "";
    return t || "";
  };
  let fill = null;
  for (const e of [...local, ...(extra.fontClr ? [] : deflt)]) {
    if (kid(e, "a", "noFill")) { fill = { c: "#000000", a: 0 }; break; }
    const f = kid(e, "a", "solidFill"); if (f) { fill = color(f, ctx); break; }
    const g = kid(e, "a", "gradFill"); if (g) { const st = at(g, "a:gsLst/a:gs"); fill = color(st, ctx); break; }
  }
  if (!fill) fill = extra.fontClr || { c: "#" + (ctx.scheme[ctx.clrMap.tx1 || "dk1"] || "000000"), a: 1 };
  const hl = child("highlight");
  const lang = attr("lang", "") || "";
  let latin = face("latin", "+mn-lt"), ea = face("ea", "");
  if (!ea) ea = ctx.fonts[(extra.major ? "mj" : "mn") + "-ea"] || latin;
  const st = {
    sz: (+attr("sz", 1800)) / 100, b: attr("b", "0") === "1", i: attr("i", "0") === "1", u: (attr("u", "none") || "none") !== "none",
    strike: (attr("strike", "noStrike") || "noStrike") !== "noStrike", spc: +attr("spc", 0) / 100, baseline: +attr("baseline", 0) / 100000,
    cap: attr("cap", "none"), fill, hl: hl ? color(hl, ctx) : null, latin, ea, lang,
  };
  st.key = [st.sz, st.b, st.i, st.u, st.strike, st.spc, st.baseline, st.cap, st.fill.c, st.fill.a, st.hl && st.hl.c, latin, ea].join("|");
  return st;
}

/* ======================= 글자 폭 재기 ======================= */
let mctx = null; const wcache = new Map();
const cssFam = (f) => `"${String(f || "").replace(/["\\]/g, "")}", "Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", sans-serif`;
const fontCss = (st, fam, px) => `${st.i ? "italic " : ""}${st.b ? 700 : 400} ${px}px ${cssFam(fam)}`;
/* 이 컴퓨터에 없는 글꼴: 비슷한 무료 글꼴로 그리되, 원래 글꼴의 글자 폭에 맞게 가로로 늘이거나 줄임 (calibrateFonts) */
const famScale = new Map();
const scaleOf = (fam) => famScale.get(fam) || 1;
/** 원본 그림에 맞춰 미리 정해 둔 글꼴 폭 (주보 설정의 '원본에 맞추기' 결과, js/tune.js). calibrateFonts가 이 글꼴은 건드리지 않음 */
let preset = {};
export function presetScales(m) { preset = { ...(m || {}) }; for (const [f, v] of Object.entries(preset)) famScale.set(f, v); }
/** 지금 글꼴 폭 하나만 바꿈 (원본에 맞추기 시험용) */
export function setScale(fam, v) { if (v === 1) famScale.delete(fam); else famScale.set(fam, v); }
function measure(st, fam, text) { return measure0(st, fam, text) * scaleOf(fam); }
function measure0(st, fam, text) {
  if (!text) return 0;
  const key = (st.b ? "b" : "") + (st.i ? "i" : "") + "|" + fam + "|" + text;
  let w = wcache.get(key);
  if (w === undefined) {
    if (!mctx) mctx = document.createElement("canvas").getContext("2d");
    mctx.font = fontCss(st, fam, 100); w = mctx.measureText(text).width / 100;   // 1px 크기 기준 폭
    if (wcache.size > 50000) wcache.clear(); wcache.set(key, w);
  }
  return w;
}
export function clearMeasure() { wcache.clear(); }
/** 한글·한자 등 동아시아 글자인가 (이 글자들은 ea 글꼴로 그림) */
const EA = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef\u3000-\u303f]/;
const EA_PUNCT = /[\u2010-\u206f\u00b7\u2190-\u21ff\u2460-\u24ff\u25a0-\u27bf]/;   // ‘’“”·※ 등: 한국어 글에서는 ea 글꼴
const isEA = (ch, lang) => EA.test(ch) || (EA_PUNCT.test(ch) && /^(ko|ja|zh)/i.test(lang || "ko"));

/* 줄 머리·끝 금칙 */
const NO_START = /[)\]}〉》」』】〕、。，．,.!?:;·'"’”%‰℃〜~\-–—…ーっゃゅょ]/;
const NO_END = /[(\[{〈《「『【〔‘“]/;

/* ======================= 글 줄 나누기 (파워포인트와 같은 규칙) ======================= */
/** 문단 안의 글 조각들 [{ t, rPr, br }] */
function paraItems(p) {
  const out = [];
  for (const c of p.children) {
    if (c.namespaceURI !== NS.a) continue;
    if (c.localName === "r" || c.localName === "fld") out.push({ t: (at(c, "a:t") || {}).textContent || "", rPr: at(c, "a:rPr"), el: c });
    else if (c.localName === "br") out.push({ t: "\n", rPr: at(c, "a:rPr"), br: true, el: c });
  }
  return out;
}
const AUTONUM = (type, n) => {
  const roman = (k) => { let r = "", v = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]; for (const [a, s] of v) while (k >= a) { r += s; k -= a; } return r; };
  const t = String(type || "arabicPeriod");
  let core = /roman/i.test(t) ? roman(n) : /alpha/i.test(t) ? String.fromCharCode(64 + ((n - 1) % 26) + 1) : /circleNum/i.test(t) ? String.fromCharCode(0x2460 + n - 1) : /hangul|ganada/i.test(t) ? "가나다라마바사아자차카타파하"[(n - 1) % 14] : String(n);
  if (/Lc/.test(t)) core = core.toLowerCase();
  return /ParenBoth/.test(t) ? `(${core})` : /ParenR/.test(t) ? core + ")" : /Period/.test(t) ? core + "." : /Plain/.test(t) ? core : core + ".";
};

/**
 * 글상자 글을 줄로 나눔 (EMU 단위)
 * o: { w: 글 넓이, wrap, L: 모양 목록, nLocal, extra: {fontRef, fontClr, major}, scale: 글자 비율(자동 맞춤), lnRed: 줄 간격 줄임 }
 * → { paras: [{ p, pp, lines }], height }
 */
function layoutText(txBody, ctx, o) {
  const scale = o.scale || 1, paras = [];
  let y = 0, autoNo = {};
  const ps = kids(txBody, "a", "p");
  ps.forEach((p, pi) => {
    const pPr = at(p, "a:pPr"), lvl = num(pPr, "lvl", 0);
    const pp = paraProps(pPr, o.L, lvl, o.nLocal);
    const items = paraItems(p), end = at(p, "a:endParaRPr");
    const stOf = (rPr) => { const st = runProps(rPr, pp, ctx, o.extra || {}); st.sz *= scale; if (st.baseline) st.sz *= 0.66; st.key += "|" + st.sz; return st; };
    const endSt = stOf(end || (items.length ? items[items.length - 1].rPr : null));
    // 낱자 조각 → 끊을 수 있는 덩어리(token)
    const toks = []; let charBreak = pp.latinLnBrk;
    items.forEach((it, ii) => {
      const st = stOf(it.rPr);
      if (it.br) { toks.push({ type: "br", parts: [], st }); return; }
      let t = it.t; if (st.cap === "all") t = t.toUpperCase();
      for (const ch of t) {
        if (ch === "\n" || ch === "\v" || ch === "\r") { toks.push({ type: "br", parts: [], st }); continue; }
        const fam = isEA(ch, st.lang) ? st.ea : st.latin;
        const type = ch === "\t" ? "tab" : /\s/.test(ch) && ch !== " " ? "space" : "word";
        const last = toks[toks.length - 1];
        const lp = last && last.parts[last.parts.length - 1];
        const join = last && type === "word" && last.type === "word" && (
          (!charBreak && !(EA.test(ch) && !/[가-힯ᄀ-ᇿ㄰-㆏]/.test(ch)) && !(EA.test(lp.t.slice(-1)) && !/[가-힯ᄀ-ᇿ㄰-㆏]/.test(lp.t.slice(-1))))
          || (pp.eaLnBrk && (NO_START.test(ch) || NO_END.test(lp.t.slice(-1)))));
        if (join || (last && type === "space" && last.type === "space")) {
          if (lp.st.key === st.key && lp.fam === fam) lp.t += ch; else last.parts.push({ t: ch, st, fam, ii, el: it.el });
        } else toks.push({ type, parts: [{ t: ch, st, fam, ii, el: it.el }] });
      }
    });
    const pw = (part) => (measure(part.st, part.fam, part.t) * part.st.sz + part.st.spc * [...part.t].length) * PT_EMU;
    for (const tk of toks) { tk.w = 0; for (const part of tk.parts) { part.w = pw(part); tk.w += part.w; } }
    // 글머리표
    let bullet = null;
    if (pp.bu && toks.some((t) => t.type !== "br")) {
      const st0 = (toks.find((t) => t.parts.length) || { parts: [{ st: endSt }] }).parts[0].st;
      const key = lvl + "|" + pp.bu.auto; if (pp.bu.auto) autoNo[key] = (autoNo[key] || pp.bu.start - 1) + 1;
      const t = pp.bu.auto ? AUTONUM(pp.bu.auto, autoNo[key]) : pp.bu.char || "•";
      const st = { ...st0, sz: pp.bu.szPts ? pp.bu.szPts * scale : st0.sz * (pp.bu.szPct || 1), b: pp.bu.auto ? st0.b : false, u: false, fill: pp.bu.clr ? color(pp.bu.clr, ctx) || st0.fill : st0.fill, spc: 0 };
      const fam = pp.bu.font && !/^\+/.test(pp.bu.font) ? pp.bu.font : st0.latin;
      bullet = { t, st, fam, w: measure(st, fam, t) * st.sz * PT_EMU };
    } else autoNo = {};
    // 줄 나누기
    const W = o.w, lines = [];
    const startX = (first) => first ? pp.marL + pp.indent : pp.marL;
    let line = null;
    const newLine = (first) => { line = { toks: [], x0: startX(first), x: startX(first), first }; if (first && bullet) { const bx = line.x0; line.bullet = { ...bullet, x: bx }; line.x = Math.max(pp.marL, bx + bullet.w); if (pp.marL <= bx) line.x = bx + bullet.w; } line.xs = line.x; lines.push(line); };
    newLine(true);
    const tabStop = (x) => { for (const t of pp.tabs) if (t.pos > x + 1) return t.pos; const d = pp.defTab || 914400; return (Math.floor(x / d) + 1) * d; };
    const fits = (w) => !o.wrap || line.x + w <= W + 1 || !line.toks.some((t) => t.type !== "space");
    for (const tk of toks) {
      if (tk.type === "br") { line.brSt = tk.st; line.br = true; newLine(false); continue; }
      if (tk.type === "tab") { const nx = tabStop(line.x); tk.w = nx - line.x; line.toks.push(tk); line.x = nx; continue; }
      if (tk.type === "space") { line.toks.push(tk); line.x += tk.w; continue; }
      if (fits(tk.w)) { line.toks.push(tk); line.x += tk.w; continue; }
      if (line.toks.some((t) => t.type !== "space")) newLine(false);
      if (o.wrap && line.x + tk.w > W + 1 && tk.parts.length) {
        // 한 덩어리가 한 줄보다 길면 글자 단위로 자름
        const chars = []; for (const part of tk.parts) for (const ch of part.t) chars.push({ ...part, t: ch });
        let cur = { type: "word", parts: [], w: 0 };
        for (const c of chars) {
          c.w = pw(c);
          if (cur.parts.length && line.x + cur.w + c.w > W + 1) { line.toks.push(cur); line.x += cur.w; newLine(false); cur = { type: "word", parts: [], w: 0 }; }
          cur.parts.push(c); cur.w += c.w;
        }
        if (cur.parts.length) { line.toks.push(cur); line.x += cur.w; }
      } else { line.toks.push(tk); line.x += tk.w; }
    }
    // 줄 높이·자리
    const spc = (s, sz) => !s ? 0 : s.pts != null ? s.pts * PT_EMU : s.pct * sz * 1.2 * PT_EMU;
    const firstSz = Math.max(...(toks.filter((t) => t.parts.length).slice(0, 1).flatMap((t) => t.parts.map((x) => x.st.sz))), 0) || endSt.sz;
    if (pi > 0 || o.firstSpcBef) y += spc(pp.spcBef, firstSz);
    for (const ln of lines) {
      const szs = ln.toks.flatMap((t) => t.parts.map((x) => x.st.sz));
      if (ln.bullet) szs.push(ln.bullet.st.sz);
      const sz = szs.length ? Math.max(...szs) : (ln.brSt ? ln.brSt.sz : endSt.sz);
      const pct = pp.lnSpc && pp.lnSpc.pct != null ? Math.max(0.1, pp.lnSpc.pct - (o.lnRed || 0)) : 1 - (o.lnRed || 0);
      const h = pp.lnSpc && pp.lnSpc.pts != null ? pp.lnSpc.pts * PT_EMU * scale : pct * 1.2 * sz * PT_EMU;
      ln.top = y; ln.h = h; ln.sz = sz; ln.base = y + h - 0.22 * sz * PT_EMU * (pp.lnSpc && pp.lnSpc.pts != null ? 1 : pct);
      y += h;
      // 가로 자리 (뒤쪽 빈칸은 셈하지 않음)
      let k = ln.toks.length; while (k > 0 && ln.toks[k - 1].type === "space") k--;
      const used = ln.toks.slice(0, k), cw = used.reduce((s, t) => s + t.w, 0);
      const avail = (o.wrap ? W : Math.max(W, cw + ln.xs)) - ln.xs;
      const lastLine = ln === lines[lines.length - 1] || ln.br;
      let off = 0, gap = 0, gapOn = null;
      if (pp.algn === "ctr") off = (avail - cw) / 2;
      else if (pp.algn === "r") off = avail - cw;
      else if ((pp.algn === "just" && !lastLine) || pp.algn === "dist" || pp.algn === "thaiDist") {
        const extra = avail - cw;
        const sp = used.filter((t, i) => i > 0 && t.type === "space");
        if (extra > 0 && pp.algn === "just" && sp.length) { gapOn = "space"; gap = extra / sp.length; }
        else if (extra > 0) { const n = used.reduce((s, t) => s + t.parts.reduce((q, x) => q + [...x.t].length, 0), 0); if (n > 1) { gapOn = "char"; gap = extra / (n - 1); } }
      }
      if (!o.wrap && pp.algn !== "l" && o.boxW) { /* 줄 바꿈 없는 글상자: 정렬은 글상자 넓이 기준 */ }
      // 그릴 조각
      ln.segs = []; let x = ln.xs + off;
      used.forEach((t, ti) => {
        if (gapOn === "space" && t.type === "space" && ti > 0) { x += t.w + gap; return; }
        for (const part of t.parts) {
          if (gapOn === "char") { for (const ch of part.t) { const w = measure(part.st, part.fam, ch) * part.st.sz * PT_EMU + part.st.spc * PT_EMU; ln.segs.push({ x, t: ch, st: part.st, fam: part.fam, w, el: part.el }); x += w + gap; } continue; }
          const lastSeg = ln.segs[ln.segs.length - 1];
          if (lastSeg && lastSeg.st.key === part.st.key && lastSeg.fam === part.fam && Math.abs(lastSeg.x + lastSeg.w - x) < 1 && t.type !== "tab") { lastSeg.t += part.t; lastSeg.w = measure(part.st, part.fam, lastSeg.t) * part.st.sz * PT_EMU + part.st.spc * [...lastSeg.t].length * PT_EMU; lastSeg.els = (lastSeg.els || [lastSeg.el]).concat(part.el); }
          else if (t.type !== "tab") ln.segs.push({ x, t: part.t, st: part.st, fam: part.fam, w: part.w, el: part.el });
          x += t.type === "tab" ? 0 : part.w;
        }
        if (t.type === "tab") x += t.w;
      });
      ln.w = x - ln.xs - off; ln.left = ln.xs + off;
      if (ln.bullet) ln.bullet.x += 0;
    }
    y += spc(pp.spcAft, firstSz);
    paras.push({ p, pp, lines });
  });
  return { paras, height: y };
}

/* ======================= 도형 모양 ======================= */
function adjOf(spPr, d) {
  const out = { ...d };
  const av = at(spPr, "a:prstGeom/a:avLst");
  if (av) for (const g of kids(av, "a", "gd")) { const m = (g.getAttribute("fmla") || "").match(/^val\s+(-?\d+)/); if (m) out[g.getAttribute("name")] = +m[1]; }
  return out;
}
const f2 = (n) => +n.toFixed(2);
/** 도형 테두리 경로 (px, 도형 왼쪽 위 기준) */
function geomPath(spPr, w, h) {
  const pg = at(spPr, "a:prstGeom"), cg = at(spPr, "a:custGeom");
  const ss = Math.min(w, h);
  const P = (pts) => "M" + pts.map((p) => f2(p[0]) + " " + f2(p[1])).join("L") + "Z";
  if (cg) {
    let d = "";
    for (const path of kids(at(cg, "a:pathLst"), "a", "path")) {
      const pw = num(path, "w") || w * EMU_PX, ph = num(path, "h") || h * EMU_PX, sx = w / pw, sy = h / ph;
      let cx = 0, cy = 0;
      for (const c of path.children) {
        const pts = kids(c, "a", "pt").map((p) => [num(p, "x") * sx, num(p, "y") * sy]);
        if (c.localName === "moveTo") { d += `M${f2(pts[0][0])} ${f2(pts[0][1])}`; [cx, cy] = pts[0]; }
        else if (c.localName === "lnTo") { d += `L${f2(pts[0][0])} ${f2(pts[0][1])}`; [cx, cy] = pts[0]; }
        else if (c.localName === "cubicBezTo") { d += "C" + pts.map((p) => f2(p[0]) + " " + f2(p[1])).join(" "); [cx, cy] = pts[2]; }
        else if (c.localName === "quadBezTo") { d += "Q" + pts.map((p) => f2(p[0]) + " " + f2(p[1])).join(" "); [cx, cy] = pts[1]; }
        else if (c.localName === "arcTo") {
          const wR = num(c, "wR") * sx, hR = num(c, "hR") * sy, st = num(c, "stAng") / 60000 * Math.PI / 180, sw = num(c, "swAng") / 60000 * Math.PI / 180;
          const ox = cx - wR * Math.cos(st), oy = cy - hR * Math.sin(st), ex = ox + wR * Math.cos(st + sw), ey = oy + hR * Math.sin(st + sw);
          d += `A${f2(wR)} ${f2(hR)} 0 ${Math.abs(sw) > Math.PI ? 1 : 0} ${sw > 0 ? 1 : 0} ${f2(ex)} ${f2(ey)}`; cx = ex; cy = ey;
        } else if (c.localName === "close") d += "Z";
      }
    }
    return d || P([[0, 0], [w, 0], [w, h], [0, h]]);
  }
  const prst = pg ? pg.getAttribute("prst") : "rect";
  const A = (d) => adjOf(spPr, d);
  switch (prst) {
    case "line": case "straightConnector1": case "bentConnector1": return `M0 0L${f2(w)} ${f2(h)}`;
    case "roundRect": case "flowChartAlternateProcess": {
      const r = Math.min(ss * (prst === "roundRect" ? A({ adj: 16667 }).adj : 16667) / 100000, w / 2, h / 2);
      return `M${f2(r)} 0H${f2(w - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w)} ${f2(r)}V${f2(h - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w - r)} ${f2(h)}H${f2(r)}A${f2(r)} ${f2(r)} 0 0 1 0 ${f2(h - r)}V${f2(r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(r)} 0Z`;
    }
    case "round2SameRect": {
      const a = A({ adj1: 16667, adj2: 0 }), r = ss * a.adj1 / 100000, q = ss * a.adj2 / 100000;
      return `M${f2(r)} 0H${f2(w - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w)} ${f2(r)}V${f2(h - q)}A${f2(q)} ${f2(q)} 0 0 1 ${f2(w - q)} ${f2(h)}H${f2(q)}A${f2(q)} ${f2(q)} 0 0 1 0 ${f2(h - q)}V${f2(r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(r)} 0Z`;
    }
    case "round1Rect": { const r = ss * A({ adj: 16667 }).adj / 100000; return `M0 0H${f2(w - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w)} ${f2(r)}V${f2(h)}H0Z`; }
    case "snip1Rect": { const r = ss * A({ adj: 16667 }).adj / 100000; return P([[0, 0], [w - r, 0], [w, r], [w, h], [0, h]]); }
    case "snip2SameRect": { const r = ss * A({ adj1: 16667 }).adj1 / 100000; return P([[r, 0], [w - r, 0], [w, r], [w, h], [0, h], [0, r]]); }
    case "ellipse": case "flowChartConnector": return `M0 ${f2(h / 2)}A${f2(w / 2)} ${f2(h / 2)} 0 1 1 ${f2(w)} ${f2(h / 2)}A${f2(w / 2)} ${f2(h / 2)} 0 1 1 0 ${f2(h / 2)}Z`;
    case "triangle": case "flowChartExtract": { const a = prst === "triangle" ? A({ adj: 50000 }).adj : 50000; return P([[w * a / 100000, 0], [w, h], [0, h]]); }
    case "rtTriangle": return P([[0, 0], [w, h], [0, h]]);
    case "diamond": case "flowChartDecision": return P([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case "parallelogram": { const x = ss * A({ adj: 25000 }).adj / 100000; return P([[x, 0], [w, 0], [w - x, h], [0, h]]); }
    case "trapezoid": { const x = ss * A({ adj: 25000 }).adj / 100000; return P([[x, 0], [w - x, 0], [w, h], [0, h]]); }
    case "homePlate": { const x = ss * A({ adj: 50000 }).adj / 100000; return P([[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h]]); }
    case "chevron": { const x = ss * A({ adj: 50000 }).adj / 100000; return P([[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h], [x, h / 2]]); }
    case "hexagon": { const x = ss * A({ adj: 25000 }).adj / 100000; return P([[x, 0], [w - x, 0], [w, h / 2], [w - x, h], [x, h], [0, h / 2]]); }
    case "octagon": { const x = ss * A({ adj: 29289 }).adj / 100000; return P([[x, 0], [w - x, 0], [w, x], [w, h - x], [w - x, h], [x, h], [0, h - x], [0, x]]); }
    case "pentagon": return P([[w / 2, 0], [w, h * 0.38], [w * 0.81, h], [w * 0.19, h], [0, h * 0.38]]);
    case "rightArrow": { const a = A({ adj1: 50000, adj2: 50000 }), t = h * a.adj1 / 200000, x = w - ss * a.adj2 / 100000; return P([[0, h / 2 - t], [x, h / 2 - t], [x, 0], [w, h / 2], [x, h], [x, h / 2 + t], [0, h / 2 + t]]); }
    case "leftArrow": { const a = A({ adj1: 50000, adj2: 50000 }), t = h * a.adj1 / 200000, x = ss * a.adj2 / 100000; return P([[w, h / 2 - t], [x, h / 2 - t], [x, 0], [0, h / 2], [x, h], [x, h / 2 + t], [w, h / 2 + t]]); }
    case "plus": { const x = ss * A({ adj: 25000 }).adj / 100000; return P([[x, 0], [w - x, 0], [w - x, x], [w, x], [w, h - x], [w - x, h - x], [w - x, h], [x, h], [x, h - x], [0, h - x], [0, x], [x, x]]); }
    case "frame": { const x = ss * A({ adj1: 12500 }).adj1 / 100000; return `M0 0H${f2(w)}V${f2(h)}H0Z M${f2(x)} ${f2(x)}V${f2(h - x)}H${f2(w - x)}V${f2(x)}Z`; }
    case "donut": { const r = ss * A({ adj: 25000 }).adj / 100000, rx = w / 2, ry = h / 2, ix = rx - r, iy = ry - r;
      return `M0 ${f2(ry)}A${f2(rx)} ${f2(ry)} 0 1 1 ${f2(w)} ${f2(ry)}A${f2(rx)} ${f2(ry)} 0 1 1 0 ${f2(ry)}Z M${f2(r)} ${f2(ry)}A${f2(ix)} ${f2(iy)} 0 1 0 ${f2(w - r)} ${f2(ry)}A${f2(ix)} ${f2(iy)} 0 1 0 ${f2(r)} ${f2(ry)}Z`; }
    case "star5": { const pts = []; for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.38 : 1, an = -Math.PI / 2 + k * Math.PI / 5; pts.push([w / 2 + r * w / 2 * Math.cos(an), h / 2 + r * h / 2 * Math.sin(an)]); } return P(pts); }
    default: return P([[0, 0], [w, 0], [w, h], [0, h]]);
  }
}
const isLine = (spPr) => { const g = at(spPr, "a:prstGeom"); return !!g && /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(g.getAttribute("prst")); };

/* ======================= 채우기·선 ======================= */
function fillOf(el, ctx, phClr, defs) {
  if (!el) return undefined;
  if (kid(el, "a", "noFill")) return null;
  const sf = kid(el, "a", "solidFill"); if (sf) { const c = color(sf, ctx, phClr); return c ? { c: c.c, a: c.a } : null; }
  const gf = kid(el, "a", "gradFill");
  if (gf) {
    const stops = kids(at(gf, "a:gsLst"), "a", "gs").map((g) => ({ pos: num(g, "pos") / 1000, col: color(g, ctx, phClr) })).filter((s) => s.col).sort((a, b) => a.pos - b.pos);
    if (!stops.length) return null;
    const id = "g" + defs.n++, lin = at(gf, "a:lin"), ang = lin ? num(lin, "ang") / 60000 : 90;
    const rad = ang * Math.PI / 180, dx = Math.cos(rad) / 2, dy = Math.sin(rad) / 2;
    defs.list.push(`<linearGradient id="${id}" x1="${f2(0.5 - dx)}" y1="${f2(0.5 - dy)}" x2="${f2(0.5 + dx)}" y2="${f2(0.5 + dy)}">${stops.map((s) => `<stop offset="${s.pos}%" stop-color="${s.col.c}" stop-opacity="${s.col.a}"/>`).join("")}</linearGradient>`);
    return { c: `url(#${id})`, a: 1 };
  }
  const pf = kid(el, "a", "pattFill"); if (pf) { const c = color(at(pf, "a:fgClr"), ctx, phClr); return c ? { c: c.c, a: c.a * 0.5 } : null; }
  const bf = kid(el, "a", "blipFill"); if (bf) return { blip: bf };
  if (kid(el, "a", "grpFill")) return undefined;
  return undefined;
}
function styleRef(sp, name) { const r = at(sp, "p:style/a:" + name); return r ? { idx: num(r, "idx"), el: r } : null; }
function shapeFill(sp, spPr, ctx, defs) {
  const f = fillOf(spPr, ctx, null, defs);
  if (f !== undefined) return f;
  const r = styleRef(sp, "fillRef");
  if (!r || !r.idx) return null;
  const ph = color(r.el, ctx), lst = r.idx >= 1001 ? ctx.bgFills : ctx.fills, src = lst[(r.idx >= 1001 ? r.idx - 1001 : r.idx - 1)];
  if (!src) return ph ? { c: ph.c, a: ph.a } : null;
  const holder = src.ownerDocument.createElementNS(NS.a, "a:x"); holder.appendChild(src.cloneNode(true));
  return fillOf(holder, ctx, ph, defs) || null;
}
const DASH = { dash: [4, 3], sysDash: [3, 1], dot: [1, 1], sysDot: [1, 1], lgDash: [8, 3], dashDot: [4, 3, 1, 3], lgDashDot: [8, 3, 1, 3], lgDashDotDot: [8, 3, 1, 3, 1, 3], sysDashDot: [3, 1, 1, 1], sysDashDotDot: [3, 1, 1, 1, 1, 1] };
function shapeLine(sp, spPr, ctx, defs) {
  const ln = at(spPr, "a:ln"), r = styleRef(sp, "lnRef");
  const base = r && r.idx ? ctx.lines[r.idx - 1] : null, ph = r ? color(r.el, ctx) : null;
  let fill;
  if (ln) fill = fillOf(ln, ctx, null, defs);
  if (fill === undefined && base) fill = fillOf(base, ctx, ph, defs);
  if (!fill || fill.blip) return null;
  const w = num(ln, "w", NaN), bw = num(base, "w", 9525), width = (isFinite(w) ? w : bw) / EMU_PX;
  const dashEl = at(ln, "a:prstDash") || at(base, "a:prstDash"), dash = dashEl && DASH[dashEl.getAttribute("val")];
  const cap = (ln && ln.getAttribute("cap")) || (base && base.getAttribute("cap")) || "sq";
  return { c: fill.c, a: fill.a, w: Math.max(width, 0.1), dash: dash ? dash.map((d) => f2(d * Math.max(width, 0.75))).join(" ") : "", cap: cap === "rnd" ? "round" : cap === "flat" ? "butt" : "square",
    head: (at(ln, "a:headEnd") || {}).getAttribute?.("type"), tail: (at(ln, "a:tailEnd") || {}).getAttribute?.("type") };
}

/* ======================= 슬라이드 훑기 ======================= */
const xesc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function xfrmOf(el) {
  const x = at(el, "a:xfrm") || at(el, "p:xfrm"); if (!x) return null;
  const off = at(x, "a:off"), ext = at(x, "a:ext");
  return { x: num(off, "x"), y: num(off, "y"), w: num(ext, "cx"), h: num(ext, "cy"), rot: num(x, "rot") / 60000, flipH: x.getAttribute("flipH") === "1", flipV: x.getAttribute("flipV") === "1", chOff: at(x, "a:chOff"), chExt: at(x, "a:chExt") };
}
/** 도형마다 차례로 visit(el, 자리, 종류) — 묶음(그룹) 안 도형은 바깥 자리로 바꿔 줌 */
function walkTree(tree, visit, tf = (r) => r, src = "slide") {
  if (!tree) return;
  for (const el of tree.children) {
    if (el.namespaceURI !== NS.p) continue;
    const name = el.localName;
    if (name === "grpSp") {
      const g = xfrmOf(at(el, "p:grpSpPr")); if (!g) { walkTree(el, visit, tf, src); continue; }
      const cx = num(g.chOff, "x"), cy = num(g.chOff, "y"), cw = num(g.chExt, "cx") || g.w, ch = num(g.chExt, "cy") || g.h;
      const sx = g.w / (cw || 1), sy = g.h / (ch || 1);
      const inner = (r) => tf({ ...r, x: g.x + (r.x - cx) * sx, y: g.y + (r.y - cy) * sy, w: r.w * sx, h: r.h * sy });
      walkTree(el, visit, inner, src);
    } else if (/^(sp|pic|cxnSp|graphicFrame)$/.test(name)) visit(el, tf, src);
    else if (name === "AlternateContent") { const fb = [...el.children].find((c) => c.localName === "Fallback") || [...el.children][0]; if (fb) walkTree(fb, visit, tf, src); }
  }
}

/** 도형의 자리 (자리표시자는 레이아웃·마스터에서 물려받음) */
function placeOf(el, s) {
  const spPr = at(el, "p:spPr") || at(el, "p:grpSpPr");
  let r = el.localName === "graphicFrame" ? xfrmOf(el) : xfrmOf(spPr);
  if (!r) { const ch = placeholderChain(s, el); for (const x of ch.list) { r = xfrmOf(at(x, "p:spPr")); if (r) break; } }
  return r;
}

/** 이미지 rel → data URL */
async function mediaUrl(deck, part, rels, id) {
  const rel = rels && rels.get(id); if (!rel || !rel.target) return null;
  deck.media = deck.media || new Map();
  if (deck.media.has(rel.target)) return deck.media.get(rel.target);
  const ext = (rel.target.split(".").pop() || "").toLowerCase();
  const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp" }[ext];
  let url = null;
  if (mime) { const u = await deck.pkg.bytes(rel.target); if (u) { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); url = `data:${mime};base64,${btoa(s)}`; } }
  deck.media.set(rel.target, url); return url;
}

/** 글상자 글 그리기 준비: 줄 나눔 결과 + 글 영역 (EMU) */
function textBox(el, txBody, r, ctx, s, opt = {}) {
  const chain = placeholderChain(s, el);
  const bps = [at(txBody, "a:bodyPr"), ...chain.list.map((x) => at(x, "p:txBody/a:bodyPr"))].filter(Boolean);
  const ba = (k, d) => { for (const b of bps) if (b.hasAttribute(k)) return b.getAttribute(k); return d; };
  const bchild = (n) => { for (const b of bps) { const c = kid(b, "a", n); if (c) return c; } return null; };
  const ins = opt.ins || { l: +ba("lIns", 91440), t: +ba("tIns", 45720), r: +ba("rIns", 91440), b: +ba("bIns", 45720) };
  const fontRefEl = at(el, "p:style/a:fontRef");
  const extra = { major: chain.ph && TITLE_PH.test(chain.ph.type) };
  if (fontRefEl) { const c = color(fontRefEl, ctx); if (c) extra.fontClr = c; const idx = fontRefEl.getAttribute("idx"); if (idx === "major" || idx === "minor") extra.fontRef = { lt: "+" + (idx === "major" ? "mj" : "mn") + "-lt", ea: "+" + (idx === "major" ? "mj" : "mn") + "-ea" }; }
  if (opt.extra) Object.assign(extra, opt.extra);
  const local = (txBody && at(txBody, "a:lstStyle") ? 1 : 0) + chain.list.filter((x) => at(x, "p:txBody/a:lstStyle")).length;
  const L = opt.L || lstChain(ctx, el, txBody, chain, opt.inTable);
  const na = bchild("normAutofit");
  const wrap = ba("wrap", "square") !== "none";
  const numCol = Math.max(1, +ba("numCol", 1)), spcCol = +ba("spcCol", 0);
  const W = Math.max(1, r.w - ins.l - ins.r), colW = numCol > 1 ? (W - spcCol * (numCol - 1)) / numCol : W;
  const o = { w: colW, wrap, L, nLocal: opt.nLocal != null ? opt.nLocal : local, extra, scale: na ? num(na, "fontScale", 100000) / 100000 : 1, lnRed: na ? num(na, "lnSpcReduction", 0) / 100000 : 0 };
  const lay = layoutText(txBody, ctx, o);
  return { r, ins, wrap, anchor: ba("anchor", "t"), vert: ba("vert", "horz"), numCol, spcCol, colW, lay, o, autofit: bchild("spAutoFit") ? "sp" : na ? "norm" : "" };
}
/** 줄마다 절대 자리 (EMU): 세로 맞춤·단 나누기 적용 */
function placeLines(tb) {
  const { r, ins, lay } = tb, H = r.h - ins.t - ins.b;
  const lines = lay.paras.flatMap((p, pi) => p.lines.map((ln, li) => ({ ln, pi, li })));
  let col = 0, dy = 0;
  if (tb.numCol > 1) {   // 여러 단: 높이를 넘으면 다음 단으로
    let base = 0; for (const x of lines) { if (x.ln.top + x.ln.h - base > H + 1 && col < tb.numCol - 1 && x.ln.top > base) { col++; base = x.ln.top; } x.col = col; x.base = base; }
  }
  const total = tb.numCol > 1 ? Math.max(...lines.map((x) => x.ln.top + x.ln.h - (x.base || 0)), 0) : lay.height;
  if (tb.anchor === "ctr") dy = (H - total) / 2; else if (tb.anchor === "b") dy = H - total;
  for (const x of lines) {
    x.ox = r.x + ins.l + (x.col || 0) * (tb.colW + tb.spcCol);
    x.oy = r.y + ins.t + dy - (x.base || 0);
  }
  return lines;
}

/* ======================= 표 ======================= */
function tableStyleOf(deck, tbl) {
  const id = (at(tbl, "a:tblPr/a:tableStyleId") || {}).textContent || "";
  const root = deck.tableStyles && deck.tableStyles.documentElement;
  return root ? kids(root, "a", "tblStyle").find((t) => t.getAttribute("styleId") === id) || null : null;
}
function tableCells(deck, el, r, ctx) {
  const tbl = at(el, "a:graphic/a:graphicData/a:tbl"); if (!tbl) return null;
  const cols = kids(at(tbl, "a:tblGrid"), "a", "gridCol").map((c) => num(c, "w"));
  const rows = kids(tbl, "a", "tr"), tp = at(tbl, "a:tblPr"), sty = tableStyleOf(deck, tbl);
  const flag = (k) => tp && tp.getAttribute(k) === "1";
  const part = (name) => sty ? kid(sty, "a", name) : null;
  const cells = [];
  const xs = [r.x]; cols.forEach((w) => xs.push(xs[xs.length - 1] + w));
  let y = r.y;
  rows.forEach((tr, ri) => {
    const tcs = kids(tr, "a", "tc"), rowCells = [];
    let h = num(tr, "h");
    tcs.forEach((tc, ci) => {
      if (tc.getAttribute("hMerge") === "1" || tc.getAttribute("vMerge") === "1") return;
      const span = num(tc, "gridSpan", 1), rspan = num(tc, "rowSpan", 1), tcPr = at(tc, "a:tcPr");
      const parts = [part("wholeTbl")];
      if (flag("bandRow")) parts.push(part((ri - (flag("firstRow") ? 1 : 0)) % 2 === 0 ? "band1H" : "band2H"));
      if (flag("bandCol")) parts.push(part(ci % 2 === 0 ? "band1V" : "band2V"));
      if (flag("firstCol") && ci === 0) parts.push(part("firstCol"));
      if (flag("lastCol") && ci === tcs.length - 1) parts.push(part("lastCol"));
      if (flag("firstRow") && ri === 0) parts.push(part("firstRow"));
      if (flag("lastRow") && ri === rows.length - 1) parts.push(part("lastRow"));
      const ps = parts.filter(Boolean).reverse();   // 뒤가 우선
      const sFill = (() => { for (const p of ps) { const f = at(p, "a:tcStyle/a:fill"); if (f) { const v = fillOf(f, ctx, null, { n: 0, list: [] }); if (v !== undefined) return v; } } return null; })();
      const fill = (() => { const v = fillOf(tcPr, ctx, null, { n: 0, list: [] }); return v !== undefined ? v : sFill; })();
      const bdr = {};
      for (const [side, own, outer, inner] of [["l", "lnL", "left", "insideV"], ["r", "lnR", "right", "insideV"], ["t", "lnT", "top", "insideH"], ["b", "lnB", "bottom", "insideH"]]) {
        const o = at(tcPr, "a:" + own);
        if (o) { const f = fillOf(o, ctx, null, { n: 0, list: [] }); bdr[side] = f && !f.blip && num(o, "w", 12700) > 0 ? { c: f.c, a: f.a, w: num(o, "w", 12700) / EMU_PX } : null; continue; }
        const edge = side === "l" ? ci === 0 : side === "r" ? ci + span >= cols.length : side === "t" ? ri === 0 : ri + rspan >= rows.length;
        for (const p of ps) { const b = at(p, "a:tcStyle/a:tcBdr/a:" + (edge ? outer : inner) + "/a:ln"); if (b) { const f = fillOf(b, ctx, null, { n: 0, list: [] }); bdr[side] = f && !f.blip ? { c: f.c, a: f.a, w: num(b, "w", 12700) / EMU_PX } : null; break; } }
      }
      // 표 글자 모양 (굵게·글자색)
      const tx = ps.map((p) => at(p, "a:tcTxStyle")).find(Boolean);
      const extra = {}; if (tx) { const c = color(tx, ctx); if (c) extra.fontClr = c; }
      const ins = { l: num(tcPr, "marL", 91440), r: num(tcPr, "marR", 91440), t: num(tcPr, "marT", 45720), b: num(tcPr, "marB", 45720) };
      const box = { x: xs[ci], y, w: xs[Math.min(ci + span, cols.length)] - xs[ci], h };
      const txBody = at(tc, "a:txBody");
      const cell = { tc, txBody, ri, ci, rspan, box, fill, bdr, anchor: (tcPr && tcPr.getAttribute("anchor")) || "t", ins, extra, bold: tx && tx.getAttribute("b") === "on" };
      if (txBody) {
        cell.tb = textBox(el, txBody, box, ctx, ctx.s, { ins, inTable: true, extra, nLocal: at(txBody, "a:lstStyle") ? 1 : 0 });
        cell.tb.anchor = cell.anchor === "ctr" ? "ctr" : cell.anchor === "b" ? "b" : "t";
        if (rspan === 1) h = Math.max(h, cell.tb.lay.height + ins.t + ins.b);
      }
      rowCells.push(cell);
    });
    rowCells.forEach((c) => { if (c.rspan === 1) c.box.h = h; });
    cells.push(...rowCells); rows[ri]._y = y; rows[ri]._h = h; y += h;
  });
  for (const c of cells) if (c.rspan > 1) c.box.h = rows.slice(c.ri, c.ri + c.rspan).reduce((s, tr) => s + (tr._h || 0), 0);
  for (const c of cells) if (c.tb) c.tb.r = c.box;
  return cells;
}

/* ======================= 슬라이드 그리기 (SVG) ======================= */
const px = (e) => f2(e / EMU_PX);
const ptPx = (pt) => pt * 96 / 72;
function textSvg(tb, out, boxes, key, owner, relayout) {
  const placed = placeLines(tb);
  for (const x of placed) {
    const { ln } = x;
    if (ln.bullet) { const b = ln.bullet; out.push(`<text x="${px(x.ox + b.x)}" y="${px(x.oy + ln.base)}" font-family='${xesc(cssFam(b.fam))}' font-size="${f2(ptPx(b.st.sz))}" font-weight="${b.st.b ? 700 : 400}" fill="${b.st.fill.c}">${xesc(b.t)}</text>`); }
    for (const sg of ln.segs) {
      const st = sg.st, X = x.ox + sg.x, Y = x.oy + ln.base - (st.baseline ? st.baseline * st.sz / 0.66 * PT_EMU : 0);
      if (st.hl) out.push(`<rect x="${px(X)}" y="${px(x.oy + ln.top)}" width="${px(sg.w)}" height="${px(ln.h)}" fill="${st.hl.c}"/>`);
      if (!st.fill || st.fill.a === 0) continue;
      const sx = scaleOf(sg.fam), pos = sx !== 1 ? `x="0" y="0" transform="translate(${px(X)} ${px(Y)}) scale(${+sx.toFixed(4)} 1)"` : `x="${px(X)}" y="${px(Y)}"`;
      out.push(`<text ${pos} font-family='${xesc(cssFam(sg.fam))}' font-size="${f2(ptPx(st.sz))}" font-weight="${st.b ? 700 : 400}"${st.i ? ' font-style="italic"' : ""} fill="${st.fill.c}"${st.fill.a < 1 ? ` fill-opacity="${f2(st.fill.a)}"` : ""}${st.spc ? ` letter-spacing="${f2(ptPx(st.spc) / sx)}"` : ""}${st.u || st.strike ? ` text-decoration="${st.u ? "underline" : ""}${st.strike ? " line-through" : ""}"` : ""} xml:space="preserve">${xesc(sg.t)}</text>`);
    }
  }
  if (boxes) boxes.push({ key, el: owner, tb, relayout, lines: placed.map((x) => ({ pi: x.pi, li: x.li, br: !!x.ln.br, x: x.ox + x.ln.left, y: x.oy + x.ln.top, w: x.ln.w, h: x.ln.h, text: x.ln.segs.map((s) => s.t).join(""), segs: x.ln.segs.map((s) => ({ x: x.ox + s.x, w: s.w, el: s.el, els: s.els })) })) });
}

/**
 * 슬라이드 하나 → SVG 글 (px, 96dpi). boxes: 글상자마다 줄 자리 (칸 자리 지도·이름 짓기에 씀)
 */
export async function renderSlideSvg(deck, i) {
  const s = deck.slides[i], ctx = slideCtx(deck, s), defs = { n: 0, list: [] }, out = [], boxes = [];
  const W = deck.w, H = deck.h;
  const txIdx = new Map(); let n = 0;
  for (const t of s.doc.getElementsByTagNameNS("*", "txBody")) txIdx.set(t, n++);
  // 배경
  let bg = null;
  for (const d of [s.doc, s.layout, s.master]) {
    const b = d && at(d.documentElement, "p:cSld/p:bg"); if (!b) continue;
    const bp = at(b, "p:bgPr"), br = at(b, "p:bgRef");
    if (bp) { bg = fillOf(bp, ctx, null, defs); if (bg && bg.blip) { const id = at(bg.blip, "a:blip").getAttributeNS(NS.r, "embed"); bg = { img: await mediaUrl(deck, s.part, d === s.doc ? s.rels : d === s.layout ? s.layoutRels : s.masterRels, id) }; } }
    else if (br) { const idx = num(br, "idx"), ph = color(br, ctx), src = idx >= 1001 ? ctx.bgFills[idx - 1001] : ctx.fills[idx - 1];
      if (src) { const h = src.ownerDocument.createElementNS(NS.a, "a:x"); h.appendChild(src.cloneNode(true)); bg = fillOf(h, ctx, ph, defs); } else bg = ph; }
    break;
  }
  out.push(`<rect width="${px(W)}" height="${px(H)}" fill="#fff"/>`);
  if (bg && bg.img) out.push(`<image href="${bg.img}" width="${px(W)}" height="${px(H)}" preserveAspectRatio="none"/>`);
  else if (bg && bg.c) out.push(`<rect width="${px(W)}" height="${px(H)}" fill="${bg.c}" fill-opacity="${bg.a}"/>`);

  const draw = async (el, tf, src) => {
    const rels = src === "slide" ? s.rels : src === "layout" ? s.layoutRels : s.masterRels;
    const isPh = !!(at(el, "p:nvSpPr/p:nvPr/p:ph") || at(el, "p:nvPicPr/p:nvPr/p:ph"));
    if (src !== "slide" && isPh) return;
    const r0 = placeOf(el, s); if (!r0) return;
    const r = tf(r0), X = px(r.x), Y = px(r.y), w = r.w / EMU_PX, h = r.h / EMU_PX;
    const rot = r0.rot || 0, cx = X + w / 2, cy = Y + h / 2;
    const tr = `translate(${X} ${Y})` + (rot ? ` rotate(${f2(rot)} ${f2(w / 2)} ${f2(h / 2)})` : "") + (r0.flipH || r0.flipV ? ` translate(${r0.flipH ? f2(w) : 0} ${r0.flipV ? f2(h) : 0}) scale(${r0.flipH ? -1 : 1} ${r0.flipV ? -1 : 1})` : "");
    if (el.localName === "graphicFrame") {
      const cells = tableCells(deck, el, r, ctx); if (!cells) return;
      for (const c of cells) if (c.fill && c.fill.c) out.push(`<rect x="${px(c.box.x)}" y="${px(c.box.y)}" width="${px(c.box.w)}" height="${px(c.box.h)}" fill="${c.fill.c}" fill-opacity="${c.fill.a}"/>`);
      for (const c of cells) {
        const b = c.box, L = [["l", b.x, b.y, b.x, b.y + b.h], ["r", b.x + b.w, b.y, b.x + b.w, b.y + b.h], ["t", b.x, b.y, b.x + b.w, b.y], ["b", b.x, b.y + b.h, b.x + b.w, b.y + b.h]];
        for (const [k, x1, y1, x2, y2] of L) { const d = c.bdr[k]; if (d && d.w > 0) out.push(`<line x1="${px(x1)}" y1="${px(y1)}" x2="${px(x2)}" y2="${px(y2)}" stroke="${d.c}" stroke-opacity="${d.a}" stroke-width="${f2(d.w)}" stroke-linecap="square"/>`); }
      }
      for (const c of cells) if (c.tb) textSvg(c.tb, out, src === "slide" ? boxes : null, txIdx.get(c.txBody), c.tc, () => { const t = textBox(el, c.txBody, c.box, ctx, s, { ins: c.ins, inTable: true, extra: c.extra, nLocal: at(c.txBody, "a:lstStyle") ? 1 : 0 }); t.anchor = c.tb.anchor; return t; });
      return;
    }
    const spPr = at(el, "p:spPr");
    const d = geomPath(spPr, w, h);
    if (el.localName === "pic") {
      const blip = at(el, "p:blipFill/a:blip"), id = blip && blip.getAttributeNS(NS.r, "embed");
      const url = id ? await mediaUrl(deck, s.part, rels, id) : null;
      if (url) {
        const sr = at(el, "p:blipFill/a:srcRect"), l = num(sr, "l") / 1e5, t = num(sr, "t") / 1e5, rr = num(sr, "r") / 1e5, bb = num(sr, "b") / 1e5;
        const iw = w / Math.max(0.01, 1 - l - rr), ih = h / Math.max(0.01, 1 - t - bb), cid = "c" + defs.n++;
        defs.list.push(`<clipPath id="${cid}"><path d="${d}"/></clipPath>`);
        const alpha = at(blip, "a:alphaModFix"), op = alpha ? num(alpha, "amt", 100000) / 1e5 : 1;
        out.push(`<g transform="${tr}"><image href="${url}" x="${f2(-l * iw)}" y="${f2(-t * ih)}" width="${f2(iw)}" height="${f2(ih)}" preserveAspectRatio="none" clip-path="url(#${cid})"${op < 1 ? ` opacity="${f2(op)}"` : ""}/></g>`);
      }
      const lnp = shapeLine(el, spPr, ctx, defs);
      if (lnp && at(spPr, "a:ln")) out.push(`<path transform="${tr}" d="${d}" fill="none" stroke="${lnp.c}" stroke-opacity="${lnp.a}" stroke-width="${f2(lnp.w)}"/>`);
      return;
    }
    const line = isLine(spPr);
    let fl = line ? null : shapeFill(el, spPr, ctx, defs);
    if (fl && fl.blip) {
      const id = at(fl.blip, "a:blip") && at(fl.blip, "a:blip").getAttributeNS(NS.r, "embed"), url = id ? await mediaUrl(deck, s.part, rels, id) : null, cid = "c" + defs.n++;
      if (url) { defs.list.push(`<clipPath id="${cid}"><path d="${d}"/></clipPath>`); out.push(`<g transform="${tr}"><image href="${url}" width="${f2(w)}" height="${f2(h)}" preserveAspectRatio="none" clip-path="url(#${cid})"/></g>`); }
      fl = null;
    }
    const st = shapeLine(el, spPr, ctx, defs);
    if ((fl && fl.c) || st) {
      out.push(`<path transform="${tr}" d="${d}" fill="${fl && fl.c ? fl.c : "none"}"${fl && fl.a < 1 ? ` fill-opacity="${f2(fl.a)}"` : ""}${st ? ` stroke="${st.c}" stroke-opacity="${st.a}" stroke-width="${f2(st.w)}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ""} stroke-linecap="${st.cap}" stroke-linejoin="round"` : ""}/>`);
    }
    const txBody = at(el, "p:txBody");
    if (txBody && txBody.textContent.trim()) {
      const tb = textBox(el, txBody, r, ctx, s);
      const sub = [];
      textSvg(tb, sub, src === "slide" ? boxes : null, txIdx.get(txBody), el, () => textBox(el, txBody, r, ctx, s));
      if (rot) out.push(`<g transform="rotate(${f2(rot)} ${f2(cx)} ${f2(cy)})">${sub.join("")}</g>`); else out.push(...sub);
    } else if (txBody && src === "slide") {
      const tb = textBox(el, txBody, r, ctx, s); boxes.push({ key: txIdx.get(txBody), el, tb, lines: [], relayout: () => textBox(el, txBody, r, ctx, s) });
    }
  };
  const show = (d) => !d || d.documentElement.getAttribute("showMasterSp") !== "0";
  const jobs = [];
  if (show(s.doc) && show(s.layout) && s.master) walkTree(at(s.master.documentElement, "p:cSld/p:spTree"), (el, tf) => jobs.push([el, tf, "master"]), undefined, "master");
  if (show(s.doc) && s.layout) walkTree(at(s.layout.documentElement, "p:cSld/p:spTree"), (el, tf) => jobs.push([el, tf, "layout"]));
  walkTree(at(s.doc.documentElement, "p:cSld/p:spTree"), (el, tf) => jobs.push([el, tf, "slide"]));
  for (const [el, tf, src] of jobs) { try { await draw(el, tf, src); } catch (e) { console.warn("pptx draw", e); } }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px(W)}" height="${px(H)}" viewBox="0 0 ${px(W)} ${px(H)}"><defs>${defs.list.join("")}</defs>${out.join("")}</svg>`;
  return { svg, w: W / EMU_PX, h: H / EMU_PX, boxes };
}

/** 슬라이드 하나를 canvas에 (scale 1 = 96dpi) */
export async function renderSlide(deck, i, scale = 1) {
  const { svg, w, h, boxes } = await renderSlideSvg(deck, i);
  const url = URL.createObjectURL(new Blob([withFonts(svg)], { type: "image/svg+xml" }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    c.boxes = boxes; return c;
  } finally { URL.revokeObjectURL(url); }
}

let libP = null;
function loadPdfLib() {
  if (libP) return libP;
  libP = new Promise((ok, bad) => {
    if (window.PDFLib) return ok(window.PDFLib);
    const sc = document.createElement("script"); sc.src = new URL("./vendor/pdf-lib.min.js", import.meta.url).href;
    sc.onload = () => ok(window.PDFLib); sc.onerror = () => { libP = null; bad(new Error("PDF 만들기 도구를 불러오지 못했습니다")); };
    document.head.appendChild(sc);
  });
  return libP;
}
/** 모든 슬라이드를 그림으로 그려 PDF로 (인쇄용 약 250dpi). 숨긴 슬라이드는 뺌 */
export async function pptxToPdf(deck, onProgress) {
  const { PDFDocument } = await loadPdfLib();
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const pdf = await PDFDocument.create(), SCALE = 2.6, list = deck.slides.map((s, i) => i).filter((i) => !deck.slides[i].hidden);
  for (const [k, i] of list.entries()) {
    onProgress && onProgress(k + 1, list.length);
    const c = await renderSlide(deck, i, SCALE);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
    const img = await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const w = deck.w / PT_EMU, h = deck.h / PT_EMU;
    pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    c.width = c.height = 0;
  }
  return pdf.save();
}

/** 문서에 쓰인 글꼴들 [{ name, sample }] (글꼴 표·바꾸기 계획에 씀) */
export async function pptxFonts(deck) {
  const seen = new Map();
  for (let i = 0; i < deck.slides.length; i++) {
    const { boxes } = await renderSlideSvg(deck, i);
    for (const b of boxes) for (const p of b.tb.lay.paras) for (const ln of p.lines) for (const sg of ln.segs) {
      if (!sg.fam || !sg.t.trim()) continue;
      if (!seen.has(sg.fam)) seen.set(sg.fam, { name: sg.fam, alias: [], sample: "" });
      const f = seen.get(sg.fam); if (f.sample.length < 12) f.sample += sg.t.replace(/\s+/g, "");
    }
  }
  return [...seen.values()];
}

/* ======================= 줄 목록 (바뀐 곳 찾기·표시) ======================= */
const MARK_RE = /\{\{\s*([^{}]{1,30}?)\s*\}\}/g;
const tOf = (r) => at(r, "a:t");
/** 슬라이드마다 글상자들 (문서 순서) */
const txBodiesOf = (s) => [...s.doc.getElementsByTagNameNS("*", "txBody")];
/**
 * 모든 글 줄 [{ si, key, pi, seg, text, pieces:[{ r, start, end }] }]
 * 줄 = 문단 안에서 줄 바꿈(Shift+Enter)으로 나뉜 한 줄
 */
export function pptxRows(deck) {
  const rows = [];
  deck.slides.forEach((s, si) => txBodiesOf(s).forEach((tb, key) => kids(tb, "a", "p").forEach((p, pi) => {
    let row = { si, key, pi, seg: 0, text: "", pieces: [] }; rows.push(row);
    for (const c of p.children) {
      if (c.namespaceURI !== NS.a) continue;
      if (c.localName === "br") { row = { si, key, pi, seg: row.seg + 1, text: "", pieces: [] }; rows.push(row); continue; }
      if (c.localName !== "r" && c.localName !== "fld") continue;
      const t = (tOf(c) || {}).textContent || "";
      row.pieces.push({ r: c, start: row.text.length, end: row.text.length + t.length }); row.text += t;
    }
  })));
  return rows;
}
function setT(r, text) { let t = tOf(r); if (!t) { t = r.ownerDocument.createElementNS(NS.a, "a:t"); r.appendChild(t); } t.textContent = text; }
/** 줄 안의 [at, at+len) 글자를 text로 바꿈 (첫 조각의 글자 모양을 따름). 바꾼 조각(run) 돌려줌 */
function replaceSpan(row, atI, len, text) {
  const end = atI + len; let first = null;
  for (const pc of row.pieces) {
    if (pc.end <= atI && !(len === 0 && pc.end === atI && !first)) continue;
    if (pc.start >= end && first) break;
    const t = (tOf(pc.r) || {}).textContent || "";
    if (!first) { first = pc.r; setT(pc.r, t.slice(0, Math.max(0, atI - pc.start)) + text + (end <= pc.end ? t.slice(end - pc.start) : "")); if (end <= pc.end) break; continue; }
    if (end >= pc.end) { pc.r.parentNode && pc.r.parentNode.removeChild(pc.r); }
    else { setT(pc.r, t.slice(end - pc.start)); break; }
  }
  return first;
}
/** 사람이 파워포인트에서 직접 적은 {{이름}}이 여러 조각(run)으로 나뉘었으면 한 조각으로 모음 */
function normalizeMarks(deck) {
  for (const row of pptxRows(deck)) {
    const hits = [...row.text.matchAll(MARK_RE)];
    for (const m of hits.reverse()) {
      const inOne = row.pieces.some((pc) => pc.start <= m.index && pc.end >= m.index + m[0].length);
      if (!inOne) { replaceSpan(row, m.index, m[0].length, `{{${m[1]}}}`); deck.dirty.add(deck.slides[row.si].part); }
    }
  }
}

/* ---------- 틀 정보 (원래 글·크기): 파일 안 '사용자 지정 속성'에 보관 → 파워포인트에서 열어도 그대로 남음 ---------- */
const META = "WorshipStudio";
async function readMeta(deck) {
  const d = await deck.pkg.load("docProps/custom.xml");
  if (d) for (const p of d.documentElement.children) if (p.getAttribute("name") === META) { try { return JSON.parse(p.textContent); } catch (e) { /* 깨졌으면 새로 */ } }
  return { v: 1, orig: {}, base: {} };
}
async function writeMeta(deck, meta) {
  const json = JSON.stringify(meta), pkg = deck.pkg, CP = "http://schemas.openxmlformats.org/officeDocument/2006/custom-properties", VT = "http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes";
  let d = await pkg.load("docProps/custom.xml");
  if (!d) {
    d = new DOMParser().parseFromString(`<Properties xmlns="${CP}" xmlns:vt="${VT}"></Properties>`, "application/xml");
    pkg.docs.set("docProps/custom.xml", d); deck.added.add("docProps/custom.xml");
    const ct = await pkg.load("[Content_Types].xml"), CT = ct.documentElement.namespaceURI;
    if (![...ct.documentElement.children].some((o) => o.getAttribute("PartName") === "/docProps/custom.xml")) {
      const o = ct.createElementNS(CT, "Override"); o.setAttribute("PartName", "/docProps/custom.xml"); o.setAttribute("ContentType", "application/vnd.openxmlformats-officedocument.custom-properties+xml"); ct.documentElement.appendChild(o); deck.dirty.add("[Content_Types].xml");
    }
    const rr = await pkg.load("_rels/.rels"), RN = rr.documentElement.namespaceURI;
    if (![...rr.documentElement.children].some((o) => /custom-properties$/.test(o.getAttribute("Type") || ""))) {
      const ids = new Set([...rr.documentElement.children].map((o) => o.getAttribute("Id"))); let k = 1; while (ids.has("rId" + k)) k++;
      const o = rr.createElementNS(RN, "Relationship"); o.setAttribute("Id", "rId" + k); o.setAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties"); o.setAttribute("Target", "docProps/custom.xml"); rr.documentElement.appendChild(o); deck.dirty.add("_rels/.rels");
    }
  }
  const root = d.documentElement;
  let prop = [...root.children].find((p) => p.getAttribute("name") === META);
  if (!prop) {
    const pids = [...root.children].map((p) => +p.getAttribute("pid") || 1);
    prop = d.createElementNS(CP, "property"); prop.setAttribute("fmtid", "{D5CDD505-2E9C-101B-9397-08002B2CF9AE}"); prop.setAttribute("pid", String(Math.max(1, ...pids) + 1)); prop.setAttribute("name", META);
    root.appendChild(prop);
  }
  while (prop.firstChild) prop.removeChild(prop.firstChild);
  const v = d.createElementNS(VT, "vt:lpwstr"); v.textContent = json; prop.appendChild(v);
  deck.dirty.add("docProps/custom.xml");
}

/** 긴 칸(글상자 통째로): 도형의 '대체 텍스트'에 {{이름}} 또는 {{이름}}#2 (여러 글상자에 이어 씀) */
function blockMarks(deck) {
  const out = [];
  deck.slides.forEach((s, si) => {
    for (const nv of s.doc.getElementsByTagNameNS(NS.p, "cNvPr")) {
      const m = String(nv.getAttribute("descr") || "").match(/^\s*\{\{\s*([^{}]{1,30}?)\s*\}\}\s*(?:#(\d+))?\s*$/);
      if (!m) continue;
      const sp = nv.parentNode && nv.parentNode.parentNode, tb = sp && at(sp, "p:txBody");
      if (tb) out.push({ name: m[1], order: +(m[2] || 1), si, sp, txBody: tb, key: txBodiesOf(s).indexOf(tb) });
    }
  });
  return out.sort((a, b) => a.order - b.order);
}

/** 문서를 표시 다루기 좋게 준비 (열고 나서 한 번) */
export async function prepare(deck) {
  deck.dirty = deck.dirty || new Set(); deck.added = deck.added || new Set();
  normalizeMarks(deck);
  deck.meta = await readMeta(deck);
  return deck;
}
/** {{표시}} 이름들 (글 안 표시 → 긴 칸 순서) */
export function pptxFields(deck) {
  const names = [], seen = new Set();
  for (const row of pptxRows(deck)) for (const m of row.text.matchAll(MARK_RE)) if (!seen.has(m[1])) { seen.add(m[1]); names.push(m[1]); }
  for (const b of blockMarks(deck)) if (!seen.has(b.name)) { seen.add(b.name); names.push(b.name); }
  return names;
}
/** 긴 칸 이름들 */
export const blockNames = (deck) => [...new Set(blockMarks(deck).map((b) => b.name))];
/** 틀을 만들 때의 글 (그 주 주보 값 → 다음 주에 이어 씀) */
export function pptxFieldValues(deck) { return { ...(deck.meta && deck.meta.orig) }; }
/** 고친 문서 → .pptx 바이트 */
export async function pptxBytes(deck) {
  const ch = new Map(); for (const n of deck.dirty || []) ch.set(n, true);
  for (const n of deck.added || []) ch.set(n, new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + new XMLSerializer().serializeToString(deck.pkg.docs.get(n))));
  return deck.pkg.save(ch);
}

/* ======================= 바뀐 곳 찾기 (두 주 비교) ======================= */
/** 슬라이드마다 글 줄의 자리 (이름 짓기·칸 자리 지도) */
async function rowRects(deck, rows) {
  const per = [];
  for (let i = 0; i < deck.slides.length; i++) per.push((await renderSlideSvg(deck, i)).boxes);
  for (const row of rows) {
    const b = per[row.si].find((x) => x.key === row.key);
    if (!b) continue;
    let seg = 0; const mine = [];
    for (const ln of b.lines) { if (ln.pi === row.pi && seg === row.seg) mine.push(ln); if (ln.pi === row.pi && ln.br) seg++; if (ln.pi > row.pi) break; }
    if (!mine.length) continue;
    const x = Math.min(...mine.map((l) => l.x)), y = Math.min(...mine.map((l) => l.y)), r = Math.max(...mine.map((l) => l.x + l.w)), bt = Math.max(...mine.map((l) => l.y + l.h));
    row.rect = { x, y, w: r - x, h: bt - y }; row.box = b;
  }
  return per;
}
/* 예배 순서에 흔히 쓰는 이름 (좁은 칸에서 줄이 조금 다르게 나뉘어 "봉헌교"처럼 붙어도 알아봄) */
const ORDER_WORDS = ["묵도기원", "묵도", "기원", "예배로의부름", "입례", "송영", "찬송", "찬양", "성시교독", "교독문", "교독", "신앙고백", "사도신경", "대표기도", "기도", "성경봉독", "성경", "말씀", "설교", "봉헌기도", "봉헌", "헌금", "교회소식", "광고", "폐회찬송", "결단찬송", "축도", "주기도문", "특송", "찬양대", "성가대", "환영", "파송", "인도", "사회", "설교자", "기도자"].sort((a, b) => b.length - a.length);
const labelOf = (t) => {
  const q = String(t || "").replace(/[\s*※•·:：\-–|]+/g, "");
  if (!(q.length >= 2 && q.length <= 8 && /^[가-힣a-zA-Z]+$/.test(q))) return "";
  if (ORDER_WORDS.includes(q)) return q;
  const w = ORDER_WORDS.find((x) => x.length >= 2 && q.length - x.length <= 2 && (q.startsWith(x) || q.endsWith(x)));
  return w || q;
};
const AUTO_WORD = /^(말씀|설교|찬송|찬양|기도|성경|본문|제목)$/;
const BIBLE_REF = /([1-3]?\s?[가-힣]{1,6}|[A-Za-z]{2,10})\s?\d{1,3}\s?[:장]\s?\d{1,3}([~\-–,]\s?\d{1,3}(:\d{1,3})?)*\s?절?/;
/**
 * 두 주 파일을 비교해 표시할 곳 목록
 * diffParagraphs: bulletin.js 의 줄 비교 함수
 * → [{ p(줄 번호), at, find, before, name, context, block?, keys?, sure }]
 */
export async function pptxDiff(prevDeck, curDeck, diffParagraphs) {
  const ra = pptxRows(prevDeck), rb = pptxRows(curDeck);
  const per = await rowRects(curDeck, rb);
  const visOf = (si) => per[si].flatMap((b) => b.lines.map((l) => ({ ...l, key: b.key })));
  let diffs = diffParagraphs(ra.map((r) => r.text), rb.map((r) => r.text));
  // 같은 글상자 짝 (두 주 파일은 보통 같은 모양을 복사해 씀)
  const boxText = (rows, si, key) => rows.filter((r) => r.si === si && r.key === key);
  const prevSet = new Set(ra.map((r) => r.text));
  // ① 글상자 통째로 바뀌는 곳(설교 요약·교회 소식 등) → 긴 칸
  const blocks = [];
  const keys = [...new Set(rb.map((r) => r.si + ":" + r.key))];
  for (const k of keys) {
    const [si, key] = k.split(":").map(Number), mine = boxText(rb, si, key), real = mine.filter((r) => r.text.trim());
    if (real.length < 3) continue;
    const total = real.reduce((s, r) => s + r.text.length, 0), changed = real.filter((r) => !prevSet.has(r.text)).reduce((s, r) => s + r.text.length, 0);
    if (!changed) continue;
    const prev = boxText(ra, si, key).filter((r) => r.text.trim());
    const structure = prev.length !== real.length;
    const box = mine[0].box, title = box ? titleAbove(rb, mine[0]) : "";
    const ratio = changed / total;
    // 짧은 줄 목록(예배 순서의 찬송·이름 등)은 줄마다 따로, 긴 글(설교 요약·소식)만 통째로
    const chRows = real.filter((r) => !prevSet.has(r.text)), avg = chRows.reduce((s, r) => s + r.text.trim().length, 0) / chRows.length;
    const news = /소식|광고|알림|공지/.test(title) && total > 80;
    if (news || (avg >= 25 && (ratio >= 0.45 || structure))) {
      blocks.push({ si, key, rows: mine, ratio, title, sure: true, prevRows: boxText(ra, si, key) });
    }
  }
  // 이어진 긴 칸(같은 쪽의 나란한 글상자, 둘 다 통째로 바뀜) → 하나의 이름으로 이어 씀
  const groups = [];
  for (const b of blocks) {
    const g = groups.find((x) => x.si === b.si && x.list[0].ratio >= 0.45 && b.ratio >= 0.45 && sameLook(x.list[0], b));
    if (g) g.list.push(b); else groups.push({ si: b.si, list: [b] });
  }
  const inBlock = new Set(blocks.flatMap((b) => b.rows));
  diffs = diffs.filter((d) => !inBlock.has(rb[d.p]));
  // ② 글 안 표시: 이름은 그 줄 왼쪽·위의 이름표로
  const out = [];
  for (const d of diffs) {
    const row = rb[d.p];
    // 성경 구절이 섞인 줄 전체("너는 내 심장이라 | 몬1:8~16") → 제목과 본문으로 나눔
    const ref = d.find.length > 10 && d.find.match(BIBLE_REF);
    if (ref && ref[0].length < d.find.length - 3) {
      const ti = d.find.slice(0, ref.index).replace(/[\s|/·\-–]+$/, ""), rest = d.find.slice(ref.index + ref[0].length);
      if (ti.trim() && !rest.trim()) {
        out.push({ ...d, find: ti, name: "설교제목", sure: true, row });
        out.push({ ...d, at: d.at + ref.index + (ref[0].length - ref[0].trimStart().length), find: ref[0].trim(), name: "본문", sure: true, row });
        continue;
      }
    }
    const nm = nameFor(rb, row, d, visOf(row.si));
    out.push({ ...d, name: nm, sure: true, row });
  }
  // 같은 이름표가 쪽 안에 여러 번(찬송 …) → 몇 번째 이름표인지로 번호
  const used = {};
  for (const d of out) if (d.labelNo) d.name = d.name + d.labelNo;
  for (const d of out) { used[d.name] = (used[d.name] || 0) + 1; }
  const seen = {};
  for (const d of out) if (used[d.name] > 1) { seen[d.name] = (seen[d.name] || 0) + 1; d.name += seen[d.name]; }
  for (const d of out) delete d.labelNo;
  // ③ 긴 칸 항목
  let bn = 0;
  for (const g of groups) {
    const rows = g.list.flatMap((b) => b.rows), text = rows.map((r) => r.text).join("\n");
    const name = /서론|결론|적용|본문|설교/.test(text) && rows.length > 6 ? "설교요약" : (labelOf((g.list[0].title || "").replace(/^(우리|이번|주간)\s*/, "")) || (`긴글${++bn}`));
    const before = g.list.flatMap((b) => b.prevRows).map((r) => r.text).join("\n");
    out.push({ block: true, keys: g.list.map((b) => ({ si: b.si, key: b.key })), p: rb.indexOf(rows[0]), at: 0, find: text, before, name: name.replace(/^우리/, ""), context: g.list.length > 1 ? `글상자 ${g.list.length}개에 이어서` : "글상자 하나 통째로", sure: g.list.every((b) => b.sure), row: rows[0],
      brect: g.list.map((b) => b.rows[0].box && b.rows[0].box.tb.r).filter(Boolean).reduce((u, r) => !u ? { ...r } : { x: Math.min(u.x, r.x), y: Math.min(u.y, r.y), w: Math.max(u.x + u.w, r.x + r.w) - Math.min(u.x, r.x), h: Math.max(u.y + u.h, r.y + r.h) - Math.min(u.y, r.y) }, null) });
  }
  out.sort((a, b) => a.p - b.p);
  const px1 = (r) => r && { x: r.x / EMU_PX, y: r.y / EMU_PX, w: r.w / EMU_PX, h: r.h / EMU_PX };
  return { diffs: out.map(({ row, brect, ...d }) => ({ ...d, rect: px1(brect || (row && row.rect)), si: row ? row.si : 0 })), rows: rb };
}
function sameLook(a, b) {
  const sz = (rows) => rows.flatMap((r) => r.pieces.map((p) => (at(p.r, "a:rPr") || { getAttribute: () => null }).getAttribute("sz"))).filter(Boolean);
  const A = new Set(sz(a.rows)), B = sz(b.rows);
  return B.some((x) => A.has(x));
}
/** 글상자 위쪽의 짧은 제목 ("우리 교회소식" 등) */
function titleAbove(rows, row) {
  if (!row.rect) return "";
  let best = null, bd = Infinity;
  const r0 = row.box && row.box.tb ? row.box.tb.r : row.rect;
  for (const r of rows) {
    if (r.si !== row.si || r.key === row.key || !r.rect || !r.text.trim() || r.text.trim().length > 14) continue;
    const ov = Math.min(r.rect.x + r.rect.w, r0.x + r0.w) - Math.max(r.rect.x, r0.x);
    const dy = r0.y - (r.rect.y + r.rect.h);
    if (ov > 0 && dy > -r.rect.h && dy < r0.h * 0.5 + 1e6 && dy < bd) { bd = dy; best = r; }
  }
  return best ? best.text.trim() : "";
}
/** 표시 이름: 같은 줄 앞 글 → 같은 높이 왼쪽 이름표 → 바로 위 이름표 → 날짜·호수 → 칸N
 *  이름표는 눈에 보이는 한 줄 단위로 봄 (좁은 글상자에서 "성시교독 / 신앙고백"처럼 나뉘어 보이는 것도 따로) */
function nameFor(rows, row, d, vis) {
  if (/^\d{4}\s*[.\-년]/.test(d.find)) return "날짜";
  if (/^\d+$/.test(d.find) && /^\s*호/.test(row.text.slice(d.at + d.find.length))) return "호수";
  const lead = labelOf(row.text.slice(0, d.at).split(/[:：|]/).filter((x) => x.trim()).pop() || "");
  if (lead && row.text.slice(0, d.at).trim().length <= 12) return lead;
  if (row.rect && vis) {
    const cy = row.rect.y + row.rect.h / 2, lh = row.rect.h;
    const labs = vis.filter((v) => v.key !== row.key && labelOf(v.text));
    const same = labs.filter((v) => Math.abs(v.y + v.h / 2 - cy) < Math.max(v.h, Math.min(lh, v.h * 2)) * 0.45 && v.x + v.w <= row.rect.x + 2 * EMU_PX && row.rect.x - (v.x + v.w) < Math.max(v.h, 20 * EMU_PX) * 4);
    same.sort((a, b) => (row.rect.x - a.x - a.w) - (row.rect.x - b.x - b.w));
    if (same.length) {
      const lab = labelOf(same[0].text);
      const all = labs.filter((v) => labelOf(v.text) === lab && v.key === same[0].key).sort((a, b) => a.y - b.y || a.x - b.x);
      d.labelNo = all.length > 1 ? String(all.indexOf(same[0]) + 1) : "";
      return lab;
    }
    const above = vis.filter((v) => labelOf(v.text) && v.y + v.h <= row.rect.y + 2 * EMU_PX && row.rect.y - v.y < Math.max(lh, v.h) * 3.5
      && Math.min(v.x + v.w, row.rect.x + row.rect.w) - Math.max(v.x, row.rect.x) > 0).sort((a, b) => b.y - a.y);
    if (above.length) { const lab = labelOf(above[0].text); return AUTO_WORD.test(lab) ? lab + "내용" : lab; }
  }
  return d.name && !/^칸\d+$/.test(d.name) ? d.name : "칸" + (d.p + 1);
}

/**
 * 표시 넣기: 이번 주 파일(curDeck)에 {{이름}}을 넣어 틀로 만듦
 * marks: pptxDiff 결과 중 고른 것 [{ p, at, find, name, block, keys }]
 * prevDeck: 지난주 파일 (글자 크기를 줄였던 칸의 원래 크기를 알아내려고. 없어도 됨)
 */
export async function markPptx(curDeck, marks, prevDeck) {
  await prepare(curDeck);
  const rows = pptxRows(curDeck), meta = curDeck.meta = { v: 1, orig: { ...(curDeck.meta.orig || {}) }, base: { ...(curDeck.meta.base || {}) } };
  const prevRows = prevDeck ? pptxRows(prevDeck) : [];
  const curBox = await boxMap(curDeck), prevBox = prevDeck ? await boxMap(prevDeck) : new Map();
  let n = 0;
  // 긴 칸: 대체 텍스트에 이름
  for (const m of marks.filter((x) => x.block)) {
    m.keys.forEach((k, i) => {
      const s = curDeck.slides[k.si], tb = txBodiesOf(s)[k.key]; if (!tb) return;
      const sp = tb.parentNode; if (!sp || sp.localName !== "sp") return;
      const nv = at(sp, "p:nvSpPr/p:cNvPr"); if (!nv) return;
      nv.setAttribute("descr", `{{${m.name}}}` + (i ? "#" + (i + 1) : "")); curDeck.dirty.add(s.part); n++;
      // 지난주 글자 크기가 더 컸으면 그 비율까지 키울 수 있게 기억
      const main = (rs, bm) => { const c = {}; rs.forEach((r) => { const b = bm.get(r.si + ":" + r.key); if (b) r.pieces.forEach((p) => { const v = runSz(p.r, b.tb); if (v) c[v] = (c[v] || 0) + p.end - p.start; }); }); return +(Object.entries(c).sort((a, b) => b[1] - a[1])[0] || [0])[0]; };
      const now = main(rows.filter((r) => r.si === k.si && r.key === k.key), curBox), before = main(prevRows.filter((r) => r.si === k.si && r.key === k.key), prevBox);
      if (now && before > now) meta.base[m.name] = Math.max(meta.base[m.name] || 1, Math.min(1.3, before / now));
    });
    meta.orig[m.name] = m.find;
  }
  // 글 안 표시: 줄 끝에서부터 바꿈 (앞쪽 글자 자리가 흔들리지 않게)
  const inl = marks.filter((x) => !x.block).sort((a, b) => b.p - a.p || b.at - a.at);
  for (const m of inl) {
    const row = rows[m.p]; if (!row || row.text.substr(m.at, m.find.length) !== m.find) continue;
    // 지난주 같은 자리 글자 크기
    const pr = prevRows.find((r) => r.si === row.si && r.key === row.key && r.pi === row.pi && r.seg === row.seg);
    const szAt = (rw, i, bm) => { const pc = rw && rw.pieces.find((p) => p.start <= i && p.end > i); const b = pc && bm.get(rw.si + ":" + rw.key); return pc && b ? runSz(pc.r, b.tb) : 0; };
    const nowSz = szAt(row, m.at, curBox), prevSz = pr && m.before && pr.text.indexOf(m.before) >= 0 ? szAt(pr, pr.text.indexOf(m.before), prevBox) : 0;
    // 표시 자리 글자 모양이 여러 가지면(예: "31장" 크게 + "(1절만)" 작게) 글자마다 모양을 기억해 둠
    const looks = row.pieces.filter((pc) => pc.end > m.at && pc.start < m.at + m.find.length);
    const lookKey = (r) => { const rp = at(r, "a:rPr"); if (!rp) return ""; const c = rp.cloneNode(true); ["lang", "altLang", "dirty", "err", "noProof", "smtClean"].forEach((k) => c.removeAttribute(k)); return new XMLSerializer().serializeToString(c); };
    if (new Set(looks.map((pc) => lookKey(pc.r))).size > 1) {
      meta.style = meta.style || {};
      if (!meta.style[m.name]) meta.style[m.name] = looks.map((pc) => { const t = tOf(pc.r).textContent.slice(Math.max(0, m.at - pc.start), Math.min(pc.end, m.at + m.find.length) - pc.start); const rp = at(pc.r, "a:rPr"); return [t, rp ? new XMLSerializer().serializeToString(rp) : ""]; });
    }
    const r = replaceSpan(row, m.at, m.find.length, `{{${m.name}}}`);
    if (!r) continue;
    n++; curDeck.dirty.add(curDeck.slides[row.si].part);
    if (!(m.name in meta.orig)) meta.orig[m.name] = m.find;
    if (nowSz && prevSz > nowSz) meta.base[m.name] = Math.max(meta.base[m.name] || 0, prevSz);
    // 같은 줄의 다른 표시가 쓸 조각 목록을 다시 셈
    const fresh = pptxRows(curDeck); rows.splice(0, rows.length, ...fresh);
  }
  await writeMeta(curDeck, meta);
  return n;
}

/* ======================= 칸 채우기 + 자동 맞춤 ======================= */
async function boxMap(deck) {
  const m = new Map();
  for (let i = 0; i < deck.slides.length; i++) for (const b of (await renderSlideSvg(deck, i)).boxes) m.set(i + ":" + b.key, b);
  return m;
}
/** 줄 나눔 결과 요약: 문단마다 줄 수·줄 바꿈 수·가장 긴 줄 */
function paraInfo(tb) {
  return tb.lay.paras.map((p) => ({ lines: p.lines.length, brs: p.lines.filter((l) => l.br).length, maxW: Math.max(0, ...p.lines.map((l) => l.w + l.left)) }));
}
const innerOf = (tb) => ({ w: tb.r.w - tb.ins.l - tb.ins.r, h: tb.r.h - tb.ins.t - tb.ins.b });
/** 글자 조각(run)의 실제 글자 크기 (1/100pt): 적혀 있지 않으면 줄 나눔 결과에서 */
function runSz(r, tb) {
  const rp = at(r, "a:rPr"), v = rp && rp.getAttribute("sz"); if (v) return +v;
  for (const p of tb.lay.paras) for (const ln of p.lines) for (const sg of ln.segs) if (sg.el === r || (sg.els && sg.els.includes(r))) return Math.round(sg.st.sz / (tb.o.scale || 1) * 100);
  return 1800;
}
function setSz(r, sz) {
  let rp = at(r, "a:rPr");
  if (!rp) { rp = r.ownerDocument.createElementNS(NS.a, "a:rPr"); rp.setAttribute("lang", "ko-KR"); r.insertBefore(rp, r.firstChild); }
  rp.setAttribute("sz", String(Math.round(sz)));
}
const mkBr = (r) => { const br = r.ownerDocument.createElementNS(NS.a, "a:br"), rp = at(r, "a:rPr"); if (rp) br.appendChild(rp.cloneNode(true)); return br; };

/** 글 안 표시 채우기 → [{ name, si, key, pi, runs }] */
function fillInline(deck, values, styles) {
  const out = [];
  for (const row of pptxRows(deck).reverse()) {
    const hits = [...row.text.matchAll(MARK_RE)].reverse();
    for (const m of hits) {
      const name = m[1]; if (!(name in values)) continue;
      const pc = row.pieces.find((p) => p.start <= m.index && p.end >= m.index + m[0].length); if (!pc) continue;
      const t = tOf(pc.r).textContent, pre = t.slice(0, m.index - pc.start), post = t.slice(m.index - pc.start + m[0].length);
      const parts = String(values[name] ?? "").replace(/\r/g, "").split("\n");
      const st = styles && styles[name];
      if (st && st.length > 1 && parts.length === 1) {
        // 글자마다 원래 모양을 따라 여러 조각으로 (바뀐 글자는 앞 글자 모양)
        const proto = { text: "", rp: [], kind: "x" }, doc = pc.r.ownerDocument;
        for (const [t, xml] of st) { const rp = xml ? doc.importNode(new DOMParser().parseFromString(xml.replace(/^<a:rPr\b/, `<a:rPr xmlns:a="${NS.a}"`), "application/xml").documentElement, true) : null; for (const ch of t) { proto.text += ch; proto.rp.push(rp); } }
        const runs = runsLike(proto, parts[0], doc);
        if (runs.length) {
          setT(pc.r, pre); let after = pc.r;
          for (const nr of runs) { after.parentNode.insertBefore(nr, after.nextSibling); after = nr; }
          if (post) { const tail = pc.r.cloneNode(true); setT(tail, post); after.parentNode.insertBefore(tail, after.nextSibling); }
          if (!pre) pc.r.parentNode.removeChild(pc.r);
          out.push({ name, si: row.si, key: row.key, pi: row.pi, runs });
          deck.dirty.add(deck.slides[row.si].part);
          continue;
        }
      }
      setT(pc.r, pre + parts[0] + (parts.length === 1 ? post : ""));
      const runs = [pc.r]; let after = pc.r;
      for (let k = 1; k < parts.length; k++) {
        const br = mkBr(pc.r); after.parentNode.insertBefore(br, after.nextSibling);
        const nr = pc.r.cloneNode(true); setT(nr, parts[k] + (k === parts.length - 1 ? post : "")); br.parentNode.insertBefore(nr, br.nextSibling);
        runs.push(nr); after = nr;
      }
      out.push({ name, si: row.si, key: row.key, pi: row.pi, runs });
      deck.dirty.add(deck.slides[row.si].part);
    }
  }
  return out;
}

/** 줄 종류 (같은 종류의 원래 줄 모양을 따라 씀) */
function kindOf(t) {
  t = String(t || "").trim(); if (!t) return "empty";
  const m = t.match(/^(\d+|[가-하]|[①-⑳]|[IVXivx]+)([.)])\s?/); if (m) return "num" + m[2];
  if (/^[*※•\-·▶►■□○●◆◇☞✔✓]/.test(t)) return "sym" + t[0];
  if (t.length <= 45 && !/[.?!。…"”'’]$/.test(t)) return "head";
  return "body";
}
/** 원래 글상자의 줄들 (모양 견본) */
function protoLines(txBodies) {
  const out = [];
  txBodies.forEach((tb, bi) => kids(tb, "a", "p").forEach((p) => {
    let cur = { p, bi, seg: 0, text: "", rp: [] }; out.push(cur);
    for (const c of p.children) {
      if (c.namespaceURI !== NS.a) continue;
      if (c.localName === "br") { cur = { p, bi, seg: cur.seg + 1, text: "", rp: [], brRp: at(c, "a:rPr") }; out.push(cur); continue; }
      if (c.localName !== "r" && c.localName !== "fld") continue;
      const t = (tOf(c) || {}).textContent || "", rp = at(c, "a:rPr");
      for (const ch of t) { cur.text += ch; cur.rp.push(rp); }
    }
  }));
  out.forEach((l) => { l.kind = kindOf(l.text); });
  return out;
}
/** 새 줄들 → 견본 줄 번호 */
function matchProtos(protos, lines) {
  const n = protos.length, m = lines.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = protos[i].text === lines[j] && lines[j].trim() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pick = new Array(m).fill(-1); let i = 0, j = 0;
  while (i < n && j < m) { if (protos[i].text === lines[j] && lines[j].trim()) { pick[j] = i; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  let last = -1;
  const common = (() => { const c = {}; protos.forEach((p) => { if (p.kind !== "empty") c[p.kind] = (c[p.kind] || 0) + p.text.length; }); return Object.entries(c).sort((a, b) => b[1] - a[1]).map((x) => x[0])[0] || "body"; })();
  for (let j2 = 0; j2 < m; j2++) {
    if (pick[j2] >= 0) { last = pick[j2]; continue; }
    const k = kindOf(lines[j2]);
    // 첫 낱말이 같은 제목 줄("결론 및 적용 | …", "서론 | …")이 있으면 그 모양
    const w0 = (t) => (String(t).trim().match(/^[^\s|:·]+/) || [""])[0];
    const sameHead = k !== "empty" && w0(lines[j2]).length >= 2 ? protos.map((p, idx) => idx).filter((idx) => protos[idx].kind !== "body" && protos[idx].kind !== "empty" && w0(protos[idx].text) === w0(lines[j2])) : [];
    if (sameHead.length) { pick[j2] = sameHead.find((idx) => idx > last) ?? sameHead[sameHead.length - 1]; if (pick[j2] > last) last = pick[j2]; continue; }
    const tryKinds = [k, ...(k.startsWith("num") ? ["head"] : k === "head" ? ["num.", "num)"] : []), k === "empty" ? "empty" : common];
    let best = -1;
    for (const kk of tryKinds) {
      const c = protos.map((p, idx) => idx).filter((idx) => protos[idx].kind === kk);
      if (!c.length) continue;
      const after = c.filter((idx) => idx > last);
      best = after.length ? after[0] : c[c.length - 1]; break;
    }
    if (best < 0) best = protos.findIndex((p) => p.kind !== "empty");
    pick[j2] = best < 0 ? 0 : best;
    if (pick[j2] > last) last = pick[j2];
  }
  return pick;
}
/** 견본 줄의 글자 모양을 글자마다 따라 새 글을 조각(run)들로 */
function runsLike(proto, text, doc) {
  const a = [...proto.text], b = [...text], n = a.length, m = b.length;
  const rp = new Array(m).fill(undefined);
  if (n && m && n * m <= 400000) {
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) { if (a[i] === b[j]) { rp[j] = proto.rp[i]; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  }
  // 바뀐 글자: 앞 글자 모양 (맨 앞이면 견본의 본문 쪽 모양 = 가장 많이 쓰인 모양)
  const most = (() => { const c = new Map(); proto.rp.forEach((x) => c.set(x, (c.get(x) || 0) + 1)); return [...c.entries()].sort((x, y) => y[1] - x[1]).map((x) => x[0])[0]; })();
  // 바뀐 글자: 같은 낱말 안의 이웃 글자 모양 (앞 글자가 빈칸이면 뒤 글자), 없으면 앞 글자
  const matched = rp.slice();
  for (let j = 0; j < m; j++) {
    if (rp[j] !== undefined) continue;
    let v;
    if (j > 0 && !/\s/.test(b[j - 1]) && rp[j - 1] !== undefined) v = rp[j - 1];
    if (v === undefined) for (let k = j + 1; k < m && !/\s/.test(b[k]); k++) if (matched[k] !== undefined) { v = matched[k]; break; }
    if (v === undefined && j > 0) v = rp[j - 1];
    if (v === undefined) v = proto.rp[0] !== undefined && kindOf(text) === proto.kind && proto.kind !== "body" ? proto.rp[0] : most;
    rp[j] = v;
  }
  const runs = [];
  for (let j = 0; j < m; j++) {
    if (runs.length && runs[runs.length - 1].rp === rp[j]) { runs[runs.length - 1].t += b[j]; continue; }
    runs.push({ rp: rp[j], t: b[j] });
  }
  return runs.map((x) => { const r = doc.createElementNS(NS.a, "a:r"); if (x.rp) r.appendChild(x.rp.cloneNode(true)); const t = doc.createElementNS(NS.a, "a:t"); t.textContent = x.t; r.appendChild(t); return r; });
}
/** 긴 칸 채우기: 새 글을 견본 모양대로 문단으로 만들고, 글상자들에 넘치지 않게 크기를 맞춰 나눠 담음 */
async function fillBlock(deck, list, value, grow, bmap) {
  const txs = list.map((b) => b.txBody), doc = txs[0].ownerDocument;
  const boxes = list.map((b) => bmap.get(b.si + ":" + b.key));
  if (boxes.some((x) => !x)) return { overflow: false, skipped: true };
  // 글상자마다 담을 수 있는 높이: 원래 글이 들어 있던 높이까지는 됨 (파워포인트가 실제로 담았던 양)
  //  '도형을 텍스트 크기에 맞춤' 글상자는 파워포인트가 잰 높이가 저장돼 있으므로, 원래 글 높이(이 도구로 잰 값)가 곧 한도
  const cap = boxes.map((b) => { const tb = b.relayout(), has = tb.lay.paras.some((p) => p.lines.some((l) => l.segs.length));
    return tb.autofit === "sp" && has ? tb.lay.height : Math.max(innerOf(tb).h * 0.985, has ? tb.lay.height : 0); });
  // 원래 글자 크기 (적혀 있지 않은 것도 실제 크기로 적어 둠)
  for (const [k, tb] of txs.entries()) for (const r of tb.getElementsByTagNameNS(NS.a, "r")) setSz(r, runSz(r, boxes[k].tb));
  const protos = protoLines(txs);
  const lines = String(value ?? "").replace(/\r/g, "").split("\n");
  while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
  const pick = matchProtos(protos, lines);
  // 새 문단들
  const paras = []; let curP = null, curProtoP = null;
  lines.forEach((t, j) => {
    const pr = protos[pick[j]];
    if (pr.seg > 0 && curP && curProtoP === pr.p) {
      const rp = pr.brRp; const br = doc.createElementNS(NS.a, "a:br"); if (rp) br.appendChild(rp.cloneNode(true));
      curP.insertBefore(br, at(curP, "a:endParaRPr")); for (const r of runsLike(pr, t, doc)) curP.insertBefore(r, at(curP, "a:endParaRPr"));
      return;
    }
    const p = doc.createElementNS(NS.a, "a:p"), pPr = at(pr.p, "a:pPr"), end = at(pr.p, "a:endParaRPr");
    if (pPr) p.appendChild(pPr.cloneNode(true));
    for (const r of runsLike(pr, t, doc)) p.appendChild(r);
    const e = end ? end.cloneNode(true) : doc.createElementNS(NS.a, "a:endParaRPr");
    if (!e.getAttribute("sz")) { const r0 = at(pr.p, "a:r"); const s0 = r0 && at(r0, "a:rPr") && at(r0, "a:rPr").getAttribute("sz"); if (s0) e.setAttribute("sz", s0); }
    p.appendChild(e);
    paras.push(p); curP = p; curProtoP = pr.p;
  });
  // 크기 정보: 모든 글자 모양 요소의 원래 크기
  const szEls = paras.flatMap((p) => [...p.getElementsByTagNameNS(NS.a, "rPr"), ...p.getElementsByTagNameNS(NS.a, "endParaRPr")]);
  const base = new Map(szEls.map((e) => [e, +(e.getAttribute("sz") || 1800)]));
  const clear = (tb) => { for (const p of kids(tb, "a", "p")) tb.removeChild(p); };
  const tryScale = (sc) => {
    for (const e of szEls) e.setAttribute("sz", String(Math.max(100, Math.abs(sc - 1) < 1e-9 ? base.get(e) : Math.round(base.get(e) * sc / 10) * 10)));
    txs.forEach(clear);
    let bi = 0;
    for (const p of paras) {
      txs[bi].appendChild(p);
      const tb = boxes[bi].relayout();
      if (tb.lay.height > cap[bi]) {
        if (kids(txs[bi], "a", "p").length > 1 && bi < txs.length - 1) { txs[bi].removeChild(p); bi++; txs[bi].appendChild(p); if (boxes[bi].relayout().lay.height > cap[bi]) return false; }
        else return false;
      }
    }
    return true;
  };
  let sc = Math.min(1.3, Math.max(1, grow || 1)), ok = false;
  for (; sc >= 0.6 - 1e-9; sc -= 0.02) { if (tryScale(sc)) { ok = true; break; } }
  if (!ok) { sc = 0.6; tryScale(sc); }
  // 빈 글상자는 빈 문단 하나 (파워포인트 규칙)
  txs.forEach((tb) => { if (!kids(tb, "a", "p").length) { const p = doc.createElementNS(NS.a, "a:p"); const e = doc.createElementNS(NS.a, "a:endParaRPr"); e.setAttribute("lang", "ko-KR"); p.appendChild(e); tb.appendChild(p); } });
  list.forEach((b) => deck.dirty.add(deck.slides[b.si].part));
  return { overflow: !ok, scale: sc };
}

/**
 * 틀(.pptx 바이트)에 값을 채움 → { deck(채운 문서), report:[{ name, from, to, overflow }] }
 * - 글 안 칸: 글이 길어 원래보다 줄이 늘거나 칸을 넘으면 그 칸 글자만 0.5pt씩 줄임 (원래의 60%까지)
 * - 긴 칸: 원래 문단 모양대로 채우고, 글상자에 맞게 전체 크기를 맞춤
 */
export async function fillPptx(bytes, values) {
  const deck = await prepare(await openPptx(bytes)), meta = deck.meta || { orig: {}, base: {} };
  const report = [];
  // ① 기준: 틀을 만들 때의 글로 채웠을 때, 칸마다 몇 줄·얼마나 넓었나
  const ref = await prepare(await openPptx(bytes)), orig = meta.orig || {};
  const blocks = blockMarks(deck), bnames = new Set(blocks.map((b) => b.name));
  const refFill = fillInline(ref, Object.fromEntries(Object.entries(orig).filter(([k]) => !bnames.has(k))), meta.style);
  const refMap = await boxMap(ref);
  // 칸 하나가 차지한 줄들 (그 칸 글자 조각이 들어 있는 줄)
  const occLines = (tb, runs) => { const set = new Set(runs), out = []; for (const p of tb.lay.paras) for (const ln of p.lines) if (ln.segs.some((sg) => set.has(sg.el) || (sg.els && sg.els.some((e) => set.has(e))))) out.push(ln); return out; };
  const refOcc = refFill.map((f) => { const b = refMap.get(f.si + ":" + f.key); if (!b) return null; const tb = b.relayout(), ls = occLines(tb, f.runs); return { n: ls.length, w: Math.max(0, ...ls.map((l) => l.left + l.w)), runs: f.runs.length, h: tb.lay.height }; });
  // ② 채우기
  const fills = fillInline(deck, Object.fromEntries(Object.entries(values).filter(([k]) => !bnames.has(k))), meta.style);
  const bmap = await boxMap(deck);
  const changed = (f) => String(values[f.name] ?? "") !== String(orig[f.name] ?? "\u0000");
  // 지난주보다 작게 줄여 두었던 칸은(글이 바뀌었을 때만) 원래 크기로 되돌린 뒤 맞춤
  for (const f of fills) { const b = meta.base && meta.base[f.name]; if (b > 1.5 && changed(f)) for (const r of f.runs) { const tb = bmap.get(f.si + ":" + f.key); if (tb && runSz(r, tb.tb) < b) setSz(r, b); } }
  // ③ 글 안 칸 맞춤: 원래보다 줄이 늘거나 칸 밖으로 나가면 그 칸 글자만 0.5pt씩 줄임
  const byBox = new Map(); fills.forEach((f, i) => { if (!changed(f)) return; const k = f.si + ":" + f.key; if (!byBox.has(k)) byBox.set(k, []); byBox.get(k).push({ f, ref: refOcc[i] }); });
  for (const [k, fs] of byBox) {
    const box = bmap.get(k); if (!box) continue;
    const tb0 = box.relayout(), start = new Map(); for (const { f } of fs) for (const r of f.runs) start.set(r, runSz(r, tb0));
    const refH = Math.max(...fs.map((x) => (x.ref ? x.ref.h : 0)));
    let over = [];
    const check = () => {
      const tb = box.relayout(), inner = innerOf(tb); over = [];
      for (const x of fs) {
        const ls = occLines(tb, x.f.runs), rf = x.ref || { n: 1, w: 0, runs: 1 };
        const allowed = rf.n + Math.max(0, x.f.runs.length - rf.runs);
        const w = Math.max(0, ...ls.map((l) => l.left + l.w));
        if (ls.length > allowed || (!tb.wrap && w > Math.max(inner.w, rf.w) + 0.5 * EMU_PX)) over.push(x);
      }
      const addLines = fs.some((x) => x.f.runs.length > (x.ref ? x.ref.runs : 1));   // 줄을 직접 더 나눈 칸: 파워포인트에서처럼 조금(12%)은 넘쳐도 됨
      if (!over.length && tb.wrap && tb.lay.height > Math.max(inner.h, refH) * (addLines ? 1.12 : 1) + 2 * EMU_PX) over.push(...fs);
      return tb;
    };
    for (let it = 0; it < 80; it++) {
      const tb = check();
      if (!over.length) break;
      let moved = false;
      for (const { f } of over) for (const r of f.runs) {
        const cur = runSz(r, tb), min = Math.round(start.get(r) * (f.runs.length > 1 ? 0.5 : 0.6));   // 줄을 직접 나눈 칸은 원래 한 줄 높이에 두 줄을 담느라 더 줄일 수 있음
        if (cur - 50 >= min && (tOf(r) || {}).textContent) { setSz(r, cur - 50); moved = true; }
      }
      if (!moved) break;
    }
    const tbE = check(), still = new Set(over.map((x) => x.f));
    for (const { f } of fs) { const r = f.runs[0], to = runSz(r, tbE), from = start.get(r), overflow = still.has(f); if (to !== from || overflow) report.push({ name: f.name, from: from / 100, to: to / 100, overflow }); }
    deck.dirty.add(deck.slides[fs[0].f.si].part);
  }
  // ④ 긴 칸
  for (const name of bnames) {
    if (!(name in values) || String(values[name]) === String(orig[name] ?? "\u0000")) continue;   // 그대로면 손대지 않음
    const list = blocks.filter((b) => b.name === name);
    const r = await fillBlock(deck, list, values[name], meta.base && meta.base[name], bmap);
    if (!r.skipped && (r.overflow || Math.abs(r.scale - 1) > 0.005)) report.push({ name, scale: r.scale, overflow: r.overflow, block: true });
  }
  deck.fills = { inline: fills, blocks };   // 채운 칸 자리 (filledRects)
  return { deck, report };
}
/** 채운 뒤 칸마다 주보 위 자리(px): 글 안 칸은 그 칸 글자가 놓인 곳, 긴 칸은 글상자 → [{ name, si, x, y, w, h }] */
export async function filledRects(deck) {
  const out = [], per = [];
  for (let i = 0; i < deck.slides.length; i++) per.push((await renderSlideSvg(deck, i)).boxes);
  const { inline = [], blocks = [] } = deck.fills || {};
  for (const f of inline) {
    const b = per[f.si].find((x) => x.key === f.key); if (!b) continue;
    const set = new Set(f.runs); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ln of b.lines) for (const sg of ln.segs || []) if (set.has(sg.el) || (sg.els && sg.els.some((e) => set.has(e)))) {
      x0 = Math.min(x0, sg.x); x1 = Math.max(x1, sg.x + sg.w); y0 = Math.min(y0, ln.y); y1 = Math.max(y1, ln.y + ln.h);
    }
    if (x1 > x0) out.push({ name: f.name, si: f.si, x: x0 / EMU_PX, y: y0 / EMU_PX, w: (x1 - x0) / EMU_PX, h: (y1 - y0) / EMU_PX });
  }
  for (const bm of blocks) {
    const b = per[bm.si].find((x) => x.key === bm.key); if (!b) continue;
    const r = b.tb.r; out.push({ name: bm.name, si: bm.si, x: r.x / EMU_PX, y: r.y / EMU_PX, w: r.w / EMU_PX, h: r.h / EMU_PX, block: true });
  }
  return out;
}


/**
 * 글꼴 폭 맞추기: 이 컴퓨터에 없는 글꼴은 무료 글꼴로 그리는데, 글자 폭이 달라 줄이 다르게 나뉠 수 있음.
 * 파워포인트는 '도형을 텍스트 크기에 맞춤' 글상자의 높이를 실제 줄 수에 맞춰 저장해 두므로,
 * 그 높이와 같은 줄 수가 나오도록 글꼴마다 가로 비율을 찾음 (모든 교회 파일에 그대로 통함)
 * missing: 없는 글꼴 이름들 → { 글꼴: 비율 }
 */
export async function calibrateFonts(deck, missing) {
  famScale.clear();
  for (const [f, v] of Object.entries(preset)) famScale.set(f, v);
  const names = [...new Set(missing || [])].filter((f) => !(f in preset)); if (!names.length) return Object.fromEntries(famScale);
  const samples = [];
  for (let i = 0; i < deck.slides.length; i++) for (const b of (await renderSlideSvg(deck, i)).boxes) {
    if (!b.tb || b.tb.autofit !== "sp" || !b.tb.wrap || b.el.localName !== "sp" || !b.lines.length) continue;
    const fams = new Set(); b.tb.lay.paras.forEach((p) => p.lines.forEach((l) => l.segs.forEach((sg) => sg.t.trim() && fams.add(sg.fam))));
    if (![...fams].some((f) => names.includes(f))) continue;
    const want = innerOf(b.tb).h, lh = Math.min(...b.lines.map((l) => l.h));
    samples.push({ b, fams, want, lh });
  }
  const cost = () => samples.reduce((sum, x) => sum + Math.abs(x.b.relayout().lay.height - x.want) / x.lh, 0);
  const steps = []; for (let v = 0.7; v <= 1.2001; v += 0.025) steps.push(+v.toFixed(3));
  for (let pass = 0; pass < 2; pass++) for (const f of names) {
    if (!samples.some((x) => x.fams.has(f))) continue;
    const cs = steps.map((v) => { famScale.set(f, v); return cost(); });
    const min = Math.min(...cs), good = steps.filter((v, k) => cs[k] <= min + 0.05);
    famScale.set(f, good[Math.floor(good.length / 2)]);
  }
  for (const [f, v] of [...famScale]) if (v === 1) famScale.delete(f);
  return Object.fromEntries(famScale);
}

/**
 * 자동 비교: 두 문서를 쪽마다 그려 픽셀로 견줌 → [{ slide, diff(다른 점 비율), boxes:[다른 곳 네모(px)] }]
 * 틀을 만들 때(원래 글로 다시 채워 원본과 똑같은지)와 주보를 만들 때(바뀐 칸 밖이 그대로인지) 씀
 */
export async function compareDecks(A, B, scale = 1) {
  const out = [];
  for (let i = 0; i < Math.min(A.slides.length, B.slides.length); i++) {
    const ca = await renderSlide(A, i, scale), cb = await renderSlide(B, i, scale);
    const w = Math.min(ca.width, cb.width), h = Math.min(ca.height, cb.height);
    const da = ca.getContext("2d").getImageData(0, 0, w, h).data, db = cb.getContext("2d").getImageData(0, 0, w, h).data;
    const G = 8, gw = Math.ceil(w / G), gh = Math.ceil(h / G), grid = new Uint8Array(gw * gh); let n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      if (Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]) > 60) { n++; grid[((y / G) | 0) * gw + ((x / G) | 0)] = 1; }
    }
    // 다른 칸들을 이웃끼리 묶어 네모로
    const seen = new Uint8Array(gw * gh), boxes = [];
    for (let k = 0; k < grid.length; k++) {
      if (!grid[k] || seen[k]) continue;
      let x0 = k % gw, x1 = x0, y0 = (k / gw) | 0, y1 = y0; const st = [k]; seen[k] = 1;
      while (st.length) { const c = st.pop(), cx = c % gw, cy = (c / gw) | 0; x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue; const q = ny * gw + nx; if (grid[q] && !seen[q]) { seen[q] = 1; st.push(q); } } }
      boxes.push({ x: x0 * G / scale, y: y0 * G / scale, w: (x1 - x0 + 1) * G / scale, h: (y1 - y0 + 1) * G / scale });
    }
    out.push({ slide: i, diff: n / (w * h), boxes });
    ca.width = cb.width = 0;
  }
  return out;
}

/* ======================= 화면용 도구 ======================= */
/** 칸마다 주보 위 자리 (px, 96dpi) [{ name, si, x, y, w, h }] — 쪽·위→아래·왼→오른 순 */
export async function pptxFieldRects(deck) {
  const rows = pptxRows(deck), per = await rowRects(deck, rows), out = [], seen = new Set();
  for (const row of rows) for (const m of row.text.matchAll(MARK_RE)) {
    if (!row.rect || seen.has(m[1] + ":" + row.si)) continue; seen.add(m[1] + ":" + row.si);
    // 한 줄에 칸이 여럿이면(호수·날짜) 글자 자리만큼 나눠 보여 줌
    const L = Math.max(1, row.text.length), single = row.rect.h < row.box.lines[0]?.h * 1.5 + 1;
    const fx = single ? m.index / L : 0, fw = single ? Math.max(0.15, m[0].length / L) : 1;
    out.push({ name: m[1], si: row.si, x: (row.rect.x + row.rect.w * fx) / EMU_PX, y: row.rect.y / EMU_PX, w: row.rect.w * Math.min(fw, 1 - fx) / EMU_PX, h: row.rect.h / EMU_PX });
  }
  for (const b of blockMarks(deck)) {
    const box = per[b.si].find((x) => x.key === b.key); if (!box) continue;
    const r = box.tb.r; out.push({ name: b.name, si: b.si, x: r.x / EMU_PX, y: r.y / EMU_PX, w: r.w / EMU_PX, h: r.h / EMU_PX, block: true });
  }
  return out.sort((a, b) => a.si - b.si || (Math.abs(a.y - b.y) < 6 ? a.x - b.x : a.y - b.y));
}
/** 쪽 그림들 (data URL) */
export async function slideImages(deck, scale = 0.8) {
  const out = [];
  for (let i = 0; i < deck.slides.length; i++) { if (deck.slides[i].hidden) continue; const c = await renderSlide(deck, i, scale); out.push({ si: i, url: c.toDataURL("image/jpeg", 0.85), w: deck.w / EMU_PX, h: deck.h / EMU_PX }); c.width = c.height = 0; }
  return out;
}
/**
 * 자동 비교: 틀에 원래 글을 채운 모양(= 원본) ↔ 이번 주 주보. 바뀐 칸이 든 글상자 밖에서 다른 곳이 있는지
 * → { outside: 칸 밖에서 달라진 곳 수, spots: [{ si, x, y, w, h }] }
 */
export async function checkOutside(tplBytes, outDeck) {
  const base = await prepare(await openPptx(tplBytes));
  const orig = base.meta.orig || {};
  const r0 = await fillPptx(tplBytes, orig);
  // 칸이 든 글상자 자리 (틀 기준)
  const rows = pptxRows(base), per = await rowRects(base, rows), areas = [];
  for (const row of rows) if (/\{\{\s*[^{}]{1,30}?\s*\}\}/.test(row.text) && row.box) { const r = row.box.tb.r; areas.push({ si: row.si, x: r.x / EMU_PX - 4, y: r.y / EMU_PX - 4, w: r.w / EMU_PX + 8, h: Math.max(r.h, row.box.tb.lay.height) / EMU_PX + 40 }); }
  for (const b of blockMarks(base)) { const box = per[b.si].find((x) => x.key === b.key); if (box) { const r = box.tb.r; areas.push({ si: b.si, x: r.x / EMU_PX - 4, y: r.y / EMU_PX - 4, w: r.w / EMU_PX + 8, h: r.h / EMU_PX + 8 }); } }
  const cmp = await compareDecks(r0.deck, outDeck, 1), spots = [];
  const inside = (si, b) => areas.some((a) => a.si === si && b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h);
  for (const c of cmp) for (const b of c.boxes) if (!inside(c.slide, b)) spots.push({ si: c.slide, ...b });
  return { outside: spots.length, spots };
}
export const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export function toB64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }

/* ======================= 주보 그림에서 바로 고치기 =======================
 * 표시({{ }})도, 두 주 비교도 없이: 주보의 아무 글 줄이나 눌러 고침. 고치지 않은 글은 그대로.
 * - 줄 고치기 e = { si, key, pi, seg, t(누를 때 글), v(새 글) } : 그 줄 글자 모양을 글자마다 따라 새 글을 넣고,
 *   원래보다 줄이 늘거나 칸을 넘으면 그 줄 글자만 0.5pt씩 줄임(60%까지). 짧아지면 원래 크기로 돌아감
 * - 글상자 통째로 e = { si, key, box: true, t, v } : 원래 문단 모양(제목 줄·본문 줄)을 따라 채우고 글상자에 맞게 크기 맞춤
 * - 고칠 때마다 그 쪽을 '처음 연 모양'에서 다시 만들어 고친 것을 차례로 넣음 → 여러 번 고쳐도 모양이 흐트러지지 않음
 */
/** 고치기 시작: 처음 연 모양을 기억 (deck은 prepare 한 것) */
export function editStart(deck) {
  deck.base = deck.slides.map((s) => s.doc.cloneNode(true));
  deck.shr = { ...((deck.meta && deck.meta.shr) || {}) };   // 지난번에 글이 길어 줄였던 줄의 원래 크기 ("si:key:pi:seg" → 1/100pt)
  deck.boxes = [];
  return deck;
}
const rowId = (e) => `${e.si}:${e.key}:${e.pi}:${e.seg}`;
/** 그 쪽을 처음 모양으로 되돌림 */
function resetSlide(deck, si) {
  const s = deck.slides[si], d = deck.base[si].cloneNode(true);
  s.doc = d; deck.pkg.docs.set(s.part, d); deck.dirty.add(s.part);
}
function slideRows(deck, si) {
  const s = deck.slides[si], rows = [];
  txBodiesOf(s).forEach((tb, key) => kids(tb, "a", "p").forEach((p, pi) => {
    let row = { si, key, pi, seg: 0, text: "", pieces: [], p, tb }; rows.push(row);
    for (const c of p.children) {
      if (c.namespaceURI !== NS.a) continue;
      if (c.localName === "br") { row = { si, key, pi, seg: row.seg + 1, text: "", pieces: [], p, tb, br: c }; rows.push(row); continue; }
      if (c.localName !== "r" && c.localName !== "fld") continue;
      const t = (tOf(c) || {}).textContent || "";
      row.pieces.push({ r: c, start: row.text.length, end: row.text.length + t.length }); row.text += t;
    }
  }));
  return rows;
}
/** 고친 줄 찾기: 같은 자리 → 같은 글 */
function findRow(rows, e) {
  const same = rows.find((r) => r.key === e.key && r.pi === e.pi && r.seg === e.seg);
  if (same && (same.text === e.t || same.text === e.v)) return same;
  const byText = rows.filter((r) => r.text === e.t && e.t.trim());
  if (byText.length) return byText.sort((a, b) => Math.abs(a.key - e.key) - Math.abs(b.key - e.key) || Math.abs(a.pi - e.pi) - Math.abs(b.pi - e.pi))[0];
  return same && !e.t.trim() ? same : null;
}
const occOf = (tb, runs) => { const set = new Set(runs), out = []; for (const p of tb.lay.paras) for (const ln of p.lines) if (ln.segs.some((sg) => set.has(sg.el) || (sg.els && sg.els.some((x) => set.has(x))))) out.push(ln); return out; };
/** 줄 하나 고치기 (box: 그 글상자의 그림 기록) */
function setRow(deck, row, v, box) {
  const doc = row.p.ownerDocument;
  const tb0 = box.relayout(), oldRuns = row.pieces.map((pc) => pc.r);
  const refLines = oldRuns.length ? occOf(tb0, oldRuns) : [];
  const ref = { n: Math.max(1, refLines.length), w: Math.max(0, ...refLines.map((l) => l.left + l.w)), h: tb0.lay.height };
  // 글자마다 원래 모양
  const proto = { text: "", rp: [], kind: kindOf(row.text) };
  for (const pc of row.pieces) { const rp = at(pc.r, "a:rPr"), t = (tOf(pc.r) || {}).textContent || ""; for (const ch of t) { proto.text += ch; proto.rp.push(rp); } }
  if (!proto.rp.length) { const rp = (row.br && at(row.br, "a:rPr")) || at(row.p, "a:endParaRPr"); proto.rp.push(rp ? (() => { const c = doc.createElementNS(NS.a, "a:rPr"); for (const a of rp.attributes) c.setAttribute(a.name, a.value); for (const k of rp.children) c.appendChild(k.cloneNode(true)); return c; })() : null); proto.text = " "; }
  // 실제 크기를 적어 둠 (줄일 때 기준)
  const sz0 = oldRuns.length ? runSz(oldRuns[0], tb0) : 0;
  let runs = String(v).length ? runsLike(proto, String(v), doc) : [];
  if (!runs.length) { const r = doc.createElementNS(NS.a, "a:r"); if (proto.rp[0]) r.appendChild(proto.rp[0].cloneNode(true)); const t = doc.createElementNS(NS.a, "a:t"); r.appendChild(t); runs = [r]; }
  const anchor = oldRuns[0] || (row.br ? row.br.nextSibling : at(row.p, "a:endParaRPr"));
  for (const r of runs) row.p.insertBefore(r, anchor || null);
  for (const r of oldRuns) r.parentNode && r.parentNode.removeChild(r);
  // 지난번에 줄였던 줄이면 원래 크기에서 다시 맞춤
  const id = rowId(row), orig = deck.shr[id];
  const tb1 = box.relayout();
  const start = runs.map((r) => runSz(r, tb1));
  if (orig && sz0 && orig > sz0) runs.forEach((r, i) => { start[i] = Math.round(start[i] * orig / sz0); setSz(r, start[i]); });
  // 넘치면 그 줄 글자만 0.5pt씩 줄임
  let shrunk = false, over = false;
  for (let it = 0; it < 80; it++) {
    const tb = box.relayout(), inner = innerOf(tb), ls = occOf(tb, runs), w = Math.max(0, ...ls.map((l) => l.left + l.w));
    over = ls.length > ref.n || (!tb.wrap && w > Math.max(inner.w, ref.w) + 0.5 * EMU_PX) || (tb.wrap && tb.lay.height > Math.max(inner.h, ref.h) + 2 * EMU_PX);
    if (!over) break;
    let moved = false;
    runs.forEach((r, i) => { const cur = runSz(r, tb); if (cur - 50 >= Math.round(start[i] * 0.6)) { setSz(r, cur - 50); moved = true; } });
    if (!moved) break; shrunk = true;
  }
  const full = Math.max(...start);
  if (shrunk || (orig && orig > sz0)) { const now = runSz(runs[0], box.relayout()); if (now < full) deck.shr[id] = Math.max(deck.shr[id] || 0, start[0]); else delete deck.shr[id]; }
  return { runs, over, shrunk };
}
/** 그 쪽에 고친 것들을 다시 넣음 (edits: 이 쪽 것만, 넣은 차례대로) → { missed: 못 찾은 것, over: 다 안 들어간 것 } */
export async function applySlide(deck, si, edits) {
  resetSlide(deck, si);
  const keep = (deck.meta && deck.meta.shr) || {};
  for (const k of Object.keys(deck.shr)) if (k.startsWith(si + ":")) delete deck.shr[k];
  for (const k of Object.keys(keep)) if (k.startsWith(si + ":")) deck.shr[k] = keep[k];
  const out = { missed: [], over: [] };
  const boxesNow = async () => new Map((await renderSlideSvg(deck, si)).boxes.map((b) => [b.key, b]));
  let bm = await boxesNow();
  // 글상자 통째로 먼저, 그다음 줄 고치기 (줄 자리가 흔들리지 않게)
  for (const e of edits.filter((x) => x.box)) {
    const tb = txBodiesOf(deck.slides[si])[e.key];
    if (!tb || !bm.get(e.key)) { out.missed.push(e); continue; }
    const r = await fillBlock(deck, [{ si, key: e.key, txBody: tb }], e.v, 1, new Map([[si + ":" + e.key, bm.get(e.key)]]));
    if (r.overflow) out.over.push(e);
    bm = await boxesNow();
  }
  for (const e of edits.filter((x) => !x.box)) {
    const row = findRow(slideRows(deck, si), e), box = row && bm.get(row.key);
    if (!row || !box) { out.missed.push(e); continue; }
    if (row.text === e.v) continue;
    const r = setRow(deck, row, e.v, box);
    if (r.over) out.over.push(e);
  }
  deck.dirty.add(deck.slides[si].part);
  return out;
}
/** 쪽 그림(SVG, 글꼴 넣음) → { url(blob), w, h } + 누를 자리 기억 */
export async function slideView(deck, si) {
  const { svg, w, h, boxes } = await renderSlideSvg(deck, si);
  deck.boxes[si] = boxes;
  return { url: URL.createObjectURL(new Blob([withFonts(svg)], { type: "image/svg+xml" })), w, h };
}
/** 누른 자리(px)의 글 줄 → { si, key, pi, seg, text, rect(px), style, label, many(글상자에 줄이 많음), boxText, boxRect } */
export function unitAt(deck, si, x, y) {
  const boxes = deck.boxes[si] || [], X = x * EMU_PX, Y = y * EMU_PX;
  let best = null;
  for (const b of boxes) {
    if (!b.lines || !b.lines.length) continue;
    // 줄 높이의 위아래 조금, 글 끝 너머도 조금 봐 줌
    for (const ln of b.lines) {
      const pad = ln.h * 0.15, padX = Math.min(ln.h, 12 * EMU_PX);
      if (Y < ln.y - pad || Y > ln.y + ln.h + pad || X < ln.x - padX || X > ln.x + ln.w + padX) continue;
      const d = (X < ln.x ? ln.x - X : X > ln.x + ln.w ? X - ln.x - ln.w : 0) + Math.abs(Y - (ln.y + ln.h / 2)) * 0.2;
      if (!best || d < best.d) best = { d, b, ln };
    }
  }
  if (!best) return null;
  return unitOf(deck, si, best.b, best.ln.pi, segOf(best.b, best.ln));
}
const segOf = (b, ln) => { let seg = 0; for (const l of b.lines) { if (l === ln) break; if (l.pi === ln.pi && l.br) seg++; } return seg; };
function unitOf(deck, si, b, pi, seg) {
  const rows = slideRows(deck, si), row = rows.find((r) => r.key === b.key && r.pi === pi && r.seg === seg); if (!row) return null;
  // 이 줄이 차지한 그림 줄들
  const mine = []; let s = 0;
  for (const l of b.lines) { if (l.pi === pi && s === seg) mine.push(l); if (l.pi === pi && l.br) s++; }
  if (!mine.length) return null;
  const x0 = Math.min(...mine.map((l) => l.x)), y0 = Math.min(...mine.map((l) => l.y)), x1 = Math.max(...mine.map((l) => l.x + l.w)), y1 = Math.max(...mine.map((l) => l.y + l.h));
  let sg = null; for (const p of b.tb.lay.paras) for (const ln of p.lines) for (const q of ln.segs) if (!sg && row.pieces.some((pc) => pc.r === q.el || (q.els && q.els.includes(pc.r)))) sg = q;
  const st = sg ? { fs: sg.st.sz * PT_EMU / EMU_PX, bold: !!sg.st.b, color: sg.st.fill && sg.st.fill.c, fam: cssFam(sg.fam) } : {};
  const boxRows = rows.filter((r) => r.key === b.key), real = boxRows.filter((r) => r.text.trim());
  const many = real.length >= 4 && real.reduce((n, r) => n + r.text.length, 0) >= 120;
  const r = b.tb.r;
  // 이름: 같은 줄 왼쪽의 이름표(찬송·대표기도…) 또는 이 줄 앞부분
  const vis = boxes2vis(deck.boxes[si] || []);
  const cy = (y0 + y1) / 2, lh = y1 - y0;
  const lab = vis.filter((v) => v.key !== b.key && labelOf(v.text) && Math.abs(v.y + v.h / 2 - cy) < Math.max(v.h, lh) * 0.45 && v.x + v.w <= x0 + 2 * EMU_PX && x0 - (v.x + v.w) < Math.max(v.h, 20 * EMU_PX) * 4).sort((p, q) => (x0 - p.x - p.w) - (x0 - q.x - q.w))[0];
  const label = lab ? labelOf(lab.text) : (row.text.trim().split(/\s{2,}|[:：]/)[0] || "").slice(0, 16);
  return { si, key: b.key, pi, seg, text: row.text, rect: { x: x0 / EMU_PX, y: y0 / EMU_PX, w: (x1 - x0) / EMU_PX, h: (y1 - y0) / EMU_PX }, style: st, label,
    many, boxText: boxRows.map((q) => q.text).join("\n").replace(/\n+$/, ""), boxRect: { x: r.x / EMU_PX, y: r.y / EMU_PX, w: r.w / EMU_PX, h: Math.max(r.h, b.tb.lay.height) / EMU_PX } };
}
const boxes2vis = (boxes) => boxes.flatMap((b) => (b.lines || []).map((l) => ({ ...l, key: b.key })));
/** 고친 기록이 지금 어디 있는지 (그림 다시 그린 뒤) */
export function unitOfEdit(deck, e) {
  const b = (deck.boxes[e.si] || []).find((x) => x.key === e.key); if (!b) return null;
  if (e.box) { const u = unitOf(deck, e.si, b, 0, 0); if (u) { u.rect = u.boxRect; } return u; }
  return unitOf(deck, e.si, b, e.pi, e.seg);
}

/* ---------- 한 주씩 저절로: 날짜·호수 ---------- */
const DATE_RE = /(20\d{2})(\s*[.\-/년]\s*)(\d{1,2})(\s*[.\-/월]\s*)(\d{1,2})(\s*일?)/g;
/** 주보에 적힌 예배 날짜를 이번 날짜(yyyy-mm-dd)로, 호수는 그만큼 넘김 → 줄 고치기 목록 [{ si,key,pi,seg,t,v,what,from,to }] */
export function autoEdits(deck, date) {
  const rows = deck.slides.flatMap((s, si) => (s.hidden ? [] : slideRows(deck, si)));
  const [Y, M, D] = date.split("-").map(Number), want = Date.UTC(Y, M - 1, D);
  // 주보 날짜 = 가장 많이 나온, 주일(일요일)인 날짜. 없으면 첫 날짜
  const seen = new Map();
  for (const r of rows) for (const m of r.text.matchAll(DATE_RE)) { const t = Date.UTC(+m[1], +m[3] - 1, +m[5]); if (!isNaN(t)) seen.set(t, (seen.get(t) || 0) + 1); }
  if (!seen.size) return [];
  const cand = [...seen.entries()].sort((a, b) => (new Date(b[0]).getUTCDay() === 0) - (new Date(a[0]).getUTCDay() === 0) || b[1] - a[1]);
  const docT = cand[0][0], weeks = Math.round((want - docT) / (7 * 864e5));
  if (want === docT) return [];
  const out = [], nd = new Date(want), pad = (v, like) => (like.length === 2 && v < 10 ? "0" + v : String(v));
  for (const r of rows) {
    let v = r.text.replace(DATE_RE, (all, y, s1, m, s2, d, s3) => (Date.UTC(+y, +m - 1, +d) === docT ? `${nd.getUTCFullYear()}${s1}${pad(nd.getUTCMonth() + 1, m)}${s2}${pad(nd.getUTCDate(), d)}${s3}` : all));
    if (weeks > 0) v = v.replace(/(제\s*)(\d{2,5})(\s*호)/g, (all, a, n, b) => a + (+n + weeks) + b);
    if (v !== r.text) {
      const ho = (t) => (t.match(/제\s*\d+\s*호/) || [""])[0], what = ho(v) !== ho(r.text) ? (v.replace(/제\s*\d+\s*호/, "") !== r.text.replace(/제\s*\d+\s*호/, "") ? "호수·날짜" : "호수") : "날짜";
      out.push({ si: r.si, key: r.key, pi: r.pi, seg: r.seg, t: r.text, v, what, from: r.text.trim(), to: v.trim(), auto: true });
    }
  }
  return out;
}
/** 만든 주보 저장 전: 줄였던 줄 기록을 파일 안에 남김 (다음 주에 짧아지면 원래 크기로) */
export async function editBytes(deck) {
  const meta = { ...(deck.meta || {}), v: 1, shr: deck.shr || {} };
  await writeMeta(deck, meta);
  return pptxBytes(deck);
}
