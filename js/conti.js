// 콘티: 이번 주 부를 찬송·찬양 악보를 모아 A4 가로 PDF로 (반주자·찬양팀용)
//  - 찬송가: 드라이브 '찬송가악보' 폴더 (없으면 '찬송가PPT')
//  - 복음송가: 드라이브 '복음송가악보' 폴더 (없으면 '복음송가PPT', 파일 이름 = 곡 제목)
//  - 한 곡 = 한 칸. 한 쪽에 두 칸(왼쪽·오른쪽). 긴 악보는 쪽 높이를 꽉 채우고, 여러 장이면 위아래로 쌓거나 다음 칸으로
import { fileToImages, findGospel } from "./drive.js";

const MM = 72 / 25.4;   // mm → pt
const PAGE_W = 297, PAGE_H = 210, M = 10, HEAD = 6, GAP = 5;
const AREA_W = PAGE_W - 2 * M, AREA_TOP = M + HEAD, AREA_H = PAGE_H - M - AREA_TOP;
const COL_W = (AREA_W - GAP) / 2;

let libP = null;
function loadPdfLib() {
  if (libP) return libP;
  libP = new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/pdf-lib.min.js", import.meta.url).href;
    s.onload = () => ok(window.PDFLib); s.onerror = () => bad(new Error("PDF 만들기 도구를 불러오지 못했습니다"));
    document.head.appendChild(s);
  });
  return libP;
}

/** 예배 순서에서 콘티에 넣을 곡 뽑기 (순서대로, 같은 곡은 한 번) */
export function songsFromItems(items) {
  const out = [], seen = new Set();
  for (const it of items || []) {
    if (it.type === "hymn" && +it.no > 0) { const k = "h" + it.no; if (!seen.has(k)) { seen.add(k); out.push({ kind: "hymn", no: +it.no, label: `${it.section || "찬송"} ${it.no}장` }); } }
    if (it.type === "gospel" && it.title) { const k = "g" + it.title; if (!seen.has(k)) { seen.add(k); out.push({ kind: "gospel", title: it.title, label: `${it.section || "찬양"} ${it.title}` }); } }
  }
  return out;
}

/** 콘티용 파일: 찬송은 악보 폴더 먼저 */
export function contiFiles(index, s) {
  if (s.kind === "hymn") return index.hymnScore[s.no] || index.hymnPpt[s.no] || [];
  const g = findGospel(index, s.title, "score"); return g ? g.files : [];
}

const stackScale = (pics) => Math.min(1, (AREA_H - GAP * (pics.length - 1)) / pics.reduce((a, p) => a + COL_W * p.h / p.w, 0));
function placeColumn(pics, col) {
  const x0 = M + col * (COL_W + GAP);
  if (pics.length === 1) {
    const p = pics[0]; let w = COL_W, h = COL_W * p.h / p.w;
    if (h > AREA_H) { h = AREA_H; w = AREA_H * p.w / p.h; }
    return [{ pic: p, x: x0 + (COL_W - w) / 2, y: AREA_TOP, w, h }];
  }
  const k = stackScale(pics); let y = AREA_TOP;
  return pics.map((p) => { const w = COL_W * k, h = w * p.h / p.w, r = { pic: p, x: x0 + (COL_W - w) / 2, y, w, h }; y += h + GAP; return r; });
}
/** 곡마다 칸 → 두 칸씩 한 쪽. 한 칸에 쌓으면 너무 작아질 때(55% 미만)는 장마다 칸을 나눔 */
export function layout(songs) {
  const cols = [];
  for (const pics of songs) {
    if (!pics.length) continue;
    if (pics.length === 1 || stackScale(pics) >= 0.55) cols.push(pics); else pics.forEach((p) => cols.push([p]));
  }
  const pages = [];
  for (let i = 0; i < cols.length; i += 2) pages.push([...placeColumn(cols[i], 0), ...(cols[i + 1] ? placeColumn(cols[i + 1], 1) : [])]);
  return pages;
}

/** 한글 머리글은 그림으로 (PDF 기본 글꼴에 한글이 없어서) */
function headImage(text) {
  const px = 12, h = Math.round(HEAD * px);
  const font = `${Math.round(h * 0.6)}px "Pretendard Variable", Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
  const c = document.createElement("canvas"); let g = c.getContext("2d"); g.font = font;
  c.width = Math.min(4000, Math.ceil(g.measureText(text).width) + 8); c.height = h;
  g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.font = font; g.fillStyle = "#333"; g.textBaseline = "middle"; g.fillText(text, 4, h / 2);
  return { url: c.toDataURL("image/jpeg", 0.92), w: c.width / px, h: HEAD };
}

/**
 * songs: [{kind, no|title, label}] → { bytes(Uint8Array), base64, pages, missing }
 */
export async function buildContiPdf({ date, songs, index, onProgress = () => {} }) {
  const { PDFDocument } = await loadPdfLib();
  const groups = [], missing = [];
  let n = 0;
  for (const s of songs) {
    onProgress(++n, songs.length, s);
    const files = contiFiles(index, s);
    if (!files.length) { missing.push(s.kind === "hymn" ? `${s.no}장` : s.title); continue; }
    const pics = [];
    try { for (const f of files) for (const im of await fileToImages(f.id, "print")) pics.push({ ...im, label: s.label }); }
    catch (e) { missing.push(`${s.kind === "hymn" ? s.no + "장" : s.title} (${e.message})`); continue; }
    groups.push(pics);
  }
  if (!groups.length) throw new Error("넣을 악보가 하나도 없습니다. 드라이브 폴더의 파일 이름을 확인해 주세요.");
  const pdf = await PDFDocument.create();
  const pt = (mm) => mm * MM;
  const d = date.replace(/-/g, ". ");
  for (const pg of layout(groups)) {
    const page = pdf.addPage([pt(PAGE_W), pt(PAGE_H)]);
    const y = (top, h) => pt(PAGE_H - top - h);   // pdf-lib은 아래가 0
    const head = headImage(`${d}  |  ${[...new Set(pg.map((x) => x.pic.label))].join("  ·  ")}`);
    const hk = Math.min(1, AREA_W / head.w);
    page.drawImage(await pdf.embedJpg(head.url), { x: pt(M), y: y(M - 1, HEAD * hk), width: pt(head.w * hk), height: pt(HEAD * hk) });
    for (const x of pg) page.drawImage(await pdf.embedJpg(x.pic.url), { x: pt(x.x), y: y(x.y, x.h), width: pt(x.w), height: pt(x.h) });
  }
  const bytes = await pdf.save();
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { bytes, base64: btoa(bin), pages: pdf.getPageCount(), missing };
}


