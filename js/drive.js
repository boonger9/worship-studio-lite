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
  if (!cfg.gasUrl || !cfg.secret) throw new Error("아직 구글 드라이브가 연결되지 않았습니다. 홈 → [드라이브 연결]을 먼저 해 주세요.");
  return post(cfg.gasUrl, { action, secret: cfg.secret, ...payload });
}

/* ---------- 파일 이름 규칙 읽기 ---------- */
// 찬송가악보 / 찬송가PPT / 성시교독: 이름 앞 숫자 = 번호. 여러 장이면 끝에 -1, -2 (또는 _1, _2)
//   예) 001.jpg, 1.jpg, 001-1.jpg, 001_2.png, 001 만복의근원.pptx, 115.pdf
// 복음송가악보: 이름 = 곡 제목. 여러 장이면 끝에 _1, _2   예) 은혜.jpg, 주님의 마음을 가진 자_1.jpg
const EXT = /\.(pptx?|pdf|jpe?g|png|webp|gif)$/i;
const USABLE = /presentation|powerpoint|pdf|image\//;
export const titleKey = (s) => String(s || "").replace(EXT, "").replace(/[_\-\s]+\d{1,2}$/, "").replace(/[^가-힣a-zA-Z0-9]/g, "").toLowerCase();
const pageOf = (name) => { const m = String(name).replace(EXT, "").match(/[_\-\s](\d{1,2})$/); return m ? +m[1] : 0; };
const byPage = (a, b) => pageOf(a.name) - pageOf(b.name) || a.name.localeCompare(b.name, "ko", { numeric: true });

function byNumber(files) {
  const out = {};
  for (const f of files || []) {
    if (!USABLE.test(f.mime)) continue;
    const m = String(f.name).match(/^0*(\d{1,3})(?!\d)/);
    if (!m) continue;
    (out[+m[1]] = out[+m[1]] || []).push(f);
  }
  Object.values(out).forEach((l) => l.sort(byPage));
  return out;
}
function byTitle(files) {
  const map = new Map();
  for (const f of files || []) {
    if (!USABLE.test(f.mime)) continue;
    const k = titleKey(f.name); if (!k) continue;
    const title = String(f.name).replace(EXT, "").replace(/[_\-\s]+\d{1,2}$/, "").trim();
    if (!map.has(k)) map.set(k, { key: k, title, files: [] });
    map.get(k).files.push(f);
  }
  const list = [...map.values()];
  list.forEach((g) => g.files.sort(byPage));
  return list.sort((a, b) => a.title.localeCompare(b.title, "ko"));
}

let indexCache = null;
/** 드라이브 파일 목록 → { hymnScore, hymnPpt, responsive, gospel } */
export async function loadDriveIndex(force = false) {
  if (indexCache && !force) return indexCache;
  const { files } = await callGas("list");
  indexCache = {
    hymnScore: byNumber(files["찬송가악보"]), hymnPpt: byNumber(files["찬송가PPT"]),
    responsive: byNumber(files["성시교독"]), gospel: byTitle(files["복음송가악보"]),
  };
  return indexCache;
}

/** 복음송가 제목 → 가장 잘 맞는 곡 (완전 일치 > 앞부분 일치) */
export function findGospel(index, title) {
  const k = titleKey(title); if (!k) return null;
  return index.gospel.find((g) => g.key === k)
    || index.gospel.find((g) => g.key.length >= 3 && (g.key.startsWith(k) || k.startsWith(g.key))) || null;
}

/** 예배 화면용: 순서 항목 → 쓸 파일들 (찬송은 PPT가 있으면 PPT, 없으면 악보) */
export function filesForItem(index, it) {
  if (it.type === "hymn") return index.hymnPpt[+it.no] || index.hymnScore[+it.no] || [];
  if (it.type === "responsive") return index.responsive[+it.no] || [];
  if (it.type === "gospel") { const g = findGospel(index, it.title); return g ? g.files : []; }
  return [];
}

/* ---------- 파일 → 그림 ---------- */
let pdfjs = null;
function loadPdfJs() {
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
  if (/pdf/.test(f.mime)) {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: b64bytes(f.base64) }).promise;
    const out = [];
    for (let p = 1; p <= doc.numPages; p++) {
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
  const im = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("그림을 읽지 못했습니다: " + f.name)); i.src = `data:${f.mime};base64,${f.base64}`; });
  return [drawScaled(im, im.naturalWidth, im.naturalHeight, maxW, kind)];
}
