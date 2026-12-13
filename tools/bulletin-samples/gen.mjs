// 추천 주보 견본 만들기 (개발자용). 앱 폴더에서:
//   python3 -m http.server 8765 --bind 127.0.0.1 &   (js/samples.js를 불러 쓰려고)
//   node tools/bulletin-samples/gen.mjs [크기id] [테마id]   → bulletin-samples/ 다시 만듦 (playwright 필요)
// 크기·테마마다 blank.pdf(공란 배경), fields.json(칸 자리), preview.jpg(고르기 그림). 첫 테마는 filled.pdf(견본 글)도.
import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from "node:fs";
import { css } from "./parts.mjs";
import { LAYOUTS, THEMES } from "./templates.mjs";
import { art, photo } from "./art.mjs";

const REPO = process.env.REPO || new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const OUT = process.env.OUT || REPO + "/bulletin-samples";
const [onlyL, onlyT] = process.argv.slice(2);
const PX2PT = 0.75, MM = 96 / 25.4;
const browser = await chromium.launch();
let bad = 0;

// 표지 그림 → JPEG(200dpi) data URL (같은 그림은 한 번만). 사진(photos/<테마>.jpg)이 있으면 사진, 없으면 직접 그린 그림
const PHOTOS = new URL("./photos/", import.meta.url).pathname;
const artCache = new Map();
async function artJpeg(theme, w, h) {
  const key = `${theme}:${w}:${h}`;
  if (artCache.has(key)) return artCache.get(key);
  const vw = Math.round(w * MM), vh = Math.round(h * MM);
  const p = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 200 / 96 });
  const ph = PHOTOS + theme + ".jpg";
  await p.setContent(`<body style="margin:0">${existsSync(ph) ? photo(theme, vw, vh, "data:image/jpeg;base64," + readFileSync(ph).toString("base64"))
    : art(theme, w, h).replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${vw}" height="${vh}"`)}</body>`);
  await p.evaluate(() => Promise.all([...document.querySelectorAll("div")].map((d) => { const m = getComputedStyle(d).backgroundImage.match(/url\("(.+)"\)/); if (!m) return; const i = new Image(); i.src = m[1]; return i.decode(); })));
  const buf = await p.screenshot({ type: "jpeg", quality: 80, clip: { x: 0, y: 0, width: vw, height: vh } });
  await p.close();
  const url = "data:image/jpeg;base64," + buf.toString("base64");
  artCache.set(key, url); return url;
}

const index = { v: 2, themes: THEMES.map((t) => ({ id: t.id, name: t.name, color: t.ac })), samples: [] };
for (const L of LAYOUTS) {
  if (onlyL && onlyL !== L.id) continue;
  const entry = { id: L.id, themes: [] };
  for (const T of THEMES) {
    if (onlyT && onlyT !== T.id) continue;
    const t = L.make(T);
    Object.assign(entry, { name: t.name, desc: t.desc, fold: t.fold, paper: t.paper, faces: t.faces, sheets: t.pages.length });
    const dir = `${OUT}/${t.id}/${T.id}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    let html = t.html;
    for (const m of [...new Set(html.match(/ART:[a-z]+:[\d.]+:[\d.]+/g) || [])]) { const [, th, w, h] = m.split(":"); html = html.split(m).join(await artJpeg(th, +w, +h)); }
    const [w, h] = t.pages[0];
    const doc = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>@page{size:${w}mm ${h}mm;margin:0}${css()}</style></head><body class="blank">${html}</body></html>`;
    writeFileSync(REPO + "/__gen.html", doc);
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    page.on("pageerror", (e) => console.log("오류:", e.message));
    await page.goto("http://127.0.0.1:8765/__gen.html"); await page.evaluate(() => document.fonts.ready);

    // 남은 높이 채우기: 여러 줄 칸(줄 수)과 설교 노트 줄
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(".f[data-fill]")) {
        const box = el.parentElement, lh = +el.dataset.lh * +el.dataset.size * 4 / 3;
        const n = Math.max(1, Math.floor((box.clientHeight + 0.01) / lh));
        el.dataset.lines = n; el.style.height = (n * +el.dataset.lh * +el.dataset.size) + "pt";
      }
      for (const el of document.querySelectorAll(".notes")) {
        const g = +el.dataset.gap * 96 / 25.4, n = Math.floor(el.clientHeight / g);
        el.innerHTML = Array.from({ length: n }, () => `<div style="height:${el.dataset.gap}mm"></div>`).join("");
      }
    });

    // 칸 자리 + 점검
    const res = await page.evaluate(() => {
      const pages = [...document.querySelectorAll(".page")], out = [], probs = [];
      pages.forEach((pg, pi) => {
        const pr = pg.getBoundingClientRect();
        if (Math.abs(pg.scrollHeight - pg.clientHeight) > 1 || Math.abs(pg.scrollWidth - pg.clientWidth) > 1) probs.push(`쪽 ${pi + 1} 넘침 ${pg.scrollWidth}x${pg.scrollHeight}`);
        pg.querySelectorAll(".panel").forEach((p, i) => { if (p.scrollHeight > p.clientHeight + 1) probs.push(`쪽 ${pi + 1} 면 ${i + 1} 내용 넘침 (${p.scrollHeight - p.clientHeight}px)`); });
        pg.querySelectorAll(".f").forEach((el) => {
          const r = el.getBoundingClientRect(), d = el.dataset;
          if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) probs.push(`넘침 ${d.key}`);
          if (r.width < 4 || r.height < 4) probs.push(`너무 작음 ${d.key}`);
          if (r.right > pr.right + 0.5 || r.bottom > pr.bottom + 0.5 || r.left < pr.left - 0.5) probs.push(`쪽 밖 ${d.key}`);
          const pn = el.closest(".panel"); if (pn) { const q = pn.getBoundingClientRect(); if (r.bottom > q.bottom + 0.5 || r.right > q.right + 0.5) probs.push(`면 밖 ${d.key}`); }
          const x = { key: d.key, label: d.label, group: d.group, page: pi, x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height,
            font: d.font, size: +d.size, color: d.color, align: d.align, valign: +d.lines > 1 ? "top" : "middle",
            lines: +d.lines, lh: +d.lh, ls: +d.ls, minSize: +d.min, often: d.often, sample: d.sample };
          if (d.knock) x.knock = d.knock; if (d.same) x.same = d.same;
          out.push(x);
        });
      });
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
    const r2 = (n) => Math.round(n * PX2PT * 100) / 100;
    const tpl = { v: 2, id: t.id, theme: T.id, name: t.name, themeName: T.name, desc: t.desc, fold: t.fold, paper: t.paper, faces: t.faces, unit: "pt",
      pages: t.pages.map(([a, b]) => ({ w: r2(a * MM), h: r2(b * MM) })),
      fonts: [...new Set(res.out.map((x) => x.font))],
      fields: res.out.map((x) => ({ ...x, x: r2(x.x), y: r2(x.y), w: r2(x.w), h: r2(x.h) })) };
    const pdfOpt = { preferCSSPageSize: true, printBackground: true };
    writeFileSync(`${dir}/blank.pdf`, await page.pdf(pdfOpt));

    // 견본 글 얹기 = 앱과 같은 계산(js/samples.js layoutField)
    const fin = await page.evaluate(async (tpl) => {
      const S = await import("/js/samples.js");
      await S.loadSampleFonts(tpl);
      const ctx = document.createElement("canvas").getContext("2d");
      tpl.metrics = {};
      for (const k of tpl.fonts) { const m = S.fontMetrics(ctx, null, k); tpl.metrics[k] = { asc: +m.asc.toFixed(4), desc: +m.desc.toFixed(4) }; }
      const pages = [...document.querySelectorAll(".page")], NS = "http://www.w3.org/2000/svg", probs = [];
      const svgs = pages.map((pg, i) => { const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", `0 0 ${tpl.pages[i].w} ${tpl.pages[i].h}`); s.setAttribute("style", "position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;z-index:5"); pg.style.position = "relative"; pg.appendChild(s); return s; });
      tpl.fields.forEach((f, i) => {
        const L = S.layoutField(ctx, f, f.sample, tpl);
        if (L.overflow || L.size !== f.size) probs.push(`그리기 넘침 ${f.key} ${L.size}`);
        const svg = svgs[f.page];
        if (f.knock) {
          const cp = document.createElementNS(NS, "clipPath"); cp.id = "c" + i; const cr = document.createElementNS(NS, "rect");
          Object.entries({ x: f.x, y: f.y, width: f.w, height: f.h }).forEach(([a, v]) => cr.setAttribute(a, v)); cp.appendChild(cr); svg.appendChild(cp);
          for (const r of L.runs) { const k = document.createElementNS(NS, "rect"); Object.entries({ x: r.x - 1.5, y: r.y - L.asc * L.size - 0.5, width: r.w + 3, height: (L.asc + L.desc) * L.size + 1, fill: f.knock, "clip-path": `url(#c${i})` }).forEach(([a, v]) => k.setAttribute(a, v)); svg.appendChild(k); }
        }
        for (const r of L.runs) {
          const t = document.createElementNS(NS, "text");
          t.setAttribute("x", r.x); t.setAttribute("y", r.y); t.setAttribute("fill", f.color);
          t.setAttribute("style", `font-family:'견본 ${f.font}';font-size:${L.size}px;letter-spacing:${(f.ls || 0) * L.size}px;white-space:pre`);
          t.textContent = r.t; svg.appendChild(t);
        }
      });
      return { tpl, probs };
    }, tpl);
    const probs = [...new Set([...res.probs, ...fin.probs])];
    if (probs.length) { bad++; console.log(`${t.id}/${T.id} 문제:`, probs.slice(0, 12)); }
    writeFileSync(`${dir}/fields.json`, JSON.stringify(fin.tpl, null, 1));
    const pdfF = await page.pdf(pdfOpt);
    if (T.id === THEMES[0].id || process.env.ALLFILLED) writeFileSync(`${dir}/filled.pdf`, pdfF);
    if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${t.id}-${T.id}.pdf`, pdfF);
    // 고르기 그림: 첫 쪽을 작게
    const vw = Math.round(w * MM), vh = Math.round(h * MM);
    await page.setViewportSize({ width: vw, height: vh });
    const shot = await page.screenshot({ type: "jpeg", quality: 92, scale: "css", clip: { x: 0, y: 0, width: vw, height: vh } });
    // 고르기 그림은 작게(긴 쪽 900점) — 폰에서 빨리 뜨도록
    const small = await page.evaluate(async (src) => {
      const im = new Image(); im.src = src; await im.decode();
      const r = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement("canvas");
      c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
      const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.8).split(",")[1];
    }, "data:image/jpeg;base64," + shot.toString("base64"));
    writeFileSync(`${dir}/preview.jpg`, Buffer.from(small, "base64"));
    await page.close();
    entry.themes.push(T.id);
    console.log(`${t.id}/${T.id} 칸 ${res.out.length}`);
  }
  index.samples.push(entry);
}
rmSync(REPO + "/__gen.html", { force: true });
if (!onlyL && !onlyT) writeFileSync(`${OUT}/index.json`, JSON.stringify(index, null, 1));
await browser.close();
process.exit(bad ? 1 : 0);
