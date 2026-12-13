// 구글 드라이브 다리 (Apps Script) 연결 · 파일 목록 읽기 · 그림으로 바꾸기
// 연결 정보(웹 앱 주소·비밀값)는 Realtime Database private/backend 에 저장 (관리자만 읽고 씀)
import { rtdb, ref, get, set } from "./firebase.js";

/** 저장소 파일의 '글자만 보이는' 진짜 주소 (폰에서도 눌러 열고 Ctrl+A → Ctrl+C 하기 쉬움).
 *  아이디.github.io/저장소이름/ 에서 열었을 때만 raw.githubusercontent.com 주소, 아니면 이 사이트의 파일 */
export function rawLink(path) {
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/i), repo = location.pathname.split("/").filter(Boolean)[0];
  return m && repo && !/\.html$/.test(repo) ? `https://raw.githubusercontent.com/${m[1]}/${repo}/main/${path}` : new URL(path, location.href).href;
}

let cfgCache = null;
export async function loadBackend() {
  if (cfgCache) return cfgCache;
  try { cfgCache = (await get(ref(rtdb, "private/backend"))).val() || {}; } catch (e) { cfgCache = {}; }
  return cfgCache;
}

const isGasUrl = (u) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u);

async function post(url, body) {
  let res;
  try {
    // text/plain으로 보내면 브라우저 사전 확인(CORS) 없이 Apps Script로 보낼 수 있음
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
  } catch (e) { throw new Error("드라이브 다리(Apps Script)에 연결하지 못했습니다. 주소와 인터넷을 확인해 주세요."); }
  if (!res.ok) throw new Error("Apps Script 응답 오류: HTTP " + res.status);
  let data;
  try { data = await res.json(); } catch (e) { throw new Error("Apps Script 응답을 읽지 못했습니다. 배포할 때 '액세스 권한: 모든 사용자'로 했는지 확인해 주세요."); }
  if (!data.ok) {
    // 옛 버전 Apps Script가 모르는 요청 → 새 버전 배포가 필요하다고 알려 줌
    if (/^알 수 없는 요청/.test(data.error || "")) throw new Error("드라이브 다리(Apps Script)가 옛 버전입니다. 🩺 설치 확인 → [Apps Script 복사] → Apps Script에 붙여 넣고 [배포] → [배포 관리] → ✏ → 버전: 새 버전 → [배포]를 해 주세요. ([새 배포]를 누르면 주소가 바뀌니 누르지 마세요)");
    throw new Error(data.error || "알 수 없는 오류");
  }
  return data;
}

/** 처음 연결: 비밀값을 새로 만들어 Apps Script에 맡기고, 연결 정보를 저장 */
export async function pairBackend(gasUrl) {
  gasUrl = String(gasUrl || "").trim();
  if (!isGasUrl(gasUrl)) throw new Error("주소가 맞지 않습니다. https://script.google.com/macros/s/…/exec 모양의 '웹 앱 URL'을 붙여 넣어 주세요.");
  const old = await loadBackend();
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const secret = old.gasUrl === gasUrl && old.secret ? old.secret : Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const health = await post(gasUrl, { action: "pair", secret });
  await set(ref(rtdb, "private/backend"), { gasUrl, secret });
  cfgCache = { gasUrl, secret };
  return health;
}

export async function callGas(action, payload = {}) {
  const cfg = await loadBackend();
  if (!cfg.gasUrl || !cfg.secret) throw new Error("아직 구글 드라이브가 연결되지 않았습니다. 홈 오른쪽 위 ⚙ 설정 → [드라이브 연결]을 먼저 해 주세요.");
  return post(cfg.gasUrl, { action, secret: cfg.secret, ...payload });
}

/* ---------- 파일 이름 읽기 (교회가 이름을 바꾸지 않아도 되게) ---------- */
// 하위 폴더 안 파일까지 다 찾습니다 (Apps Script가 dir = 하위 폴더 길을 함께 줌).
// 찬송가악보 / 찬송가PPT / 성시교독: 이름 속 숫자 = 장·번호
//   예) 001.jpg · 1.jpg · hymn_001.jpg · 교독문137.pptx · 찬송가 1장.jpg · 새찬송가 001장 만복의근원.pptx · 115.pdf
//   '장'·'번'이 붙은 숫자가 있으면 그것을, 없으면 이름의 첫 숫자를 씀 ("21세기 찬송가"의 21은 건너뜀)
//   여러 장이면 끝에 -1, -2 (또는 _1, _2, (1), (2)). 이름에 숫자가 없으면 하위 폴더 이름의 숫자 (예: 304장/1.jpg)
// 복음송가악보 / 복음송가PPT: 이름 = 곡 제목. 여러 장이면 끝에 _1, _2   예) 은혜.jpg, 주님의 마음을 가진 자_1.jpg
//   이름이 숫자뿐이면 하위 폴더 이름이 곡 제목 (예: 은혜/1.jpg, 은혜/2.jpg)
const EXT = /\.(pptx?|pdf|jpe?g|png|webp|gif)$/i;
const USABLE = /presentation|powerpoint|pdf|image\//;
const PAGE_END = /(?:[_\-\s]+|\s*\()(\d{1,2})\)?$/;            // 끝의 쪽 번호: _2 -2 " 2" (2)
const NUMS = /(?<!\d)0*(\d{1,3})(?!\d|\s*세기)/g;              // 1~3자리 숫자 (더 긴 숫자·'21세기'는 빼고)
const bare = (name) => String(name || "").replace(EXT, "").trim();
const nums = (s) => [...String(s).matchAll(NUMS)].map((m) => +m[1]).filter((n) => n > 0);
const lastDir = (dir) => String(dir || "").split("/").filter(Boolean).pop() || "";
export const titleKey = (s) => bare(s).replace(PAGE_END, "").replace(/[^가-힣a-zA-Z0-9]/g, "").toLowerCase();

/** 파일 이름(+하위 폴더) → 장·번호. 못 찾으면 0 */
export function numberOf(name, dir = "") {
  const b = bare(name);
  const unit = b.match(/(?<!\d)0*(\d{1,3})\s*(?:장|번)/);
  if (unit && +unit[1] > 0) return +unit[1];
  const n = nums(b);
  if (n.length) return n[0];
  const d = nums(lastDir(dir));
  return d.length === 1 ? d[0] : 0;
}
/** 여러 장일 때의 쪽 번호 (없으면 0). 숫자가 하나뿐이면 그것은 번호이지 쪽이 아님 (hymn_01.jpg) */
export function pageOf(name, numbered = true) {
  const b = bare(name), m = b.match(PAGE_END);
  if (!m) return 0;
  if (!numbered) return +m[1];
  return nums(b).length >= 2 ? +m[1] : 0;
}
const sorter = (numbered) => (a, b) => (a.dir || "").localeCompare(b.dir || "", "ko", { numeric: true })
  || pageOf(a.name, numbered) - pageOf(b.name, numbered) || a.name.localeCompare(b.name, "ko", { numeric: true });

function byNumber(files) {
  const out = {};
  for (const f of files || []) {
    if (!USABLE.test(f.mime)) continue;
    const n = numberOf(f.name, f.dir);
    if (!n) continue;
    (out[n] = out[n] || []).push(f);
  }
  Object.values(out).forEach((l) => l.sort(sorter(true)));
  return out;
}
function byTitle(files) {
  const map = new Map();
  for (const f of files || []) {
    if (!USABLE.test(f.mime)) continue;
    let title = bare(f.name).replace(PAGE_END, "").trim();
    if (!/[가-힣a-zA-Z]/.test(title) && lastDir(f.dir)) title = lastDir(f.dir);   // 은혜/1.jpg → 은혜
    const k = titleKey(title); if (!k) continue;
    if (!map.has(k)) map.set(k, { key: k, title, files: [] });
    map.get(k).files.push(f);
  }
  const list = [...map.values()];
  list.forEach((g) => { g.files.sort(sorter(false)); g.files = oneEdition(g.files); });
  return list.sort((a, b) => a.title.localeCompare(b.title, "ko"));
}

/* 같은 곡의 다른 판(예: '예수 우리 왕이여.jpg' 깔끔한 악보 + '예수우리왕이여.gif' 옛 손글씨 악보)이 한 이름으로 묶이면
   두 판이 이어서 나옴 → 한 판만 씀. 판 = 쪽 번호(_1, _2)를 뗀 같은 이름, 또는 이름이 숫자뿐인 같은 하위 폴더(은혜/1.jpg, 2.jpg).
   고르는 순서: 쪽이 나뉜 판(여러 장 한 벌) → PDF·PNG → JPG → 그 밖(GIF 같은 옛 그림) → PPT, 같으면 이름 순 */
const FORMAT_RANK = (f) => { const n = String(f.name || "").toLowerCase(), m = String(f.mime || "");
  return /\.pdf$/.test(n) || /pdf/.test(m) ? 0 : /\.png$/.test(n) ? 0 : /\.jpe?g$/.test(n) ? 1 : /presentation|powerpoint/.test(m) || /\.pptx?$/.test(n) ? 3 : 2; };
function oneEdition(files) {
  if (files.length < 2) return files;
  const eds = new Map();
  for (const f of files) {
    const b = bare(f.name), paged = pageOf(f.name, false) > 0 || !/[가-힣a-zA-Z]/.test(b);
    const id = (f.dir || "") + "|" + (paged ? (/[가-힣a-zA-Z]/.test(b) ? b.replace(PAGE_END, "").trim() : "") : f.name);
    if (!eds.has(id)) eds.set(id, []);
    eds.get(id).push(f);
  }
  if (eds.size < 2) return files;
  const best = [...eds.values()].sort((a, b) => (b.length > 1) - (a.length > 1) || FORMAT_RANK(a[0]) - FORMAT_RANK(b[0]))[0];
  return best;
}

let indexCache = null;
/** 드라이브 파일 목록 → { hymnScore, hymnPpt, responsive, gospel(악보), gospelPpt, gospelTitles } */
export async function loadDriveIndex(force = false) {
  if (indexCache && !force) return indexCache;
  const { files } = await callGas("list");
  indexCache = buildIndex(files);
  return indexCache;
}
export function buildIndex(files) {
  const gospel = byTitle(files["복음송가악보"]), gospelPpt = byTitle(files["복음송가PPT"]);
  const titles = new Map();
  [...gospelPpt, ...gospel].forEach((g) => { if (!titles.has(g.key)) titles.set(g.key, g.title); });
  return {
    hymnScore: byNumber(files["찬송가악보"]), hymnPpt: byNumber(files["찬송가PPT"]),
    responsive: byNumber(files["성시교독"]), gospel, gospelPpt,
    gospelTitles: [...titles.values()].sort((a, b) => a.localeCompare(b, "ko")),
    bible: files["성경"] || [],          // 교회 성경 본문 파일 (js/bible.js). 옛 드라이브 다리는 이 목록이 없음 → []
    sermons: files["설교원고"] || [],    // 설교 원고 (한글·워드)
    hasBibleList: "성경" in files,
  };
}

/** 제목의 뼈대: 앞 번호("023.", "1-"), 괄호 속(조성·부른 이·영어 제목), 끝의 조성 표시(" E", "-D키")를 뺌
   예) "원하고 바라고 기도합니다 (E)" · "023 원하고바라고기도합니다" · "[찬양] 원하고 바라고 기도합니다-E" → 같은 뼈대 */
export const titleCore = (s) => titleKey(bare(s).replace(PAGE_END, "")
  .replace(/[(（\[【{<「][^)）\]】}>」]*[)）\]】}>」]/g, " ")
  .replace(/^[\s\d.,_\-]+(?=[가-힣a-zA-Z])/, "")
  .replace(/[\s_\-]+[A-G](?:#|b|♭|♯)?m?(?:\s*(?:키|key))?\s*$/i, "")
  .replace(/\s*(?:ppt|pptx|악보|가사)\s*$/i, ""));
/** 한 곡의 여러 이름: 뼈대, 괄호 속 이름(예: "이세상을살아가는동안에(원하고바라고기도합니다)"의 후렴 제목), 통째 이름 */
const BR = /[(（\[【{<「]([^)）\]】}>」]*)[)）\]】}>」]/g;
function aliases(title) {
  const out = new Set([titleCore(title), titleKey(title)]);
  for (const m of String(title).matchAll(BR)) { const k = titleCore(m[1]); if (k.length >= 2) out.add(k); }
  out.delete(""); return [...out];
}
/** 곡 목록에서 제목이 가장 잘 맞는 곡. 단계: 0 완전 일치, 1 뼈대·괄호 속 이름 일치, 2 앞부분 일치, 3 한쪽이 다른 쪽을 품음 (짧은 쪽 4자 이상) */
function findTitle(list, title, upto = 3) {
  const k = titleKey(title); if (!k || !list) return null;
  const mine = aliases(title);
  const pair = (g, f) => (g._al || (g._al = aliases(g.title))).some((x) => mine.some((y) => f(x, y)));
  const tiers = [
    (g) => g.key === k,
    (g) => pair(g, (x, y) => x === y),
    (g) => pair(g, (x, y) => Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x))),
    (g) => pair(g, (x, y) => Math.min(x.length, y.length) >= 4 && (x.includes(y) || y.includes(x))),
  ];
  for (let t = 0; t <= upto; t++) {
    const hit = list.filter(tiers[t]);
    if (hit.length) return hit.sort((a, b) => Math.abs(a.key.length - k.length) - Math.abs(b.key.length - k.length))[0];
  }
  return null;
}
/** 복음송가 제목 → 곡. prefer "ppt"(예배 화면: PPT 먼저) | "score"(콘티: 악보 먼저)
   먼저 고르는 쪽에 비슷한 이름이라도 있으면 그것을 씀 (악보 이름과 PPT 이름이 조금 달라도 PPT가 잡히게) */
export function findGospel(index, title, prefer = "ppt") {
  const [a, b] = prefer === "score" ? [index.gospel, index.gospelPpt] : [index.gospelPpt, index.gospel];
  return findTitle(a, title) || findTitle(b, title);
}

/** 예배 화면용: 순서 항목 → 쓸 파일들 (찬송가·복음송가는 PPT가 있으면 PPT, 없으면 악보) */
export function filesForItem(index, it) {
  if (it.type === "hymn") return index.hymnPpt[+it.no] || index.hymnScore[+it.no] || [];
  if (it.type === "responsive") return index.responsive[+it.no] || [];
  if (it.type === "gospel") { const g = findGospel(index, it.title, "ppt"); return g ? g.files : []; }
  return [];
}

/* ---------- 파일 → 그림 ---------- */
let pdfjs = null;
export function loadPdfJs() {
  if (pdfjs) return pdfjs;
  pdfjs = new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/pdf.min.js", import.meta.url).href;
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.js", import.meta.url).href; ok(window.pdfjsLib); };
    s.onerror = () => bad(new Error("PDF 읽기 도구를 불러오지 못했습니다"));
    document.head.appendChild(s);
  });
  return pdfjs;
}
const b64bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function canvasToDataUrl(c, kind) {
  // 화면용은 webp(작음), 콘티 인쇄용은 jpeg(PDF에 바로 넣을 수 있음)
  const url = kind === "print" ? c.toDataURL("image/jpeg", 0.88) : c.toDataURL("image/webp", 0.82);
  return url.startsWith("data:image/webp") || kind === "print" ? url : c.toDataURL("image/jpeg", 0.85);
}
function drawScaled(src, w, h, maxW, kind) {
  const k = Math.min(1, maxW / w);
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext("2d"); g.fillStyle = kind === "print" ? "#fff" : "#000"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, 0, 0, c.width, c.height);
  return { url: canvasToDataUrl(c, kind), w: c.width, h: c.height };
}

/**
 * 드라이브 파일 하나 → 그림 목록 [{url, w, h}]
 * kind: "screen"(예배 화면, 가로 1600) | "print"(콘티, 가로 2000, 흰 바탕 JPEG)
 */
export async function fileToImages(fileId, kind = "screen") {
  const maxW = kind === "print" ? 2000 : 1600;
  const f = await callGas("file", { id: fileId });
  if (typeof f.base64 !== "string" || !f.base64) throw new Error("파일 내용을 받지 못했습니다. 화면을 새로 고친 뒤 다시 해 주세요.");
  if (/pdf/.test(f.mime)) return pdfToImages(b64bytes(f.base64), kind);
  return [await imageToSlide(`data:${f.mime};base64,${f.base64}`, f.name, kind)];
}

/** PDF 내용(바이트) → 쪽마다 그림 [{url, w, h}]. onPage(지금 쪽, 전체 쪽) */
export async function pdfToImages(bytes, kind = "screen", onPage) {
  const maxW = kind === "print" ? 2000 : 1600;
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({ data: bytes }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    if (onPage) onPage(p, doc.numPages);
    const page = await doc.getPage(p);
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: maxW / v1.width });
    const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    out.push({ url: canvasToDataUrl(c, kind), w: c.width, h: c.height });
  }
  return out;
}

/** 그림 주소(data: 또는 blob:) → 화면용 그림 하나 */
export async function imageToSlide(src, name = "", kind = "screen") {
  const maxW = kind === "print" ? 2000 : 1600;
  const im = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("그림을 읽지 못했습니다: " + name)); i.src = src; });
  return drawScaled(im, im.naturalWidth, im.naturalHeight, maxW, kind);
}

/** PC에서 고른 PPT·PDF·그림 파일 → 화면용 그림 목록. PPT는 드라이브 다리(Apps Script)가 PDF로 바꿔 줌
 *  onStep(글): 진행 상황 */
export async function localFileToImages(file, onStep = () => {}) {
  const name = file.name || "", low = name.toLowerCase();
  if (file.size > 25 * 1024 * 1024) throw new Error(`파일이 너무 큽니다 (${Math.round(file.size / 1048576)}MB). 25MB 아래로 줄여 주세요. PowerPoint에서 [파일 → 내보내기 → PDF]로 저장하면 작아집니다.`);
  if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|gif)$/.test(low)) {
    const url = URL.createObjectURL(file);
    try { return [await imageToSlide(url, name)]; } finally { URL.revokeObjectURL(url); }
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/pdf/.test(file.type) || low.endsWith(".pdf"))
    return pdfToImages(bytes, "screen", (p, n) => onStep(`화면으로 바꾸는 중 ${p}/${n}`));
  if (/\.(pptx?|odp)$/.test(low) || /presentation|powerpoint/.test(file.type)) {
    onStep("PPT를 구글 드라이브에서 화면으로 바꾸는 중… (장 수에 따라 10초~1분)");
    let b64 = ""; const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) b64 += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    const r = await callGas("convertPpt", { name, base64: btoa(b64) });
    if (typeof r.base64 !== "string" || !r.base64) throw new Error("PPT를 바꾸지 못했습니다. 다시 해 주세요.");
    return pdfToImages(b64bytes(r.base64), "screen", (p, n) => onStep(`화면으로 바꾸는 중 ${p}/${n}`));
  }
  throw new Error("PPT(.pptx), PDF, 그림(jpg·png) 파일만 넣을 수 있습니다. 한쇼·키노트 파일은 PDF로 저장해서 넣어 주세요.");
}
