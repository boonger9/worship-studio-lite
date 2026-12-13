// 구글로 바꿔 그리는 주보 (파워포인트 → 구글 슬라이드, 워드 → 구글 문서)
// - 교회 드라이브 다리(Apps Script)가 원래 파일을 구글 형식 사본으로 바꿔 두고(주보틀/구글변환), 고친 글을 넣어 PDF로 내보냄
// - 이 화면은 그 PDF를 그림으로 보여 주고, 누른 자리의 글 줄을 찾아 고치게 함 (한글·파워포인트 '눌러 고치기'와 같은 화면)
// - 구글 사본은 구글 슬라이드·문서 앱에서도 직접 고칠 수 있음 (핸드폰 앱 포함). 고친 것은 다음 PDF에 그대로 나옴
import { callGas, loadPdfJs } from "./drive.js";

const b64bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export const fromB64 = b64bytes;

/** 원래 파일 → 구글 사본 (이미 있으면 그것). → { gid, url, kind, fonts: [[원래, 바꾼 글꼴]], pdf: bytes } */
export async function convert(id, fresh) {
  const r = await callGas("gConvert", { id, fresh: !!fresh });
  return { ...r, pdf: r.pdf ? b64bytes(r.pdf) : null };
}
/** 구글 사본에 고친 글들을 넣은 PDF (사본은 그대로 둠). edits: [{ t, v, n }] → { pdf, missed } */
export async function render(gid, edits) {
  const r = await callGas("gEdit", { gid, edits: (edits || []).filter((e) => e.t && e.t !== e.v).map(pack) });
  return { pdf: b64bytes(r.pdf), missed: r.missed || [] };
}
/** 주보 만들기: PDF·고친 구글 사본 저장 → { url, name, base64, gid, gUrl, missed } */
export async function make(gid, date, edits) {
  return callGas("gMake", { gid, date, edits: (edits || []).filter((e) => e.t && e.t !== e.v).map(pack) });
}
const pack = (e) => ({ t: String(e.t || "").slice(0, 2000), v: String(e.v ?? "").slice(0, 2000), n: e.n | 0 });

/* ---------- PDF → 쪽 그림 + 글 줄 ---------- */
/**
 * PDF 바이트 → { pages: [{ w, h, blob(쪽 그림), canvas, units }] }
 * units: 한 줄에서 붙어 있는 글 덩어리 [{ text, rect:{x,y,w,h}, n(같은 글이 앞에 몇 번), style:{fs,fam,bold} }]
 * 좌표는 쪽 그림(px, 96dpi) 기준
 */
export async function openPdf(bytes, scale = 2) {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: bytes.slice() }).promise;
  const pages = [], seen = new Map();
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 96 / 72 });
    const c = document.createElement("canvas"), big = page.getViewport({ scale: (96 / 72) * scale });
    c.width = Math.round(big.width); c.height = Math.round(big.height);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: big }).promise;
    const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
    const tc = await page.getTextContent();
    const units = unitsOf(tc.items, vp, tc.styles);
    for (const u of units) { const k = norm(u.text); u.n = seen.get(k) || 0; seen.set(k, u.n + 1); u.page = p - 1; }
    pages.push({ w: vp.width, h: vp.height, blob, units, canvas: c });
  }
  return { pages };
}
export const norm = (t) => String(t || "").replace(/\s+/g, "");

function unitsOf(items, vp, styles) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const [a, b, , d, e, f] = it.transform, fs = Math.hypot(c0(a), c0(b)) || Math.abs(d) || 10;
    const k = vp.scale, x = e * k, w = (it.width || fs * it.str.length * 0.6) * k, h = fs * k;
    const y = (vp.viewBox[3] - f) * k - h * 0.85;   // PDF는 아래에서 위로 → 쪽 그림 위에서 아래로
    const st = styles && styles[it.fontName] || {};
    const cell = { str: it.str, x, y, w, h, fs: fs * k, fam: st.fontFamily || "", bold: /bold|black|heavy/i.test(it.fontName + " " + (st.fontFamily || "")) };
    const row = rows.find((r) => Math.abs(r.y + r.h / 2 - (y + h / 2)) < Math.min(r.h, h) * 0.45);
    if (row) { row.cells.push(cell); row.y = Math.min(row.y, y); row.h = Math.max(row.h, h); } else rows.push({ y, h, cells: [cell] });
  }
  const out = [];
  for (const r of rows) {
    const cs = r.cells.sort((p, q) => p.x - q.x);
    let cur = null;
    for (const c of cs) {
      const gap = cur ? c.x - (cur.x + cur.w) : 0;
      if (!cur || gap > Math.max(c.fs, cur.fs) * 2.2) { cur = { text: c.str, x: c.x, y: r.y, w: c.w, h: r.h, fs: c.fs, fam: c.fam, bold: c.bold }; out.push(cur); continue; }
      cur.text += (gap > c.fs * 0.2 && !/\s$/.test(cur.text) && !/^\s/.test(c.str) ? " " : "") + c.str;
      cur.w = c.x + c.w - cur.x;
    }
  }
  return out.map((u) => ({ text: u.text.replace(/\s+/g, " ").trim(), rect: { x: u.x, y: u.y, w: u.w, h: u.h }, style: { fs: u.fs, fam: u.fam, bold: u.bold } }))
    .filter((u) => u.text).sort((p, q) => p.rect.y - q.rect.y || p.rect.x - q.rect.x);
}
const c0 = (v) => v || 0;

/** 누른 자리의 글 덩어리 (조금 비켜 눌러도) */
export function unitAt(page, x, y) {
  let best = null, bd = 1e9;
  for (const u of page.units) {
    const r = u.rect, dx = x < r.x ? r.x - x : x > r.x + r.w ? x - r.x - r.w : 0, dy = y < r.y ? r.y - y : y > r.y + r.h ? y - r.y - r.h : 0;
    const d = dx + dy * 1.5;
    if (d < bd) { bd = d; best = u; }
  }
  return best && bd < 24 ? best : null;
}
/** 고친 기록의 지금 자리 (기록한 자리에서 가장 가까운, 같은 글이면 더 좋음) */
export function unitNear(page, e) {
  if (!page) return null;
  let best = null, bd = 1e9;
  for (const u of page.units) {
    const d = Math.hypot(u.rect.x - e.x, u.rect.y - e.y) - (norm(u.text) === norm(e.v) ? 30 : 0);
    if (d < bd) { bd = d; best = u; }
  }
  return best && bd < 60 ? best : null;
}

/* ---------- 날짜·호수 저절로 (파워포인트 경로와 같은 규칙) ---------- */
const DATE_RE = /(20\d{2})(\s*[.\-/년]\s*)(\d{1,2})(\s*[.\-/월]\s*)(\d{1,2})(\s*일?)/g;
export function autoEdits(pages, date) {
  const units = pages.flatMap((p) => p.units);
  const [Y, M, D] = date.split("-").map(Number), want = Date.UTC(Y, M - 1, D), seen = new Map();
  for (const u of units) for (const m of u.text.matchAll(DATE_RE)) { const t = Date.UTC(+m[1], +m[3] - 1, +m[5]); if (!isNaN(t)) seen.set(t, (seen.get(t) || 0) + 1); }
  if (!seen.size) return [];
  const cand = [...seen.entries()].sort((a, b) => (new Date(b[0]).getUTCDay() === 0) - (new Date(a[0]).getUTCDay() === 0) || b[1] - a[1]);
  const docT = cand[0][0], weeks = Math.round((want - docT) / (7 * 864e5));
  if (want === docT) return [];
  const nd = new Date(want), pad = (v, like) => (like.length === 2 && v < 10 ? "0" + v : String(v)), out = [];
  for (const u of units) {
    let v = u.text.replace(DATE_RE, (all, y, s1, m, s2, d, s3) => (Date.UTC(+y, +m - 1, +d) === docT ? `${nd.getUTCFullYear()}${s1}${pad(nd.getUTCMonth() + 1, m)}${s2}${pad(nd.getUTCDate(), d)}${s3}` : all));
    if (weeks > 0) v = v.replace(/(제\s*)(\d{2,5})(\s*호)/g, (all, a, n, b) => a + (+n + weeks) + b);
    if (v !== u.text) out.push({ g: 1, page: u.page, x: u.rect.x, y: u.rect.y, t: u.text, n: u.n, v, what: /제\s*\d+\s*호/.test(u.text) && v.replace(/제\s*\d+\s*호/, "") === u.text.replace(/제\s*\d+\s*호/, "") ? "호수" : "날짜", from: u.text, to: v, auto: true });
  }
  return out;
}
