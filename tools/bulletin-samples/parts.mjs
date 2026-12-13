// 견본 주보를 HTML로 짜는 작은 도구들. 칸(.f)은 매주/가끔 바뀌는 글, 나머지는 공란 배경.
import { readFileSync } from "node:fs";

export const FONT_DIR = new URL("../../js/vendor/fonts/", import.meta.url).pathname;
export const FONTS = {
  "고딕-300": "GothicA1-Light", "고딕-400": "GothicA1-Regular", "고딕-500": "GothicA1-Medium",
  "고딕-700": "GothicA1-Bold", "고딕-800": "GothicA1-ExtraBold",
  "명조-400": "NanumMyeongjo-Regular", "명조-700": "NanumMyeongjo-Bold", "명조-800": "NanumMyeongjo-ExtraBold",
  "고운바탕-400": "GowunBatang-Regular", "고운바탕-700": "GowunBatang-Bold",
  "프리텐다드-400": "Pretendard-Regular", "프리텐다드-500": "Pretendard-Medium", "프리텐다드-600": "Pretendard-SemiBold", "프리텐다드-700": "Pretendard-Bold", "프리텐다드-800": "Pretendard-ExtraBold", "프리텐다드-900": "Pretendard-Black",
  "동글-400": "Dongle-Regular", "동글-700": "Dongle-Bold", "동해독도": "EastSeaDokdo-Regular",
  "고운돋움": "GowunDodum-Regular", "도현": "DoHyeon-Regular", "주아": "Jua-Regular", "펜": "NanumPenScript-Regular", "검은고딕": "BlackHanSans-Regular",
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

let GROUP = "";
export const group = (g) => { GROUP = g; return ""; };

/** 칸: key, 이름, 견본 글, 모양 */
export function f(key, label, sample, o = {}) {
  const font = o.font || "프리텐다드-400", size = o.size || 9.5, lines = o.lines || 1, lh = o.lh || (lines > 1 ? 1.5 : 1.3);
  const align = o.align || "left", ls = o.ls || 0, color = o.color || "#222222";
  const h = +(lines * lh * size).toFixed(3);
  const st = [
    `font-family:'${font}'`, `font-size:${size}pt`, `line-height:${lh}`, `height:${h}pt`, `color:${color}`,
    `letter-spacing:${ls}em`, align === "distribute" ? "text-align:justify;text-align-last:justify" : `text-align:${align}`,
    lines > 1 ? "white-space:pre-wrap" : "white-space:nowrap",
    o.w ? `width:${o.w}` : "flex:1 1 0", "min-width:0", o.style || "",
  ].join(";");
  return `<div class="f" data-key="${key}" data-label="${esc(label)}" data-group="${esc(o.group || GROUP)}" data-font="${font}" data-size="${size}" data-lines="${lines}" data-lh="${lh}" data-align="${align}" data-ls="${ls}" data-color="${color}" data-often="${o.often || "weekly"}" data-min="${o.min || Math.max(6.5, +(size * 0.75).toFixed(1))}" data-sample="${esc(sample)}"${o.knock ? ` data-knock="${o.knock}"` : ""}${o.fill ? ` data-fill="1"` : ""}${o.same ? ` data-same="${o.same}"` : ""} style="${st}${align === "distribute" ? ";display:flex;justify-content:space-between" : ""}">${align === "distribute" ? [...sample.replace(/\s+/g, "")].map((c) => `<span>${esc(c)}</span>`).join("") : esc(sample)}</div>`;
}

/** 예배 순서 줄들: rows = [[순서, 내용, 담당], ...] */
export function order(prefix, rows, o = {}) {
  const size = o.size || 10, iw = o.iw || "17mm", ww = o.ww || "21mm";
  const pre = o.lp || "";   // 칸 이름 앞말 (예: "오후예배 ")
  return `<div class="order">` + rows.map(([a, b, c, lb, lc], i) => {
    const n = i + 1;
    return `<div class="orow" style="padding:${o.pad || 1.1}mm 0">${f(`${prefix}_${n}_item`, `${pre}순서이름${n}`, a, { size, font: "고딕-500", align: "distribute", w: iw, often: "sometimes" })}<div style="width:5mm"></div>${f(`${prefix}_${n}_text`, pre + (lb || `순서내용${n}`), b, { size, font: o.tfont || "고딕-400" })}<div style="width:2mm"></div>${f(`${prefix}_${n}_who`, pre + (lc || `순서담당${n}`), c, { size, align: "right", w: ww })}</div>`;
  }).join("") + `</div>`;
}

/** 표: 머리줄 + 칸들. cols = 머리 글들, rows = [[줄 이름, [key, 견본]...]] */
export function table(head, rows, o = {}) {
  const size = o.size || 8.5, fw = o.fw || "15mm";
  const th = `<tr>${head.map((h, i) => `<th style="${i === 0 ? `width:${fw}` : ""}">${esc(h)}</th>`).join("")}</tr>`;
  const tr = rows.map(([name, ...cells]) => `<tr><td class="rh">${esc(name)}</td>${cells.map(([k, s, lab]) => `<td>${f(k, lab || `${name} ${k.endsWith("next") ? "다음 주" : "이번 주"}`, s, { size, align: "center", w: "100%", often: o.often || "weekly" })}</td>`).join("")}</tr>`).join("");
  return `<table class="tbl" style="font-size:${size}pt">${th}${tr}</table>`;
}

export const h2 = (t, sub = "") => `<div class="h2"><span>${esc(t)}</span>${sub}</div>`;

export function css() {
  const faces = Object.entries(FONTS).map(([k, file]) =>
    `@font-face{font-family:'${k}';src:url(data:font/woff2;base64,${readFileSync(FONT_DIR + file + ".woff2").toString("base64")}) format('woff2');}`).join("\n");
  return `${faces}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff}
body{font-family:'프리텐다드-400';color:#222;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;overflow:hidden;page-break-after:always;break-after:page}
.page:last-child{page-break-after:auto;break-after:auto}
.f{display:block;overflow:hidden;word-break:keep-all;overflow-wrap:anywhere}
body.blank .f{visibility:hidden}
.row{display:flex;align-items:center}
.orow{display:flex;align-items:center;border-bottom:0.35pt dotted #b9b9b9}
.orow:last-child{border-bottom:0}
.h2{display:flex;align-items:baseline;justify-content:space-between;border-bottom:1pt solid var(--ac);padding-bottom:1.2mm;margin-bottom:2mm}
.h2 span{font-family:'고딕-700';font-size:11.5pt;color:var(--ac);letter-spacing:0.02em}
.tbl{width:100%;border-collapse:collapse;table-layout:fixed}
.tbl th{font-family:'고딕-500';font-weight:normal;color:#fff;background:var(--ac);padding:1mm 0.5mm;font-size:0.95em;border:0.5pt solid var(--ac)}
.tbl td{border:0.5pt solid #c8ccd2;padding:0.9mm 1mm;vertical-align:middle}
.tbl td.rh{white-space:nowrap;font-family:'고딕-500';background:#f1f3f6;text-align:center;color:#333}
.lab{font-family:'고딕-500';color:#555}
.box{border:0.6pt solid #c8ccd2;border-radius:2mm;padding:3mm}
.nl{border-bottom:0.5pt solid #cfd4da}
.panel{display:flex;flex-direction:column;overflow:hidden;position:relative}
.col{display:flex;flex-direction:column;min-height:0}
.fillbox{flex:1 1 0;min-height:0;overflow:hidden}
.notes{flex:1 1 0;min-height:0;overflow:hidden}
.notes>div{border-bottom:0.6pt dotted var(--nl)}
.lrow{display:flex;align-items:center;position:relative}
.lrow::before{content:"";position:absolute;left:var(--lead);right:0;top:50%;border-top:1.1pt dotted var(--ldot)}
.lrow .f{position:relative;z-index:1}
.t2{width:100%;border-collapse:collapse;table-layout:fixed;flex:none}
.t2 td{padding:1.05mm 1mm;border-bottom:0.5pt solid var(--line);vertical-align:middle}
.t2 tr.th td{font-family:'프리텐다드-700';font-size:0.92em;border-bottom:1pt solid currentColor}
img{display:block}
.panel>.f,.col>.f{flex-shrink:0}
`;
}

export const noteLines = (n, gap = 7.5) => Array.from({ length: n }, () => `<div class="nl" style="height:${gap}mm"></div>`).join("");
