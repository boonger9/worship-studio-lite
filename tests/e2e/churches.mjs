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
const PNG = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAEklEQVR4nGP4TyJgGNUwKDQAALtPrmBp03xDAAAAAElFTkSuQmCC";
const hymnFiles = Array.from({ length: 645 }, (_, i) => ({ id: "H" + (i + 1), name: String(i + 1).padStart(3, "0") + ".jpg", mime: "image/jpeg", dir: "" }));
const respFiles = Array.from({ length: 140 }, (_, i) => ({ id: "R" + (i + 1), name: "교독문" + String(i + 1).padStart(3, "0") + ".jpg", mime: "image/jpeg", dir: "" }));

/** 교회 하나: 가짜 데이터베이스·가짜 드라이브 다리(Apps Script)를 가진 새 브라우저 */
async function newChurch(ch, edition) {
  const ctx = await browser.newContext(PHONE ? { ...devices["Pixel 7"] } : { viewport: { width: 1300, height: 950 } });
  const store = new Map(), made = [];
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
      case "saveBulletinFiles": made.push(b.date); return J({ name: b.date + " 주보.pdf", url: "https://drive.google.com/file/d/PDF" + made.length + "/view", id: "PDF" + made.length });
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
  return { ctx, made, tree: () => tree, tpl };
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
      let tries = 0;
      const tapUnit = async (any) => {
        // 예배 순서 줄은 건드리지 않음(시험이 순서 읽기를 바꾸지 않게): 순서 이름이 없는 글
        const us = (await pg.evaluate(() => window.__bgEd.units())).filter((u) => any || u.sample.length >= 2 && !/찬|송|기도|교독|설교|말씀|성경|본문|예배|축도|봉헌|신앙|묵|부름|광고|소식|헌금|·/.test(u.sample)); if (!us.length) return null;
        const u = us[Math.floor(us.length / 2) + tries]; if (!u) return null;
        await pg.evaluate(([x, y]) => { const b = document.getElementById("ed-pages"); b.scrollLeft += x - innerWidth / 2; b.scrollTop += y - innerHeight / 3; }, [u.x, u.y]); await pg.waitForTimeout(200);
        const v = (await pg.evaluate(() => window.__bgEd.units())).find((x) => x.sample === u.sample); if (!v) return null;
        if (PHONE) await pg.touchscreen.tap(v.x, v.y); else await pg.mouse.click(v.x, v.y);
        await pg.waitForTimeout(250); return v;
      };
      if (await pg.evaluate(() => window.__bgEd.units().length >= 2)) {
        const n0 = (await pg.evaluate(() => window.__bgEd.fields())).length;
        const u1 = await tapUnit();
        await shot("물음");
        ok(u1 && await pg.isVisible("#tapq"), "점선 글 누르면 '매주 바뀜 / 고정' 물음" + (u1 ? ": " + u1.sample.slice(0, 16) : ""));
        await pg.click("#tq-var"); await pg.waitForTimeout(200);
        ok((await pg.evaluate(() => window.__bgEd.fields())).length === n0 + 1 && await pg.isVisible("#fp-chips"), "매주 바뀜 → 칸이 되고 이름 고르기가 나옴");
        await pg.click('#fp-chips [data-chip="헌금"]'); await pg.waitForTimeout(200); await shot("이름");
        ok(/^헌금/.test(await pg.evaluate(() => window.__bgEd.sel())), "이름 고르기: " + await pg.evaluate(() => window.__bgEd.sel()));
        await pg.click("#fp-ok");
        let u2 = null; for (tries = 1; tries < 5; tries++) { u2 = await tapUnit(true); if (u2 && await pg.isVisible("#tapq")) break; if (await pg.isVisible("#fp")) await pg.click("#fp-ok"); u2 = null; }
        if (u2) await pg.click("#tq-fix");
        ok(await pg.evaluate(() => window.__bgEd.fixed()) >= 1 && (await pg.evaluate(() => window.__bgEd.fields())).length === n0 + 1, "고정 → 칸은 그대로, 점선 사라짐");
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
    const n0 = C.made.length; await pg.click("#make");
    ok(await waitFor(() => C.made.length > n0, 180000, 1000), "주보 만들기 → PDF 저장");
    await pg.waitForTimeout(2000);
    const b = (C.tree().bulletins || {})[DATE], vals = Object.values((b && b.values) || {});
    ok(vals.some((v) => v[0] === "#txt") && b.pdfUrl, "주보 글(#txt)·PDF 주소 저장");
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
