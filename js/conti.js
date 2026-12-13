// 콘티: 이번 주 부를 찬송·찬양 악보를 모아 A4 가로 PDF로 (반주자·찬양팀용)
//  - 찬송가: 드라이브 '찬송가악보' 폴더 (없으면 '찬송가PPT')
//  - 복음송가: 드라이브 '복음송가악보' 폴더 (없으면 '복음송가PPT', 파일 이름 = 곡 제목)
//  - 한 곡 = 한 칸. 한 쪽에 두 칸(왼쪽·오른쪽). 긴 악보는 쪽 높이를 꽉 채우고, 여러 장이면 위아래로 쌓거나 다음 칸으로
import { fileToImages, findGospel, filesForItem, titleCore } from "./drive.js";
import { mediaKeyFor, uploadMedia, mediaPath, getMedia } from "./media.js";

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
  return { ...(await pdfFromGroups(groups, date)), missing };
}

/** 곡마다 그림 묶음 [[{url,w,h,label}]] → A4 가로 콘티 PDF { bytes, base64, pages } (찬양팀 화면도 이것을 씀) */
export async function pdfFromGroups(groups, date) {
  const { PDFDocument } = await loadPdfLib();
  const pdf = await PDFDocument.create();
  const pt = (mm) => mm * MM;
  const d = date.replace(/-/g, ". ");
  for (const pg of layout(groups)) {
    const page = pdf.addPage([pt(PAGE_W), pt(PAGE_H)]);
    const y = (top, h) => pt(PAGE_H - top - h);   // pdf-lib은 아래가 0
    const head = headImage(`${d}  |  ${[...new Set(pg.map((x) => x.pic.label))].join("  ·  ")}`);
    const hk = Math.min(1, AREA_W / head.w);
    page.drawImage(await pdf.embedJpg(head.url), { x: pt(M), y: y(M - 1, HEAD * hk), width: pt(head.w * hk), height: pt(HEAD * hk) });
    for (const x of pg) { const u = await asJpgOrPng(x.pic.url); page.drawImage(/^data:image\/png/.test(u) ? await pdf.embedPng(u) : await pdf.embedJpg(u), { x: pt(x.x), y: y(x.y, x.h), width: pt(x.w), height: pt(x.h) }); }
  }
  const bytes = await pdf.save();
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { bytes, base64: btoa(bin), pages: pdf.getPageCount() };
}

/* ---------- 찬양팀 나누기: 악보 그림을 media/{예배}/s…/{쪽}에 올려 둠 → team.html이 로그인 없이 읽음 ---------- */
const songItem = (s) => (s.kind === "hymn" ? { type: "hymn", no: +s.no } : { type: "gospel", title: s.title });
/** 콘티 곡의 악보 그림 열쇠 (예배 화면 그림과 겹치지 않게 앞에 s) */
export const scoreKey = (s, files) => "s" + mediaKeyFor(songItem(s), files);
/** 예배 화면 그림 열쇠 (예배 준비가 이미 올려 둔 그림) — 콘티 파일이 예배 화면 파일과 같으면(악보 대신 PPT뿐일 때 등) 그대로 씀 */
const slideKey = (s, files) => mediaKeyFor(songItem(s), files);
/** 예배 순서에서 이미 준비된 그림 { 열쇠 → 장 수 } */
export function readyMedia(items) {
  const m = new Map();
  for (const it of items || []) if (it && it.mkey && +it.pages > 0) m.set(it.mkey, +it.pages);
  return m;
}
const reuseKey = (s, files, ready) => { const k = slideKey(s, files); return ready && ready.has(k) ? k : ""; };
/** 악보 그림이 아직 없거나 드라이브 파일이 바뀐 곡 */
export const needsScore = (index, s, ready) => {
  const f = contiFiles(index, s); if (!f.length || !(+s.pages > 0)) return f.length > 0;
  return s.mkey !== scoreKey(s, f) && s.mkey !== reuseKey(s, f, ready);
};
/**
 * 콘티 곡들의 악보 그림 준비 (바뀐 것만). 곡마다 s.mkey, s.pages 를 채움. 돌려줌: 못 한 곡 이름
 * ready: 예배 준비가 이미 올린 그림 (같은 파일이면 다시 바꾸지 않아 몇 초 만에 끝남)
 * onSong(): 한 곡 끝날 때마다 (찬양팀 화면에 바로 보이게 저장)
 */
export async function prepareScores(deckId, songs, index, onProgress = () => {}, { ready = null, onSong = async () => {} } = {}) {
  const bad = []; let k = 0;
  for (const s of songs) {
    k++;
    const files = contiFiles(index, s);
    if (!files.length) { s.mkey = ""; s.pages = 0; bad.push(songName(s)); continue; }
    if (!needsScore(index, s, ready)) continue;
    const re = reuseKey(s, files, ready);
    if (re) { s.mkey = re; s.pages = ready.get(re); await onSong(); continue; }
    const mkey = scoreKey(s, files);
    onProgress(k, songs.length, s);
    try {
      const urls = [];
      for (const f of files) for (const im of await fileToImages(f.id, "print")) urls.push(im.url);
      await uploadMedia(deckId, mkey, urls);
      s.mkey = mkey; s.pages = urls.length;
      await onSong();
    } catch (e) { bad.push(`${songName(s)} (${e.message})`); }
  }
  return bad;
}
export const songName = (s) => (s.kind === "hymn" ? `${s.no}장` : s.title);
/** 찬양팀 화면: 올려 둔 악보 그림 읽기 → [[{url,w,h,label}]] */
export async function scoreGroups(deckId, songs) {
  const out = [];
  for (const s of songs) {
    const pics = [];
    if (s.mkey && +s.pages > 0) for (let n = 0; n < +s.pages; n++) {
      const url = await getMedia(mediaPath(deckId, s.mkey, n));
      if (url) pics.push({ ...(await imgSize(url)), url, label: s.label });
    }
    out.push(pics);
  }
  return out;
}
/** PDF에는 jpeg·png만 들어감 → 예배 화면 그림(webp)은 jpeg로 바꿈 */
function asJpgOrPng(url) {
  if (/^data:image\/(jpe?g|png)/.test(url)) return Promise.resolve(url);
  return new Promise((ok, bad) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0); ok(c.toDataURL("image/jpeg", 0.9)); };
    im.onerror = () => bad(new Error("그림을 읽지 못했습니다"));
    im.src = url;
  });
}
function imgSize(url) {
  return new Promise((ok) => { const im = new Image(); im.onload = () => ok({ w: im.naturalWidth || 1, h: im.naturalHeight || 1 }); im.onerror = () => ok({ w: 1414, h: 1000 }); im.src = url; });
}

/* ---------- 콘티 → 그 예배의 '찬양' 순서 ----------
 콘티에 넣은 곡이 예배 준비 순서에 없으면 '찬양' 자리(순서 이름에 찬양·경배가 있는 곳)에 넣음.
 - 찬양 자리 밖(예: '찬송' 순서)에 이미 있는 곡은 그대로 둠 (두 번 넣지 않음)
 - 찬양 자리에 있던 곡을 콘티에서 빼면 그 자리에서도 뺌
 - 이미 있던 곡 순서(쪽 고르기·그림)는 그대로 씀, 사람이 적은 가사·영상 같은 다른 순서는 지우지 않음
 - 찬양 자리가 없으면 표지 바로 뒤에 '찬양' 순서로 */
const PRAISE = /찬양|경배|콘티/, CHOIR = /찬양대|성가대|특송|특별\s*찬양|봉헌/;
const PLACEHOLDER = (it) => it.type === "lyrics" && /^찬양 제목$/.test(String(it.title || "").trim());
export const itemKey = (it) => (it.type === "hymn" && +it.no > 0 ? "h" + +it.no : (it.type === "gospel" || it.type === "lyrics") && it.title ? "g" + titleCore(it.title) : "");
export const songKey = (s) => (s.kind === "hymn" ? "h" + +s.no : "g" + titleCore(s.title));
export function syncSongs(items, songs) {
  items = (items || []).filter(Boolean);
  const inBlock = items.map((it) => PLACEHOLDER(it) || (PRAISE.test(it.section || "") && !CHOIR.test(it.section || "") && it.type !== "cover" && it.type !== "logo"));
  const outside = new Set(items.filter((it, i) => !inBlock[i]).map(itemKey).filter(Boolean));
  const want = songs.filter((s) => !outside.has(songKey(s)));
  const first = inBlock.indexOf(true);
  const block = items.filter((it, i) => inBlock[i]);
  const sec = (block.find((it) => !PLACEHOLDER(it) && it.section) || {}).section || "찬양";
  const used = new Set();
  const next = want.map((s) => {
    const k = songKey(s), j = block.findIndex((it, i) => !used.has(i) && itemKey(it) === k);
    if (j >= 0) { used.add(j); return block[j]; }
    return s.kind === "hymn" ? { section: sec, type: "hymn", no: +s.no } : { section: sec, type: "gospel", title: s.title };
  });
  // 곡이 아닌 순서(사람이 쓴 가사·영상·제목)는 남김. 콘티에서 뺀 곡·빈 견본 가사는 뺌
  block.forEach((it, i) => { if (!used.has(i) && !PLACEHOLDER(it) && (it.type !== "hymn" && it.type !== "gospel")) next.push(it); });
  const rest = items.filter((it, i) => !inBlock[i]);
  let at = first >= 0 ? items.slice(0, first).filter((it, i) => !inBlock[i]).length : (rest[0] && rest[0].type === "cover" ? 1 : 0);
  const out = [...rest.slice(0, at), ...next, ...rest.slice(at)];
  const changed = out.length !== items.length || out.some((it, i) => it !== items[i]);
  return { items: out, changed };
}
