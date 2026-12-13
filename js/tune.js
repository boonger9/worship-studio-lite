// 원본 그림에 맞추기 (파워포인트 주보): 이 기기에 없는 글꼴마다 비슷한 무료 글꼴과 글자 폭을 여러 가지로 그려 보고,
// 파일 속 원래 프로그램 미리보기 그림과 그 글꼴이 쓰인 자리만 견주어 가장 같은 것을 고름.
// 결과 { tuned: { 글꼴: 무료 글꼴 열쇠 }, scales: { 글꼴: 폭 } } 는 드라이브 다리에 기억 → 어느 기기에서나 같게 그림
import { FONTS, setTuned } from "./fonts.js";

const loadImg = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("그림을 읽지 못했습니다")); i.src = src; });
function inkOf(img, W, H) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H), hist = new Uint32Array(64);
  for (let i = 0, p = 0; i < L.length; i++, p += 4) { const v = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255; L[i] = v; hist[Math.min(63, v * 64 | 0)]++; }
  let bg = 0; for (let k = 1; k < 64; k++) if (hist[k] > hist[bg]) bg = k;
  const bgv = (bg + 0.5) / 64;
  for (let i = 0; i < L.length; i++) L[i] = Math.max(0, Math.min(1, Math.abs(bgv - L[i]) / Math.max(0.25, bgv)));
  return box(L, W, H);
}
function box(a, W, H) {   // 2px 흐리게 (작은 어긋남은 봐줌)
  const t = new Float32Array(a.length), o = new Float32Array(a.length), r = 2, n = 2 * r + 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += a[y * W + Math.min(W - 1, Math.max(0, x + k))]; t[y * W + x] = s / n; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[Math.min(H - 1, Math.max(0, y + k)) * W + x]; o[y * W + x] = s / n; }
  return o;
}
function regionScore(a, b, W, rects) {
  let num = 0, den = 0;
  for (const r of rects) for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) { const i = y * W + x; num += Math.abs(a[i] - b[i]); den += Math.max(a[i], b[i]); }
  return den ? 1 - num / den : 1;
}

/** 비슷한 무료 글꼴 후보 (처음 짐작 + 굵기 이웃 + 제목용) */
function candidates(guess) {
  const out = [guess], fam = guess.split("-")[0], w = +(guess.split("-")[1] || 0);
  if (fam === "고딕") { for (const v of [300, 400, 500, 700, 800, 900]) if (Math.abs(v - w) <= 300 && v !== w) out.push("고딕-" + v); if (w >= 700) out.push("도현", "검은고딕"); out.push("고운돋움", "해바라기"); }
  else if (fam === "명조") out.push("명조-400", "명조-700", "명조-800", "고운바탕-400", "고운바탕-700");
  else out.push("고딕-400", "고딕-700", "주아");
  return [...new Set(out)].filter((k) => FONTS[k]);
}

/**
 * X: pptx.js, deck: 연 주보, refUrl: 원본 미리보기, plan: 글꼴 계획(planFonts), onStep(글)
 * → { tuned, scales, before, after } (점수는 0~1, 그 글꼴 자리만)
 */
export async function tunePptx(X, deck, refUrl, plan, onStep = () => {}) {
  const si = deck.slides.findIndex((s) => !s.hidden); if (si < 0) return null;
  const ref = await loadImg(refUrl);
  const W = Math.min(320, ref.naturalWidth), H = Math.round(W * ref.naturalHeight / ref.naturalWidth);
  const A = inkOf(ref, W, H);
  const { boxes, w: sw } = await X.renderSlideSvg(deck, si);
  const scale = W / sw;
  // 글꼴마다 쓰인 자리(네모)와 넓이
  const where = new Map();
  for (const b of boxes) { if (!b.tb || !b.tb.r) continue; const fams = new Set(); b.tb.lay.paras.forEach((p) => p.lines.forEach((l) => l.segs.forEach((sg) => sg.t.trim() && fams.add(sg.fam))));
    for (const f of fams) { const E = 9525, r = { x: b.tb.r.x / E, y: b.tb.r.y / E, w: b.tb.r.w / E, h: b.tb.r.h / E }, q = { x0: Math.max(0, Math.floor(r.x * scale) - 2), y0: Math.max(0, Math.floor(r.y * scale) - 2), x1: Math.min(W, Math.ceil((r.x + r.w) * scale) + 2), y1: Math.min(H, Math.ceil((r.y + r.h) * scale) + 2) };
      if (q.x1 > q.x0 && q.y1 > q.y0) { if (!where.has(f)) where.set(f, []); where.get(f).push(q); } } }
  const area = (rs) => rs.reduce((s, r) => s + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
  const tot = W * H;
  const todo = plan.filter((p) => p.key && !p.church && !p.local && FONTS[p.key] && !FONTS[p.key][3] && where.has(p.name))
    .filter((p) => area(where.get(p.name)) > tot * 0.02)
    .sort((a, b) => area(where.get(b.name)) - area(where.get(a.name))).slice(0, 6);
  if (!todo.length) return null;
  const draw = async () => { const c = await X.renderSlide(deck, si, scale); const ink = inkOf(c, W, H); c.width = c.height = 0; return ink; };
  const tuned = {}, scales = {}, before = {}, after = {};
  // 빨리 찾기: ① 후보 글꼴을 원래 폭으로 → ② 가장 나은 둘을 폭 넓게 → ③ 가장 나은 것 둘레를 촘촘히 (글꼴 하나에 그림 약 15장)
  for (const [n, p] of todo.entries()) {
    const rects = where.get(p.name), seen = new Map();
    onStep(`원본에 맞추는 중… ${n + 1}/${todo.length} (${p.name})`);
    const tryOne = async (key, sc) => { const id = key + "@" + sc.toFixed(3); if (seen.has(id)) return seen.get(id);
      p.key = key; await X.useFonts(plan); X.clearMeasure(); X.setScale(p.name, sc); const s = regionScore(A, await draw(), W, rects); seen.set(id, s); return s; };
    const first = p.key, s0 = await tryOne(first, 1); before[p.name] = s0;
    const r1 = []; for (const key of candidates(first)) r1.push({ key, sc: 1, s: await tryOne(key, 1) });
    r1.sort((a, b) => b.s - a.s);
    let best = r1[0];
    for (const c of r1.slice(0, 2)) for (const sc of [0.82, 0.9, 1.1]) { const s = await tryOne(c.key, sc); if (s > best.s) best = { key: c.key, sc, s }; }
    for (const d of [-0.04, 0.04]) { const sc = best.sc + d; const s = await tryOne(best.key, sc); if (s > best.s) best = { key: best.key, sc, s }; }
    if (best.s < s0 + 0.002) best = { key: first, sc: 1, s: s0 };
    p.key = best.key; X.setScale(p.name, best.sc); await X.useFonts(plan); X.clearMeasure();
    tuned[p.name] = best.key; if (best.sc !== 1) scales[p.name] = +best.sc.toFixed(3); after[p.name] = best.s;
  }
  setTuned(tuned); X.presetScales(scales);
  return { tuned, scales, before, after };
}
