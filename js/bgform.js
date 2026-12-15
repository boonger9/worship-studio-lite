// 배경 방식 주보: 교회의 '공란 주보' PDF를 원본 그대로 깔고, 매주 바뀌는 글만 정해진 자리에 얹음
//  · 등록: 기입본(평소 주보) PDF와 공란본 PDF를 겹쳐, 공란본에 없는 글자 자리 = 매주 바뀌는 항목 (이름·자리·너비·글자 크기·글꼴·색 저절로)
//  · 공란본만 있으면 사람이 빈칸을 눌러 항목을 만들고, 기입본만 있으면(최후의 차선책) 그 글을 바탕색 네모로 가리고 얹음
//  · 배경(로고·테두리·고정 글·표)은 다시 그리지 않음 → 디자인은 원본과 똑같고 바뀌는 글씨만 다름
//  · 만들기: 원본 PDF 쪽 위에 얹은 글(고해상도 투명 그림)을 겹친 PDF → 배경은 원본 PDF 그대로(벡터)
// 자리 단위는 PDF 점(pt, 1/72인치), 쪽 왼쪽 위가 0
import { loadPdfJs } from "./drive.js";
import { FONTS, planFonts, useFonts } from "./fonts.js";
import { linesOf, parseLine, splitLabels } from "./order.js";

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
    // 글자만 뺀 그림을 한 번 더 그려 견줌 → 글이 실제로 보이는 자리를 앎
    // (흰 네모 밑에 깔린 지난 글·흰 글씨는 PDF 안에만 있고 안 보임 → 칸으로 잡지 않고, 주보 글로도 읽지 않음)
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let nx = null;
    try {
      const c2 = document.createElement("canvas"); c2.width = c.width; c2.height = c.height;
      const g2 = c2.getContext("2d", { willReadFrequently: true }); g2.fillStyle = "#fff"; g2.fillRect(0, 0, c2.width, c2.height);
      g2.fillText = () => {}; g2.strokeText = () => {};
      await pg.render({ canvasContext: g2, viewport: pg.getViewport({ scale: k }) }).promise;
      nx = g2.getImageData(0, 0, c2.width, c2.height).data; c2.width = c2.height = 0;
    } catch (e) { nx = null; }
    // 글자를 빼도 그림이 거의 같으면(글을 선으로 그린 PDF) 가려내지 않음
    let useInk = false;
    if (nx) { let d = 0; for (let j = 0; j < px.length; j += 16) if (Math.abs(px[j] - nx[j]) > 60) d++; useInk = d > 50; }
    // 글 조각마다 네모 → 다른 글 네모와 겹치지 않는 자리에서만 잉크를 셈 (겹친 글 때문에 숨은 글을 보이는 글로 잘못 보지 않게)
    const hidden = new Set();
    if (useInk) {
      const R = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim() || !it.transform) continue;
        const t = pdfjs.Util.transform(vp.transform, it.transform); if (Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01) continue;
        const fs = Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 10, W = it.width * (vp.scale || 1); if (!(W > 0)) continue;
        R.push({ it, x0: Math.floor(t[4] * k), x1: Math.ceil((t[4] + W) * k), y0: Math.floor((t[5] - fs * 0.85) * k), y1: Math.ceil((t[5] + fs * 0.15) * k) });
      }
      for (const r of R) {
        const others = R.filter((o) => o !== r && o.x0 < r.x1 && o.x1 > r.x0 && o.y0 < r.y1 && o.y1 > r.y0);
        let own = 0, ink = 0;
        for (let y = Math.max(0, r.y0); y < Math.min(c.height, r.y1); y++) for (let x = Math.max(0, r.x0); x < Math.min(c.width, r.x1); x++) {
          if (others.some((o) => x >= o.x0 && x < o.x1 && y >= o.y0 && y < o.y1)) continue;
          own++; const j = (y * c.width + x) * 4; if (Math.abs(px[j] - nx[j]) + Math.abs(px[j + 1] - nx[j + 1]) + Math.abs(px[j + 2] - nx[j + 2]) > 60) ink++;
        }
        if (own >= 40 && ink < own * 0.004) hidden.add(r.it);
      }
    }
    const chars = [];
    for (const it of tc.items) {
      if (!it.str || !it.transform) continue;
      const t = pdfjs.Util.transform(vp.transform, it.transform);
      if (Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01) continue;   // 세로·기운 글은 건너뜀
      const fs = Math.hypot(t[2], t[3]) || Math.abs(t[3]) || 10, base = t[5], x0 = t[4], W = it.width * (vp.scale || 1);
      if (useInk && hidden.has(it)) continue;   // 안 보이는 글 (흰 네모 밑에 깔림)
      const font = fname(it.fontName), list = [...it.str];
      const wt = list.map((ch) => (/\s/.test(ch) ? 0.33 : /[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 1 : /[MW@%]/.test(ch) ? 0.85 : /[il.,:;'|!]/.test(ch) ? 0.3 : 0.56));
      const sum = wt.reduce((a, b) => a + b, 0) || 1;
      let x = x0;
      list.forEach((ch, j) => { const w = (W || fs * sum) * wt[j] / sum; chars.push({ ch, x, y: base - fs * 0.86, w, hh: fs * 1.12, fs, base, font }); x += w; });
    }
    // 그림(사진) 자리: 그리기 명령을 따라가며 그림이 놓인 네모 (추천도서 표지·행사 사진 등을 바꿀 수 있게)
    const imgs = [];
    try {
      const ops = await pg.getOperatorList(), O = pdfjs.OPS, mul = pdfjs.Util.transform;
      let m = [1, 0, 0, 1, 0, 0]; const stack = [];
      for (let j = 0; j < ops.fnArray.length; j++) {
        const fn = ops.fnArray[j], a = ops.argsArray[j];
        if (fn === O.save) stack.push(m);
        else if (fn === O.restore) m = stack.pop() || [1, 0, 0, 1, 0, 0];
        else if (fn === O.transform) m = mul(m, a);
        else if (fn === O.paintFormXObjectBegin) { stack.push(m); if (a && a[0]) m = mul(m, a[0]); }
        else if (fn === O.paintFormXObjectEnd) m = stack.pop() || [1, 0, 0, 1, 0, 0];
        else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintJpegXObject) {
          const t = mul(vp.transform, m), xs = [t[4], t[4] + t[0], t[4] + t[2], t[4] + t[0] + t[2]], ys = [t[5], t[5] + t[1], t[5] + t[3], t[5] + t[1] + t[3]];
          const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
          if (w >= 24 && h >= 24 && w * h < vp.width * vp.height * 0.25) imgs.push({ x, y, w, h });   // 쪽 바탕 그림(큰 것)은 빼기
        }
      }
    } catch (e) { /* 그림 자리 없이 */ }
    pages.push({ w: vp.width, h: vp.height, rot: pg.rotate || 0, chars, canvas: c, k, imgs });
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

/** 이름 짐작 — 주보에 인쇄된 이름표(공란본의 고정 글)에서:
 *  ① 값 모양(날짜·제 N권 N호) ② 같은 줄 맨 왼쪽 이름표(묵도·찬송·대표기도…) ③ 표면 '열 머리(봉헌) + 줄 머리(이번 주일)'
 *  ④ 윗줄 이름표(설교 아래 둘째 줄 = 본문) ⑤ 그래도 없으면 자리(오른쪽 위 칸). 다른 칸의 값(지난 이름 조각)은 이름표로 쓰지 않음 */
const NAME_RULES = [
  [/20\d{2}\s*[.\-/년]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}/, "날짜"], [/제\s*\d+\s*(호|권)/, "호수"], [/^\d+\s*권\s*\d+\s*호?$/, "호수"],
];
const LABELS = [[/찬송|찬양|송영|폐회송|파송|결단송/, "찬송"], [/교독/, "성시교독"], [/^(대표\s*기도|기\s*도|기도자|기도인도)$/, "대표기도"], [/성경|봉독|본문/, "본문"], [/설교자|강사/, "설교자"],
  [/설\s*교|말\s*씀/, "설교제목"], [/광고|소식|알림/, "교회소식"], [/헌금|감사|십일조|십\s*일\s*조/, "헌금"], [/봉사|섬김|주방|차량|청소|위원/, "섬김"], [/새벽/, "새벽기도"],
  [/축\s*도/, "축도"], [/인\s*도/, "인도"], [/봉\s*헌/, "봉헌"], [/신앙\s*고백|사도\s*신경/, "신앙고백"], [/묵\s*도|예배\s*의\s*부름/, "예배의부름"], [/안\s*내/, "안내"], [/식\s*사/, "식사"]];
const CANON = new Set(["찬송", "성시교독", "대표기도", "본문", "설교자", "설교제목", "교회소식"]);
const TITLE_RE = /^(목사|전도사|강도사|선교사|장로|권사|집사|사모|성도|님)$/;
const REF_RE = /^[가-힣]{0,8}\s*\d+\s*[:：장편]\s*\d*|^\d+\s*[:：]\s*\d+|^[가-힣]{1,8}\s*\d+$/;
const cleanLabel = (t) => { const s = t.replace(/[*※◎○●■□▶►·.…‥:：\-–—|()[\]<>《》「」『』]+/g, " ").replace(/\s+/g, " ").trim(); return /^([가-힣] )+[가-힣]$/.test(s) ? s.replace(/ /g, "") : s; };   // '봉 헌' → '봉헌'
/** 한 줄의 고정 글을 덩어리로 (사이 빈틈이 글자 크기의 1.2배 넘으면 나눔) */
function groupsOf(cs) {
  const out = []; let cur = null;
  for (const c of cs) {
    if (sp(c.ch)) continue;
    if (cur && c.x - cur.x1 < c.fs * 1.2) { cur.cs.push(c); cur.x1 = c.x + c.w; } else { cur = { cs: [c], x0: c.x, x1: c.x + c.w }; out.push(cur); }
  }
  return out.map((g) => ({ ...g, t: cleanLabel(textOf(g.cs)) })).filter((g) => g.t);
}
const labelOf = (t) => { const s = t.replace(/\s/g, ""); for (const [re, n] of LABELS) if (re.test(s) || re.test(t)) return n; return ""; };
const okLabel = (t) => t && t.length <= 10 && /[가-힣a-zA-Z]/.test(t) && !/^\d/.test(t);
function guessName(f, fixedLines, page, all = []) {
  for (const [re, n] of NAME_RULES) if (re.test(f.sample)) return n;
  return nameOf(f, fixedLines, page, all).name;
}
const box = (h) => h.orig || h;
/** 한 줄에서 x 왼쪽으로 이어진 글·칸 사슬의 맨 왼쪽 이름표 (사이가 글자 6자 넘게 비면 다른 면·단으로 봄) */
function rowHeadOf(line, x, fs, pi, all, base, page = {}) {
  const fsx = fs * 20, c0 = Math.max(0, ...((page.cols || []).filter((c) => c < x - 1)));
  const gs = line ? groupsOf(line.cs).filter((g) => g.x1 <= x + 1) : [];
  const fl = all.filter((h) => h.page === pi && Math.abs(h.base - base) < fs * 0.6 && box(h).x + box(h).w <= x + 1);
  // 칸 자리에 남은 공란본 글(지난 값)은 이름표가 아님
  const items = [...gs.filter((g) => !fl.some((h) => g.x0 < box(h).x + box(h).w && g.x1 > box(h).x)).map((g) => ({ x0: g.x0, x1: g.x1, t: g.t })), ...fl.map((h) => ({ x0: box(h).x, x1: box(h).x + box(h).w, t: null }))].sort((a, b) => b.x1 - a.x1);
  let at = x, head = "";
  for (const it of items) { if (at - it.x1 > fsx || it.x0 < c0 - 1) break; if (it.t) head = it.t; at = Math.min(at, it.x0); }
  return okLabel(head) ? head : "";
}
/** 이름과 '표에서 온 이름인지' */
function nameOf(f, fixedLines, page, all) {
  const o = box(f), fs = f.fs;
  const lineAt = (base) => fixedLines.find((l) => Math.abs(l.base - base) < fs * 0.5);
  // 표: 이 줄의 칸 둘 이상이 저마다 바로 위 머리 글(같은 줄)을 가짐 → '줄 머리 + 열 머리' (예: 이번 주일 봉헌)
  const row = all.filter((h) => h.page === f.page && Math.abs(h.base - f.base) < fs * 0.6);
  if (row.length >= 2) {
    const ups = fixedLines.filter((l) => l.base < o.y && o.y - l.base < fs * 7).reverse();
    for (const l of ups) {
      const gs = groupsOf(l.cs).filter((g) => !all.some((h) => h.page === f.page && g.x0 < box(h).x + box(h).w && g.x1 > box(h).x && g.cs[0].base > box(h).y && g.cs[0].base < box(h).y + box(h).h + fs * 0.4)), over = (h) => gs.find((g) => g.x0 < box(h).x + Math.max(box(h).w, fs * 3) && g.x1 > box(h).x - fs * 0.5);
      if (!gs.some((g) => g.x0 < o.x + Math.max(o.w, fs * 3) && g.x1 > o.x - fs * 0.5)) continue;
      if (row.filter((h) => over(h)).length >= 2 && okLabel(over(f).t)) {
        let rh = "";
        for (const l of fixedLines.filter((l) => Math.abs(l.base - f.base) < fs * 2.6).sort((a, b) => Math.abs(a.base - f.base) - Math.abs(b.base - f.base))) { rh = rowHeadOf(l, o.x, fs, f.page, all, f.base); if (rh) break; }
        return { name: (rh && rh !== over(f).t ? rh + " " : "") + over(f).t, tbl: true };
      }
      break;
    }
  }
  // 바로 위 칸이 표 칸이면 같은 이름 (표 칸 안의 둘째 줄)
  const above = all.filter((h) => h !== f && h.page === f.page && h._n && h._n.tbl && Math.abs(box(h).x - o.x) < fs && o.y - box(h).y > 0 && o.y - box(h).y < fs * 2).pop();
  if (above) return { name: above._n.name, tbl: true };
  const same = lineAt(f.base);
  let rowHead = rowHeadOf(same, o.x, fs, f.page, all, f.base, page);
  const right = same ? groupsOf(same.cs).filter((g) => g.x0 >= o.x + o.w - 1) : [];
  const titleNext = right.length && right[0].x0 - (o.x + o.w) < fs * 2.5 && TITLE_RE.test(right[0].t.split(" ")[0]);
  if (!rowHead) {   // 이름표가 칸 가운데 높이에 찍힌 표(설교자 줄이 '설교' 이름표보다 조금 위): 위아래 한 줄 안에서 가까운 이름표
    for (const l of fixedLines.filter((l) => Math.abs(l.base - f.base) < fs * 1.05).sort((a, b) => Math.abs(a.base - f.base) - Math.abs(b.base - f.base))) { rowHead = rowHeadOf(l, o.x, fs, f.page, all, l.base, page); if (rowHead) break; }
  }
  if (!rowHead) {   // 이 줄 왼쪽에 이름표가 없음(설교 둘째 줄 등): 바로 윗줄(2줄 안)의 이름표
    for (const l of fixedLines.filter((l) => l.base < f.base - fs * 0.5 && f.base - l.base < fs * 4.2).reverse()) { rowHead = rowHeadOf(l, o.x, fs, f.page, all, l.base, page); if (rowHead) break; }
  }
  if (!rowHead && f.lines > 1) {   // 여러 줄 글(소식 등): 위쪽 제목 줄에 '소식·광고·기도' 같은 말이 있으면
    for (const l of fixedLines.filter((l) => l.base < o.y && o.y - l.base < fs * 10).reverse()) { const t = cleanLabel(textOf(l.cs.filter((c) => c.x < o.x + o.w && c.x + c.w > o.x - fs * 2))); const n = labelOf(t); if (n) { rowHead = n; break; } }
  }
  const lab = labelOf(rowHead);
  if (lab === "설교제목" || lab === "본문") {
    if (REF_RE.test(f.sample.trim())) return { name: "본문" };
    if (titleNext || /(목사|전도사|강도사|선교사|장로|권사|집사)$/.test(f.sample.trim())) return { name: "설교자" };
    return { name: lab };
  }
  // 예배 준비와 주고받는 이름(찬송·대표기도·성시교독·교회소식…)은 그 이름으로, 나머지는 주보에 적힌 이름표 그대로 (주일헌금·축도·인도…)
  if (lab && (CANON.has(lab) || !rowHead)) return { name: lab };
  if (/^\d+\s*장/.test(f.sample)) return { name: "찬송" };
  if (rowHead) return { name: rowHead };
  const W = page.w, H = page.h, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const hz = cx < W / 3 ? "왼쪽" : cx > W * 2 / 3 ? "오른쪽" : "가운데", vt = cy < H / 3 ? "위" : cy > H * 2 / 3 ? "아래" : "가운데";
  return { name: hz === vt ? "가운데 칸" : `${hz} ${vt} 칸` };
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
/** 날짜·호수 사이의 고정 글(. 년 월 일 권 호 : -)은 값 사이에 끼어도 한 칸으로 */
const JOINER = /^[.\-/~:：,()년월일권호제절장]{1,2}$/;

/**
 * 기입본·공란본 → 항목들 [{ id, name, page, x, y, w, h, base, fs, lh, lines, align, src(원래 글꼴), color, sample, cover? }]
 * 공란본에 같은 글자가 같은 자리에 있으면 고정 글, 없으면 매주 바뀌는 글.
 * 한 낱말(띄어쓰기 없이 붙은 글자들) 안에서 한 글자라도 바뀌면 낱말 전체가 바뀌는 글 → 이름·낱말이 조각나지 않음.
 * 칸 자리에 공란본 글(지난 값의 일부·단위)이 남아 있으면 바탕색으로 가림(cover) → 겹쳐 찍히지 않음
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
    // 줄마다: 낱말 → 바뀐 낱말 → 바뀐 덩어리
    const runs = [];
    for (const L of lines(P.chars)) {
      const words = []; let w = null;
      for (const c of L.cs) {
        if (sp(c.ch)) { w = null; continue; }
        if (w && c.x - (w.cs[w.cs.length - 1].x + w.cs[w.cs.length - 1].w) < c.fs * 0.3) w.cs.push(c); else { w = { cs: [c] }; words.push(w); }
      }
      words.forEach((w) => { w.ch = w.cs.some((c) => !fixed(c)); w.t = w.cs.map((c) => c.ch).join(""); });
      let cur = null;
      words.forEach((w, i) => {
        const gapTo = (a) => w.cs[0].x - (a.cs[a.cs.length - 1].x + a.cs[a.cs.length - 1].w);
        if (!w.ch) {   // 고정 낱말: 바뀐 글 사이에 낀 짧은 이음 글(. 권 : -)이면 덩어리에 넣어 둠
          const nx = words[i + 1];
          if (cur && JOINER.test(w.t) && nx && nx.ch && gapTo(cur.last) < w.cs[0].fs * 2.5) { cur.mid.push(w); return; }
          cur = null; return;
        }
        if (cur && gapTo(cur.mid.length ? cur.mid[cur.mid.length - 1] : cur.last) < w.cs[0].fs * (cur.mid.length ? 2.5 : 1.6)) { for (const m of cur.mid) cur.cs.push(...m.cs); cur.mid = []; cur.cs.push(...w.cs); cur.last = w; }
        else { cur = { cs: [...w.cs], last: w, mid: [] }; runs.push(cur); }
      });
      // '제 33 권 50 호'·'20 26. 12. 13'처럼 바로 앞뒤의 짧은 고정 글이 날짜·호수의 일부면 함께
      for (const r of runs.filter((r) => !r.done)) {
        r.done = true;
        const i0 = words.indexOf(words.find((w) => w.cs.includes(r.cs[0]))), i1 = words.indexOf(words.find((w) => w.cs.includes(r.cs[r.cs.length - 1])));
        const pre = words[i0 - 1], post = words[i1 + 1], s = textOf(r.cs);
        const near = (a, b) => b.cs[0].x - (a.cs[a.cs.length - 1].x + a.cs[a.cs.length - 1].w) < a.cs[0].fs * 1.2;
        if (pre && !pre.ch && /^(제|20\d{0,2})$/.test(pre.t) && near(pre, words[i0])) r.cs.unshift(...pre.cs);
        // 값 바로 뒤의 단위·직분(370 장, 조운길 집사)도 칸에 넣음 → 예배 준비에서 '370장'·'조운길 집사'로 채워도 두 번 찍히지 않음
        const gapPost = post ? post.cs[0].x - (words[i1].cs[words[i1].cs.length - 1].x + words[i1].cs[words[i1].cs.length - 1].w) : 1e9;
        if (post && !post.ch && (/^\d+$/.test(s) && /^장/.test(post.t) && gapPost < post.cs[0].fs * 5 || /[가-힣]$/.test(s) && TITLE_RE.test(post.t) && gapPost < post.cs[0].fs * 3)) { r.cs.push(...post.cs); continue; }
        if (!/^\d/.test(s) && !/\d$/.test(s)) continue;
        if (post && !post.ch && /^(호|일|주일|\.)$/.test(post.t) && post.cs[0].x - (words[i1].cs[words[i1].cs.length - 1].x + words[i1].cs[words[i1].cs.length - 1].w) < post.cs[0].fs * 2.5 && /권|[.\-/년월]/.test(textOf(r.cs))) r.cs.push(...post.cs);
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
        if (NAME_RULES.some(([re]) => re.test(g.sample) || re.test(f.sample))) continue;   // 날짜·호수는 따로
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
    // 글자로 읽히지 않는 곳(글을 그림·외곽선으로 넣은 PDF)도 그림이 다르면 칸으로 — 글자 칸과 겹치지 않고 글 한 줄 크기인 것만
    try {
      const mine = out.filter((f) => f.page === pi), pad = 3;
      const px = pixelFields(P, B, pi).filter((g) => g.h < 40 && g.w < P.w * 0.45 && !mine.some((f) => { const o = f.orig || f; return g.x < o.x + o.w + pad && g.x + g.w > o.x - pad && g.y < o.y + o.h + pad && g.y + g.h > o.y - pad; })
        && !P.chars.some((c) => !sp(c.ch) && c.x < g.x + g.w && c.x + c.w > g.x && c.y < g.y + g.h && c.y + c.hh > g.y));   // 그 자리에 읽히는 글이 있으면(이미 비교함) 아님
      if (px.length <= 20) out.push(...px.map((g) => ({ ...g, pixel: true })));   // 너무 많으면 두 PDF가 다르게 그려진 것 → 버림
    } catch (e) { /* 그림 비교는 건너뜀 */ }
  });
  // 여러 줄 칸은 바로 아래 다른 칸 위까지만 (서로 겹치지 않게)
  for (const f of out) if (f.lines > 1) {
    const below = out.filter((g) => g !== f && g.page === f.page && g.y > f.y + f.fs * 0.5 && g.x < f.x + f.w && g.x + g.w > f.x);
    if (below.length) f.h = Math.max(Math.min(f.h, Math.min(...below.map((g) => g.y)) - f.fs * 0.2 - f.y), f.orig.h);
  }
  // 같은 줄의 다른 칸(표의 옆 칸) 앞까지만 넓힘 → 칸끼리 겹치지 않게
  for (const f of out) {
    const o = f.orig || f;
    const nx = out.filter((g) => g !== f && g.page === f.page && (g.orig || g).x >= o.x + o.w - 0.5 && g.y < f.y + f.h && g.y + g.h > f.y);
    if (nx.length) { const lim = Math.min(...nx.map((g) => (g.orig || g).x)) - f.fs * 0.4; if (f.x + f.w > lim) f.w = Math.max(o.x + o.w - f.x, lim - f.x); }
  }
  // 이름 앞 표시(*·•)와 뒤 직분·단위(집사·권사·장·원…)가 공란본에 남아 있으면 칸에 넣음
  // → 칸을 비우거나 다른 직분으로 고쳐도 남은 '* … 집사'가 찍히지 않음 (값 = 표시·직분까지 통째)
  for (const f of out) {
    const B = blank.pages[f.page], F = filled.pages[f.page], o = f.orig; if (!B || !F || !o || f.pixel) continue;
    const fs = f.fs, nL = Math.max(1, f.lines || 1), bases = Array.from({ length: nL }, (_, i) => f.base + i * (f.lh || fs * 1.3));
    const onLine = (c) => bases.some((b) => Math.abs(c.base - b) < fs * 0.5);
    const bc = B.chars.filter((c) => !sp(c.ch) && onLine(c));
    let x0 = o.x, x1 = o.x + o.w;
    for (let k = 0; k < 3; k++) {   // 바로 앞 표시
      const m = bc.filter((c) => /[*＊•●·※❋◦○\-]/.test(c.ch) && c.x + c.w <= x0 + 0.5 && x0 - (c.x + c.w) < fs * 1.2);
      if (!m.length) break; x0 = Math.min(...m.map((c) => c.x));
    }
    for (let k = 0; k < 2; k++) {   // 바로 뒤 직분·단위 낱말
      const nx = bc.filter((c) => c.x >= x1 - 0.5 && c.x - x1 < fs * 1.2).sort((a, b) => a.x - b.x);
      if (!nx.length) break;
      const w = [nx[0]]; for (const c of bc.filter((c) => c.x > nx[0].x).sort((a, b) => a.x - b.x)) { const q = w[w.length - 1]; if (c.x - (q.x + q.w) < fs * 0.3) w.push(c); else break; }
      if (!/^((목사|전도사|강도사|선교사|장로|권사|집사|성도|형제|자매|청년|장|번|원|명|호|권|절)([(（][^)）]{0,6}[)）])?|[(（][^)）]{0,6}[)）])$/.test(w.map((c) => c.ch).join(""))) break;
      x1 = Math.max(...w.map((c) => c.x + c.w));
    }
    if (x0 >= o.x - 0.1 && x1 <= o.x + o.w + 0.1) continue;
    const grow = (o.x - x0), right = Math.max(0, x1 - (o.x + o.w));
    f.orig = { ...o, x: x0, w: x1 - x0 }; f.x = Math.min(f.x, x0); f.w = Math.max(f.w + grow, x1 - f.x, f.w + grow + right);
    // 견본 글 = 기입본의 그 자리 글 통째 ('*김순이 권사')
    const rows = bases.map((b) => textOf(F.chars.filter((c) => Math.abs(c.base - b) < fs * 0.5 && c.x >= x0 - 0.5 && c.x + c.w <= Math.max(x1, o.x + o.w) + 0.5).sort((a, b) => a.x - b.x))).filter(Boolean);
    if (rows.length) f.sample = rows.join("\n");
  }
  // 칸 자리에 공란본 글(지난 값의 일부·이음 글)이 남아 있으면 바탕색으로 가림 → 새 글과 겹쳐 찍히지 않음
  for (const f of out) {
    const B = blank.pages[f.page], o = f.orig; if (!B || !o || f.cover) continue;
    const pad = f.fs * 0.15, hit = B.chars.filter((c) => !sp(c.ch) && c.x < o.x + o.w - pad && c.x + c.w > o.x + pad && c.y + c.hh * 0.5 > o.y && c.y + c.hh * 0.5 < o.y + o.h);
    if (!hit.length) continue;
    const x0 = Math.min(o.x, ...hit.map((c) => c.x)) - pad, x1 = Math.max(o.x + o.w, ...hit.map((c) => c.x + c.w)) + pad;
    const y0 = Math.min(o.y, ...hit.map((c) => c.y)) - pad, y1 = Math.max(o.y + o.h, ...hit.map((c) => c.y + c.hh)) + pad;
    f.cover = { x: x0, y: y0, w: x1 - x0, h: y1 - y0, c: colorAt(B, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }).bg };
  }
  // 이름: 쪽마다 세로 단을 알아 두고(이름표는 같은 단 안에서만 찾음), 주보에 인쇄된 이름표로
  // 위에서 아래로 (표 칸 둘째 줄이 윗줄 이름을 따르게)
  out.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  const pages = filled.pages.map((P) => ({ w: P.w, h: P.h, cols: columnsOf(P.chars.filter((c) => !sp(c.ch)), P.w, P.h) }));
  for (const f of out) {
    const rule = NAME_RULES.find(([re]) => re.test(f.sample));
    f._n = rule ? { name: rule[1] } : nameOf(f, linesForPage(blank, f.page), pages[f.page], out);
  }
  return uniqueNames(out.map(({ _n, ...f }) => ({ ...f, name: _n.name })));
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
  // '감 사 헌 금 ❙구정우…'·'안내 : 김순이'처럼 짧은 이름표 + 가름표 + 값은 둘로 (값만 누를 수 있게, 이름은 이름표로)
  const parts = [];
  for (const o of out) {
    const cs = o.cur.cs, k = cs.findIndex((c, j) => /^[❙|│｜]$/.test(c.ch) || /^[:：]$/.test(c.ch) && !/\d/.test((cs[j + 1] || {}).ch || "") && !/\d/.test((cs[j - 1] || {}).ch || ""));
    const head = k > 0 ? cs.slice(0, k).filter((c) => !sp(c.ch)) : [];
    if (k > 0 && head.length >= 1 && head.length <= 8 && !head.some((c) => /\d/.test(c.ch)) && cs.slice(k + 1).some((c) => !sp(c.ch))) { parts.push({ page: o.page, cur: { cs: cs.slice(0, k) } }, { page: o.page, cur: { cs: cs.slice(k + 1) }, head: textOf(head).replace(/[\s*＊]/g, "") }); }
    else parts.push(o);
  }
  return parts.map(({ page, cur, head }) => { const cs = cur.cs.filter((c) => !sp(c.ch)); if (!cs.length) return null; const a = cs[0], z = cs[cs.length - 1], y = Math.min(...cs.map((c) => c.y));
    return { page, x: a.x, y, w: z.x + z.w - a.x, h: Math.max(...cs.map((c) => c.y + c.hh)) - y, base: most(cs.map((c) => Math.round(c.base * 2) / 2)), fs: most(cs.map((c) => Math.round(c.fs * 2) / 2)), src: most(cs.map((c) => c.font)) || "", sample: textOf(cs), ...(head ? { head } : {}) }; }).filter(Boolean);
}
/** 예배 순서의 값 자리(찬송 장수·기도자·설교 제목·본문·설교자…)와 날짜를 칸으로.
 *  공란 PDF를 완전히 비우지 못해 두 PDF가 거의 같아도(값이 바탕에 그대로 남음), 평소 주보만 있어도 매주 바뀌는 자리를 잡음.
 *  pdf: 값이 들어 있는 PDF(바탕으로 쓰는 것), have: 이미 찾은 칸(겹치면 건너뜀). 돌려줌: 새 칸들(바탕 글을 가리고 얹음) */
const STATIC_WHO = /^(다같이|인도자|회중|일동|다함께|성도)$/;
const MARK = /^[\u0000-\u001f\ue000-\uf8ff❋✻✱✲✳*＊※•·◆◇■□▶►◎●○†\-–\s]+/;   // 앞 표시(일어서는 순서 ❋ 등). 글꼴에 없어 깨진 글자(\u0000·사용자 영역)도
export function orderFields(pdf, have = []) {
  const out = [], all = () => [...have, ...out];
  const hit = (u) => all().some((f) => { if (f.page !== u.page) return false;   // 반 넘게 겹칠 때만 (윗줄 칸 끝에 살짝 닿는 것은 다른 자리)
    const w = Math.min(u.x + u.w, f.x + f.w) - Math.max(u.x, f.x), h = Math.min(u.y + u.h, f.y + f.h) - Math.max(u.y, f.y);
    return w > 0 && h > 0 && w * h > 0.4 * Math.min(u.w * u.h, f.w * f.h); });
  const unitOf = (cs, page) => { const a = cs[0], z = cs[cs.length - 1], y = Math.min(...cs.map((c) => c.y));
    return { page, x: a.x, y, w: z.x + z.w - a.x, h: Math.max(...cs.map((c) => c.y + c.hh)) - y, base: most(cs.map((c) => Math.round(c.base * 2) / 2)), fs: most(cs.map((c) => Math.round(c.fs * 2) / 2)), src: most(cs.map((c) => c.font)) || "", sample: textOf(cs) }; };
  const words = (cs, k) => { const w = []; let cur = null; for (const c of cs) { const p = cur && cur[cur.length - 1]; if (cur && (c.x - (p.x + p.w) < c.fs * k || c.ch === "/" || p.ch === "/")) cur.push(c); else w.push(cur = [c]); } return w; };   // '찬송/봉헌'은 한 낱말
  const isLabel = (cs) => { const t = textOf(cs).replace(MARK, "").replace(/[\s/·,]/g, ""); return t.length >= 2 && t.length <= 8 && !!splitLabels(t); };
  const add = (cs, page, name) => {
    const u = unitOf(cs, page); if (!u.sample || hit(u)) return;
    const f = coverField(u, pdf); f.name = name; f.auto = "order"; f.keep = true; out.push(f);
  };
  const nameFor = (kind, label, v) => {
    if (kind === "hymn" || /^\d{1,3}\s*장/.test(v)) return "찬송";
    if (kind === "responsive") return "성시교독";
    if (kind === "bible") return "본문";
    if (kind === "sermon") return /\d+\s*[:：장]\s*\d*/.test(v) && /[가-힣]/.test(v) && v.length <= 20 ? "본문" : /(목사|전도사|강도사|선교사|장로)$/.test(v) ? "설교자" : "설교제목";
    if (kind === "prayer") return label.replace(MARK, "").replace(/\s+/g, "") || "대표기도";
    return label.replace(MARK, "").replace(/\s+/g, "").slice(0, 12) + (/(목사|장로|권사|집사|전도사)$/.test(v) ? " 맡은이" : "");
  };
  pdf.pages.forEach((P, pi) => {
    const L = lines(P.chars.filter((c) => !sp(c.ch)));
    const cuts = columnsOf(P.chars.filter((c) => !sp(c.ch)), P.w, P.h), colEnd = (x) => Math.min(P.w, ...cuts.filter((c) => c > x + 4));   // 이 단의 오른쪽 끝(접는 자리·단 사이)
    // 날짜 (2026. 12. 13 · 2026년 12월 13일)
    for (const l of L) for (const g of words(l.cs, 1.2)) if (/^20\d\d\s*[.\-년]\s*\d{1,2}\s*[.\-월]\s*\d{1,2}\s*[.일]?$/.test(textOf(g))) add(g, pi, "날짜");
    // 순서 줄: 맨 앞 낱말이 순서 이름(찬송·기도·설교…)이고 줄 전체가 순서로 읽히는 줄
    const rows = [];
    for (const l of L) {
      const ws = words(l.cs, 0.6);
      // 한 줄에 옆 단 글(교회 소식 등)이 같은 높이로 있을 수 있음 → 앞 글과 멀리 떨어진(단이 바뀐) 순서 이름부터
      for (let k = 0; k < ws.length; k++) {
        const prevEnd = k ? ws[k - 1][ws[k - 1].length - 1] : null;
        if (prevEnd && ws[k][0].x - (prevEnd.x + prevEnd.w) < ws[k][0].fs * 3 && textOf(ws[k - 1]).replace(MARK, "") !== "") continue;
        if (!isLabel(ws[k])) continue;
        const end = colEnd(ws[k][0].x);
        let e = k + 1; while (e < ws.length && ws[e][0].x < end && ws[e][0].x - (ws[e - 1][ws[e - 1].length - 1].x + ws[e - 1][ws[e - 1].length - 1].w) < ws[e][0].fs * 24) e++;   // 다음 단 전까지 (오른쪽 끝 맞춤 맡은이도)
        const label = textOf(ws[k]), p = parseLine(ws.slice(k, e).map(textOf).join(" ").replace(MARK, "").trim()); if (!p) continue;
        rows.push({ l, ws: ws.slice(k + 1, e), label, kind: p.kind || "", x: ws[k][0].x, base: l.base });
        break;
      }
    }
    if (rows.length < 3) return;   // 순서 표가 있는 쪽만
    const xs = rows.map((r) => r.x), x0 = Math.min(...xs) - 6, x1 = Math.min(x0 + 400, colEnd(x0 + 6));
    const vxs = rows.filter((r) => r.ws.length).map((r) => r.ws[0][0].x).sort((a, b) => a - b), vx = vxs.length ? vxs[Math.floor(vxs.length / 2)] - 8 : x0 + 30;   // 값이 시작하는 자리(가운데 값)
    rows.forEach((r, i) => {
      const groups = []; for (const w of r.ws) { const last = groups[groups.length - 1]; if (last && w[0].x - (last[last.length - 1].x + last[last.length - 1].w) < w[0].fs * 2.2) last.push(...w); else groups.push([...w]); }
      for (const g of groups) { const v = textOf(g); if (!STATIC_WHO.test(v.replace(/\s+/g, "")) && !/^(장|번|절)$/.test(v) && !/^[·.…‥\-–—_\s]+$/.test(v)) add(g, pi, nameFor(r.kind, r.label, v.replace(/^[·.…‥\s]+|[·.…‥\s]+$/g, ""))); }
      // 설교·성경처럼 값이 이름표 위아래 줄로 접힌 것: 이 줄과 다음 순서 줄 사이(또는 바로 위 한 줄)의 이름표 없는 짧은 줄
      if (r.kind === "sermon" || r.kind === "bible") {
        const prev = rows[i - 1], next = rows[i + 1], lo = prev ? prev.base + 2 : r.base - 30, hi = next ? next.base - 2 : r.base + 40;
        for (const l of L) {
          if (l === r.l || l.base <= lo || l.base >= hi || rows.some((q) => q.l === l)) continue;
          const cs = l.cs.filter((c) => c.x >= vx && c.x <= x1); if (!cs.length) continue;
          for (const g of words(cs, 2.2)) { const v = textOf(g); if (v.length <= 30 && !/^[·.…‥\-–—_\s]+$/.test(v) && !STATIC_WHO.test(v.replace(/\s+/g, "")) && !/^(장|번|절)$/.test(v)) add(g, pi, nameFor(r.kind, r.label, v)); }
        }
      }
    });
  });
  return out;
}
const WHERE_NAME = /^(왼쪽|오른쪽|가운데)( (위|아래|가운데))? ?칸\d*$/;
/** '가운데 칸'처럼 자리로만 지은 이름 → 같은 줄 맨 앞 순서 이름표(설교·기도…) 또는 글 모양(소식·기도 제목·사람)으로 */
function betterName(f, pdf) {
  const v = String(f.sample || "").replace(/\s+/g, " ").trim(), person = /(목사|전도사|강도사|선교사|장로|권사|집사)$/.test(v);
  const P = pdf && pdf.pages[f.page];
  if (P) {
    // 같은 줄 왼쪽 글을 오른쪽부터 낱말로 보며 처음 나오는 순서 이름(점선·다른 값은 건너뜀)
    const cs = P.chars.filter((c) => !sp(c.ch) && c.x + c.w <= f.x + 1 && Math.abs(c.base - f.base) < f.fs * 0.6).sort((a, b) => a.x - b.x);
    const ws = []; for (const c of cs) { const w = ws[ws.length - 1], q = w && w[w.length - 1]; if (w && c.x - (q.x + q.w) < c.fs * 1.2) w.push(c); else ws.push([c]); }
    let lab = "";
    for (let i = ws.length - 1; i >= 0 && !lab; i--) { const t = textOf(ws[i]).replace(MARK, "").replace(/[\s·.…‥:：|❙]/g, ""); if (t.length >= 2 && t.length <= 8 && splitLabels(t)) lab = t; }
    const p = lab && lab.length <= 8 && splitLabels(lab) ? parseLine(lab + " | " + v) : null;
    if (p) {
      if (p.kind === "sermon") return REF_RE.test(v) ? "본문" : person ? "설교자" : "설교제목";
      if (p.kind === "hymn" || /^\d{1,3}\s*장/.test(v)) return "찬송";
      if (p.kind === "prayer") return lab;
      return lab + (person ? " 맡은이" : "");
    }
  }
  if (/기도\s*제목/.test(v)) return "기도제목";
  if (/^\d+\s*[.)]\s*\S/.test(v) || (f.lines || 1) > 1) return "교회소식";
  if (person) return "섬기는 분";
  if (/^\d{1,2}\s*일$/.test(v)) return "날짜";
  return v.length > 12 ? v.slice(0, 12).trim() + "…" : v || "칸";
}
/** 주보 설정에서 쓰는 칸 찾기 전체: 두 PDF 비교(바뀐 곳) + 예배 순서 값·날짜(공란 PDF에 글이 남아 있어도) → 주보 읽는 차례로 이름 붙임.
 *  filled·blank 중 없는 것은 null. 사람 이름이 칸 이름이 되면(옆 글을 이름표로 잘못 봄) '섬기는 분'으로 */
/** 값 앞에 붙은 나눔표(❙ | :)는 칸에서 뺌 (주보 글로 그대로 두고, 이름은 그 줄 왼쪽 이름표: '주 일 헌 금 ❙' → 주일헌금) */
const SEP = /^[❙│｜|:：]\s*/;
function stripSep(f, pdf) {
  if (f.kind === "img" || !SEP.test(f.sample || "")) return;
  const P = pdf.pages[f.page]; if (!P) return;
  const c = P.chars.find((c) => /[❙│｜|:：]/.test(c.ch) && Math.abs(c.base - f.base) < f.fs * 0.6 && c.x >= f.x - 1.5 && c.x < f.x + f.fs);
  if (!c) return;
  const nx = c.x + Math.min(c.w, f.fs) + 1, d = nx - f.x;
  f.x = nx; f.w = Math.max(f.fs, f.w - d); f.sample = f.sample.replace(SEP, "");
  if (f.cover && f.cover.x < nx) { f.cover = { ...f.cover, w: Math.max(1, f.cover.x + f.cover.w - nx), x: nx }; }
  if (f.orig) f.orig = { ...f.orig, x: f.x, w: f.w };
  const lab = cleanLabel(textOf(P.chars.filter((q) => !sp(q.ch) && q.x + q.w <= c.x + 0.5 && Math.abs(q.base - f.base) < f.fs * 0.6 && q.x > c.x - f.fs * 12).sort((a, b) => a.x - b.x))).replace(/\s+/g, "");
  if (okLabel(lab)) f.name = lab;
}
/** 표 칸 이름 = 줄 머리(왼쪽 첫 칸, 세로 가운데가 가장 가까운 것) + 열 머리(위쪽 머리 줄에서 가로로 겹치는 말). 예: '다음 주 봉헌' */
function tableName(f, pdf) {
  if (f.kind === "img" || f.auto && !(f.auto === "block" && (f.lines || 1) === 1 && String(f.sample || "").length <= 14)) return "";
  const nm = String(f.name).replace(/\d+$/, "").replace(/\s/g, "");
  if (CANON.has(nm) || /^(설교자|섬기는분|날짜|호수)$/.test(nm) || nm.length <= 8 && splitLabels(nm)) return "";   // 예배 순서 칸은 그 이름 그대로   // 예배 순서 칸은 그 이름 그대로
  const P = pdf.pages[f.page]; if (!P) return "";
  const cx = f.x + f.w / 2, fs = f.fs;
  const lines = linesOfChars(P.chars.filter((c) => !sp(c.ch)), fs);
  // 머리 줄: 칸 위 7줄 안, 낱말 셋 이상, 그중 하나가 칸 가운데 위
  for (const l of lines.filter((l) => l.base < f.y && f.y - l.base < fs * 7).reverse()) {
    const gs0 = groupsOf(l.cs), gs = gs0.filter((g) => Math.abs((g.x0 + g.x1) / 2 - cx) < fs * 30); if (gs.length < 3) continue;
    const b = f.cover || f, ov = (g) => Math.min(b.x + b.w, g.x1 + fs) - Math.max(b.x, g.x0 - fs);
    const col = gs.filter((g) => okLabel(g.t) && !/\d/.test(g.t) && ov(g) > 0).sort((p, q) => ov(q) - ov(p) || Math.abs((p.x0 + p.x1) / 2 - cx) - Math.abs((q.x0 + q.x1) / 2 - cx))[0];
    if (!col) continue;
    const L = Math.min(...gs.map((g) => g.x0));
    // 줄 머리: 머리 줄 첫 낱말보다 왼쪽에 있는 글 중 세로 가운데가 칸과 가장 가까운 것
    const cy = f.y + f.h / 2;
    const heads = lines.filter((h) => h.base > l.base + fs * 0.5 && Math.abs(h.base - cy) < fs * 3).map((h) => { const g = groupsOf(h.cs.filter((c) => c.x < L - 2)).filter((g) => g.x1 > L - fs * 14).pop(); return { h, t: g ? cleanLabel(textOf(g.cs).replace(/[(（][^)）]*[)）]/g, "")) : "" }; }).filter((x) => okLabel(x.t));
    const d = (a) => Math.abs(a.h.base - fs * 0.35 - cy), rh = heads.sort((a, b) => d(a) - d(b) || a.h.base - b.h.base)[0];
    if (!rh) return "";   // 줄 머리·열 머리가 다 있는 표만
    return (rh.t + " " + col.t).trim();
  }
  return "";
}
/** 같은 줄 왼쪽 이름표 글 ('지난 주 헌금합계 4,445,500원' → '지난 주 헌금합계') */
function leftLabel(f, pdf) {
  const P = pdf.pages[f.page]; if (!P) return "";
  const cs = P.chars.filter((q) => !sp(q.ch) && q.x + q.w <= f.x + 0.5 && q.x > f.x - f.fs * 40 && Math.abs(q.base - f.base) < f.fs * 0.6).sort((a, b) => a.x - b.x);
  const g = groupsOf(cs).pop(), t = g ? g.t : ""; return t.length >= 2 && t.length <= 16 && /[가-힣]/.test(t) && !/\d/.test(t) ? t : "";
}
function linesOfChars(cs, fs) {
  const out = [];
  for (const c of [...cs].sort((a, b) => a.base - b.base || a.x - b.x)) { const l = out.find((l) => Math.abs(l.base - c.base) < fs * 0.4); if (l) l.cs.push(c); else out.push({ base: c.base, cs: [c] }); }
  for (const l of out) l.cs.sort((a, b) => a.x - b.x);
  return out.sort((a, b) => a.base - b.base);
}
/** 줄마다 '이름표 ❙ 값'이 셋 넘게 세로로 늘어선 칸(헌금 명단 등)은 모두 같은 너비로, 그 단 끝까지 길게 */
function evenLists(all, pdf) {
  // 왼쪽 같은 줄에 이름표가 있는 한 줄 칸만 (이름표 덩어리 자체는 그대로)
  const hasLab = (f) => { const P = pdf.pages[f.page]; return P && P.chars.some((c) => !sp(c.ch) && /[가-힣A-Za-z]/.test(c.ch) && c.x + c.w <= f.x + 0.5 && c.x > f.x - f.fs * 12 && Math.abs(c.base - f.base) < f.fs * 0.6); };
  const txt = all.filter((f) => f.kind !== "img" && (f.lines || 1) === 1 && hasLab(f));
  const done = new Set();
  for (const f of txt) {
    if (done.has(f)) continue;
    const grp = txt.filter((g) => g.page === f.page && Math.abs(g.x - f.x) < 2.5 && Math.abs(g.fs - f.fs) < f.fs * 0.25).sort((a, b) => a.y - b.y);
    const run = [grp[0]]; for (const g of grp.slice(1)) { if (g.y - run[run.length - 1].y < f.fs * 3.2) run.push(g); else if (run.length < 3) { run.length = 0; run.push(g); } else break; }
    if (run.length < 3 || !run.includes(f)) continue;
    const P = pdf.pages[f.page], cuts = columnsOf(P.chars.filter((c) => !sp(c.ch)), P.w, P.h);
    const end = Math.min(...cuts.filter((c) => c > f.x + f.fs).map((c) => c - 8), P.w - 18);
    // 같은 줄 오른쪽에 다른 글(인도자 등)이나 다른 칸이 있으면 그 앞까지만
    const lim = (g) => { const o = g.orig || g, r = o.x + o.w; const xs = [...P.chars.filter((c) => !sp(c.ch) && c.x > r + 0.5 && Math.abs(c.base - g.base) < g.fs * 0.6).map((c) => c.x), ...all.filter((h) => h !== g && h.page === g.page && h.x > r && Math.abs(h.y - g.y) < g.fs * 0.8).map((h) => h.x)]; return xs.length ? Math.min(...xs) - g.fs * 0.6 : Infinity; };
    const w = Math.max(...run.map((g) => g.w), Math.min(end, ...run.map(lim)) - f.x);
    for (const g of run) { g.w = w; done.add(g); if (g.orig) g.orig = { ...g.orig, w }; }
  }
}
export function findAllFields(filled, blank, opt = {}) {
  const found = filled && blank ? findFields(filled, blank) : [];
  const base = blank || filled, more = base ? orderFields(base, found) : [];
  const all = [...found, ...more];
  for (const f of all) if (/^[가-힣]{2,4}\s?(목사|장로|권사|집사|전도사|성도)\d*$/.test(f.name)) f.name = "섬기는 분";
  for (const f of all) if (WHERE_NAME.test(f.name) || /^찬송\d*$/.test(f.name) && !/\d/.test(f.sample || "")) f.name = betterName(f, base);   // 숫자 없는 '찬송'(기도자 이름 등)도 다시
  // 같은 세로줄의 다른 칸들이 왼쪽 맞춤이면 이 칸도 (뒤에 '장(1절)'이 남아 오른쪽 맞춤으로 잘못 본 칸)
  for (const f of all) {
    if (f.align !== "right" || !f.orig) continue;
    const mates = all.filter((g) => g !== f && g.page === f.page && g.align === "left" && Math.abs((g.orig || g).x - f.orig.x) < 2);
    if (mates.length >= 2) { const r = f.x + f.w; f.align = "left"; f.x = f.orig.x; f.w = Math.max(r - f.x, ...mates.map((g) => g.w)); }
  }
  if (base) for (const f of all) { f.name = String(f.name).replace(/^[❋*＊※■◼▪●•\s]+/, "") || f.name; stripSep(f, base); const t = tableName(f, base); if (t) f.name = t; else if (/\d/.test(f.name) && /\d/.test(f.sample || "") && f.name.replace(/\d+$/, "") && String(f.sample).includes(f.name.replace(/[…\d]+$/, "").slice(0, 4))) { const l = leftLabel(f, base); if (l) f.name = l; } }
  // 그 밖의 글 덩어리 전부(광고·명단·안내…)와 사진도 칸으로 — 안 고치면 원본 그대로 찍힘
  if (base) { all.push(...blockFields(base, all, opt.fixed || [])); all.push(...imageFields(base, all)); evenLists(all, base); }
  const side = (f) => { const P = base.pages[f.page]; return P && P.w > P.h * 1.05 ? Math.floor(f.x / (P.w / 3)) : 0; };
  all.sort((a, b) => a.page - b.page || side(a) - side(b) || a.y - b.y || a.x - b.x);
  return uniqueNames(all);
}
/** 기입본 글 줄 → 가리고 얹는 칸 */
export function coverField(u, pdf) {
  const P = pdf.pages[u.page], col = colorAt(P, u), pad = u.fs * 0.15;
  // 이름: 같은 줄 왼쪽(또는 위)의 이름표를 봄 — 이 글 자신은 빼고 (뜻 없는 '오른쪽 아래 칸' 대신 '감사헌금')
  const own = (c) => c.x >= u.x - 0.5 && c.x + c.w <= u.x + u.w + 0.5 && c.y + c.hh > u.y && c.y < u.y + u.h;
  const fixed = lines(P.chars.filter((c) => !sp(c.ch) && !own(c)));
  const pg = { w: P.w, h: P.h, cols: columnsOf(P.chars.filter((c) => !sp(c.ch)), P.w, P.h) };
  let name = u.head && u.head.length >= 2 ? u.head : guessName({ ...u, lines: 1 }, fixed, pg);
  const where = / 칸$/.test(name);   // 자리로만 지은 이름 (오른쪽 아래 칸)
  name = name.replace(/[❙|│｜:：*＊❋]/g, " ").replace(/(?<![가-힣])((?:[가-힣] )+[가-힣])(?![가-힣])/g, (m) => m.replace(/ /g, "")).replace(/\s+/g, " ").trim();
  if (where) {   // '대표기도 조윤길 집사'처럼 이름표까지 한 덩어리면 그 이름표, 아니면 글 첫머리 (주보에서 바로 알아보게)
    const t = String(u.sample || "").replace(MARK, "").trim(), w = t.split(/\s+/)[0] || "";
    name = w.length <= 6 && splitLabels(w) ? w : t.length > 12 ? t.slice(0, 12).trim() + "…" : t || name;
  }
  return { id: newId(), name: name || "칸", page: u.page, x: u.x, y: u.y, w: u.w, h: u.h, base: u.base, fs: u.fs, lh: u.fs * 1.6, lines: 1, align: "left", src: u.src, color: col.fg, sample: u.sample,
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
    if (f.kind === "img") { drawImg(ctx, f, v, k, opt); st[f.id] = {}; continue; }
    // 바탕에 원래 글이 있는 칸(가리고 얹는 칸): 글을 안 고쳤으면 아무것도 안 그림 → 인쇄물이 원본 그대로
    if (keepsOrig(f, v)) { boxOnly(ctx, f, k, opt); st[f.id] = {}; continue; }
    if (f.cover) {
      ctx.fillStyle = f.cover.c || "#fff";
      // 둘레에 거의 투명한 같은 색을 한 겹 → 인쇄 PDF를 확대·인쇄할 때 네모 둘레에 회색 테가 생기지 않게
      const b = 3 / k; ctx.globalAlpha = 1 / 255; ctx.fillRect(f.cover.x - b, f.cover.y - b, f.cover.w + b * 2, f.cover.h + b * 2); ctx.globalAlpha = 1;
      ctx.fillRect(f.cover.x, f.cover.y, f.cover.w, f.cover.h);
    }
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

const sq = (t) => String(t == null ? "" : t).replace(/\s+/g, "");
/** 칸 글이 원래 글(견본) 그대로인가 */
export function unchanged(f, v) { return v == null || sq(v) === sq(f.sample); }
/** 바탕에 원래 글이 그대로 있는 칸(keep)을 안 고쳤으면 → 아무것도 안 얹음(원본 그대로) */
export function keepsOrig(f, v) { return !!(f.keep && f.cover) && unchanged(f, v); }
function boxOnly(ctx, f, k, opt) {
  if (!opt.boxes) return;
  const sel = opt.sel === f.id;
  ctx.lineWidth = (sel ? 2 : 1) / k * (opt.px || 1.5); ctx.setLineDash(sel ? [] : [3 / k, 2 / k]);
  ctx.strokeStyle = sel ? "#1971c2" : "rgba(25,113,194,.55)"; ctx.strokeRect(f.x, f.y, f.w, f.h); ctx.setLineDash([]);
  if (sel) { const s = 7 / k * (opt.px || 1.5); ctx.fillStyle = "#1971c2"; ctx.fillRect(f.x + f.w - s / 2, f.y + f.h - s / 2, s, s); }
  if (opt.labels && (sel || f.auto !== "block")) { const fz = 9 / k * (opt.px || 1.5); ctx.font = `700 ${fz}px sans-serif`; const tw = ctx.measureText(f.name).width; ctx.fillStyle = "rgba(25,113,194,.85)"; ctx.fillRect(f.x, f.y - fz * 1.25, tw + fz * 0.6, fz * 1.25); ctx.fillStyle = "#fff"; ctx.fillText(f.name, f.x + fz * 0.3, f.y - fz * 0.3); }
}
/* ---------- 사진 칸 ---------- */
const imgCache = new Map();
/** 사진 칸 값(data:image… 주소) → 그림. 아직 안 읽혔으면 읽기 시작하고 다 읽으면 onLoad */
export function imageOf(src, onLoad) {
  if (!src || !/^data:image\//.test(src)) return null;
  let im = imgCache.get(src);
  if (!im) { im = new Image(); im.src = src; imgCache.set(src, im); if (imgCache.size > 40) imgCache.delete(imgCache.keys().next().value); }
  if (!(im.complete && im.naturalWidth) && onLoad) im.addEventListener("load", onLoad, { once: true });
  return im.complete && im.naturalWidth ? im : null;
}
/** 만들기 전에 사진들을 다 읽어 둠 */
export async function loadImages(fields, values) {
  await Promise.all(fields.filter((f) => f.kind === "img").map((f) => new Promise((ok) => { const v = values[f.id]; if (!v || imageOf(v)) return ok(); imageOf(v, ok); setTimeout(ok, 5000); })));
}
function drawImg(ctx, f, v, k, opt) {
  const im = imageOf(v, opt.onImg);
  if (im) {   // 칸을 꽉 채우게(넘치는 쪽은 잘라 냄)
    const r = Math.max(f.w / im.naturalWidth, f.h / im.naturalHeight), w = im.naturalWidth * r, h = im.naturalHeight * r;
    ctx.save(); ctx.beginPath(); ctx.rect(f.x, f.y, f.w, f.h); ctx.clip(); ctx.drawImage(im, f.x + (f.w - w) / 2, f.y + (f.h - h) / 2, w, h); ctx.restore();
  }
  boxOnly(ctx, f, k, opt);
}
/** 사진 칸: 쪽 안의 그림(쪽 바탕 그림 말고) 자리. have(이미 있는 칸)와 겹치면 빼기 */
export function imageFields(pdf, have = []) {
  const out = [];
  pdf.pages.forEach((P, pi) => (P.imgs || []).forEach((r) => {
    if ([...have, ...out].some((f) => f.page === pi && f.kind === "img" && Math.abs(f.x - r.x) < 2 && Math.abs(f.y - r.y) < 2)) return;
    out.push(imgField(pi, r));
  }));
  return out;
}
export function imgField(page, r) { return { id: newId(), kind: "img", name: "사진", page, x: r.x, y: r.y, w: r.w, h: r.h, base: r.y + r.h, fs: 10, lh: 16, lines: 1, align: "left", src: "", color: "#000000", sample: "", orig: { ...r } }; }

/* ---------- 글 덩어리 전부 (광고 문단·명단·표 칸·안내 글) ---------- */
/** 바탕에 남은 글 줄들을 문단(같은 단, 왼쪽 끝이 비슷, 줄 사이 좁음)으로 묶어 '가리고 얹는' 칸으로.
 *  have(이미 찾은 칸)·fixed(교회가 고정으로 고른 자리)와 겹치는 글, 순서 이름표·점선·한 글자는 빼기 */
export function blockFields(pdf, have = [], fixed = []) {
  const units = textUnits(pdf), out = [];
  const ov = (a, b) => a.page === b.page && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const area = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const boxOf = (f) => ({ ...(f.cover || f), page: f.page });
  const taken = (u) => have.some((f) => f.kind !== "img" && ov(u, boxOf(f)) && area(u, boxOf(f)) > 0.05 * u.w * u.h) || fixed.some((r) => r.page === u.page && ov(u, r) && area(u, r) > 0.5 * u.w * u.h);
  const free = units.filter((u) => { const t = sq(u.sample).replace(MARK, ""), l = t.replace(/[·.…‥\-–—_|❙:：]/g, ""); return t.length >= 2 && !/^[·.…‥\-–—_|❙:：*]+$/.test(t) && !(l.length <= 8 && splitLabels(l)) && !taken(u); });   // 순서 이름표('기 도 ·····')는 빼고
  for (const P of pdf.pages.keys()) {
    const pg = pdf.pages[P], cuts = columnsOf(pg.chars.filter((c) => !sp(c.ch)), pg.w, pg.h), colOf = (x) => cuts.filter((c) => c <= x).length;
    const us = free.filter((u) => u.page === P).sort((a, b) => a.y - b.y || a.x - b.x), used = new Set();
    for (const u of us) {
      if (used.has(u)) continue;
      const blk = [u]; used.add(u);
      for (;;) {   // 바로 아래 줄을 이어 붙임
        const last = blk[blk.length - 1], L = Math.min(...blk.map((b) => b.x)), R = Math.max(...blk.map((b) => b.x + b.w));
        const nx = us.filter((v) => !used.has(v) && colOf(v.x) === colOf(u.x) && v.y > last.y + last.h * 0.5 && v.y - (last.y + last.h) < Math.max(last.fs, v.fs) * 0.9
          && Math.abs(v.fs - u.fs) <= u.fs * 0.2 && Math.abs(v.x - L) < u.fs * 2.6 && v.x < R && !us.some((o) => o !== v && !blk.includes(o) && o.y > last.y + last.h * 0.5 && o.y < v.y && o.x < R && o.x + o.w > L))
          .sort((a, b) => a.y - b.y || Math.abs(a.x - L) - Math.abs(b.x - L))[0];
        if (!nx) break;
        // 같은 높이에 나란한 글(표의 옆 칸)이 바로 옆에 있으면 문단이 아님
        if (us.some((o) => o !== nx && Math.abs(o.y - nx.y) < nx.fs * 0.5 && o.x > nx.x + nx.w && o.x < nx.x + nx.w + nx.fs * 3 && colOf(o.x) === colOf(u.x))) break;
        blk.push(nx); used.add(nx);
      }
      out.push(blockField(blk, pdf));
    }
  }
  return out;
}
function blockField(blk, pdf) {
  const x = Math.min(...blk.map((b) => b.x)), y = Math.min(...blk.map((b) => b.y)), R = Math.max(...blk.map((b) => b.x + b.w)), B = Math.max(...blk.map((b) => b.y + b.h));
  const u0 = blk[0], f = coverField({ ...u0, x, y, w: R - x, h: B - y, sample: blk.map((b) => b.sample).join("\n") }, pdf);
  if (blk.length > 1) {
    f.lines = blk.length; f.lh = (blk[blk.length - 1].base - u0.base) / (blk.length - 1) || u0.fs * 1.6; f.base = u0.base;
    if (/^\s*(\d+\s*[.)]|[■◼▪•※])/.test(blk.map((b) => b.sample).join("\n")) && (f.name.endsWith("…") || / 칸\d*$/.test(f.name))) f.name = "교회소식";
  }
  if (!u0.head && !/^교회소식$/.test(f.name)) { const t = String(u0.sample || "").replace(MARK, "").replace(/\s+/g, " ").trim(); f.name = t.length > 14 ? t.slice(0, 14).trim() + "…" : t || f.name; }
  f.auto = "block"; f.keep = true;
  return f;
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
  await loadImages(fields, values);
  const copied = await out.copyPages(src, list);
  for (const [n, pi] of list.entries()) {
    onStep(`쪽 만드는 중… ${n + 1}/${list.length}`);
    const pg = copied[n]; out.addPage(pg);
    const P = bgPdf.pages[pi], fs = fields.filter((f) => f.page === pi && !(f.kind === "img" ? !values[f.id] : keepsOrig(f, f.same && values[f.same] != null ? values[f.same] : values[f.id])));
    if (!fs.length) continue;   // 이 쪽은 고친 곳이 없음 → 원본 쪽 그대로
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
    // 바탕 글을 가리고 얹는 칸은 고쳤을 때만 바뀜 → 안 고친 칸은 바탕 글자 그대로 읽음(인쇄물과 같게)
    const live = fields.filter((f) => f.page === pi && f.kind !== "img" && !keepsOrig(f, values[f.id]));
    const inR = (c, r) => c.x + c.w / 2 > r.x && c.x + c.w / 2 < r.x + r.w && c.y + c.hh / 2 > r.y && c.y + c.hh / 2 < r.y + r.h;
    const hidden = live.filter((f) => f.cover).map((f) => f.cover);
    const vis = cs.filter((c) => !hidden.some((r) => inR(c, r)));
    for (const f of live) {
      const rows = String(values[f.id] == null ? f.sample || "" : values[f.id]).split("\n");
      const ys = f.cover ? [...new Set(cs.filter((c) => inR(c, f.cover)).map((c) => Math.round(c.y)))].sort((a, b) => a - b).filter((y, i, a) => !i || y - a[i - 1] > f.fs * 0.5) : [];   // 원래 줄 높이
      rows.forEach((t, i) => {
        if (!t.trim()) return;
        // 글이 실제로 놓이는 자리(가운데·오른쪽 맞춤도) — 옆 칸 글과 붙지 않게
        const w = Math.min(f.w, tw(t, f)), x = f.align === "right" ? f.x + f.w - w : f.align === "center" ? f.x + (f.w - w) / 2 : f.x;
        vis.push({ ch: t, x, y: ys[i] != null ? ys[i] : f.y + i * f.lh, w, hh: f.fs * 1.12, fs: f.fs, sep: true });
      });
    }
    // 추천 양식은 칸 너비 = 그 단의 너비라 칸 상자로 단 안 빈틈을 막음. 교회가 만든 칸(비교·직접)은 너비가 들쭉날쭉해 실제 글 너비만 씀
    const boxes = opt.boxes ? fields.filter((f) => f.page === pi).map((f) => ({ x: f.x, y: f.y, w: f.w, h: f.h })) : [];
    // 단 나눔은 고치기 전 모양(바탕 글자 + 칸의 원래 글)으로 — 제목을 짧게 고쳐도 단이 새로 생기지 않게
    const orig = fields.filter((f) => f.page === pi && f.kind !== "img" && !f.keep).flatMap((f) => String(f.sample || "").split("\n").map((t, i) => ({ ch: t, x: f.x, y: f.y + i * f.lh, w: Math.min(f.w, tw(t, f)), hh: f.fs * 1.12 })).filter((u) => u.ch.trim()));
    return linesOf(vis, P.w, { cols: columnsOf([...cs.filter((u) => String(u.ch).trim()), ...orig, ...boxes], P.w, P.h) }).join("\n");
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
