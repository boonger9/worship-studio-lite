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
/** 지난주 날짜 글("2026.11.29." · "2026년 11월 29일")과 같은 모양으로 새 날짜를 씀 (못 알아보면 "") */
function sameStyleDate(prevText, date) {
  const m = String(prevText || "").match(/(\d{4})(\s*[.\-/년]\s*)(\d{1,2})(\s*[.\-/월]\s*)(\d{1,2})/);
  if (!m) return "";
  const [y, mo, d] = date.split("-"), pad = (v, like) => like.length === 2 && like[0] === "0" ? v : String(+v);   // 지난주가 "06"처럼 0을 붙였을 때만 0을 붙임
  return String(prevText).replace(m[0], y + m[2] + pad(mo, m[3]) + m[4] + pad(d, m[5]));
}
const norm = (s) => String(s || "").replace(/\s+/g, "");

/**
 * 예배 순서(덱)에서 알 수 있는 값으로 칸 채우기
 * 알 수 있는 이름: 날짜, 설교제목(제목·말씀), 설교자, 본문(성경), 대표기도(기도), 찬송1·찬송2…, 성시교독, 광고(교회소식), 복음송1…, 호수
 */
/** 가끔 바뀌는 칸 (표어처럼 해마다 바뀜): 이름 끝에 "(가끔)" → 지난번 값을 그대로 이어 쓰고, 화면에서는 접어 둠 */
export const RARE = "(가끔)";
export const isRare = (name) => String(name || "").trim().endsWith(RARE);
export const rareLabel = (name) => String(name || "").replace(/\s*\(가끔\)\s*$/, "");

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
    if (isRare(f)) { out[f] = prevMap.has(f) ? String(prevMap.get(f)) : ""; continue; }
    const n = norm(f);
    let v;
    if (/^(날짜|주일|예배일|일자)$/.test(n)) v = sameStyleDate(prevMap.get(f), date) || dateText(date);
    else if (/^(년|연도)$/.test(n)) v = date.slice(0, 4);
    else if (/^월$/.test(n)) v = String(+date.slice(5, 7));
    else if (/^일$/.test(n)) v = String(+date.slice(8, 10));
    else if (/설교제목|^제목$|^말씀$|^설교$/.test(n)) v = sermon && sermon.title;
    else if (/설교자|^목사$|^강사$/.test(n)) v = sermon && sermon.subtitle;
    else if (/^(본문|성경|성경본문|봉독|성경봉독)$/.test(n)) v = passage && (passage.title || "");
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
        : same.type === "gospel" ? same.title : same.type === "title" ? (/설교|말씀/.test(same.section || "") ? same.title : (same.subtitle || same.title)) : same.type === "text" ? same.title : "";
    }
    if (v === undefined || v === null || v === "") v = prevMap.has(f) ? prevMap.get(f) : "";
    out[f] = String(v);
  }
  return out;
}

/* ---------- 표시 도우미: 지난주·이번 주 주보를 비교해 바뀐 곳 찾기 ---------- */
/** 문단 목록 두 개 → 같은 자리 문단 중 글자가 다른 곳 [{p(이번 주 문단 번호), find(이번 주 바뀐 글자), before, context, name}] */
export function diffParagraphs(prevPs, curPs) {
  // 문단 짝짓기: 가장 긴 공통 부분열(LCS)로 같은 문단을 맞추고, 사이에 끼인 문단끼리 짝지음
  // 빈 줄·한 글자·쉼표 같은 문단은 어디에나 있어 짝을 흐리므로 LCS 기준에서 뺌
  const real = (t) => String(t || "").replace(/[\s·.,:;\-–~()\[\]'"‘’“”]/g, "").length >= 2 || /\d/.test(t);
  const IA = prevPs.map((t, k) => k).filter((k) => real(prevPs[k])), IB = curPs.map((t, k) => k).filter((k) => real(curPs[k]));
  const n = IA.length, m = IB.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = prevPs[IA[i]] === curPs[IB[j]] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const gaps = []; let i = 0, j = 0, gi = [], gj = [];
  const flush = () => { if (gi.length || gj.length) gaps.push([gi, gj]); gi = []; gj = []; };
  while (i < n && j < m) {
    if (prevPs[IA[i]] === curPs[IB[j]]) { flush(); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) gi.push(IA[i++]); else gj.push(IB[j++]);
  }
  while (i < n) gi.push(IA[i++]); while (j < m) gj.push(IB[j++]); flush();
  // 짝 없는 문단끼리: 먼저 닮은 것끼리(숫자만 바뀐 줄 등) 문서 전체에서 짝짓고, 남은 것은 같은 틈 안에서 순서대로
  //  (한글 파일은 글상자 순서가 주마다 달라서, 순서만으로는 엉뚱한 짝이 생기거나 짝을 놓침)
  const used = new Set(), got = new Map();
  const allI = gaps.flatMap((g) => g[0]), allJ = gaps.flatMap((g) => g[1]);
  if (allI.length && allJ.length && allI.length * allJ.length <= 600000) {
    const cand = [];
    for (const x of allI) for (const y of allJ) { const sc = prevPs[x] === curPs[y] ? 2 : likeness(gramsOf(prevPs[x]), gramsOf(curPs[y])); if (sc >= 0.6) cand.push([sc - Math.abs(x / prevPs.length - y / curPs.length) * 0.2, x, y]); }
    cand.sort((p, q) => q[0] - p[0]);
    for (const [, x, y] of cand) if (!used.has(x) && !got.has(y)) { used.add(x); got.set(y, x); }
  }
  for (const [g1, g2] of gaps) {
    const restI = g1.filter((x) => !used.has(x)), restJ = g2.filter((y) => !got.has(y));
    for (let k = 0; k < Math.min(restI.length, restJ.length); k++) got.set(restJ[k], restI[k]);
  }
  const pairs = [...got.entries()].sort((p, q) => p[0] - q[0]).map(([y, x]) => [x, y]);

  const out = [];
  // 소식·광고 묶음 안의 줄: 알맞은 이름표가 없으면 그 묶음 제목으로 (교회소식1, 교회소식2 …)
  const secAt = []; { let sec = ""; curPs.forEach((t, k) => {
    const q = String(t || "").replace(/[\s·:：]/g, "");
    if (/^(교회|주간)?(소식|광고|알림|공지)(사항)?$/.test(q)) sec = q;
    else if (/^[가-힣]{2,8}$/.test(q) && !/^(다같이|인도자|사회자|회중|일동)$/.test(q)) sec = "";   // 다른 제목이 나오면 끝
    secAt[k] = sec; }); }
  const shortLabel = (t) => { t = String(t || "").trim(); return t && t.length <= 12 && !/\d{3,}/.test(t) && /[가-힣a-zA-Z]/.test(t) ? t : ""; };
  for (const [a, b] of pairs) {
    const x = prevPs[a], y = curPs[b];
    if (!y.trim()) continue;
    // 이 문단의 이름표: 문단 앞쪽 글자("설교: …") 또는 바로 앞 문단(표의 왼쪽 칸 "찬송" 등)
    let k = b - 1; while (k >= 0 && !curPs[k].trim()) k--;
    const prevLabel = k >= 0 && !/^\s*(\d+\s*[.)]|[-*•])/.test(curPs[k]) ? shortLabel(curPs[k]) : "";   // "3. 성탄 트리" 같은 목록 줄은 이름표가 아님
    // 탭으로 나뉜 줄(예: "30일/월\t고후5:11~21\t3일/목\t…")은 탭 칸마다 따로 비교
    const sx = x.split("\t"), sy = y.split("\t");
    let spans = [], lineWhole = false;
    // 칸 수가 주마다 달라도 칸끼리 순서대로 비교 (탭을 넘는 표시는 만들지 않음: 넘으면 칸 자리가 무너짐)
    if (sx.length > 1 || sy.length > 1) {
      let off = 0;
      sy.forEach((seg, q) => { if (q < sx.length) for (const sp of pickSpans(sx[q], seg).spans) spans.push({ ...sp, at: sp.at + off }); off += seg.length + 1; });
    } else ({ spans, lineWhole } = pickSpans(x, y));
    for (const span of spans) {
      if (/^\{\{.*\}\}$/.test(span.find)) continue;
      const whole = lineWhole || span.find.length >= y.trim().length * 0.6;
      // 앞 글자: 띄어 쓴 이름표("설   교", "대 표 기 도")는 붙여서 하나로
      const pre = y.slice(0, span.at).replace(/[\s:：·|\-]+$/, ""), spaced = pre.match(/^\s*((?:[가-힣][ \t]+)+[가-힣])$/);
      // 문장 한가운데 낱말("…그 사랑, 말씀 앞에서")은 이름표가 아님: 앞 글이 짧을 때만
      // 줄 앞 이름표 + 점선("성 경 봉 독 ···· 고린도후서 4:7~11")이면 그 이름표가 이름
      const rowLab = y.match(/^\s*([^·…\d]{1,12}?)\s*[·…]{2,}/);
      const lead = rowLab && span.at >= rowLab[0].length ? shortLabel(rowLab[1].replace(/\s+/g, ""))
        : pre.replace(/[\s·.]/g, "").length > 10 && !spaced ? "" : shortLabel(spaced ? spaced[1].replace(/\s+/g, "") : pre.split(/[\s·|(]+/).pop());
      // 바로 앞 문단도 바뀐 줄이면 같은 이름을 이어 씀 (광고 여러 줄)
      const last = out[out.length - 1];
      // 숫자 바로 뒤 문단이 '호'이면 호수 (한글 글상자: "제" "45" "권" "48" "호")
      let k2 = b + 1; while (k2 < curPs.length && !curPs[k2].trim()) k2++;
      const nextLabel = k2 < curPs.length ? curPs[k2].trim() : "";
      const name = /^\d+$/.test(span.find) && (/^호(\s|$)/.test(nextLabel) || /^\s*호(\s|$)/.test(y.slice(span.at + span.find.length))) ? "호수"
        : !prevLabel && !lead && last && last.p === k ? last.name : guessName(whole ? "" : lead, span.find, prevLabel, out.length + 1);
      out.push({ p: b, at: span.at, find: span.find, before: span.before, context: y, name: /^칸\d+$/.test(name) && secAt[b] ? secAt[b] : name });
    }
  }
  // 같은 이름이 여러 번이면 1, 2, 3…을 붙임 (예: 교회 소식 여러 줄 → 교회소식1, 교회소식2)
  const count = {}; out.forEach((d) => { count[d.name] = (count[d.name] || 0) + 1; });
  const seen = {}; out.forEach((d) => { if (count[d.name] > 1) { seen[d.name] = (seen[d.name] || 0) + 1; d.name += seen[d.name]; } });
  return out;
}

/** 한 줄에서 표시할 토막들: 여러 곳이 바뀌었으면 알맹이 하나로, 그래도 여럿이면 줄 전체 (목록 번호 "1. "은 남김) */
function pickSpans(x, y) {
  let spans = changedSpans(x, y);
  // 큰 토막 하나 + 한두 글자 조각들(옆 글상자 글이 붙어 생긴 것 등) → 큰 토막만
  if (spans.length > 1) {
    const size = (sp) => sp.find.replace(/\s/g, "").length;
    const big = spans.filter((sp) => sp.date || size(sp) >= 4);
    if (big.length === 1 && spans.every((sp) => big.includes(sp) || (size(sp) <= 2 && !/\d/.test(sp.find)))) spans = big;
  }
  const isShort = (sp) => sp.date || sp.find.length <= 8;
  const lineWhole = (spans.length > 1 && !spans.every(isShort)) || (spans.length === 1 && !isShort(spans[0]) && spans[0].find.length >= y.trim().length * 0.6);
  if (lineWhole) {
    // 목록 번호("1. ")는 두 주가 같을 때만 남김 (교독문 "119. …"처럼 번호도 바뀌면 통째로)
    const LIST = /^\s*(\d+[.)]\s+|[-*•·]\s*)?/;
    const ly = (y.match(LIST) || [""])[0], lx = (x.match(LIST) || [""])[0];
    const keep = ly && ly === lx ? ly.length : 0, find = y.slice(keep).trim();
    spans = find ? [{ at: y.indexOf(find, keep), find, before: x.slice(keep).trim() }] : [];
  }
  return { spans, lineWhole };
}

/** 글줄의 뼈대(띄어쓰기 빼고 숫자는 0으로)와 두 글자 묶음들 (닮은 정도를 잴 때) */
const gramCache = new Map();
function gramsOf(t) {
  let g = gramCache.get(t); if (g) return g;
  // 점선은 어느 줄에나 있어 닮음을 흐리므로 뺌. 줄 앞 이름표("설 교 ····")는 따로 기억
  const raw = String(t || ""), lab = (raw.match(/^\s*([^·…]{1,12}?)\s*[·…]{2,}/) || [])[1];
  const sk = raw.replace(/[\s·…]+/g, "").replace(/\d+/g, "0"), set = new Set();
  for (let i = 0; i < sk.length - 1; i++) set.add(sk.slice(i, i + 2));
  if (sk.length === 1) set.add(sk);
  g = { sk, set, lab: lab ? lab.replace(/\s+/g, "") : "" }; if (gramCache.size > 20000) gramCache.clear(); gramCache.set(t, g); return g;
}
/** 두 글줄이 얼마나 닮았나 (0~1). 숫자만 다르면 1 */
function likeness(A, B) {
  if (!A.sk || !B.sk) return 0;
  if (A.sk === B.sk) return 1;
  let n = 0; for (const g of A.set) if (B.set.has(g)) n++;
  const sc = (2 * n) / (A.set.size + B.set.size);
  return A.lab && A.lab.length >= 2 && A.lab === B.lab ? 0.6 + 0.4 * sc : sc;   // 같은 이름표 줄("설 교 ····")끼리는 짝이 되기 쉽게
}

/** 두 글줄에서 바뀐 토막들 (띄어쓰기 단위로 비교, 날짜는 통째로) */
function changedSpans(x, y) {
  const tok = (t) => { const r = []; const re = /\S+/g; let m; while ((m = re.exec(t))) r.push({ w: m[0], at: m.index }); return r; };
  const A = tok(x), B = tok(y), n = A.length, m = B.length;
  // 점선(·····)은 점 개수가 달라도 같은 것으로 (제목 길이에 따라 점 개수만 바뀜)
  const same = (a, b) => a === b || (/^[·…]+$/.test(a) && /^[·…]+$/.test(b));
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = same(A[i].w, B[j].w) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const spans = []; let i = 0, j = 0, cur = null;
  const close = () => { if (cur && cur.bj.length) { const s = B[cur.bj[0]].at, e = B[cur.bj.at(-1)].at + B[cur.bj.at(-1)].w.length;
      spans.push({ at: s, end: e, find: y.slice(s, e), before: cur.ai.length ? x.slice(A[cur.ai[0]].at, A[cur.ai.at(-1)].at + A[cur.ai.at(-1)].w.length) : "" }); } cur = null; };
  while (i < n || j < m) {
    if (i < n && j < m && same(A[i].w, B[j].w)) { close(); i++; j++; continue; }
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
    const xm = x.match(new RegExp(dre.source)), xs = xm ? xm[0] : "";
    spans.push({ at: s, end: e, find: d[0].trim(), before: xs, date: true });
    // 날짜 뒤에 붙어 함께 바뀐 글("(제48호)")은 따로 남김
    for (const h of hit) if (h.end > e) {
      const rest = y.slice(e, h.end), lead = rest.length - rest.trimStart().length, find = rest.trim();
      if (!find) continue;
      const xr = xm ? x.slice(xm.index + xs.length).trim().split(/\s+/).slice(0, find.split(/\s+/).length).join(" ") : "";
      spans.push({ at: e + lead, end: h.end, find, before: xr });
    }
  }
  // 앞뒤에 똑같이 붙은 괄호·기호는 표시 밖으로 (예: "제18주일)" → "제18주일")
  for (const sp of spans) {
    while (sp.find.length > 1 && sp.before.length > 1 && sp.find.at(-1) === sp.before.at(-1) && /[)\]」』.,·]/.test(sp.find.at(-1))) { sp.find = sp.find.slice(0, -1); sp.before = sp.before.slice(0, -1); sp.end--; }
    while (sp.find.length > 1 && sp.before.length > 1 && sp.find[0] === sp.before[0] && /[(\[「『]/.test(sp.find[0])) { sp.find = sp.find.slice(1); sp.before = sp.before.slice(1); sp.at++; }
  }
  spans.sort((p, q) => p.at - q.at);
  // 가까운 토막끼리 하나로 ("438" + "내 영혼이 은총 입어" → "438 장 [ 내 영혼이 은총 입어"). 사이에 점선이 있으면 따로
  for (let q = spans.length - 1; q > 0; q--) {
    const a = spans[q - 1], b = spans[q], gap = y.slice(a.end, b.at);
    if (!a.date && !b.date && gap.replace(/\s/g, "").length <= 3 && !/[·…]/.test(gap)) {
      const bx = x.indexOf(a.before), ex = b.before ? x.indexOf(b.before, Math.max(0, bx)) + b.before.length : -1;
      a.before = bx >= 0 && ex > bx ? x.slice(bx, ex) : (a.before + gap + b.before).trim();
      a.end = b.end; a.find = y.slice(a.at, a.end); spans.splice(q, 1);
    }
  }
  return spans;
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
