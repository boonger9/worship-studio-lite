// 추천 주보 견본: 교회 정보 없는 일반 주보 양식 4종 (A4 1면 · A4 앞뒤 2면 · A4 반 접기 4면 · A4 3단 접기 6면)
// 견본마다 bulletin-samples/<id>/ 안에
//   blank.pdf   글자 없는 공란 배경 (선·제목·표 테두리만)
//   filled.pdf  견본 글을 채운 모양 (자동 추출 시험·미리보기용)
//   fields.json 바뀌는 칸의 자리·글꼴·크기 (pt, 쪽 왼쪽 위 기준)
//   preview.png 고르는 화면용 첫 쪽 그림
// 처음 주보 설정에서 '추천 양식으로 시작'을 고르면 loadSample(id)로 공란 배경 + 칸 자리를 받아 배경 틀로 바로 등록합니다.
// 글꼴은 모두 앱에 들어 있는 무료 글꼴(OFL, js/vendor/fonts)이라 어느 기기에서나 같은 모양으로 나옵니다.
import { FONTS } from "./fonts.js";

const BASE = new URL("../bulletin-samples/", import.meta.url);

let indexP = null;
/** 견본 목록: [{ id, name, desc, fold, faces(면 수), sheets(종이 쪽 수), paper, fields(칸 수), preview(그림 주소) }] */
export function listSamples() {
  if (!indexP) indexP = fetch(new URL("index.json", BASE)).then((r) => {
    if (!r.ok) throw new Error("추천 양식 목록을 받지 못했습니다");
    return r.json();
  }).then((j) => j.samples.map((s) => ({ ...s, preview: new URL(`${s.id}/preview.png`, BASE).href })))
    .catch((e) => { indexP = null; throw e; });
  return indexP;
}

/** 견본 하나: { pdf: 공란 배경 ArrayBuffer, tpl: fields.json 내용 }. filled: true면 견본 글 채운 PDF도 { filledPdf } */
export async function loadSample(id, { filled = false } = {}) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("없는 견본입니다: " + id);
  const get = async (name, kind) => {
    const r = await fetch(new URL(`${id}/${name}`, BASE));
    if (!r.ok) throw new Error(`추천 양식 파일을 받지 못했습니다 (${id}/${name})`);
    return kind === "json" ? r.json() : r.arrayBuffer();
  };
  const [pdf, tpl, filledPdf] = await Promise.all([get("blank.pdf"), get("fields.json", "json"), filled ? get("filled.pdf") : null]);
  return filled ? { pdf, tpl, filledPdf } : { pdf, tpl };
}

/** 견본 글 그대로의 값 { key: 글 } (처음 시작할 때 칸을 채워 두는 데 씀) */
export const sampleValues = (tpl) => Object.fromEntries(tpl.fields.map((f) => [f.key, f.sample]));

/* ---------- 칸 그리기 (참고 구현) ----------
 * 배경 그림 위에 칸 글을 견본 PDF와 같은 자리·줄 나눔으로 그립니다.
 * scale = 그림 점(px) / pt.  예) 배경을 2배로 그렸으면 scale = 2 * 96 / 72 가 아니라, 배경 그림 폭 / tpl.pages[p].w
 * 줄 나눔은 견본을 만든 브라우저 규칙과 같게: 낱말(띄어쓰기) 단위, 한 낱말이 칸보다 길면 글자 단위.
 */
const family = (key) => `견본 ${key}`;
const loaded = new Map();
/** 칸에 쓰인 글꼴 준비 (견본에서 쓴 무료 글꼴만) */
export async function loadSampleFonts(tpl) {
  await Promise.all((tpl.fonts || []).map((key) => {
    if (!FONTS[key]) return null;
    if (!loaded.has(key)) loaded.set(key, (async () => {
      const face = new FontFace(family(key), `url(${new URL(`./vendor/fonts/${FONTS[key][0]}.woff2`, import.meta.url).href})`);
      await face.load(); document.fonts.add(face);
    })().catch((e) => { loaded.delete(key); throw e; }));
    return loaded.get(key);
  }));
}

/** 글을 칸 폭에 맞게 줄로 나눔 */
export function wrapLines(ctx, text, width) {
  const out = [];
  for (const para of String(text ?? "").split("\n")) {
    if (para === "") { out.push(""); continue; }
    const words = para.split(/(?<= )/);   // 띄어쓰기는 앞 낱말에 붙여 둠
    let line = "";
    for (const w of words) {
      if (ctx.measureText((line + w).trimEnd()).width <= width + 0.01) { line += w; continue; }
      if (line) { out.push(line.trimEnd()); line = ""; }
      if (ctx.measureText(w.trimEnd()).width <= width + 0.01) { line = w; continue; }
      for (const c of w) {   // 칸보다 긴 낱말은 글자 단위로
        if (line && ctx.measureText((line + c).trimEnd()).width > width + 0.01) { out.push(line); line = ""; }
        line += c;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** 글꼴 위·아래 높이 (글자 크기 대비). fields.json의 metrics가 있으면 그것, 없으면 재어 봄 */
export function fontMetrics(ctx, tpl, key) {
  const m = tpl && tpl.metrics && tpl.metrics[key];
  if (m) return m;
  ctx.font = `1000px "${family(key)}"`; const t = ctx.measureText("가");
  return { asc: t.fontBoundingBoxAscent / 1000, desc: t.fontBoundingBoxDescent / 1000 };
}

/**
 * 칸 하나의 글 자리 계산 (pt 단위). 넘치면 minSize까지 0.25pt씩 줄임.
 * 줄 높이 = lh × 글자 크기, 글자 밑선 = 줄 위 + (줄 높이 − (asc+desc)×크기)/2 + asc×크기
 * 돌려줌: { size, overflow, runs: [{ x, y(밑선), t }] }
 */
export function layoutField(ctx, f, text, tpl) {
  const K = 10;   // 크게 재서 반올림 오차 줄임
  const fit = (size) => {
    ctx.font = `${size * K}px "${family(f.font)}"`;
    ctx.letterSpacing = `${(f.ls || 0) * size * K}px`;
    const lines = f.lines > 1 ? wrapLines(ctx, text, f.w * K) : [String(text ?? "").replace(/\n/g, " ")];
    const wide = lines.some((l) => ctx.measureText(f.align === "distribute" ? l.replace(/\s+/g, "") : l).width > f.w * K + 0.5 * K / 4);
    return { lines, ok: lines.length <= f.lines && !wide };
  };
  let size = f.size, r = fit(size);
  while (!r.ok && size - 0.25 >= (f.minSize || f.size) - 1e-9) { size -= 0.25; r = fit(size); }
  const { asc, desc } = fontMetrics(ctx, tpl, f.font);
  ctx.font = `${size * K}px "${family(f.font)}"`; ctx.letterSpacing = `${(f.ls || 0) * size * K}px`;
  const lineH = f.lh * size;
  const top = f.lines === 1 ? f.y + (f.h - lineH) / 2 : f.y;
  const runs = [];
  r.lines.slice(0, Math.max(f.lines, 1)).forEach((line, i) => {
    const y = top + i * lineH + (lineH - (asc + desc) * size) / 2 + asc * size;
    if (f.align === "distribute") {
      const cs = [...line.replace(/\s+/g, "")];
      const ws = cs.map((c) => ctx.measureText(c).width / K), sum = ws.reduce((a, b) => a + b, 0);
      const gap = cs.length > 1 ? (f.w - sum) / (cs.length - 1) : 0;
      let x = f.x; cs.forEach((c, k) => { runs.push({ x, y, t: c }); x += ws[k] + gap; });
      return;
    }
    const lw = ctx.measureText(line).width / K;
    const x = f.align === "center" ? f.x + (f.w - lw) / 2 : f.align === "right" ? f.x + f.w - lw : f.x;
    runs.push({ x, y, t: line });
  });
  ctx.letterSpacing = "0px";
  return { size, overflow: !r.ok, runs };
}

/** 칸 하나 그리기 (canvas). scale = 그림 점(px) / pt. 돌려줌: { size, overflow } */
export function drawField(ctx, f, text, scale, tpl) {
  const L = layoutField(ctx, f, text, tpl);
  ctx.save();
  ctx.fillStyle = f.color || "#222";
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.font = `${L.size * scale}px "${family(f.font)}"`;
  ctx.letterSpacing = `${(f.ls || 0) * L.size * scale}px`;
  for (const r of L.runs) ctx.fillText(r.t, r.x * scale, r.y * scale);
  ctx.restore();
  return { size: L.size, overflow: L.overflow };
}

/** 한 쪽의 칸을 모두 그리기. values: { key: 글 } (없는 칸은 비워 둠) */
export function drawPage(ctx, tpl, page, values, scale) {
  const over = [];
  for (const f of tpl.fields) {
    if (f.page !== page) continue;
    const v = values[f.key];
    if (v == null || v === "") continue;
    const r = drawField(ctx, f, v, scale, tpl);
    if (r.overflow) over.push(f.label);
    else if (r.size < f.size) over.push(f.label + " (글자 줄임)");
  }
  return over;
}
