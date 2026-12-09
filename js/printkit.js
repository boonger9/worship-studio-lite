// 인쇄 공통 도구: 드라이브 PDF 받기 → (고른 쪽만) 그림으로 그려 → 인쇄
// PC: 그림으로 그려 이 창에서 인쇄 (쪽 크기 그대로)
// 아이폰: 원본 크기 PDF를 새로 만들어 공유 → 프린트 (웹페이지 인쇄는 가운데로 작아지는 문제가 있어서)
// 안드로이드: PDF를 받아 열고 ⋮ → 인쇄
import { callGas } from "./drive.js";

/** 인쇄 원본 종류
 *  { kind: "bulletin", date } — 주보PDF/날짜 주보.pdf
 *  { kind: "conti", date }    — 콘티PDF/날짜 콘티.pdf */
export async function fetchPdf(source) {
  const r = await callGas("pdf", source);
  // 새 버전을 올린 직후 화면과 Apps Script 버전이 엇갈리면 응답 모양이 다를 수 있음
  if (typeof r.base64 !== "string" || !r.base64) throw new Error("PDF 내용을 받지 못했습니다. 화면을 새로 고친 뒤 다시 해 주세요.");
  const bin = atob(r.base64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, name: r.name || "", url: r.url || "" };
}

/** "전체" · "" → 모든 쪽, "1-3, 5" → [1,2,3,5] (없는 쪽은 뺌) */
export function parsePages(spec, total) {
  const s = String(spec || "").replace(/\s/g, "").replace(/[~–—]/g, "-");
  if (!s || /^(전체|all|모두)$/i.test(s)) return Array.from({ length: total }, (_, i) => i + 1);
  const out = [];
  for (const part of s.split(/[,，.]/)) {
    if (!part) continue;
    const m = part.match(/^(\d+)(?:-(\d*))?$/);
    if (!m) throw new Error(`쪽 번호를 알아보지 못했습니다: "${part}" (예: 전체, 3, 1-4, 2,5-6)`);
    const a = +m[1], b = m[2] === undefined ? a : m[2] === "" ? total : +m[2];
    for (let p = Math.min(a, b); p <= Math.max(a, b); p++) if (p >= 1 && p <= total && !out.includes(p)) out.push(p);
  }
  if (!out.length) throw new Error(`고른 쪽이 없습니다 (이 PDF는 ${total}쪽)`);
  return out;
}

let pdfjsP = null;
function loadPdfjs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!pdfjsP) pdfjsP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/pdf.min.js", import.meta.url).href;
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.js", import.meta.url).href; res(window.pdfjsLib); };
    s.onerror = () => { pdfjsP = null; rej(new Error("PDF 도구를 불러오지 못했습니다")); };
    document.head.appendChild(s);
  });
  return pdfjsP;
}

/** PDF 쪽 수 */
export async function pageCount(bytes) {
  const lib = await loadPdfjs();
  const pdf = await lib.getDocument({ data: bytes.slice() }).promise;
  const n = pdf.numPages; pdf.destroy(); return n;
}

/** PDF의 고른 쪽을 그림으로 → [{ url, wMm, hMm }] (약 170dpi) */
export async function renderPages(bytes, pagesSpec, onProgress = () => {}) {
  const lib = await loadPdfjs();
  const pdf = await lib.getDocument({ data: bytes.slice() }).promise;
  const pages = parsePages(pagesSpec, pdf.numPages);
  const out = [];
  for (const [k, p] of pages.entries()) {
    onProgress(k + 1, pages.length);
    const page = await pdf.getPage(p);
    const v1 = page.getViewport({ scale: 1 });
    const scale = 170 / 72;
    const vp = page.getViewport({ scale });
    const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.92));
    out.push({ url: URL.createObjectURL(blob), wMm: v1.width / 72 * 25.4, hMm: v1.height / 72 * 25.4 });
    page.cleanup();
  }
  pdf.destroy();
  return { images: out, total: pages.length };
}

/** 그린 쪽들을 이 문서에서 인쇄 (copies부: 한 부씩 따로 인쇄 창/자동 인쇄) */
export async function printImages(images, { copies = 1, oneJob = false } = {}) {
  if (!images.length) throw new Error("인쇄할 쪽이 없습니다");
  const first = images[0];
  const land = first.wMm > first.hMm;
  document.querySelectorAll("#pk-print-area, #pk-print-style").forEach((el) => el.remove());   // 앞 인쇄가 남아 섞이지 않게
  const area = document.createElement("div");
  area.id = "pk-print-area";
  const style = document.createElement("style");
  style.id = "pk-print-style";
  style.textContent = `@media screen { #pk-print-area { position: fixed; left: -99999px; top: 0; } }
@media print { @page { size: ${first.wMm.toFixed(1)}mm ${first.hMm.toFixed(1)}mm; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  body > *:not(#pk-print-area) { display: none !important; }
  #pk-print-area { display: block !important; }
  #pk-print-area .pk { width: ${first.wMm.toFixed(1)}mm; height: ${first.hMm.toFixed(1)}mm; page-break-after: always; break-after: page; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  #pk-print-area .pk:last-child { page-break-after: auto; break-after: auto; }
  #pk-print-area img { width: 100%; height: 100%; object-fit: contain; } }`;
  // 한 번에 여러 부(이 기기 인쇄): 쪽을 부수만큼 반복. 홀수 쪽이면 양면 인쇄가 어긋나지 않게 빈 쪽을 끼움
  const seq = [];
  const n = oneJob ? copies : 1;
  for (let c = 0; c < n; c++) {
    images.forEach((im) => seq.push(im.url));
    if (oneJob && n > 1 && images.length % 2 === 1 && c < n - 1) seq.push("");
  }
  area.innerHTML = seq.map((u) => `<div class="pk">${u ? `<img src="${u}" alt="">` : ""}</div>`).join("");
  document.head.appendChild(style); document.body.appendChild(area);
  await Promise.all([...area.querySelectorAll("img")].map((im) => im.decode ? im.decode().catch(() => {}) : null));
  try {
    const times = oneJob ? 1 : copies;
    for (let i = 0; i < times; i++) { window.focus(); window.print(); await new Promise((r) => setTimeout(r, 1200)); }
  } finally {
    await new Promise((r) => setTimeout(r, 800));
    area.remove(); style.remove();
  }
  return { land };
}

/** 원본 → 받아서 → 고른 쪽 → 인쇄 (한 번에) */
export async function printSource(source, { pages = "", copies = 1, oneJob = false, onStep = () => {} } = {}) {
  onStep("PDF 받는 중…");
  const { bytes, name } = await fetchPdf(source);
  onStep("쪽을 그리는 중…");
  const { images } = await renderPages(bytes, pages, (k, n) => onStep(`쪽을 그리는 중… ${k}/${n}`));
  onStep("인쇄 창을 여는 중…");
  await printImages(images, { copies, oneJob });
  setTimeout(() => images.forEach((im) => URL.revokeObjectURL(im.url)), 60e3);
  return { name, pages: images.length };
}

/** 원본 PDF 보기. PC는 새 탭, 폰은 지금 화면 위에 쪽 그림으로 (아이폰은 새 탭에 blob 주소를 넘기면 빈 화면이 되는 일이 있음) */
export async function openSource(source, { onStep = () => {} } = {}) {
  if (IS_PHONE) {
    onStep("PDF 받는 중…");
    const { bytes, name } = await fetchPdf(source);
    await showViewer(bytes, { title: name, onStep });
    return name;
  }
  const win = window.open("", "_blank");
  try {
    const { bytes, name } = await fetchPdf(source);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    if (win) win.location.href = url; else window.open(url, "_blank");
    return name;
  } catch (e) { if (win) win.close(); throw e; }
}

/** PDF를 지금 화면 위에 쪽 그림으로 겹쳐 보여 줌 + [✕ 닫기] */
export async function showViewer(bytes, { title = "", onStep = () => {} } = {}) {
  const { images } = await renderPages(bytes, "", (k, n) => onStep(`쪽을 그리는 중… ${k}/${n}`));
  onStep("");
  document.getElementById("pk-viewer")?.remove();
  const box = document.createElement("div");
  box.id = "pk-viewer";
  box.setAttribute("role", "dialog");
  box.style.cssText = "position:fixed;inset:0;z-index:200;background:rgba(20,24,33,.96);overflow:auto;-webkit-overflow-scrolling:touch;padding:0 10px 30px";
  box.innerHTML = `<div style="position:sticky;top:0;display:flex;gap:8px;align-items:center;padding:10px 0;background:rgba(20,24,33,.96);color:#fff">
      <b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${String(title).replace(/[<>&"]/g, "")} · ${images.length}쪽</b>
      <button type="button" class="btn" data-close>✕ 닫기</button></div>
    ${images.map((im, i) => `<img src="${im.url}" alt="${i + 1}쪽" style="display:block;width:100%;max-width:900px;margin:0 auto 12px;background:#fff;border-radius:4px">`).join("")}`;
  const close = () => { box.remove(); images.forEach((im) => URL.revokeObjectURL(im.url)); document.removeEventListener("keydown", esc); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  box.querySelector("[data-close]").onclick = close;
  document.addEventListener("keydown", esc);
  document.body.appendChild(box);
  return close;
}

/* ---------- 폰(특히 아이폰)용: 진짜 PDF 파일을 만들어 휴대폰의 '프린트'로 ----------
 * 아이폰 사파리는 웹페이지를 인쇄하면 여백·머리글이 붙어 작아지거나 밀림 → PDF 파일 그대로 공유 → 프린트하면 원본 크기 그대로 나옴 */
export const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const IS_ANDROID = /Android/i.test(navigator.userAgent);
export const IS_PHONE = IS_IOS || IS_ANDROID;

let pdfLibP = null;
function loadPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (!pdfLibP) pdfLibP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/pdf-lib.min.js", import.meta.url).href;
    s.onload = () => res(window.PDFLib);
    s.onerror = () => { pdfLibP = null; rej(new Error("PDF 도구를 불러오지 못했습니다")); };
    document.head.appendChild(s);
  });
  return pdfLibP;
}
/** 원본 PDF에서 고른 쪽만, 부수만큼 이어 붙인 새 PDF (글자·그림은 원본 그대로, 홀수 쪽이면 양면 인쇄용 빈 쪽) */
export async function buildPrintPdf(bytes, pagesSpec, copies = 1) {
  const PDFLib = await loadPdfLib(), { PDFDocument } = PDFLib;
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = parsePages(pagesSpec, src.getPageCount()).map((p) => p - 1);
  const out = await PDFDocument.create();
  const n = Math.max(1, Math.min(300, copies | 0 || 1));
  for (let c = 0; c < n; c++) {
    const copied = await out.copyPages(src, pages);
    copied.forEach((pg) => out.addPage(pg));
    if (n > 1 && pages.length % 2 === 1 && c < n - 1) {
      const { width, height } = copied[copied.length - 1].getSize();
      out.addPage([width, height]);
    }
  }
  // 양면 기본 표시: 이 PDF를 읽는 프린트 화면에서 양면(긴 쪽 넘김)이 미리 켜짐 (프린터가 양면을 지원할 때)
  if (out.getPageCount() > 1) { try { out.catalog.getOrCreateViewerPreferences().setDuplex(PDFLib.Duplex.DuplexFlipLongEdge); } catch (e) {} }
  return { bytes: await out.save(), pages: pages.length, total: out.getPageCount() };
}
/** 원본 → 인쇄용 PDF 파일 (File) */
export async function makePrintFile(source, { pages = "", copies = 1, fileName = "인쇄", onStep = () => {} } = {}) {
  onStep("PDF 받는 중…");
  const { bytes, name } = await fetchPdf(source);
  onStep("쪽 고르는 중…");
  const r = await buildPrintPdf(bytes, pages, copies);
  const safe = String(fileName || name || "인쇄").replace(/[\\/:*?"<>|]/g, "_");
  return { file: new File([r.bytes], safe.endsWith(".pdf") ? safe : safe + ".pdf", { type: "application/pdf" }), pages: r.pages, total: r.total };
}
/** 받을 파일 이름: 안드로이드는 영어로 (한글 이름이 'download'로 바뀌어 PDF로 안 열리는 일이 있음) */
export function downloadName(name) {
  return IS_ANDROID ? String(name).replace(/주보/g, "bulletin").replace(/콘티/g, "conti").replace(/[^\x21-\x7e]+/g, "-").replace(/-+/g, "-").replace(/-\./, ".") : name;
}
/** (사용자가 누른 순간에 불러야 함) 휴대폰의 공유 → 프린트, 안 되면 PDF를 새 탭으로 */
export async function sharePrintFile(file) {
  if (IS_IOS && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; }
    catch (e) { if (e && e.name === "AbortError") return "cancel"; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a"); a.href = url;
  // 안드로이드: 받은 PDF를 열어 ⋮ → 인쇄. (새 탭으로 열면 파일 이름이 'download'가 되어 PDF로 안 열리는 일이 있어 새 탭 없이 받기)
  // 한글 파일 이름은 일부 크롬에서 'download'로 바뀌어 PDF로 안 열리는 일이 있어 영어 이름으로 받음 (예: 2026-12-13-bulletin.pdf)
  if (IS_ANDROID) a.download = downloadName(file.name);
  else { a.target = "_blank"; a.rel = "noopener"; }
  document.body.appendChild(a); a.click(); a.remove();
  return "opened";
}

