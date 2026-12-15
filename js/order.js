// 주보 → 예배 순서 읽기
//  1) 주보(한글·PPT)를 '눈에 보이는 줄' 글로 바꿈 (주보 화면이 만들 때·고칠 때 bulletins/{날짜}/values 의 "#txt"에 저장)
//  2) 그 글에서 예배마다(주일 낮·오후·수요·금요…) 순서 덩어리를 찾아
//  3) 줄마다 찬송 N장 / 성시교독 N번 / 성경봉독 장절 / 설교 제목 / 기도자 / 찬양 곡 → 예배 준비 항목으로
// 어느 교회 주보든 되도록, 정해진 자리 대신 '글'을 보고 알아봅니다.
import { parseRef, refLabel } from "./bible.js";

/* ---------- 1) 주보 → 줄 글 ---------- */
const DOTS = /[·…‥]{2,}|\.{3,}|(?:[·.]\s){3,}/g;
/**
 * 글자들 [{ch,x,y,w,hh,fs}] → 줄 글들. 쪽을 왼쪽·오른쪽 반으로 나눠(접는 주보) 반쪽마다 위에서 아래로.
 * 같은 높이의 글자를 한 줄로 모으고, 크게 떨어진 곳은 " | "로 나눔
 */
export function linesOf(chars, pageW, opt) { return rowsOf(chars, pageW, opt).map((r) => r.text); }
/** linesOf와 같은 줄 나눔, 줄마다 글자들도 함께: [{ text, cs }] (설교 원고를 주보 자리에 넣을 때 그 줄을 찾음) */
// opt.cols: 세로 단 나눔 x들(예: 3단 접기 [99, 198]). 없으면 쪽 가운데에서 반으로
// 글자에 sep: true(배경 방식의 칸 글)면 바로 옆 글과 " | "로 나눔 (칸과 칸이 붙어 '찬송찬송가 8장'이 되지 않게)
export function rowsOf(chars, pageW, opt = {}) {
  const cs = chars.filter((c) => c.ch && c.ch.trim() || c.ch === " ");
  if (!cs.length) return [];
  const W = pageW || Math.max(...cs.map((c) => c.x + c.w));
  const cuts = opt.cols || [W / 2], halves = Array.from({ length: cuts.length + 1 }, () => []);
  cs.forEach((c) => { const m = c.x + c.w / 2; let i = 0; while (i < cuts.length && m >= cuts[i]) i++; halves[i].push(c); });
  const out = [];
  for (const half of halves) {
    const rows = [];
    for (const c of half.sort((a, b) => a.y + a.hh / 2 - (b.y + b.hh / 2))) {
      const mid = c.y + c.hh / 2, r = rows.find((r) => Math.abs(r.mid - mid) < Math.max(3, Math.min(r.hh, c.hh) * 0.45));
      if (r) { r.cs.push(c); } else rows.push({ mid, hh: c.hh, cs: [c] });
    }
    rows.sort((a, b) => a.mid - b.mid);
    for (const r of rows) {
      const line = r.cs.sort((a, b) => a.x - b.x);
      let t = "", prev = null;
      for (const c of line) {
        if (prev) { const gap = c.x - (prev.x + prev.w); if (gap > Math.max(40, (c.fs || 13) * 3.5) || ((c.sep || prev.sep) && gap > (c.fs || 13) * 0.5)) t += " | "; else if (gap > (c.fs || 13) * 0.25 && !t.endsWith(" ") && c.ch !== " ") t += " "; }
        t += c.ch; prev = c;
      }
      t = t.replace(DOTS, " ··· ").replace(/\s+/g, " ").trim();
      if (t) out.push({ text: t, cs: line });
    }
  }
  return out;
}
/**
 * 파워포인트 주보 → 줄 글. 쪽마다 글상자를 세로 칸(가로 가운데가 겹치는 것)으로 묶어 왼쪽 칸부터, 칸 안에서는 위에서 아래로.
 * 순서 이름만 모인 글상자(묵도·찬송·성경…)와 그 오른쪽 값 글상자는 차례대로 짝지어 "찬송 ··· 31장" 한 줄로.
 * (이 컴퓨터 글꼴에 따라 줄이 달리 접혀도 같게: 그림 줄이 아니라 글상자의 글로 셈)
 * slides: [{ boxes: [{ x, y, w, h, rows: [글 줄(문단·줄바꿈마다)] }] }]
 */
export function pptText(slides) {
  const pages = [];
  for (const sl of slides) {
    const allBoxes = (sl.boxes || []).map((b) => ({ ...b, rows: (b.rows || []).map((t) => String(t || "").replace(/\s+/g, " ").trim()).filter(Boolean) }));
    const boxes = allBoxes.filter((b) => b.rows.length);
    const used = new Set(), units = [];
    for (const lb of boxes) {
      const labels = splitLabels(lb.rows.join(""));
      if (!labels || labels.length < 4) continue;
      const vb = boxes.filter((b) => b !== lb && !used.has(b) && b.x > lb.x + lb.w * 0.3 && b.x < lb.x + lb.w * 2.5 && overlapY(b, lb) > Math.min(b.h, lb.h) * 0.5 && !splitLabels(b.rows.join("")))
        .sort((a, b) => Math.abs(a.rows.length - labels.length) - Math.abs(b.rows.length - labels.length) || a.x - b.x)[0];
      if (!vb || Math.abs(vb.rows.length - labels.length) > 1) continue;
      used.add(lb); used.add(vb);
      units.push({ x: Math.min(lb.x, vb.x), y: Math.min(lb.y, vb.y), w: Math.max(lb.x + lb.w, vb.x + vb.w) - Math.min(lb.x, vb.x), text: labels.map((l, i) => `${l} ··· ${vb.rows[i] || ""}`) });
    }
    // 표 칸(한 줄 글상자들이 같은 높이에 맞붙어 있음): 맨 앞 칸이 순서 이름이면 한 줄 "이름 | 값 | 맡은이"로
    for (const b of boxes) {
      if (used.has(b) || b.rows.length !== 1 || !splitLabels(b.rows[0])) continue;
      const row = [b];
      for (;;) {
        const last = row[row.length - 1];
        const nx = allBoxes.filter((c) => !used.has(c) && !row.includes(c) && c.rows.length <= 2 && c.x >= last.x + last.w - 4 && c.x <= last.x + last.w + 8 && overlapY(c, last) > Math.min(c.h, last.h) * 0.6).sort((a, c) => a.x - c.x)[0];
        if (!nx) break; row.push(nx);
      }
      const full = row.filter((c) => c.rows.length);   // 빈 칸은 건너뜀
      if (full.length < 2) continue;
      row.forEach((c) => used.add(c));
      units.push({ x: b.x, y: b.y, w: row[row.length - 1].x + row[row.length - 1].w - b.x, text: [full.map((c) => c.rows.join(" ")).join(" | ")] });
    }
    for (const b of boxes) if (!used.has(b)) units.push({ x: b.x, y: b.y, w: b.w, text: b.rows });
    const cols = [];
    for (const u of units.sort((a, b) => a.w - b.w)) {
      const cx = u.x + u.w / 2, c = cols.find((c) => cx >= c.x0 && cx <= c.x1);
      if (c) c.us.push(u); else cols.push({ x0: u.x, x1: u.x + u.w, us: [u] });
    }
    cols.sort((a, b) => a.x0 - b.x0);
    pages.push(cols.flatMap((c) => c.us.sort((a, b) => a.y - b.y).flatMap((u) => u.text)).join("\n"));
  }
  return pages.join("\n\n");
}
const overlapY = (a, b) => Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
// 순서 이름 낱말 (긴 것부터 맞춤)
const LABEL_WORDS = ["폐회송", "파송찬송", "결단송", "축복송", "예배의부름", "묵도기원", "신앙고백", "사도신경", "성시교독", "교독문", "폐회찬송", "결단찬송", "봉헌찬송", "헌금찬송", "경배와찬양", "성경봉독", "말씀봉독", "대표기도", "목회기도", "봉헌기도", "헌금기도", "중보기도", "교회소식", "주기도문", "입례송", "헌금송", "묵도", "기원", "교독", "찬송", "찬양", "특송", "성경", "본문", "말씀", "설교", "기도", "봉헌", "헌금", "광고", "축도", "폐회", "송영", "환영", "인사", "축복"].sort((a, b) => b.length - a.length);
/** "묵도기원찬송성시교독신앙고백…" → ["묵도기원","찬송","성시교독",…]. 순서 이름만으로 된 글이 아니면 null */
export function splitLabels(text) {
  const q = String(text || "").replace(/[*＊❋※\s·.,:()\/]/g, ""); if (!q || q.length > 80) return null;
  const out = []; let i = 0;
  while (i < q.length) { const w = LABEL_WORDS.find((w) => q.startsWith(w, i)); if (!w) return null; out.push(w); i += w.length; }
  return out;
}

/** 한글 문서(rhwp) → 줄 글 (쪽 사이는 빈 줄) */
export async function hwpText(doc) {
  const { pageChars } = await import("./hwp.js");
  const pages = [];
  for (let pg = 0; pg < doc.pageCount(); pg++) pages.push(linesOf(pageChars(doc, pg)).join("\n"));
  return pages.join("\n\n");
}

/* ---------- 2) 예배 덩어리 ---------- */
// 예배 이름 줄: "주일 예배 오전 11시", "주일 오후예배 2시30분", "수요기도회", "금요 기도회 저녁 8시" …
const HEADS = [
  { room: "pm", re: /주일\s*(오후|저녁|밤)|오후\s*예배|저녁\s*예배|찬양\s*예배|오후\s*찬양/ },
  { room: "wed", re: /수요/ },
  { room: "fri", re: /금요|철야/ },
  { room: "am", re: /주일\s*(낮|오전|대|1부|2부|3부|공\s*예배)|주일\s*예배|낮\s*예배|오전\s*예배|대\s*예배/ },
];
const isHead = (line) => {
  const t = line.replace(/\s*\|\s*/g, " ");
  if (t.length > 40 || /···/.test(t)) return null;            // 순서 줄(점선)은 아님
  if (!/예배|기도회|찬양회/.test(t)) return null;
  if (/광고|소식|안내|후에|합니다|입니다|됩니다|바랍니다|\d+\.\s|[‘’“”"]/.test(t) || /^\s*(\d+\s*[).]|[①-⑳]|[-•※])/.test(t)) return null;   // 교회 소식 문장·번호 붙은 줄은 빼기
  if (/[:：]\s*(오전|오후|저녁|새벽|밤)?\s*\d{1,2}\s*[:시]/.test(t)) return null;   // "수요 기도회 : 저녁 7:30" 같은 모임 시간표
  for (const h of HEADS) if (h.re.test(t)) return h.room;
  return null;
};
// 예배 순서가 끝나는 줄: 다른 모임(새벽기도·교회학교…)이나 주보의 다른 칸
const STOP = /^(새벽|주중|교회\s*학교|주일\s*학교|중고등|청년부|봉사\s*위원|모임\s*안내|예배\s*안내|교회\s*소식|광고|헌금\s*자|향기로운|섬기는|다음\s*주|금주|이번\s*주\s*봉사|기도\s*제목)/;
/** 줄 글 → { am:[줄…], pm:[…], wed:[…], fri:[…] } . 예배 이름 줄 다음부터 다음 예배 이름·다른 칸까지 */
export function splitServices(text) {
  const lines = String(text || "").split("\n"), out = {};
  let cur = null, blank = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { if (++blank >= 2) cur = null; continue; }
    blank = 0;
    const h = isHead(line);
    if (h && !(out[h] && out[h].filter((l) => /···/.test(l)).length >= 2)) { cur = h; out[cur] = out[cur] || []; out[cur].head = line; continue; }
    // 다른 칸 제목(교회 소식·광고…)에서 멈춤. 단 '교회소식 | 인도자'처럼 순서 이름 + 값인 순서 줄은 멈추지 않음
    if (!/···/.test(line) && !isOrderRow(line) && STOP.test(squash(line).replace(/^[*＊※]/, "")) || (!h && isOtherHead(line))) { cur = null; continue; }
    // "❋표는 일어서서 드립니다" 같은 순서 끝 안내 줄: 이 뒤는 다른 칸 (순서 줄이 3개 넘게 모였을 때만)
    if (cur && /표는\s*(모두\s*)?일어서|일어서서\s*드립니다/.test(line) && out[cur].filter(isOrderRow).length >= 3) { cur = null; continue; }
    if (cur) out[cur].push(line);
  }
  if (!Object.keys(out).length) { const run = orderRun(lines); if (run) out.am = run; }   // 예배 이름 줄이 없는 주보(한 예배만): 순서 줄이 이어진 곳
  return out;
}
/** 순서 이름 + 값으로 된 줄인가 ("교회소식 | 인도자", "찬송 ··· 31장") */
const isOrderRow = (line) => { const p = parseLine(line); return !!(p && (p.rest || p.who)); };
/** 예배 이름 줄이 없을 때: 순서 줄(이름표 + 값)이 4개 이상 이어진 가장 긴 곳 (사이에 모르는 줄 2개까지) */
function orderRun(lines) {
  let best = null, cur = null, gap = 0;
  for (const raw of lines) {
    const line = raw.trim(); if (!line) continue;
    if (isOrderRow(line)) { if (!cur) cur = []; cur.push(line); gap = 0; if (!best || cur.filter(isOrderRow).length > best.filter(isOrderRow).length) best = cur; continue; }
    if (cur && ++gap <= 2) { cur.push(line); continue; }
    cur = null; gap = 0;
  }
  return best && best.filter(isOrderRow).length >= 4 ? best : null;
}
const isOtherHead = (line) => line.length <= 30 && !/···/.test(line) && /(예배|기도회)\s*$|(예배|기도회)\s*[(（]/.test(line) && /새벽|학교|부\s*예배|청년|중고등|유년|영아/.test(line);
/** 교회 소식 칸 (교회소식 줄 다음의 번호 붙은 줄들) → 화면용 글 */
export function newsOf(text) {
  const lines = String(text || "").split("\n"); let on = false; const out = [];
  for (const raw of lines) {
    const line = raw.trim(), sq = squash(line);
    if (!on) { if (sq.length <= 10 && /(교회소식|광고|알림)$/.test(sq)) on = true; continue; }
    if (!line) { if (out.length) break; continue; }
    if (out.length > 30 || isHead(line) || /^(향기로운|헌금|봉사위원|모임안내|제\d+권)/.test(sq)) break;
    out.push(line.replace(/\s*\|\s*/g, " "));
  }
  return out.join("\n");
}

/** 예배 덩어리 가운데 실제 순서를 알아본 것만 { am:[…], … } (모임 시간표 같은 것은 빼기) */
export function usableServices(services) {
  const out = {};
  for (const [k, lines] of Object.entries(services || {})) if (itemsFromLines(lines).notes.length >= 2) out[k] = lines;
  return out;
}

/* ---------- 3) 줄 → 항목 ---------- */
// 순서 이름 → 화면 종류
const NAMES = [
  [/묵\s*도|예배\s*의?\s*부름|입례/, "title"],
  [/신앙\s*고백|사도\s*신경/, "creed"],
  [/성\s*시\s*교\s*독|교\s*독\s*문|교\s*독/, "responsive"],
  [/찬\s*송/, "hymn"],
  [/찬\s*양|특\s*송|헌\s*금\s*송/, "song"],
  [/성\s*경\s*봉\s*독|성\s*경|본\s*문|말씀\s*봉독/, "bible"],
  [/설\s*교|말\s*씀/, "sermon"],
  [/기\s*도|대\s*표\s*기\s*도|목\s*회\s*기\s*도|헌\s*금\s*기\s*도/, "prayer"],
  [/광\s*고|교\s*회\s*소\s*식/, "news"],
  [/헌\s*금|봉\s*헌/, "title"],
  [/축\s*도|주\s*기\s*도\s*문|폐\s*회|송\s*영|환\s*영|인\s*사|교\s*제/, "title"],
];
const squash = (s) => String(s || "").replace(/\s+/g, "");
/** 글자마다 띄어 쓴 이름표·사람 이름을 붙임: "대 표 기 도" → "대표기도", "류 우 진 목 사" → "류우진 목사", "다 같 이" → "다같이" */
export function tidy(s) {
  let t = String(s || "").replace(/^[\u0000-\u001f\ue000-\uf8ff*＊❋✻✱✲✳※◎●○•†]+\s*/, "").replace(/(?<![가-힣])((?:[가-힣] ){1,}[가-힣])(?![가-힣])/g, (m) => m.replace(/ /g, ""));
  t = t.replace(/\s*,\s*/g, ", ").replace(/([가-힣]{2,4})(목사|장로|권사|집사|전도사|강도사|선교사)(?=$|\s)/g, "$1 $2");
  return t.trim();
}
const PEOPLE = /(목사|장로|권사|집사|전도사|강도사|선교사|성도|형제|자매|청년|인도자|다\s*같\s*이|회\s*중|일\s*동|찬양대|성가대)/;

/** 순서 한 줄 → { label, kind, rest, who } . "찬 양 ··· 438장 [내 주 되신 주를] ··· 다같이" */
export function parseLine(line) {
  let parts = line.split(/\s*(?:···|\|)\s*/).map((s) => tidy(s).replace(/^[:：]\s*/, "")).filter(Boolean);
  const c = parts[0] && parts[0].match(/^([가-힣 ,]{1,10}?)\s*[:：]\s+(.+)$/);   // "설교 : 이상후 목사"
  if (c) parts = [c[1].trim(), c[2].trim(), ...parts.slice(1)];
  if (parts.length < 1) return null;
  // 이름과 값 사이가 조금만 떨어진 주보(파워포인트 PDF 등): "성 시 교 독 21. 시편 34편" → 이름 "성시교독" + 값
  // "설교 큰 은혜 | 이용세 목사"(이름과 제목은 붙고 설교자만 떨어짐)도: 첫 칸 전체가 이름이 아니면 앞 낱말 이름을 떼어 냄
  if (parts.length === 1 || !splitLabels(parts[0])) {
    const m = parts[0].match(/^(\S{1,8})\s+(.+)$/);
    if (m && splitLabels(m[1]) && (!splitLabels(m[2]) || /^(사도|니케아)신경$/.test(squash(m[2])))) parts = [m[1], m[2], ...parts.slice(1)];   // "묵도 기원"처럼 이름 두 개는 그대로
  }
  let label = parts[0], i = 1;
  const hit = NAMES.find(([re]) => re.test(squash(label)) && squash(label).length <= 8);
  if (!hit) return null;
  const rest = parts.slice(i), who = [];
  // "씨 뿌리는 비유 이용세 목사"처럼 제목 끝에 붙은 '이름 직분'은 떼어 냄
  const tail = rest.length && rest[rest.length - 1].match(/^(.+\S)\s+([가-힣]{2,4}\s?(?:목사|전도사|강도사|선교사|장로|권사|집사))$/);
  if (tail) rest.splice(rest.length - 1, 1, tail[1], tail[2]);
  // "220 장 다같이"·"64장 인도자"처럼 값 끝에 붙은 '다같이·인도자·회중' 등도 떼어 냄 (값이 통째로 사람으로 빠져 찬송 번호를 잃던 문제)
  const tail2 = !tail && rest.length && rest[rest.length - 1].match(/^(.*\S)\s+(다\s*같\s*이|회\s*중|인도자|일\s*동|찬양대|성가대)$/);
  if (tail2) rest.splice(rest.length - 1, 1, tail2[1], tail2[2]);
  // 끝쪽 사람 이름·'다같이'는 who로
  while (rest.length && (PEOPLE.test(rest[rest.length - 1]) || /^[가-힣]{2,4}$/.test(rest[rest.length - 1]) && rest.length > 1)) who.unshift(rest.pop());
  return { label, kind: hit[1], rest: rest.join(" "), who: who.join(" "), parts: rest };
}
const hymnNo = (s) => { const m = String(s).match(/(\d{1,3})\s*장/) || String(s).match(/^(\d{1,3})(?!\d|:)/); return m ? +m[1] : 0; };
const respNo = (s) => { const m = String(s).match(/(\d{1,3})\s*번/) || String(s).match(/(?:^|\s)(\d{1,3})(?!\d|:)/); return m ? +m[1] : 0; };
const cleanTitle = (s) => {
  let t = String(s || "").replace(/^\d{1,3}\s*장\s*/, "").replace(/\s*[(（][^)）]*절[^)）]*[)）]/g, "").replace(/^[\s.,:\-–]+/, "").trim();
  const m = t.match(/^[\[「『"'‘“(（](.*)[\]」』"'’”)）]$/); if (m) t = m[1].trim();   // 감싼 괄호·따옴표만 벗김 ("감사절(1)"은 그대로)
  return t;
};
/** "1.전능하신 나의 주 하나님은 2.주 예수 사랑 기쁨" → [[1,"전능하신 나의 주 하나님은"],[2,"주 예수 사랑 기쁨"]] (번호 붙은 찬양 목록 줄) */
function numberedSongs(line) {
  if (/···/.test(line) || !/^\s*\d{1,2}\s*[.)]\s*\S/.test(line)) return null;
  const out = []; for (const m of line.replace(/\s*\|\s*/g, " ").matchAll(/(\d{1,2})\s*[.)]\s*(.+?)(?=\s+\d{1,2}\s*[.)]\s*\S|$)/g)) out.push([+m[1], tidy(m[2])]);
  return out.length ? out : null;
}

/**
 * 예배 덩어리 줄들 → 예배 준비 항목들. room: 방 이름(표지), date
 * 모르는 줄은 건너뜀. 돌려줌 { items, notes:[알아본 줄 요약] }
 */
const tidyRef = (s) => String(s).replace(/[(（][^)）]*[)）]/g, "").replace(/\s+/g, " ").trim();
/** 절이 빠진 장절(예: 줄이 접혀 ":1~12"가 다음 줄로 감)을 다음 줄이나 주보 전체에서 같은 책·장으로 찾아 채움 */
function fullerRef(r, rest, next, all) {
  if (!r || r.v) return r;
  const same = (x) => x && x.book === r.book && x.ch === r.ch && x.v;
  const joined = parseRef(rest + (next || "")); if (same(joined)) return joined;
  for (const l of all || []) { const x = parseRef(l); if (same(x)) return x; }
  return r;
}
/**
 * 줄이 접혀 다음 줄로 넘어간 설교·성경봉독 칸 잇기. 이름표 줄의 값이 사람 이름뿐(또는 비었)고 다음 줄들이 이름표 없는 짧은 줄이면 한 줄로:
 *   "설교 | 이용세 목사" + "막4:1~10" + "더 큰 은혜를 위하여" → "설교 | 이용세 목사 | 막4:1~10 | 더 큰 은혜를 위하여"
 * (점선 ··· 순서 줄처럼 한 줄에 다 적힌 주보는 그대로)
 */
const wrapped = new Set();
function joinWrapped(lines) {
  const out = [];
  let open = -1, n = 0;
  for (const raw of lines) {
    const line = String(raw || "").trim();
    const p = line && !numberedSongs(line) ? parseLine(line) : null;
    if (p) {
      // 칸 가운데 세로로 맞춘 이름표: 설교자 줄이 '설교' 이름표 줄보다 위에 찍힌 주보 ("이용세 목사" / "설교" / "약4:1~10" / 제목)
      const prev = out.length ? out[out.length - 1] : "";
      if (p.kind === "sermon" && !p.rest && !p.who && prev && prev.length <= 14 && PEOPLE.test(prev) && !parseLine(prev) && !numberedSongs(prev)) {
        out.pop(); open = out.length; n = 0; out.push(`${line} | ${prev}`); continue;
      }
      open = (p.kind === "sermon" || p.kind === "bible") && !/···/.test(line) && (!p.rest || p.kind === "sermon" && !parseRef(p.rest) && p.rest.length <= 12) ? out.length : -1; n = 0;
      // 이을 줄은 '이름 | 값' 꼴로 (이름과 값 사이가 좁아 한 덩어리로 읽힌 줄: "설교 이용세 목사" → "설교 | 이용세 목사")
      const m = open >= 0 && line.match(new RegExp("^([*＊※]?\\s*" + [...squash(p.label)].join("\\s*") + ")\\s+([^|]+?)\\s*(\\|.*)?$"));
      out.push(m ? `${m[1]} | ${m[2]}${m[3] ? " " + m[3] : ""}` : line); continue;
    }
    if (open >= 0 && n < 3 && line && line.length <= 40 && !/^[*＊※]|표는|일어서|예배|기도회|[①-⑳]|^\d+\s*[.)]/.test(line) && (n || !/^[A-Za-z' ]+$/.test(line))) {
      out[open] = out[open] + " | " + line; wrapped.add(out[open]); n++; continue;
    }
    out.push(line); open = -1;
  }
  return out;
}
/** 옆 단의 글(교회 소식 등)이 같은 높이라 순서 줄 앞에 붙은 줄: "2. 송구영신 예배는… | * 찬송 370 장 다같이" → "* 찬송 370 장 다같이"
 *  (줄 전체는 순서로 읽히지 않는데 ' | ' 뒤 부분이 순서 줄로 읽힐 때만) */
function dropSideText(line) {
  const l = String(line || ""); if (!/\|/.test(l) || parseLine(l)) return l;
  const parts = l.split(/\s*\|\s*/);
  for (let k = 1; k < parts.length; k++) { const rest = parts.slice(k).join(" | "); if (parseLine(rest)) return rest; }
  return l;
}
export function itemsFromLines(lines, { title = "", date = "", news = "", all = null } = {}) {
  const items = [{ section: "예배 전", type: "cover", title, subtitle: date }], notes = [];
  let lastSermonRef = null, preacher = "";
  const songs = (lines || []).flatMap((l) => numberedSongs(l) || []).sort((a, b) => a[0] - b[0]);
  lines = joinWrapped((lines || []).map(dropSideText));
  for (const [li, line] of lines.entries()) {
    if (numberedSongs(line)) continue;
    const p = parseLine(line); if (!p) continue;
    if (wrapped.has(line)) p.wrapped = true;
    const sec = p.label.slice(0, 20);
    if (p.kind === "sermon" && !p.rest && p.who && !/···/.test(line)) { preacher = p.who; continue; }   // "설교 : 이상후 목사" (설교자 안내 줄)
    if (p.kind !== "responsive" && p.kind !== "hymn" && p.kind !== "song" && /^\d{1,3}\s*장/.test(p.rest)) p.kind = "hymn";   // "봉헌 ··· 310장"
    if (p.kind === "song" && !p.rest && songs.length) {   // "경배와 찬양" + 위아래 번호 붙은 곡 목록
      for (const [, t] of songs.splice(0)) { items.push({ section: sec, type: "gospel", title: cleanTitle(t) }); notes.push(`${sec}: ${cleanTitle(t)}`); }
      continue;
    }
    const who = p.who.replace(/\s*다\s*같\s*이\s*/, "").trim();
    if (p.kind === "hymn") {
      const no = hymnNo(p.rest);
      if (no) { items.push({ section: sec, type: "hymn", no, title: cleanTitle(p.rest.replace(/^.*?\d{1,3}\s*장/, "")) }); notes.push(`${sec}: 찬송가 ${no}장`); continue; }
      if (p.rest) { items.push({ section: sec, type: "gospel", title: cleanTitle(p.rest) }); notes.push(`${sec}: ${cleanTitle(p.rest)}`); }
      continue;
    }
    if (p.kind === "song") {
      const no = hymnNo(p.rest);
      if (/\d{1,3}\s*장/.test(p.rest) && no) { items.push({ section: sec, type: "hymn", no, title: cleanTitle(p.rest.replace(/^.*?\d{1,3}\s*장/, "")) }); notes.push(`${sec}: 찬송가 ${no}장`); }
      else if (p.rest) for (const t of p.rest.split(/\s*[,/]\s*/).map(cleanTitle).filter(Boolean)) { items.push({ section: sec, type: "gospel", title: t }); notes.push(`${sec}: ${t}`); }   // "십자가 그 사랑, 말씀 앞에서" → 두 곡
      else items.push({ section: sec, type: "title", title: sec, subtitle: who });
      continue;
    }
    if (p.kind === "responsive") {
      const no = respNo(p.rest);
      if (no) { items.push({ section: sec, type: "responsive", no, title: cleanTitle(p.rest.replace(/^.*?\d{1,3}\s*번?/, "")) }); notes.push(`${sec}: 성시교독 ${no}번`); }
      else items.push({ section: sec, type: "title", title: sec, subtitle: p.rest });
      continue;
    }
    if (p.kind === "bible") {
      const r = fullerRef(parseRef(p.rest), p.rest, lines[li + 1], all || lines);
      // 절을 끝내 못 읽었는데 주보 글에 숫자가 더 있으면 주보 글 그대로 (읽지 못한 꼴이라도 '고린도후서 7'로 줄이지 않음)
      const label = r && !r.v && (p.rest.match(/\d+/g) || []).length > 1 ? tidyRef(p.rest) : refLabel(r);
      if (r) { lastSermonRef = r; items.push({ section: sec, type: "text", title: label, body: "" }); notes.push(`${sec}: ${label}`); }
      else items.push({ section: sec, type: "title", title: p.rest || sec, subtitle: who });
      continue;
    }
    if (p.kind === "sermon" && p.wrapped) {   // 여러 줄로 적은 설교 칸: "설교 | 이용세 목사 | 막4:1~10 | 더 큰 은혜를 위하여"
      let r = null, w = [], t = [];
      // 제목은 글자 사이 띄어쓰기를 붙이지 않은 원래 글로 ("더 큰 은혜를 위하여"가 "더큰 …"이 되지 않게)
      const raw = line.split(/\s*(?:···|\|)\s*/).slice(1).map((x) => x.trim()).filter(Boolean)
        .flatMap((x) => { const m = x.match(/^(.+\S)\s+([가-힣]{2,4}\s?(?:목사|전도사|강도사|선교사|장로|권사|집사))$/); return m && !/\d/.test(m[1]) ? [m[1], m[2]] : [x]; });   // "씨 뿌리는 비유 이용세 목사"

      for (const x0 of raw) {
        const x = PEOPLE.test(tidy(x0)) && tidy(x0).length <= 12 ? tidy(x0) : x0;
        const rx = !r && /\d/.test(x) ? parseRef(x) : null;
        if (rx) { r = rx; const out = cleanTitle(x.replace(/[(（]?[1-3]?\s?[가-힣A-Za-z]+\.?\s*\d+\s*[:장]\s*[\d~∼～\-,\s절]*[)）]?/, "")); if (out) t.push(out); }
        else if (PEOPLE.test(x) && x.length <= 12) w.push(x);
        else t.push(x);
      }
      const title = cleanTitle(t.join(" ")) || "설교", wh = w.join(" ").replace(/\s*다\s*같\s*이\s*/, "").trim() || preacher;
      // 주보처럼 한 칸에: 설교 제목 + 작은 글씨 '본문 · 설교자' (성경봉독 줄이 따로 없는 주보는 성경봉독을 따로 만들지 않음)
      const sub = [r && !lastSermonRef ? refLabel(r) : "", wh].filter(Boolean).join(" · ");
      items.push({ section: sec, type: "title", title, subtitle: sub }); notes.push(`${sec}: ${title}${sub ? " · " + sub : ""}`);
      continue;
    }
    if (p.kind === "sermon") {
      const r = parseRef(p.rest);
      const t = cleanTitle(p.rest.replace(/[(（][^)）]*\d+:\d+[^)）]*[)）]/, "")) || "설교";
      const sub = [r && !lastSermonRef ? refLabel(r) : "", who || preacher].filter(Boolean).join(" · ");
      items.push({ section: sec, type: "title", title: t, subtitle: sub }); notes.push(`${sec}: ${t}${sub ? " · " + sub : ""}`);
      continue;
    }
    if (p.kind === "prayer") { items.push({ section: sec, type: "title", title: sec, subtitle: [p.rest, who].filter(Boolean).join(" ") }); notes.push(`${sec}: ${[p.rest, who].filter(Boolean).join(" ") || "-"}`); continue; }
    if (p.kind === "creed") { items.push({ section: sec, type: "title", title: sec, subtitle: p.rest && !/다\s*같\s*이/.test(p.rest) ? p.rest : "" }); continue; }
    if (p.kind === "news") { items.push(news ? { section: sec, type: "text", title: "교회 소식", body: news } : { section: sec, type: "title", title: "교회 소식" }); continue; }
    items.push({ section: sec, type: "title", title: sec, subtitle: [p.rest, who].filter(Boolean).join(" ") });
  }
  items.push({ section: "예배 후", type: "logo" });
  return { items, notes };
}

/* ---------- 4) 점검·보여 주기 ---------- */
const ROOM_LABEL = { am: "주일 낮 예배", pm: "주일 오후·저녁 예배", wed: "수요기도회", fri: "금요기도회" };
/** 항목들 → 한 줄 요약 ("찬송 36장 → 성시교독 21번 → 대표기도 (이미자 권사) → …") */
export function itemsSummary(items) {
  return (items || []).filter((it) => it.type !== "cover" && it.type !== "logo").map((it) => it.type === "hymn" ? `${it.section} ${it.no}장` : it.type === "responsive" ? `${it.section} ${it.no}번` : it.type === "gospel" ? `${it.section} ‘${it.title}’` : it.type === "text" && it.title !== "교회 소식" ? `${it.section} ${it.title}` : it.type === "title" && it.title !== it.section && !/^교회\s*소식$/.test(it.title) ? `${it.section} ‘${it.title}’${it.subtitle ? ` (${it.subtitle})` : ""}` : it.subtitle ? `${it.title} (${it.subtitle})` : it.title).join(" → ");
}
/**
 * 주보 글 → 예배 PPT가 읽을 순서 (예배마다). 예배 준비의 [주보에서 채우기]와 똑같은 방법.
 * 돌려줌 { services: [{ key, name, head, items, notes, summary }], why } — 못 읽으면 services 빈 배열, why = 까닭
 */
export function readOrder(text) {
  const t = String(text || ""), all = t.split("\n"), news = newsOf(t);
  const sv = usableServices(splitServices(t));
  const services = Object.entries(sv).map(([key, lines]) => { const r = itemsFromLines(lines, { all, news }); return { key, name: ROOM_LABEL[key] || key, head: lines.head || "", items: r.items, notes: r.notes, summary: itemsSummary(r.items) }; });
  let why = "";
  if (!services.length) {
    const hangul = (t.match(/[가-힣]/g) || []).length;
    why = hangul < 20 ? "주보에서 글자를 읽지 못했습니다. 사진(그림)으로 된 PDF이거나 글자가 깨진 PDF입니다. 한글·파워포인트에서 [PDF로 저장]한 파일을 올려 주세요."
      : "주보 글은 읽었지만 예배 순서를 찾지 못했습니다. 예배 이름(예: 주일 낮 예배)과 순서 이름(묵도·찬송·기도·설교…)이 글자로 들어 있는지 봐 주세요.";
  }
  return { services, why };
}
