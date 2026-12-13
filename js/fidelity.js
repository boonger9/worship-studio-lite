// 주보 '원본과 똑같은가' 자동 점검
// - 원본 그림: 한글·파워포인트·워드가 파일을 저장할 때 함께 넣어 두는 첫 쪽 미리보기 그림을 꺼냄
//   (한글 .hwp: PrvImage, .hwpx: Preview/PrvImage.png, .pptx/.docx: docProps/thumbnail.jpeg)
//   = 교회 컴퓨터의 원래 프로그램이 원래 글꼴로 그린 모양. 교회가 따로 올릴 것이 없음
// - 여러 방법(앱 안에서 그리기, 구글로 바꿔 그리기)으로 그린 첫 쪽을 원본 그림과 겹쳐 비교 → 점수(0~100)와 다른 곳(빨간 네모)
// - 주보에 쓰인 글꼴 목록 (파일 안의 글꼴 표에서 읽음)

/* ---------- zip (pptx·docx·hwpx) ---------- */
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const isZip = (b) => b && b[0] === 0x50 && b[1] === 0x4b;
const isCfb = (b) => b && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

async function inflateRaw(u) {
  const s = new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/** zip 안의 파일 이름들 → { name: { off, csize, method } } */
function zipDir(b) {
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
  if (e < 0) return {};
  const n = u16(b, e + 10), out = {};
  let p = u32(b, e + 16);
  const dec = new TextDecoder();
  for (let k = 0; k < n && p + 46 <= b.length; k++) {
    if (u32(b, p) !== 0x02014b50) break;
    const method = u16(b, p + 10), csize = u32(b, p + 20), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), off = u32(b, p + 42);
    out[dec.decode(b.subarray(p + 46, p + 46 + nl))] = { off, csize, method };
    p += 46 + nl + xl + cl;
  }
  return out;
}
export async function zipEntry(b, name) {
  const d = zipDir(b), key = Object.keys(d).find((k) => k.toLowerCase() === name.toLowerCase());
  if (!key) return null;
  const { off, csize, method } = d[key];
  const start = off + 30 + u16(b, off + 26) + u16(b, off + 28), raw = b.subarray(start, start + csize);
  return method === 0 ? raw.slice() : method === 8 ? inflateRaw(raw) : null;
}

/* ---------- 한글 .hwp (복합 문서 CFB) 안의 스트림 하나 ---------- */
export function cfbStream(b, want) {
  if (!isCfb(b)) return null;
  const ss = 1 << u16(b, 30), mss = 1 << u16(b, 32), dirStart = u32(b, 48), miniCut = u32(b, 56);
  const sec = (i) => 512 + i * ss;
  // FAT: 머리의 DIFAT 109개 + 이어지는 DIFAT 섹터
  const difat = [];
  for (let i = 0; i < 109; i++) { const v = u32(b, 76 + i * 4); if (v < 0xfffffffa) difat.push(v); }
  let dn = u32(b, 68), dc = u32(b, 72);
  while (dc-- > 0 && dn < 0xfffffffa) { for (let i = 0; i < ss / 4 - 1; i++) { const v = u32(b, sec(dn) + i * 4); if (v < 0xfffffffa) difat.push(v); } dn = u32(b, sec(dn) + ss - 4); }
  const fat = [];
  for (const s of difat) for (let i = 0; i < ss / 4; i++) fat.push(u32(b, sec(s) + i * 4));
  const chain = (s, tbl) => { const out = []; let g = 0; while (s < 0xfffffffa && g++ < 1e6) { out.push(s); s = tbl[s]; } return out; };
  const read = (s, size) => { const out = new Uint8Array(size); let o = 0; for (const c of chain(s, fat)) { const n = Math.min(ss, size - o); if (n <= 0) break; out.set(b.subarray(sec(c), sec(c) + n), o); o += n; } return out; };
  const dirSecs = chain(dirStart, fat), ents = [];
  for (const d of dirSecs) for (let i = 0; i < ss / 128; i++) {
    const p = sec(d) + i * 128, nl = u16(b, p + 64);
    let name = ""; for (let k = 0; k < nl - 2 && k < 62; k += 2) { const c = u16(b, p + k); if (!c) break; name += String.fromCharCode(c); }
    ents.push({ name, type: b[p + 66], start: u32(b, p + 116), size: u32(b, p + 120) });
  }
  const e = ents.find((x) => x.name === want && x.type === 2);
  if (!e) return null;
  if (e.size >= miniCut) return read(e.start, e.size);
  // 작은 스트림: 루트의 미니 스트림에서
  const root = ents[0], mini = read(root.start, root.size), mfat = [];
  for (const c of chain(u32(b, 60), fat)) for (let i = 0; i < ss / 4; i++) mfat.push(u32(b, sec(c) + i * 4));
  const out = new Uint8Array(e.size); let o = 0;
  for (const c of chain(e.start, mfat)) { const n = Math.min(mss, e.size - o); if (n <= 0) break; out.set(mini.subarray(c * mss, c * mss + n), o); o += n; }
  return out;
}

/**
 * 원래 프로그램이 파일에 넣어 둔 첫 쪽 그림 → { url, from } (없으면 null)
 * 파일 저장 때 '미리 보기 그림 저장'을 끈 파일은 없음
 */
export async function originalPreview(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let data = null, from = "";
  try {
    if (isCfb(b)) { data = cfbStream(b, "PrvImage"); from = "한글"; }
    else if (isZip(b)) {
      data = await zipEntry(b, "Preview/PrvImage.png"); from = "한글";
      if (!data) { data = await zipEntry(b, "docProps/thumbnail.jpeg"); from = (await zipEntry(b, "ppt/presentation.xml")) ? "파워포인트" : "워드"; }
    }
  } catch (e) { data = null; }
  if (!data || data.length < 100) return null;
  const type = data[0] === 0x89 ? "image/png" : data[0] === 0xff ? "image/jpeg" : data[0] === 0x42 ? "image/bmp" : data[0] === 0x47 ? "image/gif" : "";
  if (!type) return null;   // 옛 한글의 WMF 미리보기 등은 못 씀
  const url = URL.createObjectURL(new Blob([data], { type }));
  // 프로그램이 만든 파일 중엔 미리보기가 빈 흰 그림인 것도 있음 → 없는 것으로
  try { const im = await loadImg(url), L = inkOf(im, 120, Math.max(8, Math.round(120 * im.naturalHeight / im.naturalWidth))); let ink = 0; for (const v of L) if (v > 0.25) ink++; if (ink / L.length < 0.004) { URL.revokeObjectURL(url); return null; } } catch (e) { return null; }
  return { url, from, type };
}

/**
 * 주보에 쓰인 글꼴 이름들 (파일 안의 글꼴 표). 한글(.hwp/.hwpx)은 rhwp의 docFonts를 씀
 * → [이름, ...]
 */
export async function fileFonts(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isZip(b)) return [];
  const dec = new TextDecoder(), out = new Set();
  const app = await zipEntry(b, "docProps/app.xml");
  if (await zipEntry(b, "ppt/presentation.xml")) {
    // 파워포인트가 적어 둔 '사용한 글꼴' 목록 (HeadingPairs 의 첫 묶음)
    const x = app ? dec.decode(app) : "";
    const pairs = [...x.matchAll(/<vt:lpstr>([^<]*)<\/vt:lpstr>\s*<\/vt:variant>\s*<vt:variant>\s*<vt:i4>(\d+)/g)].map((m) => [m[1], +m[2]]);
    const titles = [...(x.match(/<TitlesOfParts>[\s\S]*?<\/TitlesOfParts>/) || [""])[0].matchAll(/<vt:lpstr>([^<]*)<\/vt:lpstr>/g)].map((m) => m[1]);
    if (pairs.length && /글꼴|font/i.test(pairs[0][0])) titles.slice(0, pairs[0][1]).forEach((f) => out.add(f));
  } else {
    const doc = await zipEntry(b, "word/document.xml");
    if (doc) for (const m of dec.decode(doc).matchAll(/w:(?:eastAsia|ascii|hAnsi)="([^"]+)"/g)) out.add(m[1]);
    const st = await zipEntry(b, "word/styles.xml");
    if (st) for (const m of dec.decode(st).matchAll(/w:(?:eastAsia|ascii)="([^"]+)"/g)) out.add(m[1]);
  }
  return [...out].filter((f) => f && !/^\+/.test(f));
}

/** 워드가 적어 둔 쪽 수 (docProps/app.xml <Pages>) */
export async function savedPages(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!isZip(b)) return 0;
  const app = await zipEntry(b, "docProps/app.xml");
  const m = app && new TextDecoder().decode(app).match(/<(?:Pages|Slides)>(\d+)</);
  return m ? +m[1] : 0;
}

/* ---------- 그림 비교 ---------- */
const loadImg = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("그림을 읽지 못했습니다")); i.src = src; });
/** 그림을 W×H 회색 '잉크' 값(0 흰 ~ 1 검정)으로. 바탕색은 가장 흔한 밝기를 흰색으로 봄 */
function inkOf(img, W, H) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H), hist = new Uint32Array(64);
  for (let i = 0, p = 0; i < L.length; i++, p += 4) { const v = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255; L[i] = v; hist[Math.min(63, v * 64 | 0)]++; }
  let bg = 0; for (let k = 1; k < 64; k++) if (hist[k] > hist[bg]) bg = k;
  const bgv = (bg + 0.5) / 64;
  for (let i = 0; i < L.length; i++) L[i] = Math.max(0, Math.min(1, Math.abs(bgv - L[i]) / Math.max(0.25, bgv)));
  return L;
}
function blur(a, W, H, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x < W + r; x++) { if (x + r < W && x + r >= 0) s += a[y * W + x + r]; if (x - r - 1 >= 0 && x - r - 1 < W) s -= a[y * W + x - r - 1]; if (x >= 0 && x < W) t[y * W + x] = s / (2 * r + 1); } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y < H + r; y++) { if (y + r < H && y + r >= 0) s += t[(y + r) * W + x]; if (y - r - 1 >= 0 && y - r - 1 < H) s -= t[(y - r - 1) * W + x]; if (y >= 0 && y < H) o[y * W + x] = s / (2 * r + 1); } }
  return o;
}
/**
 * 원본 그림(ref) ↔ 그린 그림(cand) 겹쳐 보기
 * → { score: 0~100 (100 = 같음), spots: [{ x, y, w, h } 0~1 비율], diff: 다른 곳을 칠한 그림 url, aspect: 가로세로 비율 차이(%) }
 * 원본 미리보기 그림은 작아서(256~1447px) 글자 하나하나보다 '줄·칸·그림 자리'가 맞는지를 봄
 */
export async function compareImages(refSrc, candSrc) {
  const [A, B] = await Promise.all([refSrc instanceof HTMLElement ? refSrc : loadImg(refSrc), candSrc instanceof HTMLElement ? candSrc : loadImg(candSrc)]);
  const aw = A.naturalWidth || A.width, ah = A.naturalHeight || A.height, bw = B.naturalWidth || B.width, bh = B.naturalHeight || B.height;
  const W = 240, H = Math.max(8, Math.round(W * ah / aw));
  const a = blur(inkOf(A, W, H), W, H, 2), b = blur(inkOf(B, W, H), W, H, 2);
  let num = 0, den = 0;
  for (let i = 0; i < a.length; i++) { num += Math.abs(a[i] - b[i]); den += Math.max(a[i], b[i]); }
  const score = den ? Math.max(0, Math.round(1000 * (1 - num / den)) / 10) : 100;
  // 다른 곳: 12×12칸마다 차이가 크면 표시
  const C = 12, spots = [], cw = Math.ceil(W / C), ch = Math.ceil(H / C);
  for (let gy = 0; gy < ch; gy++) for (let gx = 0; gx < cw; gx++) {
    let s = 0, m = 0, n = 0;
    for (let y = gy * C; y < Math.min(H, gy * C + C); y++) for (let x = gx * C; x < Math.min(W, gx * C + C); x++) { const i = y * W + x; s += Math.abs(a[i] - b[i]); m += Math.max(a[i], b[i]); n++; }
    if (n && s / n > 0.09 && s / Math.max(m, 1e-6) > 0.35) spots.push({ x: gx * C / W, y: gy * C / H, w: C / W, h: C / H });
  }
  // 다른 곳 그림: 원본은 회색, 원본에만 있는 곳 빨강, 그린 것에만 있는 곳 파랑
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), im = g.createImageData(W, H);
  for (let i = 0, p = 0; i < a.length; i++, p += 4) {
    const d = a[i] - b[i], base = 255 - Math.min(a[i], b[i]) * 160;
    im.data[p] = d > 0.12 ? 230 : base; im.data[p + 1] = Math.abs(d) > 0.12 ? 60 : base; im.data[p + 2] = d < -0.12 ? 230 : base; im.data[p + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const aspect = Math.round(Math.abs(aw / ah - bw / bh) / (aw / ah) * 1000) / 10;
  return { score, spots: mergeSpots(spots), diff: c.toDataURL("image/png"), aspect, refW: aw };
}
/** 붙어 있는 칸들을 큰 네모로 묶음 */
function mergeSpots(s) {
  const out = [];
  for (const r of s) {
    const hit = out.find((o) => r.x <= o.x + o.w + 0.001 && r.x + r.w >= o.x - 0.001 && r.y <= o.y + o.h + 0.001 && r.y + r.h >= o.y - 0.001);
    if (hit) { const x2 = Math.max(hit.x + hit.w, r.x + r.w), y2 = Math.max(hit.y + hit.h, r.y + r.h); hit.x = Math.min(hit.x, r.x); hit.y = Math.min(hit.y, r.y); hit.w = x2 - hit.x; hit.h = y2 - hit.y; }
    else out.push({ ...r });
  }
  return out;
}

/** 파일 속 미리보기 그림이 작아서 깎이는 점수 (시험: 같은 그림을 256px로 줄여도 96점 → 거의 없음) */
export const thumbBonus = (w) => (w < 400 ? 2 : 1);
/** 점수를 쉬운 말로 */
export function verdict(score) {
  // 기준(시험으로 맞춤): 원본 그림 그대로 = 96~100, 한글 주보를 앱이 그린 것 ≈ 92, 글꼴이 많이 바뀐 PPT ≈ 79, 구글이 줄을 넘긴 PPT ≈ 67
  return score >= 92 ? { mark: "✔", text: "원본과 거의 같습니다" }
    : score >= 76 ? { mark: "△", text: "대체로 같지만 몇 군데가 조금 다릅니다" }
    : { mark: "⚠", text: "원본과 눈에 띄게 다릅니다" };
}
