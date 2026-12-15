// 여러 교회 모양 주보로 한 주 흐름 전체를 저절로 시험합니다.
//   주보 설정(처음 한 번) → 홈 → 주보(날짜 고르기·만들기) → [➡ 다음: 예배 PPT] → 주보에서 채우기 → ✔ 완성 → 발표자 화면
// 교회: tests/churches/*(가상의 교회: PDF 배경·파워포인트, tools/test-churches/make.py가 만듦) + bulletin-samples(추천 양식 6가지)
//       + (있으면) WSL_LOCAL_CHURCHES 폴더의 실제 교회 한글·파워포인트 주보 (저장소에는 넣지 않음: 개인정보)
// 실행: node tests/e2e/churches.mjs [교회 이름 일부…]   (환경: PHONE=1 핸드폰 크기, JOBS=동시에 돌릴 수, SHOTS=그림 폴더)
// 결과: 교회마다 통과/실패 표. GitHub Actions에서는 요약 화면에도 표가 나옵니다. 하나라도 실패하면 끝 번호 1.
import { chromium, devices } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../.."), FAKE = path.join(HERE, "fake");
const ONLY = process.argv.slice(2), PHONE = !!process.env.PHONE, JOBS = +process.env.JOBS || 3, SHOTS = process.env.SHOTS || "";
const DATE = process.env.DATE || "2026-12-20";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

/* ---------- 교회 목록 ---------- */
const churches = [];
for (const d of fs.readdirSync(path.join(ROOT, "tests/churches")).sort()) {
  const dir = path.join(ROOT, "tests/churches", d); if (!fs.existsSync(path.join(dir, "church.json"))) continue;   // README 등은 건너뜀
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "church.json"), "utf8"));
  churches.push({ id: d, dir, ...meta });
}
const idx = JSON.parse(fs.readFileSync(path.join(ROOT, "bulletin-samples/index.json"), "utf8"));
for (const s of idx.samples || []) {
  const theme = (s.themes || [])[0] || "sky", fj = JSON.parse(fs.readFileSync(path.join(ROOT, "bulletin-samples", s.id, theme, "fields.json"), "utf8"));
  const F = fj.fields || [], lab = (re) => (F.find((f) => re.test(f.label || "") && f.sample) || {}).sample || "";
  const hymns = F.filter((f) => /^main_\d+_text$/.test(f.key) && /찬송가?\s*\d+\s*장/.test(f.sample || "")).sort((a, b) => +a.key.split("_")[1] - +b.key.split("_")[1]).map((f) => f.sample.match(/(\d+)\s*장/)[1]);
  churches.push({ id: "sample-" + s.id, kind: "sample", sample: s.id, name: "추천 양식 " + (s.name || s.id), shape: "추천 양식 · " + (s.name || s.id), room: "am",
    expect: { hymns, prayer: lab(/^대표기도$/), sermon: lab(/^설교제목$/), passage: lab(/^본문$/) } });
}
if (process.env.WSL_LOCAL_CHURCHES && fs.existsSync(process.env.WSL_LOCAL_CHURCHES)) {   // 실제 교회 주보 (각 폴더에 bulletin.hwp|pptx + church.json)
  for (const d of fs.readdirSync(process.env.WSL_LOCAL_CHURCHES).sort()) {
    const dir = path.join(process.env.WSL_LOCAL_CHURCHES, d), j = path.join(dir, "church.json");
    if (fs.existsSync(j)) churches.push({ id: "local-" + d, dir, ...JSON.parse(fs.readFileSync(j, "utf8")) });
  }
}
const list = churches.filter((c) => !ONLY.length || ONLY.some((o) => c.id.includes(o) || (c.name || "").includes(o)));

/* ---------- 앱 서버 ---------- */
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".pdf": "application/pdf", ".wasm": "application/wasm", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".jpg": "image/jpeg", ".png": "image/png" };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" }); r.end(b); }); }).listen(0);
const base = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 60000, step = 500) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(step); } return false; }
const RED = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGO4IyeHFTEMLQkAid1GAXiz9RcAAAAASUVORK5CYII=";   // 8×8 빨간 사진
const PNG = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAEklEQVR4nGP4TyJgGNUwKDQAALtPrmBp03xDAAAAAElFTkSuQmCC";
const hymnFiles = Array.from({ length: 645 }, (_, i) => ({ id: "H" + (i + 1), name: String(i + 1).padStart(3, "0") + ".jpg", mime: "image/jpeg", dir: "" }));
const respFiles = Array.from({ length: 140 }, (_, i) => ({ id: "R" + (i + 1), name: "교독문" + String(i + 1).padStart(3, "0") + ".jpg", mime: "image/jpeg", dir: "" }));

/** 교회 하나: 가짜 데이터베이스·가짜 드라이브 다리(Apps Script)를 가진 새 브라우저 */
async function newChurch(ch, edition) {
  const ctx = await browser.newContext(PHONE ? { ...devices["Pixel 7"] } : { viewport: { width: 1300, height: 950 } });
  const store = new Map(), made = [], madePdf = [];
  const orig = ch.kind === "pptx" || ch.kind === "hwp" ? fs.readdirSync(ch.dir).find((f) => /^bulletin\.(pptx|hwpx?)$/.test(f)) : "";
  const origFile = orig ? { id: "ORIG", name: "2026-12-13 주보." + orig.split(".").pop(), kind: orig.endsWith("pptx") ? "pptx" : "hwp", url: "https://drive.google.com/x", updated: 1 } : null;
  await ctx.route(/gstatic\.com\/firebasejs\/.*firebase-(app|auth|database)\.js/, (r) => { const n = r.request().url().match(/firebase-(app|auth|database)/)[1]; r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(FAKE, (n === "database" ? "db" : n) + ".js")) }); });
  await ctx.route(/firebase-config\.js$/, (r) => r.fulfill({ contentType: "text/javascript", body: `export const firebaseConfig = { apiKey: "x", databaseURL: "https://x", projectId: "x", appId: "x", authDomain: "x" };` }));
  await ctx.route(/youtube\.com\/iframe_api/, (r) => r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(FAKE, "yt.js")) }));
  await ctx.route(/ytimg\.com|fonts\.googleapis|fonts\.gstatic|googleusercontent|jsdelivr|unpkg|cdnjs/, (r) => r.fulfill({ status: 404, body: "" }));
  await ctx.route(/script\.google\.com/, async (r) => {
    const b = JSON.parse(r.request().postData() || "{}");
    const J = (o) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, ...o }) });
    switch (b.action) {
      case "health": return J({ version: "test", root: true, rootUrl: "https://drive.google.com/drive/folders/ROOT", folders: { 찬송가악보: 645 } });
      case "list": return J({ files: { 설교원고: [], 성경: [], 찬송가악보: hymnFiles, 성시교독: respFiles } });
      case "bulletinFiles": return J({ files: [...(origFile ? [origFile] : []), ...[...store.entries()].filter(([, v]) => v.kind === "tpl").map(([id, v]) => ({ id, name: v.name, kind: "bg" }))] });
      case "prefs": return J({ prefs: {} });
      case "bgPut": { for (const [k, v] of store) if (v.kind === b.kind && v.name === b.name) store.delete(k); const id = "f" + store.size + "_" + Date.now() % 100000; store.set(id, { kind: b.kind, name: b.name, b64: b.base64 }); return J({ id }); }
      case "saveBulletinFiles": made.push(b.date); madePdf.push(b.pdf || ""); return J({ name: b.date + " 주보.pdf", url: "https://drive.google.com/file/d/PDF" + made.length + "/view", id: "PDF" + made.length });
      case "file":
        if (b.id === "ORIG") return J({ name: origFile.name, mime: origFile.kind === "pptx" ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : "application/haansofthwp", base64: fs.readFileSync(path.join(ch.dir, orig)).toString("base64") });
        if (/^[HR]\d+$/.test(b.id)) return J({ name: b.id + ".png", mime: "image/png", base64: PNG });
        { const v = store.get(b.id); return v ? J({ name: v.name, mime: "application/octet-stream", base64: v.b64 }) : J({ ok: false, error: "없음 " + b.id }); }
      default: return J({ files: [] });
    }
  });
  let tree = { admins: { "a@b,c": true }, setup: { claimed: true, rulesVersion: 7 }, church: { name: ch.name, edition }, private: { backend: { gasUrl: "https://script.google.com/macros/s/TEST/exec", secret: "x".repeat(30) } } };
  const parts = (p) => String(p || "").split("/").filter(Boolean);
  const norm = (v) => { if (Array.isArray(v)) { const o = v.map(norm); return o.length ? o : null; } if (v && typeof v === "object") { const o = {}; for (const k in v) { const n = norm(v[k]); if (n != null) o[k] = n; } return Object.keys(o).length ? o : null; } return v; };
  function setAt(p, v) { const ps = parts(p); v = norm(v); if (!ps.length) { tree = v || {}; return; } let o = tree; for (let i = 0; i < ps.length - 1; i++) { if (typeof o[ps[i]] !== "object" || o[ps[i]] == null) o[ps[i]] = {}; o = o[ps[i]]; } if (v == null) delete o[ps.at(-1)]; else o[ps.at(-1)] = JSON.parse(JSON.stringify(v)); }
  await ctx.exposeBinding("__dbGet", () => tree);
  await ctx.exposeBinding("__dbOp", async (src, o) => { if (o.k === "set") setAt(o.p, o.v); else for (const k in o.v) setAt((o.p ? o.p + "/" : "") + k, o.v[k]); for (const pg of ctx.pages()) pg.evaluate((t) => window.__dbPush && window.__dbPush(t), tree).catch(() => {}); });
  const tpl = () => { const t = [...store.values()].filter((v) => v.kind === "tpl").pop(); return t ? JSON.parse(Buffer.from(t.b64, "base64").toString()) : null; };
  // 예전 판(칸 찾기 판 4)으로 저장된 틀을 흉내: 시험이 틀을 바꿔 넣음
  const setTpl = (t) => { const e = [...store.entries()].filter(([, v]) => v.kind === "tpl").pop(); if (e) e[1].b64 = Buffer.from(JSON.stringify(t)).toString("base64"); };
  return { ctx, made, madePdf, tree: () => tree, tpl, setTpl };
}

/* ---------- 한 교회 흐름 ---------- */
async function runChurch(ch, edition) {
  const res = { id: ch.id, name: ch.name, shape: ch.shape || "", edition, checks: [], errs: [], notes: [] };
  const ok = (c, msg) => { res.checks.push({ ok: !!c, msg }); return !!c; };
  const C = await newChurch(ch, edition), pg = await C.ctx.newPage();
  pg.on("pageerror", (e) => res.errs.push(pg.url().replace(/.*\//, "") + ": " + e.message));
  pg.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::|404/.test(m.text())) res.errs.push(pg.url().replace(/.*\//, "") + " console: " + m.text()); });
  pg.on("dialog", (d) => d.accept());
  const shot = (n) => SHOTS ? pg.screenshot({ path: `${SHOTS}/${ch.id}-${edition}-${n}.png` }).catch(() => {}) : 0;
  const txt = async (sel) => ((await pg.textContent(sel).catch(() => "")) || "").replace(/\s+/g, " ").trim();
  try {
    // ① 주보 설정 (교회 설정 ④와 같은 화면)
    await pg.goto(base + (ch.kind === "pptx" || ch.kind === "hwp" ? "bulletin.html?setup=1&how=file" : "bgbulletin.html?setup=1"));
    await pg.waitForSelector("#app:not([hidden])", { timeout: 20000 });
    if (ch.kind === "pdf") {
      await pg.click('[data-how="bg"]');
      const pdfIn = (f) => ({ name: f, mimeType: "application/pdf", buffer: fs.readFileSync(path.join(ch.dir, f)) });   // 파일 내용으로 넣음 (한글 경로도 됨)
      await pg.setInputFiles("#su-filled", pdfIn("filled.pdf")); await pg.setInputFiles("#su-blank", pdfIn("blank.pdf"));
      await pg.fill("#su-name", ch.name + " 주보");
      await pg.click("#su-find"); await pg.waitForSelector("#su-check h3", { timeout: 60000 }); await pg.waitForTimeout(1500);
      // 🔍 크게 보고 고치기: 화면 가득 → 키우기 → 점선 글 눌러 '매주 바뀜'(이름 고르기)·'고정'
      await pg.click("#ed-big"); await pg.waitForTimeout(300);
      ok(await pg.evaluate(() => { const r = document.getElementById("ed-pages").getBoundingClientRect(); return document.documentElement.classList.contains("big") && r.top <= 1 && r.height >= innerHeight - 2 && r.width >= innerWidth - 2; }), "크게 보고 고치기: 주보가 화면 가득");
      await pg.click("#zb-in"); await pg.click("#zb-in"); await pg.waitForTimeout(300);
      ok(/225%/.test(await txt("#zb-z")), "확대 " + await txt("#zb-z")); await shot("크게");
      // 덩어리 칸을 눌러 '고정'(빼기) → 다시 매주 고칠 칸으로 되돌리기는 점선 글 눌러 '매주 바뀜'
      const tapAt = async (x, y) => { if (PHONE) await pg.touchscreen.tap(x, y); else await pg.mouse.click(x, y); await pg.waitForTimeout(250); };
      const scrollTo = async (x, y) => { await pg.evaluate(([x, y]) => { const b = document.getElementById("ed-pages"); b.scrollLeft += x - innerWidth / 2; b.scrollTop += y - innerHeight / 3; }, [x, y]); await pg.waitForTimeout(200); };
      const blocksE = (await pg.evaluate(() => window.__bgEd.fields())).filter((f) => f.auto === "block");
      if (blocksE.length) {
        const n0 = (await pg.evaluate(() => window.__bgEd.fields())).length, f1 = blocksE[blocksE.length - 1];
        await scrollTo(f1.x, f1.y); const g = (await pg.evaluate(() => window.__bgEd.fields())).find((f) => f.name === f1.name);
        await tapAt(g.x, g.y); await shot("덩어리");
        ok(await pg.isVisible("#fp") && await pg.evaluate(() => window.__bgEd.sel()) === f1.name, "글 덩어리 누르면 그 칸이 골라짐: " + f1.name);
        await pg.click("#fp-del"); await pg.waitForTimeout(200);
        ok((await pg.evaluate(() => window.__bgEd.fields())).length === n0 - 1 && await pg.evaluate(() => window.__bgEd.fixed()) >= 1, "📌 고정으로 두기 → 칸이 빠지고 고정됨");
        // 고정한 글을 다시 누르면 '매주 바뀜 / 고정' 물음 → 매주 바뀜
        let asked = false; const us = (await pg.evaluate(() => window.__bgEd.units())).filter((u) => f1.sample.includes(u.sample.slice(0, 6)));
        for (const u of us.slice(0, 4)) { await tapAt(u.x, u.y); if (await pg.isVisible("#tapq")) { asked = true; break; } }
        ok(asked, "고정한 글 다시 누르면 '매주 바뀜 / 고정' 물음");
        if (asked) { await pg.click("#tq-var"); await pg.waitForTimeout(200);
          ok((await pg.evaluate(() => window.__bgEd.fields())).length === n0 && await pg.isVisible("#fp-chips"), "매주 바뀜 → 다시 칸이 되고 이름 고르기가 나옴");
          await pg.click('#fp-chips [data-chip="헌금"]'); await pg.waitForTimeout(200); await shot("이름");
          ok(/^헌금/.test(await pg.evaluate(() => window.__bgEd.sel())), "이름 고르기: " + await pg.evaluate(() => window.__bgEd.sel()));
          await pg.click("#fp-ok"); }
      }
      await pg.click("#zb-done"); await pg.waitForTimeout(300);
      ok(!(await pg.evaluate(() => document.documentElement.classList.contains("big"))), "✔ 다 됐어요 → 원래 화면");
      res.notes.push("설정 점검: " + (await txt("#su-check")).slice(0, 160));
      ok(/됩니다/.test(await txt("#su-check h3")), "주보 설정: 예배 PPT 순서 읽기 점검 '됩니다'");
      await pg.click("#su-save"); await waitFor(() => String((C.tree().private || {}).bulletinTpl || "").startsWith("bg:"), 30000);
      // 찾은 칸: 개수·이름 (공란 PDF를 덜 비운 교회도 매주 바뀌는 자리를 다 잡는지)
      const tpl = C.tpl(), names = tpl ? tpl.fields.map((f) => f.name) : [];
      ok(!tpl || !tpl.fields.some((f) => / 칸\d*$/.test(f.name)), "뜻 없는 칸 이름('오른쪽 아래 칸') 없음");
      res.notes.push(`찾은 칸 ${names.length}개: ` + (tpl ? tpl.fields.map((f) => f.name + "=" + String(f.sample || "").replace(/\s+/g, " ").slice(0, 20)).join(" / ") : ""));
      const EF = ch.expectFields || { min: 5, names: ["찬송"] };
      ok(names.length >= EF.min, `찾은 칸 ${names.length}개 (${EF.min}개 넘게 있어야 함)`);
      for (const n of EF.names || []) ok(names.some((x) => x.replace(/\d+$/, "").includes(n)), `'${n}' 칸 있음`);
    } else if (ch.kind === "sample") {
      await pg.click('[data-how="sample"]'); await pg.waitForSelector(`[data-sample="${ch.sample}"]`, { timeout: 30000 });
      await pg.click(`[data-sample="${ch.sample}"]`); await pg.waitForSelector("#su-check h3", { timeout: 60000 }); await pg.waitForTimeout(1500);
      ok(/됩니다/.test(await txt("#su-check h3")), "주보 설정: 예배 PPT 순서 읽기 점검 '됩니다'");
      await pg.click("#su-save"); await waitFor(() => String((C.tree().private || {}).bulletinTpl || "").startsWith("bg:"), 30000);
    } else {
      await waitFor(() => (C.tree().private || {}).bulletinTpl === "ORIG", 60000);
      await waitFor(async () => /정해 저장했습니다/.test(await txt("#tpl-info")), 90000);
    }
    await shot("1-설정");
    if (!ok((C.tree().private || {}).bulletinTpl, "주보 설정 저장: " + (C.tree().private || {}).bulletinTpl)) throw new Error("설정 실패");

    // ①-1 예전에 설정해 둔 틀(칸 찾기 판 4: 헌금 칸 이름에 ❙, 표시·직분 빠짐)도 열 때 새로 찾는지
    if (ch.upgrade && ch.kind === "pdf") {
      const t = C.tpl(); t.fv = 4; t.fields = t.fields.filter((f) => f.auto !== "block").map((f) => ({ ...f, name: "❙" + f.name })); C.setTpl(t);
    }
    // ② 홈 → 주보 → 날짜 → 만들기
    await pg.goto(base + "index.html"); await pg.waitForSelector("#admin:not([hidden])", { timeout: 20000 }); await pg.waitForTimeout(600);
    if (edition === "simple") ok((await pg.locator(".flow.simple-only .flow-step:visible").count()) === 3, "베이직 홈: 세 단계");
    await pg.locator('a.tile[data-done="bulletin"]:visible').first().click();
    await pg.waitForSelector("#app:not([hidden])", { timeout: 30000 });
    const bg = /bgbulletin/.test(pg.url()); ok(bg === (ch.kind !== "pptx" && ch.kind !== "hwp"), "주보 타일 → 맞는 주보 화면 (" + pg.url().replace(/.*\//, "").replace(/\?.*/, "") + ")");
    await pg.fill("#date", DATE); await pg.dispatchEvent("#date", "change");
    if (bg) { await pg.waitForFunction(() => document.querySelector("#wk-pages canvas"), null, { timeout: 90000 }); await pg.waitForTimeout(2500); }
    else await waitFor(() => ((C.tree().bulletins || {})[DATE] || {}).values, 180000, 1000);
    await shot("2-주보");
    if (ch.upgrade && bg) { const t = C.tpl(); ok(t.fv >= 5 && !t.fields.some((f) => /^❙/.test(f.name)) && t.fields.length >= (ch.expectFields || {}).min, `예전에 설정한 틀도 열 때 새로 찾아 저장 (판 ${t.fv}, 칸 ${t.fields.length}개)`); }
    // ②-1 PDF 배경 주보: 그 밖의 글 덩어리·사진도 고쳐 봄 (교회 소식·명단·안내… 아무 글이나)
    let edited = [], cleared = [];
    if (bg && ch.kind === "pdf") {
      const F = await pg.evaluate(() => window.__bgWk.fields());
      const sqz = (t) => String(t || "").replace(/\s+/g, "");
      for (const want of ch.expectCover || []) ok(F.some((f) => sqz(f.sample).includes(sqz(want))), `고칠 수 있는 글: '${want.slice(0, 18)}'`);
      const blocks = F.filter((f) => f.auto === "block" && f.kind !== "img"), ord = (f) => /예배|찬\s*송|기\s*도|교\s*독|설\s*교|말\s*씀|본\s*문|봉\s*헌|축\s*도|인도|다같이|목사|장로|권사|집사/.test(f.sample);   // 교회 소식·명단·안내처럼 순서 밖 글을 고쳐 봄
      const pick = [blocks.find((f) => /^교회소식/.test(f.name)), ...blocks.filter((f) => !/^교회소식/.test(f.name) && !ord(f)).slice(-2)].filter(Boolean);
      if (pick.length < 2) pick.push(...blocks.filter((f) => !pick.includes(f) && !/예배/.test(f.sample)).slice(-(2 - pick.length)));
      if (process.env.DEBUG) res.notes.push("덩어리: " + blocks.map((f) => f.name + "=" + f.sample.slice(0, 20).replace(/\n/g, "⏎")).join(" / "));
      ok(blocks.length >= 3, `그 밖의 글 덩어리 ${blocks.length}곳이 칸으로 잡힘`);
      ok(!(await pg.isVisible("#wk-fields")), "긴 칸 목록은 접혀 있음 (주보 그림만 보임)");
      // 주보 그림에서 글을 눌러 → 그 자리 큰 글씨 칸에 적고 → 엔터로 끝
      const tapField = async (f) => {
        let at = await pg.evaluate((id) => window.__bgWk.at(id), f.id); if (!at) return false;
        await pg.evaluate((y) => window.scrollBy(0, y - innerHeight / 3), at.y); await pg.waitForTimeout(250);
        at = await pg.evaluate((id) => window.__bgWk.at(id), f.id);
        if (PHONE) await pg.touchscreen.tap(at.x, at.y); else await pg.mouse.click(at.x, at.y);
        await pg.waitForTimeout(300);
        return (await pg.evaluate(() => window.__bgWk.open())) === f.id;
      };
      const typeIn = async (f, text) => {
        if (!(await tapField(f))) return false;
        await pg.fill(".ied textarea", text); if (!edited.length) await shot("2b-그림에서고치기");
        await pg.keyboard.press("Enter");
        if (/\n/.test(text)) await pg.keyboard.press("Enter");   // 여러 줄: 빈 줄에서 엔터 한 번 더 = 끝
        await pg.waitForTimeout(300);
        return !(await pg.isVisible(".ied")) && (await pg.evaluate((id) => window.__bgWk.vals()[id], f.id)) === text;
      };
      for (const [i, f] of pick.entries()) { const t = `고친 글${i + 1}` + (/\n/.test(f.sample) ? "\n둘째 줄" : ""); ok(await typeIn(f, t), `그림에서 '${f.name}' 눌러 적고 엔터로 끝`); edited.push(f.name); }   // 칸에 들어가는 길이 (넘치면 앱이 경고)
      const im = F.find((f) => f.kind === "img");
      if (im) { ok(await tapField(im), `그림에서 사진 '${im.name}' 누름`); await pg.setInputFiles(".ied input[type=file]", { name: "새사진.png", mimeType: "image/png", buffer: Buffer.from(RED, "base64") }); await pg.waitForTimeout(1200); edited.push(im.name); }
      // 공란에 남은 표시·직분(* … 집사)까지 칸에 들어가 있어 비우면 아무것도 안 남는지
      for (const want of ch.expectClear || []) {
        const f = F.find((x) => sqz(x.sample).startsWith(sqz(want)));
        ok(f && await typeIn(f, ""), `'${want}' 칸 비우기`); if (f) { cleared.push(f); edited.push(f.name); }
      }
      // 헌금처럼 줄마다 늘어선 칸은 모두 같은 너비
      if (ch.expectEven) { const ws = ch.expectEven.map((n) => (F.find((f) => f.name === n) || {}).w || 0); ok(ws.every((w) => w > 0 && Math.abs(w - ws[0]) < 1.5), `같은 너비: ${ch.expectEven.join("·")} (${ws.map(Math.round).join("/")})`); }
      ok(edited.length >= 1, "고친 칸: " + edited.join(", "));
      await pg.waitForTimeout(800);
    }
    // ②-0 한글 주보: 안 고치고 한 번 만들고 → 아무 글(교회 소식)이나 눌러 고친 뒤 다시 만들어 → 고친 줄만 바뀌었는지
    let pdfA = null;
    if (!bg && ch.kind === "hwp" && ch.editText && ch.editText.length) {
      const m0 = C.made.length; await pg.click("#make"); await waitFor(() => C.made.length > m0, 240000, 1000); await pg.waitForTimeout(1500); pdfA = C.madePdf.at(-1);
      for (const [from, to] of ch.editText) {
        await pg.evaluate((t) => window.__hx.at(t), from); await pg.waitForTimeout(300);
        const at = await pg.evaluate((t) => window.__hx.at(t), from);
        if (at) { if (PHONE) await pg.touchscreen.tap(at.x, at.y); else await pg.mouse.click(at.x, at.y); }
        ok(at && await pg.waitForSelector("#hx-pop:not([hidden])", { timeout: 15000 }).then(() => true, () => false), `한글 주보: '${from}' 눌러 고치기 창 열림`);
        const box = (await pg.isVisible("#hx-area")) ? "#hx-area" : "#hx-val", v0 = await pg.inputValue(box);
        ok(v0.includes(from), "고칠 글: " + v0.slice(0, 30));
        await pg.fill(box, v0.replace(from, to)); await pg.click("#hx-ok"); await pg.waitForTimeout(2500);
        edited.push("한글:" + to);
      }
    }
    const n0 = C.made.length; await pg.click("#make");
    ok(await waitFor(() => C.made.length > n0, 180000, 1000), "주보 만들기 → PDF 저장");
    await pg.waitForTimeout(2000);
    const b = (C.tree().bulletins || {})[DATE], vals = Object.values((b && b.values) || {});
    ok(vals.some((v) => v[0] === "#txt") && b.pdfUrl, "주보 글(#txt)·PDF 주소 저장");
    // ②-2 인쇄 PDF = 원본(배경 PDF) 그대로, 고친 칸 자리만 바뀜
    if (bg && ch.kind === "pdf" && C.madePdf.at(-1)) {
      const r = await pg.evaluate(async ([made, clr]) => {
        const BG = await import("./js/bgform.js"), u8 = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
        const A = await BG.openPdf(window.__bgWk.bg()), B = await BG.openPdf(u8(made)), F = window.__bgWk.fields(), V = window.__bgWk.vals();
        // 바탕 글이 없는 칸(두 PDF 비교로 찾은 칸)은 늘 그림, 가리고 얹는 칸은 고쳤을 때만
        const draws = F.filter((f) => f.kind === "img" ? !!V[f.id] : f.keep ? !BG.unchanged({ sample: f.sample }, V[f.id]) : f.cover || !!String(V[f.id] || "").trim());
        const out = { pages: A.pages.length === B.pages.length, outside: 0, edited: {}, ink: {} };
        for (let i = 0; i < A.pages.length; i++) {
          const W = 1000, ca = await BG.pageImage(A, i, W), cb = await BG.pageImage(B, i, W), k = W / A.pages[i].w;
          const da = ca.getContext("2d").getImageData(0, 0, ca.width, ca.height).data, db = cb.getContext("2d").getImageData(0, 0, cb.width, cb.height).data;
          const rects = draws.filter((f) => f.page === i).map((f) => ({ f, x0: (f.box.x - 4) * k, y0: (f.box.y - 4) * k, x1: (f.box.x + f.box.w + 4) * k, y1: (f.box.y + f.box.h + 4) * k }));
          for (const f of clr.filter((f) => f.page === i)) {   // 비운 칸: 그 자리에 어두운 점이 없어야 (남은 '*', '집사' 없음)
            let n = 0; for (let y = Math.floor(f.box.y * k); y < (f.box.y + f.box.h) * k; y++) for (let x = Math.floor(f.box.x * k); x < (f.box.x + f.box.w) * k; x++) { const j = (y * cb.width + x) * 4; if (db[j] + db[j + 1] + db[j + 2] < 300) n++; }
            out.ink[f.name] = n;
          }
          for (let y = 0; y < ca.height; y++) for (let x = 0; x < ca.width; x++) {
            const j = (y * ca.width + x) * 4, d = Math.abs(da[j] - db[j]) + Math.abs(da[j + 1] - db[j + 1]) + Math.abs(da[j + 2] - db[j + 2]);
            if (d < 60) continue;
            const inR = rects.filter((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
            if (!inR.length) { out.outside++; const o = out.ob = out.ob || {}; o[i] = o[i] ? [Math.min(o[i][0], x / k | 0), Math.min(o[i][1], y / k | 0), Math.max(o[i][2], x / k | 0), Math.max(o[i][3], y / k | 0)] : [x / k | 0, y / k | 0, x / k | 0, y / k | 0]; } else for (const r of inR) out.edited[r.f.name] = (out.edited[r.f.name] || 0) + 1;
          }
        }
        return out;
      }, [C.madePdf.at(-1), cleared]);
      for (const f of cleared) ok((r.ink[f.name] ?? 99) < 4, `비운 '${f.name}' 자리에 남은 글자 없음 (어두운 점 ${r.ink[f.name]})`);
      if (process.env.DEBUG) res.notes.push("다른 점 자리(pt): " + JSON.stringify(r.ob || {}));
      ok(r.pages && r.outside < 30, `인쇄 PDF: 고친 칸 밖은 원본 그대로 (다른 점 ${r.outside}개)`);
      for (const n of edited) ok((r.edited[n] || 0) > 20, `인쇄 PDF: 고친 '${n}' 자리가 바뀜`);
    }
    if (pdfA && C.madePdf.at(-1)) {
      const r = await pg.evaluate(async ([a, b]) => {
        const BG = await import("./js/bgform.js"), u8 = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
        const A = await BG.openPdf(u8(a)), B = await BG.openPdf(u8(b)), out = { pages: A.pages.length === B.pages.length, n: 0, pg: [], box: null };
        for (let i = 0; i < Math.min(A.pages.length, B.pages.length); i++) {
          const W = 1000, ca = await BG.pageImage(A, i, W), cb = await BG.pageImage(B, i, W);
          const da = ca.getContext("2d").getImageData(0, 0, ca.width, ca.height).data, db = cb.getContext("2d").getImageData(0, 0, cb.width, cb.height).data;
          let c = 0; const rows = new Set();
          for (let j = 0; j < da.length; j += 4) if (Math.abs(da[j] - db[j]) + Math.abs(da[j + 1] - db[j + 1]) + Math.abs(da[j + 2] - db[j + 2]) >= 60) { c++; rows.add((j / 4 / ca.width) | 0); }
          if (!c) continue;
          const ys = [...rows].sort((p, q) => p - q), bands = [[ys[0], ys[0]]];   // 바뀐 줄 띠
          for (const y of ys.slice(1)) { if (y - bands.at(-1)[1] <= 6) bands.at(-1)[1] = y; else bands.push([y, y]); }
          out.pg.push(i); out.n += c; out.bands = (out.bands || []).concat(bands.map(([p, q]) => (q - p + 1) / ca.height));
        }
        return out;
      }, [pdfA, C.madePdf.at(-1)]);
      const B = r.bands || [];
      ok(r.pages && r.n > 20 && B.length >= 1 && B.length <= ch.editText.length * 2 && B.every((h) => h < 0.04), `한글 주보 인쇄 PDF: 고친 줄만 바뀜 (바뀐 쪽 ${r.pg.map((i) => i + 1).join(",") || "없음"}, 바뀐 띠 ${B.length}곳 · 높이 ${B.map((h) => (h * 100).toFixed(1) + "%").join("/")})`);
    }
    if (SHOTS && C.madePdf.at(-1)) fs.writeFileSync(`${SHOTS}/${ch.id}-${edition}-made.pdf`, Buffer.from(C.madePdf.at(-1), "base64"));
    if (process.env.DEBUG) res.notes.push("주보 글:\n" + vals.filter((v) => v[0] === "#txt").map((v) => v[1]).join(""));
    await shot("3-만듦");

    // ③ [➡ 다음: 예배 PPT] → 주보에서 채우기
    await pg.locator("[data-next-deck]:visible").first().click();
    await pg.waitForURL(/edit\.html/, { timeout: 15000 }); await pg.waitForSelector("#app:not([hidden])"); await pg.waitForTimeout(3500);
    ok((await pg.inputValue("#date")) === DATE, "예배 PPT가 주보 날짜로 열림: " + await pg.inputValue("#date"));
    if (await pg.isHidden("#fb-done")) { await pg.click("#from-bul"); await waitFor(async () => !(await pg.isHidden("#fb-done")) || /읽지|없습니다|찾지 못/.test(await txt("#status") + await txt("#fb-sum")), 20000); }
    await pg.waitForTimeout(1500);
    const done = await txt("#fb-done");
    ok(!(await pg.isHidden("#fb-done")) && /채웠습니다/.test(done), "주보에서 채우기: " + (done || await txt("#fb-sum") || await txt("#status")).slice(0, 120));
    await shot("4-채움");
    const deck = ((C.tree().decks || {})[DATE] || {}), items = Object.values(deck.items || {});
    const hymns = items.filter((it) => it.type === "hymn").map((it) => String(it.no));
    const all = JSON.stringify(items).replace(/\s+/g, ""), has = (v) => all.includes(String(v).replace(/\s+/g, ""));
    const E = ch.expect || {};
    res.notes.push("채운 순서: " + items.map((it) => (it.section || "") + (it.type === "hymn" ? " " + it.no + "장" : it.type === "responsive" ? " " + it.no + "번" : it.title && it.title !== it.section ? " " + it.title : "") + (it.subtitle && !/^\d{4}-/.test(it.subtitle) ? " (" + it.subtitle + ")" : "")).join(" → "));
    if (E.hymns && E.hymns.length) ok(JSON.stringify(hymns) === JSON.stringify(E.hymns), `찬송 ${E.hymns.join("·")}장 (채움: ${hymns.join("·") || "없음"})`);
    if (E.prayer) ok(has(E.prayer), "기도 " + E.prayer);
    if (E.sermon) ok(has(E.sermon), "설교 제목 " + E.sermon);
    if (E.passage) ok(has(E.passage), "본문 " + E.passage);
    // 설교: 주보 설교 칸처럼 한 항목에 제목 + 작은 글씨(본문·설교자)
    if (E.preacher) { const sm = items.find((it) => /설\s*교|말\s*씀/.test(it.section || "") && it.type === "title"); ok(sm && String(sm.subtitle || "").replace(/\s+/g, "").includes(E.preacher.replace(/\s+/g, "")), `설교 항목 작은 글씨에 설교자 '${E.preacher}' (${sm ? sm.subtitle : "설교 항목 없음"})`); }
    if (E.noReading) ok(!items.some((it) => /성경\s*봉독/.test(it.section || "")), "주보에 없는 '성경봉독'을 따로 만들지 않음 (설교 칸에 본문)");

    // ④ ✔ 완성 → 발표자 화면
    await pg.click("#done");
    if (ok(await waitFor(() => /presenter\.html/.test(pg.url()), 120000), "✔ 완성 → 발표자 화면")) {
      await pg.waitForSelector("#app:not([hidden])", { timeout: 20000 }); await pg.waitForTimeout(2500);
      const cnt = await txt("#count");
      ok((await pg.inputValue("#date")) === DATE && parseInt(cnt) >= items.length, `발표자 화면 ${DATE} · ${cnt}`);
      await shot("5-발표자");
    }
  } catch (e) { ok(false, "멈춤: " + e.message.replace(/\x1b\[\d+m/g,"").split("\n").slice(0,8).join(" ").slice(0,500)); await shot("x-멈춤"); }
  ok(!res.errs.length, "화면 오류 0" + (res.errs.length ? ": " + [...new Set(res.errs)].slice(0, 3).join(" / ") : ""));
  await C.ctx.close();
  return res;
}

/* ---------- 돌리기 (교회마다 베이직·프로를 번갈아) ---------- */
const jobs = list.map((c, i) => [c, i % 2 ? "simple" : "full"]), results = [];
await Promise.all(Array.from({ length: Math.min(JOBS, jobs.length) }, async () => {
  while (jobs.length) { const [c, ed] = jobs.shift(); const t = Date.now(); const r = await runChurch(c, ed); r.sec = Math.round((Date.now() - t) / 1000); results.push(r);
    console.log(`${r.checks.every((x) => x.ok) ? "✓" : "✗"} ${c.id} (${ed === "simple" ? "베이직" : "프로"}, ${r.sec}초)`); }
}));
await browser.close(); srv.close();
results.sort((a, b) => a.id.localeCompare(b.id));
let md = `## 여러 교회 주보 · 한 주 흐름 시험 (${PHONE ? "핸드폰" : "컴퓨터"})\n\n| 교회 | 모양 | 모드 | 결과 | 실패한 곳 |\n|---|---|---|---|---|\n`;
for (const r of results) { const bad = r.checks.filter((x) => !x.ok); md += `| ${r.name} | ${r.shape} | ${r.edition === "simple" ? "베이직" : "프로"} | ${bad.length ? "✗" : "✓"} ${r.checks.length - bad.length}/${r.checks.length} | ${bad.map((x) => x.msg.replace(/\|/g, "/")).join("<br>")} |\n`; }
console.log("\n" + md);
for (const r of results) { console.log(`--- ${r.name} (${r.id})`); r.checks.forEach((x) => console.log((x.ok ? "  ✓ " : "  ✗ ") + x.msg)); r.notes.forEach((n) => console.log("  · " + n)); }
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
const failed = results.filter((r) => r.checks.some((x) => !x.ok));
console.log(failed.length ? `\n✗ ${failed.length}/${results.length} 교회 실패: ${failed.map((r) => r.name).join(", ")}` : `\n✓ ${results.length}개 교회 모두 통과`);
process.exit(failed.length ? 1 : 0);
