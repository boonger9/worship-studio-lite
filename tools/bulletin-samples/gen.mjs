// 추천 주보 견본 만들기 (개발자용). 앱 폴더에서:
//   python3 -m http.server 8765 --bind 127.0.0.1 &   (js/samples.js를 불러 쓰려고)
//   node tools/bulletin-samples/gen.mjs              → bulletin-samples/ 다시 만듦 (playwright 필요)
// 견본마다 blank.pdf(공란 배경), filled.pdf(견본 글), fields.json(칸 자리), preview.png(목록 그림)
import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync, writeFileSync } from "node:fs";
import { css } from "./parts.mjs";
import { ALL } from "./templates.mjs";

const OUT = process.argv[2] || new URL("../../bulletin-samples", import.meta.url).pathname;
const REPO = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const PX2PT = 0.75;
const browser = await chromium.launch();
const index = [];
let bad = 0;

for (const make of ALL) {
  const t = make();
  const dir = `${OUT}/${t.id}`; mkdirSync(dir, { recursive: true });
  const [w, h] = t.pages[0];
  const doc = (blank) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>@page{size:${w}mm ${h}mm;margin:0}${css()}</style></head><body class="${blank ? "blank" : ""}">${t.html}</body></html>`;
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent(doc(false), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);

  // 칸 자리 + 넘침 점검
  const res = await page.evaluate(() => {
    const pages = [...document.querySelectorAll(".page")];
    const out = [], probs = [];
    pages.forEach((pg, pi) => {
      const pr = pg.getBoundingClientRect();
      pg.querySelectorAll(".f").forEach((el) => {
        const r = el.getBoundingClientRect(), d = el.dataset;
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) probs.push(`넘침 ${d.key} (${el.scrollWidth}x${el.scrollHeight} > ${el.clientWidth}x${el.clientHeight})`);
        if (r.right > pr.right + 0.5 || r.bottom > pr.bottom + 0.5 || r.left < pr.left - 0.5) probs.push(`쪽 밖 ${d.key}`);
        out.push({ key: d.key, label: d.label, group: d.group, page: pi,
          x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height,
          font: d.font, size: +d.size, color: d.color, align: d.align, valign: +d.lines > 1 ? "top" : "middle",
          lines: +d.lines, lh: +d.lh, ls: +d.ls, minSize: +d.min, often: d.often, sample: d.sample });
      });
      // 내용이 쪽 밖으로 나간 것 (배경 포함)
      pg.querySelectorAll("*").forEach((el) => { const r = el.getBoundingClientRect(); if (r.height && (r.bottom > pr.bottom + 0.5 || r.right > pr.right + 0.5)) probs.push(`쪽 밖 배경 ${el.className || el.tagName}`); });
    });
    // 칸끼리 겹침
    const fs = [...document.querySelectorAll(".f")].map((el) => [el.dataset.key, el.getBoundingClientRect()]);
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
      const [a, r] = fs[i], [b, q] = fs[j];
      if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) probs.push(`겹침 ${a}↔${b}`);
    }
    return { out, probs };
  });
  const keys = new Set(), labels = new Set();
  for (const x of res.out) {
    if (keys.has(x.key)) res.probs.push(`key 겹침 ${x.key}`); keys.add(x.key);
    if (labels.has(x.label)) res.probs.push(`이름 겹침 ${x.label}`); labels.add(x.label);
  }
  if (res.probs.length) { bad++; console.log(t.id, "문제:", [...new Set(res.probs)].slice(0, 20)); }
  const r2 = (n) => Math.round(n * PX2PT * 100) / 100;
  const tpl = { v: 1, id: t.id, name: t.name, desc: t.desc, fold: t.fold, unit: "pt",
    pages: t.pages.map(([a, b]) => ({ w: r2(a / 25.4 * 96), h: r2(b / 25.4 * 96) })),
    fonts: [...new Set(res.out.map((x) => x.font))],
    fields: res.out.map((x) => ({ ...x, x: r2(x.x), y: r2(x.y), w: r2(x.w), h: r2(x.h) })) };
  writeFileSync(`${dir}/fields.json`, JSON.stringify(tpl, null, 1));
  const pdfOpt = { preferCSSPageSize: true, printBackground: true };
  // 공란 배경
  await page.setContent(doc(true), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(`${dir}/blank.pdf`, await page.pdf(pdfOpt));
  // 견본 채운 것 = 공란 배경 + fields.json 자리에 앱과 같은 계산(js/samples.js layoutField)으로 글 얹기
  writeFileSync(REPO + "/__gen.html", doc(true));
  await page.goto("http://127.0.0.1:8765/__gen.html"); await page.evaluate(() => document.fonts.ready);
  const fin = await page.evaluate(async (tpl) => {
    const S = await import("/js/samples.js");
    await S.loadSampleFonts(tpl);
    const ctx = document.createElement("canvas").getContext("2d");
    tpl.metrics = {};
    for (const k of tpl.fonts) { const m = S.fontMetrics(ctx, null, k); tpl.metrics[k] = { asc: +m.asc.toFixed(4), desc: +m.desc.toFixed(4) }; }
    const pages = [...document.querySelectorAll(".page")], NS = "http://www.w3.org/2000/svg", probs = [];
    const svgs = pages.map((pg, i) => { const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", `0 0 ${tpl.pages[i].w} ${tpl.pages[i].h}`); s.setAttribute("style", "position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible"); pg.appendChild(s); return s; });
    for (const f of tpl.fields) {
      const L = S.layoutField(ctx, f, f.sample, tpl);
      if (L.overflow || L.size !== f.size) probs.push(`그리기 넘침 ${f.key} ${L.size}`);
      for (const r of L.runs) {
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", r.x); t.setAttribute("y", r.y); t.setAttribute("fill", f.color);
        t.setAttribute("style", `font-family:'견본 ${f.font}';font-size:${L.size}px;letter-spacing:${(f.ls || 0) * L.size}px;white-space:pre`);
        t.textContent = r.t; svgs[f.page].appendChild(t);
      }
    }
    return { tpl, probs };
  }, tpl);
  if (fin.probs.length) { bad++; console.log(t.id, fin.probs); }
  writeFileSync(`${dir}/fields.json`, JSON.stringify(fin.tpl, null, 1));
  writeFileSync(`${dir}/filled.pdf`, await page.pdf(pdfOpt));
  // 목록 그림: 첫 쪽(접는 주보는 펼친 바깥쪽)을 작게
  const vw = Math.round(w / 25.4 * 96), vh = Math.round(h / 25.4 * 96);
  await page.setViewportSize({ width: vw, height: vh });
  writeFileSync(`${dir}/preview.png`, await page.screenshot({ clip: { x: 0, y: 0, width: vw, height: vh } }));
  writeFileSync(`${dir}/page.html`, doc(false));
  await page.close();
  index.push({ id: t.id, name: t.name, desc: t.desc, fold: t.fold, faces: t.pages.length === 1 ? 1 : t.id === "a4-2" ? 2 : t.id === "a4-fold4" ? 4 : 6, sheets: t.pages.length, paper: "A4", fields: res.out.length });
  console.log(t.id, "칸", res.out.length);
}
writeFileSync(`${OUT}/index.json`, JSON.stringify({ v: 1, samples: index }, null, 1));
await browser.close();
process.exit(bad ? 1 : 0);
