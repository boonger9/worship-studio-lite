// 배경 방식 주보: 교회의 '공란 주보' PDF를 원본 그대로 깔고, 매주 바뀌는 글만 정해진 자리에 얹음
//  · 등록: 기입본(평소 주보) PDF와 공란본 PDF를 겹쳐, 공란본에 없는 글자 자리 = 매주 바뀌는 항목 (이름·자리·너비·글자 크기·글꼴·색 저절로)
//  · 공란본만 있으면 사람이 빈칸을 눌러 항목을 만들고, 기입본만 있으면(최후의 차선책) 그 글을 바탕색 네모로 가리고 얹음
//  · 배경(로고·테두리·고정 글·표)은 다시 그리지 않음 → 디자인은 원본과 똑같고 바뀌는 글씨만 다름
//  · 만들기: 원본 PDF 쪽 위에 얹은 글(고해상도 투명 그림)을 겹친 PDF → 배경은 원본 PDF 그대로(벡터)
// 자리 단위는 PDF 점(pt, 1/72인치), 쪽 왼쪽 위가 0
import { loadPdfJs } from "./drive.js";
import { FONTS, planFonts, useFonts } from "./fonts.js";
import { linesOf } from "./order.js";

/* ---------- PDF 읽기 ---------- */
/** PDF 바이트 → { doc, pages: [{ w, h, rot, chars, fontsOf }] } (글자마다 자리·크기·글꼴) */
export async function openPdf(bytes) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pg = await doc.getPage(i), vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    // 글꼴 진짜 이름은 쪽을 한 번 그려야 알 수 있음 → 작은 그림으로 한 번 그림 (색 재기에도 씀)
    const k = Math.min(2, 1400 / vp.width), c = document.createElement("canvas");
    c.width = Math.round(vp.width * k); c.height = Math.round(vp.height * k);
    const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: pg.getViewport({ scale: k }) }).promise;
    const fname = (id) => { try { const f = pg.commonObjs.get(id); return String((f && (f.name || f.loadedName)) || "").replace(/^[A-Z]{6}\+/, ""); } catch (e) { return ""; } };
    const chars = [];
    for (const it of tc.items) {
      if (!it.str || !it.transform) continue;
      const t = pdfjs.Util.transform(vp.transform, it.transform);
      if (Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01) continue;   // 세로·기운 글은 건너뜀
      const fs = Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 10, base = t[5], x0 = t[4], W = it.width * (vp.scale || 1);
      const font = fname(it.fontName), list = [...it.str];
      const wt = list.map((ch) => (/\s/.test(ch) ? 0.33 : /[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 1 : /[MW@%]/.test(ch) ? 0.85 : /[il.,:;'|!]/.test(ch) ? 0.3 : 0.56));
      const sum = wt.reduce((a, b) => a + b, 0) || 1;
      let x = x0;
      list.forEach((ch, j) => { const w = (W || fs * sum) * wt[j] / sum; chars.push({ ch, x, y: base - fs * 0.86, w, hh: fs * 1.12, fs, base, font }); x += w; });
    }
    pages.push({ w: vp.width, h: vp.height, rot: pg.rotate || 0, chars, canvas: c, k });
    pg.cleanup();
  }
  return { doc, pages };
}

/** 쪽 그림 (배경용, 가로 px) */
export async function pageImage(pdf, i, px) {
  const pg = await pdf.doc.getPage(i + 1), vp = pg.getViewport({ scale: 1 }), k = px / vp.width;
  const c = document.createElement("canvas"); c.width = Math.round(vp.width * k); c.height = Math.round(vp.height * k);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: pg.getViewport({ scale: k }) }).promise;
  return c;
}

/* ---------- 항목 찾기 ---------- */
const sp = (ch) => /\s/.test(ch);
/** 같은 줄 글자 묶기 */
function lines(chars) {
  const out = [];
  for (const c of [...chars].sort((a, b) => a.base - b.base || a.x - b.x)) {
    const l = out.find((l) => Math.abs(l.base - c.base) < Math.max(1.5, Math.min(l.fs, c.fs) * 0.35));
    if (l) l.cs.push(c); else out.push({ base: c.base, fs: c.fs, cs: [c] });
  }
  out.forEach((l) => l.cs.sort((a, b) => a.x - b.x));
  return out.sort((a, b) => a.base - b.base);
}
const textOf = (cs) => { let t = "", p = null; for (const c of cs) { if (p && !sp(c.ch) && c.x - (p.x + p.w) > c.fs * 0.25 && !t.endsWith(" ")) t += " "; t += c.ch; p = c; } return t.replace(/\s+/g, " ").trim(); };
const most = (arr) => { const m = new Map(); arr.forEach((v) => m.set(v, (m.get(v) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; };

/** 글자 색 (그 자리 그림에서 바탕과 가장 다른 색) */
function colorAt(page, r) {
  try {
    const g = page.canvas.getContext("2d", { willReadFrequently: true }), k = page.k;
    const x = Math.max(0, Math.floor(r.x * k)), y = Math.max(0, Math.floor(r.y * k)), w = Math.max(1, Math.ceil(r.w * k)), h = Math.max(1, Math.ceil(r.h * k));
    const d = g.getImageData(x, y, Math.min(w, page.canvas.width - x), Math.min(h, page.canvas.height - y)).data;
    const L = (i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const bg = most(Array.from({ length: d.length / 4 }, (_, i) => Math.round(L(i * 4) / 16)));
    let best = -1, bi = 0;
    for (let i = 0; i < d.length; i += 4) { const v = Math.abs(L(i) / 16 - bg); if (v > best) { best = v; bi = i; } }
    const hex = (v) => v.toString(16).padStart(2, "0");
    // 바탕색: 가장 흔한 밝기의 점들의 평균 색 (색 띠 위의 글도 같은 색으로 가림)
    let r = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.round(L(i) / 16) === bg) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
    const bgc = n ? "#" + hex(Math.round(r / n)) + hex(Math.round(gg / n)) + hex(Math.round(bb / n)) : "#ffffff";
    return { fg: best > 2 ? "#" + hex(d[bi]) + hex(d[bi + 1]) + hex(d[bi + 2]) : "#000000", bg: bgc };
  } catch (e) { return { fg: "#000000", bg: "#ffffff" }; }
}

/** 이름 짐작: 같은 줄 왼쪽의 고정 글(찬송·대표기도…) 또는 위 줄, 그리고 값 모양(날짜·제 N호·N장) */
const NAME_RULES = [
  [/20\d{2}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}/, "날짜"], [/제\s*\d+\s*(호|권)/, "호수"], [/^\d+\s*권\s*\d+\s*호$/, "호수"],
];
const LABELS = [[/찬송|찬양/, "찬송"], [/교독/, "성시교독"], [/대표\s*기도|기\s*도/, "대표기도"], [/성경|봉독|본문/, "본문"], [/설교자|강사/, "설교자"],
  [/설\s*교|말\s*씀/, "설교제목"], [/광고|소식|알림/, "교회소식"], [/헌금|감사|십일조/, "헌금"], [/봉사|섬김|주방|차량|청소|위원/, "섬김"], [/새벽/, "새벽기도"]];
function guessName(f, fixedLines, page) {
  for (const [re, n] of NAME_RULES) if (re.test(f.sample)) return n;
  const clean = (t) => t.replace(/[·.…‥:：\-–—|()[\]<>《》「」『』]+/g, " ").replace(/\s+/g, " ").trim();
  const half = page.w > page.h * 1.05 ? (f.x < page.w / 2 ? [0, page.w / 2] : [page.w / 2, page.w]) : [0, page.w];
  let label = "";
  const same = fixedLines.find((l) => Math.abs(l.base - f.base) < f.fs * 0.5);
  if (same) { const left = same.cs.filter((c) => c.x + c.w <= f.x + 1 && c.x >= half[0]); label = clean(textOf(left)).split(" ").filter(Boolean).slice(-2).join(" "); }
  if (!label) { const up = fixedLines.filter((l) => l.base < f.y && f.y - l.base < f.fs * 3).pop(); if (up) label = clean(textOf(up.cs.filter((c) => c.x >= half[0] && c.x < half[1]))).slice(0, 12); }
  for (const [re, n] of LABELS) if (re.test(label.replace(/\s/g, "")) || re.test(label)) return n;
  if (/^\d+\s*장$/.test(f.sample)) return "찬송";
  const l = label.replace(/[^가-힣a-zA-Z0-9 ]/g, "").trim();
  return l && l.length <= 10 ? l : "칸";
}
/** 이름이 겹치면 번호 붙임 (찬송1·찬송2 … 예배 준비가 같은 규칙으로 읽음) */
export function uniqueNames(fields) {
  const cnt = {}; fields.forEach((f) => { const b = f.name.replace(/\d+$/, ""); cnt[b] = (cnt[b] || 0) + 1; });
  const seen = {};
  for (const f of fields) {
    const b = f.name.replace(/\d+$/, "");
    if (cnt[b] > 1 || b === "칸" || b === "찬송") { seen[b] = (seen[b] || 0) + 1; f.name = b + seen[b]; }
  }
  return fields;
}

let uid = 0;
const newId = () => "f" + Date.now().toString(36) + (uid++).toString(36);

/**
 * 기입본·공란본 → 항목들 [{ id, name, page, x, y, w, h, base, fs, lh, lines, align, src(원래 글꼴), color, sample }]
 * 공란본에 같은 글자가 같은 자리에 있으면 고정 글, 없으면 매주 바뀌는 글
 */
export function findFields(filled, blank) {
  const out = [];
  filled.pages.forEach((P, pi) => {
    const B = blank && blank.pages[pi]; if (!B) return;
    if (P.chars.filter((c) => !sp(c.ch)).length < 5) { out.push(...pixelFields(P, B, pi)); return; }   // 글자가 없는 PDF(스캔): 그림 차이로
    const idx = new Map();
    for (const c of B.chars) if (!sp(c.ch)) { if (!idx.has(c.ch)) idx.set(c.ch, []); idx.get(c.ch).push(c); }
    const fixed = (c) => (idx.get(c.ch) || []).some((b) => Math.abs(b.x - c.x) < c.fs * 0.5 && Math.abs(b.base - c.base) < c.fs * 0.5);
    const blankLines = lines(B.chars.filter((c) => !sp(c.ch)));
    // 줄마다 바뀐 글자 덩어리
    const runs = [];
    for (const L of lines(P.chars)) {
      let cur = null;
      for (const c of L.cs) {
        if (sp(c.ch)) { if (cur) cur.sp.push(c); continue; }
        if (fixed(c)) { cur = null; continue; }
        if (cur && c.x - (cur.cs[cur.cs.length - 1].x + cur.cs[cur.cs.length - 1].w) < c.fs * 1.6) { cur.cs.push(...cur.sp, c); cur.sp = []; }
        else { cur = { cs: [c], sp: [] }; runs.push(cur); }
      }
    }
    // 덩어리 → 한 줄 항목
    const one = runs.map((r) => {
      const cs = r.cs, a = cs[0], z = cs[cs.length - 1], fs = most(cs.map((c) => Math.round(c.fs * 2) / 2));
      const y = Math.min(...cs.map((c) => c.y)), base = most(cs.map((c) => Math.round(c.base * 2) / 2));
      return { page: pi, x: a.x, y, w: z.x + z.w - a.x, h: Math.max(...cs.map((c) => c.y + c.hh)) - y, base, fs, src: most(cs.map((c) => c.font)) || "", sample: textOf(cs) };
    }).filter((f) => f.sample);
    // 왼쪽 끝이 같고 줄 간격이 고른 여러 줄 → 한 칸(교회 소식처럼 여러 줄)
    one.sort((a, b) => a.base - b.base || a.x - b.x);
    const used = new Set();
    for (let i = 0; i < one.length; i++) {
      if (used.has(i)) continue;
      const f = { ...one[i], lines: 1, lh: one[i].fs * 1.6, texts: [one[i].sample] };
      let last = one[i];
      for (let j = i + 1; j < one.length; j++) {
        if (used.has(j)) continue;
        const g = one[j], gap = g.base - last.base;
        if (gap <= 0) continue;
        if (gap > Math.max(f.fs, g.fs) * 2.3) { if (g.base - last.base > f.fs * 3) break; continue; }
        if (Math.abs(g.x - f.x) > f.fs * 1.2 || Math.abs(g.fs - f.fs) > f.fs * 0.15) continue;
        if (f.lines > 1 && Math.abs(gap - f.lh) > f.fs * 0.3) continue;
        // 글이 줄을 넘어 이어진 문단(윗줄이 칸 너비만큼 김)이거나 번호·점으로 시작하는 목록일 때만 한 칸으로. 짧은 값이 세로로 늘어선 것(찬송·기도자…)은 따로
        const colW = P.w > P.h * 1.05 ? P.w / 2 : P.w;
        if (!(last.w > colW * 0.45 || /^\s*(\d+[.)]|[-•·*※○◎▶►]|[①-⑳])/.test(g.sample))) continue;
        if (f.lines === 1) f.lh = gap;
        f.lines++; f.texts.push(g.sample); used.add(j); last = g;
        f.w = Math.max(f.x + f.w, g.x + g.w) - f.x; f.h = g.y + g.h - f.y;
      }
      f.sample = f.texts.join("\n"); delete f.texts;
      out.push(placeField(f, P, blankLines));
    }
  });
  // 여러 줄 칸은 바로 아래 다른 칸 위까지만 (서로 겹치지 않게)
  for (const f of out) if (f.lines > 1) {
    const below = out.filter((g) => g !== f && g.page === f.page && g.y > f.y + f.fs * 0.5 && g.x < f.x + f.w && g.x + g.w > f.x);
    if (below.length) f.h = Math.max(Math.min(f.h, Math.min(...below.map((g) => g.y)) - f.fs * 0.2 - f.y), f.orig.h);
  }
  return uniqueNames(out.map((f) => ({ ...f, name: guessName(f, linesForPage(blank, f.page), filled.pages[f.page]) })));
}
const linesCache = new WeakMap();
function linesForPage(pdf, pi) {
  if (!linesCache.has(pdf)) linesCache.set(pdf, []);
  const c = linesCache.get(pdf); if (!c[pi]) c[pi] = lines((pdf.pages[pi] || { chars: [] }).chars.filter((x) => !sp(x.ch)));
  return c[pi];
}

/** 쓸 수 있는 너비·높이와 정렬 정하기 (옆·아래의 고정 글까지) */
function placeField(f, page, blankLines) {
  const col = page.w > page.h * 1.05 ? (f.x < page.w / 2 ? [0, page.w / 2] : [page.w / 2, page.w]) : [0, page.w];
  const m = (col[1] - col[0]) * 0.05, fs = f.fs;
  const near = blankLines.filter((l) => l.base > f.y - fs * 0.2 && l.base < f.y + f.h + fs * 0.4).flatMap((l) => l.cs);
  const leftC = near.filter((c) => c.x + c.w <= f.x + 0.5 && c.x >= col[0]), rightC = near.filter((c) => c.x >= f.x + f.w - 0.5 && c.x < col[1]);
  const L = leftC.length ? Math.max(...leftC.map((c) => c.x + c.w)) : null, R = rightC.length ? Math.min(...rightC.map((c) => c.x)) : null;
  const mid = (f.x + f.x + f.w) / 2, cmid = (col[0] + col[1]) / 2;
  let align = "left", x = f.x, w;
  if (L == null && R == null && f.lines === 1 && Math.abs(mid - cmid) < (col[1] - col[0]) * 0.04) { align = "center"; const half = Math.min(mid - col[0], col[1] - mid) - m; x = mid - half; w = half * 2; }
  else if (R != null && R - (f.x + f.w) < fs * 0.9 && (L == null || f.x - L > fs * 1.5)) { align = "right"; x = L != null ? L + fs * 0.4 : Math.max(col[0] + m, f.x - fs * 6); w = f.x + f.w - x; }
  else w = (R != null ? R - fs * 0.4 : col[1] - m) - f.x;
  w = Math.max(w, f.w);
  // 여러 줄 칸: 아래 고정 글 바로 위까지 쓸 수 있음
  let h = f.h;
  if (f.lines > 1) {
    const below = blankLines.filter((l) => l.base > f.y + f.h && l.cs.some((c) => c.x < x + w && c.x + c.w > x));
    const lim = below.length ? below[0].base - below[0].fs * 1.05 : page.h * 0.96;
    h = Math.max(f.h, Math.min(lim - f.y, f.h + f.lh * 3));
  }
  const col2 = colorAt(page, f);
  return { id: newId(), page: f.page, x, y: f.y, w, h, base: f.base, fs: f.fs, lh: f.lh || f.fs * 1.6, lines: f.lines || 1, align, src: f.src, color: col2.fg, sample: f.sample, orig: { x: f.x, y: f.y, w: f.w, h: f.h } };
}

/** 글자가 없는 PDF(스캔한 주보): 두 그림이 다른 곳을 네모로 */
function pixelFields(P, B, pi) {
  const k = 1, W = Math.round(P.w * k), H = Math.round(P.h * k);
  const gray = (cv) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(cv, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, o = new Float32Array(W * H); for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765; return o; };
  const a = gray(P.canvas), b = gray(B.canvas), m = new Uint8Array(W * H), r = 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(a[y * W + x] - b[y * W + x]) > 0.3) for (let dy = -r; dy <= r; dy++) for (let dx = -r * 2; dx <= r * 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) m[Y * W + X] = 1; }
  const seen = new Uint8Array(W * H), out = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0; const st = [i]; seen[i] = 1;
    while (st.length) { const j = st.pop(), x = j % W, y = (j / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const n of [j - 1, j + 1, j - W, j + W]) if (n >= 0 && n < m.length && m[n] && !seen[n] && Math.abs((n % W) - x) <= 1) { seen[n] = 1; st.push(n); } }
    const w = (x1 - x0 - 4 * r) / k, h = (y1 - y0 - 2 * r) / k; if (w < 4 || h < 4) continue;
    const f = { page: pi, x: (x0 + 2 * r) / k, y: (y0 + r) / k, w, h };
    const fs = Math.max(7, Math.min(24, h * 0.8));
    out.push({ id: newId(), ...f, base: f.y + h * 0.85, fs, lh: fs * 1.6, lines: h > fs * 2.2 ? Math.round(h / (fs * 1.6)) : 1, align: "left", src: "", color: colorAt(P, f).fg, sample: "", name: "칸", orig: { ...f } });
  }
  return out;
}

/** 기입본만 있을 때(최후의 차선책): 고를 수 있는 글 줄들 (누르면 그 글을 바탕색으로 가리고 얹는 칸이 됨) */
export function textUnits(pdf) {
  const out = [];
  pdf.pages.forEach((P, pi) => {
    for (const L of lines(P.chars)) {
      let cur = null;
      for (const c of L.cs) {
        if (cur && c.x - (cur.cs[cur.cs.length - 1].x + cur.cs[cur.cs.length - 1].w) < c.fs * 1.6) cur.cs.push(c);
        else { cur = { cs: [c] }; out.push({ page: pi, cur }); }
      }
    }
  });
  return out.map(({ page, cur }) => { const cs = cur.cs.filter((c) => !sp(c.ch)); if (!cs.length) return null; const a = cs[0], z = cs[cs.length - 1], y = Math.min(...cs.map((c) => c.y));
    return { page, x: a.x, y, w: z.x + z.w - a.x, h: Math.max(...cs.map((c) => c.y + c.hh)) - y, base: most(cs.map((c) => Math.round(c.base * 2) / 2)), fs: most(cs.map((c) => Math.round(c.fs * 2) / 2)), src: most(cs.map((c) => c.font)) || "", sample: textOf(cs) }; }).filter(Boolean);
}
/** 기입본 글 줄 → 가리고 얹는 칸 */
export function coverField(u, pdf) {
  const P = pdf.pages[u.page], col = colorAt(P, u), pad = u.fs * 0.15;
  return { id: newId(), name: guessName(u, [], P), page: u.page, x: u.x, y: u.y, w: u.w, h: u.h, base: u.base, fs: u.fs, lh: u.fs * 1.6, lines: 1, align: "left", src: u.src, color: col.fg, sample: u.sample,
    cover: { x: u.x - pad, y: u.y - pad, w: u.w + pad * 2, h: u.h + pad * 2, c: col.bg }, orig: { x: u.x, y: u.y, w: u.w, h: u.h } };
}
/** 공란본만 있을 때: 누른 자리에 새 칸 */
export function blankField(page, x, y, fs = 10) {
  return { id: newId(), name: "칸", page, x, y: y - fs * 0.6, w: fs * 12, h: fs * 1.2, base: y + fs * 0.5, fs, lh: fs * 1.6, lines: 1, align: "left", src: "", color: "#000000", sample: "", orig: null };
}

/* ---------- 글꼴 ---------- */
/** 칸마다 그릴 글꼴 이름(font-family) 준비. f.font = 교회가 고른 글꼴 열쇠(없으면 원래 글꼴 → 기기 > 교회 글꼴 > 비슷한 무료 글꼴) */
export async function prepareFonts(fields) {
  const srcs = [...new Set(fields.filter((f) => !f.font).map((f) => f.src || "기본"))];
  const plan = await planFonts(srcs.map((n) => ({ name: n, sample: "" })));
  for (const p of plan) if (p.name === "기본" && !p.key) p.key = "고딕-400";
  const extra = [...new Set(fields.filter((f) => f.font && FONTS[f.font]).map((f) => f.font))].map((k) => ({ name: "bg-" + k, key: k, local: false }));
  await useFonts([...plan, ...extra]);
  try { await document.fonts.ready; } catch (e) { /* 그대로 */ }
  return plan;
}
const famOf = (f) => `"${(f.font && FONTS[f.font] ? "bg-" + f.font : f.src || "기본").replace(/"/g, "")}", "GothicA1-Regular", sans-serif`;
const boldOf = (f) => (f.bold != null ? f.bold : /bold|black|heavy|extrab|semib|견|굵|headline|헤드/i.test(f.src || "")) ? 700 : 400;

/* ---------- 얹기 (그리기·맞추기) ---------- */
/** 글이 칸에 맞도록: 한 줄은 글자를 줄이고(70%까지) 그래도 넘치면 장평(85%까지), 여러 줄은 줄 바꿈 + 글자 줄이기. 그래도 넘치면 over: true (잘라내지 않음) */
export function layout(ctx, f, text) {
  const t = String(text == null ? "" : text);
  const multi = f.lines > 1 || t.includes("\n");
  const font = (fs) => { if ("letterSpacing" in ctx) ctx.letterSpacing = f.ls ? f.ls * fs + "px" : "0px"; return `${boldOf(f)} ${fs}px ${famOf(f)}`; };
  if (!multi && f.align === "distribute") {   // 글자를 칸 폭에 고르게 (예배 순서 이름: 찬   송)
    const cs = [...t.replace(/\s+/g, "")]; let fs = f.fs; ctx.font = font(fs);
    let sum = cs.reduce((a, c) => a + ctx.measureText(c).width, 0);
    while (sum > f.w && fs > f.fs * (f.min || 0.7) + 0.01) { fs = Math.max(f.fs * (f.min || 0.7), fs * 0.95); ctx.font = font(fs); sum = cs.reduce((a, c) => a + ctx.measureText(c).width, 0); }
    return { fs, sx: 1, rows: [{ t, w: f.w, cs }], dist: true, over: sum > f.w + 0.5, shrunk: fs < f.fs - 0.01 };
  }
  if (!multi) {
    let fs = f.fs; ctx.font = font(fs); let tw = ctx.measureText(t).width;
    const mn = f.min || 0.7;
    while (tw > f.w && fs > f.fs * mn + 0.01) { fs = Math.max(f.fs * mn, fs * 0.95); ctx.font = font(fs); tw = ctx.measureText(t).width; }
    const sx = tw > f.w ? Math.max(0.85, f.w / tw) : 1;
    return { fs, sx, rows: [{ t, w: tw }], over: tw * sx > f.w + 0.5, shrunk: fs < f.fs - 0.01 || sx < 1 };
  }
  const wrap = (fs) => {
    ctx.font = font(fs); const rows = [];
    for (const para of t.split("\n")) {
      if (!para) { rows.push({ t: "", w: 0 }); continue; }
      let line = "";
      for (const tok of para.match(/\S+\s*|\s+/g) || []) {
        const tryL = line + tok;
        if (ctx.measureText(tryL.trimEnd()).width <= f.w || !line) {
          if (ctx.measureText(tryL.trimEnd()).width > f.w && !line) {   // 한 낱말이 너비보다 길면 글자 단위로
            let part = ""; for (const ch of tok) { if (ctx.measureText(part + ch).width > f.w && part) { rows.push({ t: part, w: ctx.measureText(part).width }); part = ""; } part += ch; } line = part;
          } else line = tryL;
        } else { rows.push({ t: line.trimEnd(), w: ctx.measureText(line.trimEnd()).width }); line = tok.trimStart(); }
      }
      rows.push({ t: line.trimEnd(), w: ctx.measureText(line.trimEnd()).width });
    }
    return rows;
  };
  let fs = f.fs, rows = wrap(fs), lh = f.lh;
  const fits = () => (rows.length - 1) * lh + fs * 1.15 <= f.h + 0.5;
  while (!fits() && fs > f.fs * (f.min || 0.7) + 0.01) { fs = Math.max(f.fs * (f.min || 0.7), fs * 0.95); lh = f.lh * fs / f.fs; rows = wrap(fs); }
  return { fs, sx: 1, lh, rows, over: !fits(), shrunk: fs < f.fs - 0.01 };
}

/**
 * 한 쪽의 칸들을 그림. k = 점(pt)당 픽셀. 돌려줌: { [id]: { over, shrunk } }
 * opt.boxes: 칸 테두리(등록·고치기 화면), opt.sel: 고른 칸 id, opt.sample: 값이 없으면 견본 글을 흐리게
 */
export function drawPage(ctx, fields, values, k, opt = {}) {
  const st = {};
  ctx.save(); ctx.scale(k, k); ctx.textBaseline = "alphabetic";
  for (const f of fields) {
    // same: 다른 칸과 늘 같은 값 (예: 추천 양식의 '말씀 칸 제목' = 설교제목)
    const v = f.same && values[f.same] != null ? values[f.same] : values[f.id] != null ? values[f.id] : opt.sample ? f.sample : "";
    if (f.cover) { ctx.fillStyle = f.cover.c || "#fff"; ctx.fillRect(f.cover.x, f.cover.y, f.cover.w, f.cover.h); }
    const L = layout(ctx, f, v); st[f.id] = { over: L.over, shrunk: L.shrunk };
    ctx.fillStyle = f.color || "#000"; ctx.font = `${boldOf(f)} ${L.fs}px ${famOf(f)}`;
    if (opt.boxes) { ctx.globalAlpha = values[f.id] == null && opt.sample ? 0.45 : 1; }
    const multi = L.rows.length > 1 || f.lines > 1;
    // 첫 줄의 글자 밑선: 원래 글의 밑선(base) 그대로 (글자를 줄이면 아래 끝을 맞춤)
    const base0 = multi ? f.base - f.fs + L.fs : f.base;
    if (L.dist) {
      const cs = L.rows[0].cs, ws = cs.map((c) => ctx.measureText(c).width), sum = ws.reduce((a, b) => a + b, 0);
      if (cs.length === 1) ctx.fillText(cs[0], f.x + (f.w - ws[0]) / 2, f.base);
      else { const gap = (f.w - sum) / (cs.length - 1); let x = f.x; cs.forEach((c, j) => { ctx.fillText(c, x, f.base); x += ws[j] + gap; }); }
    } else L.rows.forEach((r, i) => {
      const w = r.w * L.sx, x = f.align === "center" ? f.x + (f.w - w) / 2 : f.align === "right" ? f.x + f.w - w : f.x;
      const y = base0 + i * (L.lh || f.lh);
      if (f.knock && r.t) {   // 글 뒤 바탕(배경의 점선 가리기): 글 폭 + 좌우 1.5pt, 칸 밖으로는 안 나감
        const fc = ctx.fillStyle; ctx.save(); ctx.beginPath(); ctx.rect(f.x, f.y, f.w, f.h); ctx.clip(); ctx.fillStyle = f.knock;
        ctx.fillRect(x - 1.5, y - L.fs * 0.86, w + 3, L.fs * 1.12); ctx.restore(); ctx.fillStyle = fc;
      }
      if (L.sx !== 1) { ctx.save(); ctx.translate(x, y); ctx.scale(L.sx, 1); ctx.fillText(r.t, 0, 0); ctx.restore(); } else ctx.fillText(r.t, x, y);
    });
    ctx.globalAlpha = 1; if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    if (opt.boxes) {
      const sel = opt.sel === f.id, bad = L.over;
      ctx.lineWidth = (sel ? 2 : 1) / k * (opt.px || 1.5); ctx.setLineDash(sel ? [] : [3 / k, 2 / k]);
      ctx.strokeStyle = bad ? "#e03131" : sel ? "#1971c2" : "rgba(25,113,194,.75)";
      ctx.strokeRect(f.x, f.y, f.w, f.h); ctx.setLineDash([]);
      if (sel) { const s = 7 / k * (opt.px || 1.5); ctx.fillStyle = "#1971c2"; ctx.fillRect(f.x + f.w - s / 2, f.y + f.h - s / 2, s, s); }
      if (opt.labels) { const fz = 9 / k * (opt.px || 1.5); ctx.font = `700 ${fz}px sans-serif`; const tw = ctx.measureText(f.name).width; ctx.fillStyle = bad ? "#e03131" : "#1971c2"; ctx.fillRect(f.x, f.y - fz * 1.25, tw + fz * 0.6, fz * 1.25); ctx.fillStyle = "#fff"; ctx.fillText(f.name, f.x + fz * 0.3, f.y - fz * 0.3); }
    }
  }
  ctx.restore();
  return st;
}

/* ---------- 만들기 ---------- */
let pdfLibP = null;
function pdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (!pdfLibP) pdfLibP = new Promise((ok, bad) => { const s = document.createElement("script"); s.src = new URL("./vendor/pdf-lib.min.js", import.meta.url).href; s.onload = () => ok(window.PDFLib); s.onerror = () => { pdfLibP = null; bad(new Error("PDF 만들기 도구를 불러오지 못했습니다")); }; document.head.appendChild(s); });
  return pdfLibP;
}
const toBlob = (c, type = "image/png") => new Promise((ok) => c.toBlob(ok, type));

/**
 * 배경 PDF(원본 그대로) + 쪽마다 얹은 글(투명 그림, 약 300dpi) → 새 PDF 바이트, 그리고 넘친 칸
 * bg: 배경 PDF 바이트, bgPdf: openPdf 결과(쪽 크기·돌림), pages: 넣을 쪽 번호들(0부터, 없으면 모두)
 */
export async function makePdf(bg, bgPdf, fields, values, { pages = null, onStep = () => {} } = {}) {
  const PDFLib = await pdfLib(), src = await PDFLib.PDFDocument.load(bg, { ignoreEncryption: true });
  const out = await PDFLib.PDFDocument.create();
  const list = pages && pages.length ? pages : bgPdf.pages.map((_, i) => i), over = {};
  const copied = await out.copyPages(src, list);
  for (const [n, pi] of list.entries()) {
    onStep(`쪽 만드는 중… ${n + 1}/${list.length}`);
    const pg = copied[n]; out.addPage(pg);
    const P = bgPdf.pages[pi], fs = fields.filter((f) => f.page === pi);
    if (!fs.length) continue;
    const k = Math.min(300 / 72, Math.sqrt(14e6 / (P.w * P.h)));   // 아이폰 그림 크기 한도(1600만 화소) 안에서 가장 선명하게
    const c = document.createElement("canvas"); c.width = Math.round(P.w * k); c.height = Math.round(P.h * k);
    Object.assign(over, drawPage(c.getContext("2d"), fs, values, k));
    if (P.rot % 360 === 0) {
      const img = await out.embedPng(new Uint8Array(await (await toBlob(c)).arrayBuffer()));
      const cb = pg.getCropBox ? pg.getCropBox() : { x: 0, y: 0, width: P.w, height: P.h };
      pg.drawImage(img, { x: cb.x, y: cb.y, width: cb.width, height: cb.height });
    } else {   // 돌린 쪽(드묾): 배경까지 그림으로 합침
      const bc = await pageImage(bgPdf, pi, c.width); bc.getContext("2d").drawImage(c, 0, 0);
      const img = await out.embedJpg(new Uint8Array(await (await toBlob(bc, "image/jpeg")).arrayBuffer()));
      const np = out.insertPage(n, [P.w, P.h]); out.removePage(n + 1);
      np.drawImage(img, { x: 0, y: 0, width: P.w, height: P.h });
    }
    c.width = c.height = 0;
  }
  return { bytes: await out.save(), over: Object.keys(over).filter((id) => over[id].over) };
}

/* ---------- 예배 준비가 읽는 주보 글 (#txt) ---------- */
/** 공란본의 고정 글 + 이번 주 값 → '눈에 보이는 줄' 글 (한글·PPT 주보와 같은 모양) */
export function bulletinText(bgPdf, fields, values, opt = {}) {
  const mctx = document.createElement("canvas").getContext("2d");
  const tw = (t, f) => { mctx.font = `${f.fs}px sans-serif`; return mctx.measureText(t).width; };
  return bgPdf.pages.map((P, pi) => {
    const cs = P.chars.filter((c) => !c.cover).map((c) => ({ ch: c.ch, x: c.x, y: c.y, w: c.w, hh: c.hh, fs: c.fs }));
    const hidden = fields.filter((f) => f.page === pi && f.cover).map((f) => f.cover);
    const vis = cs.filter((c) => !hidden.some((r) => c.x + c.w / 2 > r.x && c.x + c.w / 2 < r.x + r.w && c.y + c.hh / 2 > r.y && c.y + c.hh / 2 < r.y + r.h));
    for (const f of fields.filter((f) => f.page === pi)) {
      const rows = String(values[f.id] || "").split("\n");
      rows.forEach((t, i) => {
        if (!t.trim()) return;
        // 글이 실제로 놓이는 자리(가운데·오른쪽 맞춤도) — 옆 칸 글과 붙지 않게
        const w = Math.min(f.w, tw(t, f)), x = f.align === "right" ? f.x + f.w - w : f.align === "center" ? f.x + (f.w - w) / 2 : f.x;
        vis.push({ ch: t, x, y: f.y + i * f.lh, w, hh: f.fs * 1.12, fs: f.fs, sep: true });
      });
    }
    // 추천 양식은 칸 너비 = 그 단의 너비라 칸 상자로 단 안 빈틈을 막음. 교회가 만든 칸(비교·직접)은 너비가 들쭉날쭉해 실제 글 너비만 씀
    const boxes = opt.boxes ? fields.filter((f) => f.page === pi).map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h })) : [];
    return linesOf(vis, P.w, { cols: columnsOf([...vis.filter((u) => String(u.ch).trim()), ...boxes], P.w, P.h) }).join("\n");
  }).join("\n\n");
}
/** 쪽의 세로 단 나눔 자리 (3단 접기 → 두 곳, 반 접기 → 한 곳, 한 단 → 없음)
 *  쪽 가운데 부분(20~80%)에서 글도 칸도 위아래로 전혀 지나가지 않는 세로 빈 띠(12pt 이상)의 가운데.
 *  units = 보이는 글자 + 칸 상자(칸은 너비 전체가 그 단의 것이라 단 안의 빈틈을 막아 줌) */
export function columnsOf(units, W, H = 0) {
  // x마다 그 세로줄을 지나는 글·칸 높이의 합 — 머리글·바닥글처럼 가로로 걸친 몇 줄은 봐줌(전체 높이의 12% 이하)
  const N = Math.ceil(W), cover = new Array(N).fill(0), cuts = [];
  let top = Infinity, bot = -Infinity;
  for (const u of units) {
    if (!(u.w > 0)) continue;
    const h = Math.max(1, +u.h || +u.hh || 10); top = Math.min(top, u.y); bot = Math.max(bot, u.y + h);
    for (let x = Math.max(0, Math.floor(u.x)); x < Math.min(N, Math.ceil(u.x + u.w)); x++) cover[x] += h;
  }
  const allow = Math.max(0, (bot - top) * 0.12);
  let s = -1;
  for (let x = 0; x <= N; x++) {
    const empty = x < N && cover[x] <= allow;
    if (empty && s < 0) s = x;
    if (!empty && s >= 0) {
      // 빈 띠 안에서 가장 덜 덮인 곳을 자름
      let c = s; for (let i = s; i < x; i++) if (cover[i] < cover[c]) c = i;
      let a = c, z = c; while (a > s && cover[a - 1] === cover[c]) a--; while (z < x - 1 && cover[z + 1] === cover[c]) z++;
      const mid = (a + z + 1) / 2;
      if (x - s >= 12 && mid > W * 0.2 && mid < W * 0.8) cuts.push({ c: mid, w: x - s, s, e: x });
      s = -1;
    }
  }
  // 접는 자리(1/2, 또는 1/3·2/3)를 지나는 빈 띠만 단 나눔으로 봄 — 단 안의 '이름 ↔ 값' 사이 빈틈은 나누지 않음.
  // 가로 쪽(접는 주보)은 접는 선이 거의 정확히 그 자리(±3%), 세로 쪽은 두 단 사이(가운데 ±9%)
  const tol = H && W > H ? 0.03 : 0.09;
  const near = (at) => cuts.filter((k) => Math.abs(k.c - W * at) < W * tol).sort((a, b) => Math.abs(a.c - W * at) - Math.abs(b.c - W * at))[0];
  // '순서 이름 ↔ 값' 사이 빈틈과 가르는 법: 이름과 값은 줄마다 같은 높이에 나란히 있고, 서로 다른 단의 줄은 높이가 제각각
  // 또 빈 띠 양쪽 바로 옆이 글로 차 있어야 단 사이 (왼쪽 맞춤 글의 들쭉날쭉한 오른쪽 끝 빈 곳은 아님)
  const dense = (a, b) => { let t = 0, n = 0; for (let x = Math.max(0, Math.floor(a)); x < Math.min(N, Math.ceil(b)); x++) { t += cover[x]; n++; } return n ? t / n : 0; };
  const apart = (k) => { if (dense(k.s - 30, k.s) < allow * 0.6 || dense(k.e, k.e + 30) < allow * 0.6) return false; const a = sideBySide(units, k.c); return a.l >= 4 && a.r >= 4 && a.ratio < 0.75; };
  // 세로 쪽의 가운데 빈 띠는 두 단일 수도, 한 단 안의 '이름 | 값' 사이일 수도 있음(예: 오른쪽에 예배 순서가 있는 주보) → 나란함으로 가름
  const h0 = near(1 / 2), h = h0 && (W > H || apart(h0)) ? h0 : null, t1 = W > H ? near(1 / 3) : null, t2 = W > H ? near(2 / 3) : null;
  const folds = t1 && t2 ? [t1.c, t2.c] : h ? [h.c] : [];
  // 접는 자리가 아닌 빈 띠: 한 면 안의 세로 단(예: 오른쪽 면 = 예배 순서 | 오후 예배·일꾼)일 수 있음
  const inner = cuts.filter((k) => !folds.some((f) => Math.abs(f - k.c) < W * 0.06) && k.c > W * 0.12 && k.c < W * 0.88).filter(apart).map((k) => k.c);
  return [...folds, ...inner].sort((a, b) => a - b);
}
/** 세로 줄 x=c 바로 왼쪽(끝나는 글)과 바로 오른쪽(시작하는 글)의 줄들이 같은 높이에 짝지어 있는 비율 */
function sideBySide(units, c, reach = 90) {
  const hh = (u) => +u.hh || +u.h || 10;
  const rows = (us) => { const out = []; for (const u of us.sort((a, b) => a.y + hh(a) / 2 - (b.y + hh(b) / 2))) { const m = u.y + hh(u) / 2; if (!out.some((r) => Math.abs(r.m - m) < Math.min(r.hh, hh(u)) * 0.3)) out.push({ m, hh: hh(u) }); } return out; };
  const L = rows(units.filter((u) => u.w > 0 && u.x + u.w <= c && u.x + u.w > c - reach)), R = rows(units.filter((u) => u.w > 0 && u.x >= c && u.x < c + reach));
  const hit = L.filter((a) => R.some((b) => Math.abs(a.m - b.m) < Math.min(a.hh, b.hh) * 0.3)).length;
  return { l: L.length, r: R.length, ratio: L.length && R.length ? hit / Math.min(L.length, R.length) : 0 };
}

/* ---------- 틀 저장 모양 ---------- */
/** 틀 → 저장할 JSON (숫자는 소수 둘째 자리까지) */
export function packTemplate(t) {
  const r = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v);
  return JSON.stringify({ v: 1, ...t, fields: t.fields.map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, r(b)])) : r(v)]))) });
}

/* ---------- 추천 견본 양식(js/samples.js)의 칸 → 이 틀의 칸 ---------- */
/** 견본 fields.json { pages, fields:[{ key, label, page, x, y, w, h, font, size, color, align, valign, lines, lh(배수), minSize, sample }] } */
export function fromSample(t) {
  const fields = (t.fields || []).map((s) => {
    const fs = +s.size || 11, lines = +s.lines || 1, lhx = +s.lh || 1.4, lh = fs * lhx, h = +s.h || fs * 1.3;
    // 글자 밑선: 견본을 만든 계산 그대로 (줄 위 + (줄 높이 − 글자 높이)/2 + 위 높이), 한 줄 칸은 줄을 칸 가운데에
    const m = (t.metrics && t.metrics[s.font]) || { asc: 0.88, desc: 0.24 };
    const top = s.valign === "middle" && lines === 1 ? +s.y + (h - lh) / 2 : +s.y;
    const base = top + (lh - (m.asc + m.desc) * fs) / 2 + m.asc * fs;
    return { id: "s_" + String(s.key || Math.random().toString(36).slice(2)).replace(/[^a-zA-Z0-9_]/g, "_"), name: String(s.label || s.key || "칸").slice(0, 30), page: +s.page || 0,
      x: +s.x, y: +s.y, w: +s.w, h, base, fs, lh, lines, align: s.align || "left", src: "", font: s.font || "", color: s.color || "#222222",
      sample: String(s.sample || ""), min: s.minSize ? +s.minSize / fs : 0.7, ls: +s.ls || 0, rare: s.often && s.often !== "weekly" ? s.often : "", orig: null,
      ...(s.knock ? { knock: s.knock } : {}), ...(s.same ? { same: "s_" + String(s.same).replace(/[^a-zA-Z0-9_]/g, "_") } : {}) };
  });
  return { name: t.name || "추천 양식", pages: t.pages || [], fields };
}
