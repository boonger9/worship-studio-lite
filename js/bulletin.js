// 주보: 교회의 원래 주보 문서(구글 문서·워드)를 틀로, {{표시}} 자리만 매주 바꿈
// 매주 채운 값은 Realtime Database bulletins/{날짜} = { tplId, values: [[이름, 값], ...], pdfUrl, at } (관리자만)
import { rtdb, ref, get, set } from "./firebase.js";
import { itemLabel } from "./deck.js";

export async function loadBulletin(date) {
  try { return (await get(ref(rtdb, "bulletins/" + date))).val(); } catch (e) { return null; }
}
export async function saveBulletin(date, data) {
  await set(ref(rtdb, "bulletins/" + date), { ...data, at: Date.now() });
}
/** date 이전에 마지막으로 만든 주보 (고정에 가까운 값을 이어 쓰려고) */
export async function previousBulletin(date) {
  const d = new Date(Date.parse(date));
  for (let i = 1; i <= 8; i++) {
    const id = new Date(d.getTime() - i * 7 * 864e5).toISOString().slice(0, 10);
    const b = await loadBulletin(id);
    if (b) return { date: id, ...b };
  }
  return null;
}

/** 줄을 여러 개 받을 칸인가 (광고·소식·기도제목 등) */
export const isLong = (name) => /광고|소식|기도제목|순서|안내|요약|말씀요약|본문내용|주간/.test(name);

const dateText = (date) => { const [y, m, d] = date.split("-"); return `${y}. ${m}. ${d}`; };
const norm = (s) => String(s || "").replace(/\s+/g, "");

/**
 * 예배 순서(덱)에서 알 수 있는 값으로 칸 채우기
 * 알 수 있는 이름: 날짜, 설교제목(제목·말씀), 설교자, 본문(성경), 대표기도(기도), 찬송1·찬송2…, 성시교독, 광고(교회소식), 복음송1…, 호수
 */
export function autoValues(fields, { date, items = [], prev = null }) {
  const by = (re) => items.find((it) => re.test(norm(it.section)));
  const sermon = by(/^(설교|말씀)$/) || items.find((it) => /설교|말씀/.test(it.section || "") && it.type === "title");
  const passage = by(/^(성경봉독|성경|본문)$/);
  const prayer = by(/^대표기도$|^기도$/);
  const notice = by(/광고|교회소식|소식/);
  const hymns = items.filter((it) => it.type === "hymn" && it.no);
  const gospels = items.filter((it) => it.type === "gospel" && it.title);
  const resp = items.find((it) => it.type === "responsive" && it.no);
  const prevMap = new Map((prev && prev.values) || []);
  const out = {};
  for (const f of fields) {
    const n = norm(f);
    let v;
    if (/^(날짜|주일|예배일|일자)$/.test(n)) v = dateText(date);
    else if (/^(년|연도)$/.test(n)) v = date.slice(0, 4);
    else if (/^월$/.test(n)) v = String(+date.slice(5, 7));
    else if (/^일$/.test(n)) v = String(+date.slice(8, 10));
    else if (/설교제목|^제목$|^말씀$|^설교$/.test(n)) v = sermon && sermon.title;
    else if (/설교자|^목사$|^강사$/.test(n)) v = sermon && sermon.subtitle;
    else if (/^(본문|성경|성경본문|봉독)$/.test(n)) v = passage && (passage.title || "");
    else if (/대표기도|^기도$|기도자/.test(n)) v = prayer && prayer.subtitle;
    else if (/^찬송(\d*)$/.test(n)) { const k = +(n.match(/^찬송(\d*)$/)[1] || 1); v = hymns[k - 1] ? `${hymns[k - 1].no}장` : undefined; }
    else if (/^(찬양|복음송)(\d*)$/.test(n)) { const k = +(n.match(/(\d*)$/)[1] || 1); v = gospels[k - 1] && gospels[k - 1].title; }
    else if (/성시교독|교독/.test(n)) v = resp ? itemLabel(resp).replace(/^성시교독\s*/, "") : undefined;
    else if (/광고|교회소식|소식/.test(n)) {
      const k = (n.match(/(\d+)$/) || [])[1];
      const lines = notice ? String(notice.body || "").split("\n").filter((l) => l.trim()) : [];
      v = notice ? (k ? (lines[+k - 1] || "").replace(/^\s*\d+[.)]\s+/, "") : notice.body) : undefined;   // 줄 번호는 틀에 이미 있음
    }
    else if (/호수|제호|^호$|요리문답|문답|주차/.test(n) && prevMap.get(f) && /\d+/.test(prevMap.get(f))) {   // 한 주에 하나씩 느는 번호
      const weeks = Math.round((Date.parse(date) - Date.parse(prev.date)) / (7 * 864e5));
      v = prevMap.get(f).replace(/\d+/, (x) => String(+x + weeks));
    }
    if (v === undefined || v === null || v === "") {
      // 예배 순서에 같은 이름의 순서가 있으면 그 내용 (예: {{봉헌}} → 봉헌 순서의 찬송 "122장")
      const same = items.find((it) => norm(it.section) === n.replace(/\d+$/, ""));
      if (same) v = same.type === "hymn" ? (same.no ? same.no + "장" : "") : same.type === "responsive" ? itemLabel(same).replace(/^성시교독\s*/, "")
        : same.type === "gospel" ? same.title : same.type === "title" ? (same.subtitle || same.title) : same.type === "text" ? same.title : "";
    }
    if (v === undefined || v === null || v === "") v = prevMap.has(f) ? prevMap.get(f) : "";
    out[f] = String(v);
  }
  return out;
}

/* ---------- 표시 도우미: 지난주·이번 주 주보를 비교해 바뀐 곳 찾기 ---------- */
/** 문단 목록 두 개 → 같은 자리 문단 중 글자가 다른 곳 [{p(이번 주 문단 번호), find(이번 주 바뀐 글자), before, context, name}] */
export function diffParagraphs(prevPs, curPs) {
  // 문단 짝짓기: 가장 긴 공통 부분열(LCS)로 같은 문단을 맞추고, 사이에 끼인 문단끼리 순서대로 짝지음
  const n = prevPs.length, m = curPs.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = prevPs[i] === curPs[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs = []; let i = 0, j = 0, gi = [], gj = [];
  const flush = () => { for (let k = 0; k < Math.min(gi.length, gj.length); k++) pairs.push([gi[k], gj[k]]); gi = []; gj = []; };
  while (i < n && j < m) {
    if (prevPs[i] === curPs[j]) { flush(); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) gi.push(i++); else gj.push(j++);
  }
  while (i < n) gi.push(i++); while (j < m) gj.push(j++); flush();

  const out = [];
  const shortLabel = (t) => { t = String(t || "").trim(); return t && t.length <= 12 && !/\d{3,}/.test(t) && /[가-힣a-zA-Z]/.test(t) ? t : ""; };
  for (const [a, b] of pairs) {
    const x = prevPs[a], y = curPs[b];
    if (!y.trim()) continue;
    // 이 문단의 이름표: 문단 앞쪽 글자("설교: …") 또는 바로 앞 문단(표의 왼쪽 칸 "찬송" 등)
    let k = b - 1; while (k >= 0 && !curPs[k].trim()) k--;
    const prevLabel = k >= 0 ? shortLabel(curPs[k]) : "";
    let spans = changedSpans(x, y);
    // 한 문단에 바뀐 토막이 여럿이고 날짜·호수 같은 짧은 것이 아니면 → 문단 전체 (목록 번호 "1. "은 남김)
    const isShort = (sp) => sp.date || sp.find.length <= 8;
    const lineWhole = (spans.length > 1 && !spans.every(isShort)) || (spans.length === 1 && !isShort(spans[0]) && spans[0].find.length >= y.trim().length * 0.6);
    if (lineWhole) {
      // 목록 번호("1. ")는 두 주가 같을 때만 남김 (교독문 "119. …"처럼 번호도 바뀌면 통째로)
      const LIST = /^\s*(\d+[.)]\s+|[-*•·]\s*)?/;
      const ly = (y.match(LIST) || [""])[0], lx = (x.match(LIST) || [""])[0];
      const keep = ly && ly === lx ? ly.length : 0;
      spans = [{ at: keep, find: y.slice(keep).trim(), before: x.slice(keep).trim() }];
    }
    for (const span of spans) {
      if (/^\{\{.*\}\}$/.test(span.find)) continue;
      const whole = lineWhole || span.find.length >= y.trim().length * 0.6;
      const lead = shortLabel(y.slice(0, span.at).replace(/[\s:：·|\-]+$/, "").split(/[\s·|(]+/).pop());
      // 바로 앞 문단도 바뀐 줄이면 같은 이름을 이어 씀 (광고 여러 줄)
      const last = out[out.length - 1];
      const name = !prevLabel && !lead && last && last.p === k ? last.name : guessName(whole ? "" : lead, span.find, prevLabel, out.length + 1);
      out.push({ p: b, find: span.find, before: span.before, context: y, name });
    }
  }
  // 같은 이름이 여러 번이면 1, 2, 3…을 붙임 (예: 교회 소식 여러 줄 → 교회소식1, 교회소식2)
  const count = {}; out.forEach((d) => { count[d.name] = (count[d.name] || 0) + 1; });
  const seen = {}; out.forEach((d) => { if (count[d.name] > 1) { seen[d.name] = (seen[d.name] || 0) + 1; d.name += seen[d.name]; } });
  return out;
}

/** 두 글줄에서 바뀐 토막들 (띄어쓰기 단위로 비교, 날짜는 통째로) */
function changedSpans(x, y) {
  const tok = (t) => { const r = []; const re = /\S+/g; let m; while ((m = re.exec(t))) r.push({ w: m[0], at: m.index }); return r; };
  const A = tok(x), B = tok(y), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i].w === B[j].w ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const spans = []; let i = 0, j = 0, cur = null;
  const close = () => { if (cur && cur.bj.length) { const s = B[cur.bj[0]].at, e = B[cur.bj.at(-1)].at + B[cur.bj.at(-1)].w.length;
      spans.push({ at: s, end: e, find: y.slice(s, e), before: cur.ai.length ? x.slice(A[cur.ai[0]].at, A[cur.ai.at(-1)].at + A[cur.ai.at(-1)].w.length) : "" }); } cur = null; };
  while (i < n || j < m) {
    if (i < n && j < m && A[i].w === B[j].w) { close(); i++; j++; continue; }
    cur = cur || { ai: [], bj: [] };
    if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) cur.bj.push(j++); else cur.ai.push(i++);
  }
  close();
  // 날짜(2026. 12. 13 / 2026-12-13 / 2026년 12월 13일)에 걸치면 날짜 전체로 넓힘
  const dre = /\d{4}\s*[.\-년]\s*\d{1,2}\s*[.\-월]\s*\d{1,2}\s*일?\.?/g; let d;
  while ((d = dre.exec(y))) {
    const s = d.index, e = s + d[0].length;
    const hit = spans.filter((sp) => sp.at < e && sp.end > s);
    if (!hit.length) continue;
    hit.forEach((h) => spans.splice(spans.indexOf(h), 1));
    const xs = (x.match(new RegExp(dre.source)) || [])[0] || "";
    spans.push({ at: s, end: e, find: d[0].trim(), before: xs, date: true });
  }
  // 앞뒤에 똑같이 붙은 괄호·기호는 표시 밖으로 (예: "제18주일)" → "제18주일")
  for (const sp of spans) {
    while (sp.find.length > 1 && sp.before.length > 1 && sp.find.at(-1) === sp.before.at(-1) && /[)\]」』.,·]/.test(sp.find.at(-1))) { sp.find = sp.find.slice(0, -1); sp.before = sp.before.slice(0, -1); }
    while (sp.find.length > 1 && sp.before.length > 1 && sp.find[0] === sp.before[0] && /[(\[「『]/.test(sp.find[0])) { sp.find = sp.find.slice(1); sp.before = sp.before.slice(1); sp.at++; }
  }
  return spans.sort((p, q) => p.at - q.at);
}

function guessName(lead, find, prevLabel, k) {
  if (/^\d{4}\s*[.\-년]/.test(find)) return "날짜";
  if (/^제?\s*\d+\s*호$/.test(find)) return "호수";
  const clean = (t) => String(t || "").replace(/\(.*?\)/g, "").replace(/[^가-힣a-zA-Z0-9]/g, "");
  const l = clean(lead) || clean(prevLabel);
  return l && l.length <= 10 ? l : `칸${k}`;
}

/** "2026. 12. 13" · "2026-12-13" · "2026년 12월 13일" → "2026-12-13" (못 읽으면 "") */
export function parseDate(t) {
  const m = String(t || "").match(/(\d{4})\s*[.\-년]\s*(\d{1,2})\s*[.\-월]\s*(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
}
