// 예배 슬라이드 묶음(덱): 불러오기, 저장, 자동 나누기
import { rtdb, ref, onValue, get, set } from "./firebase.js";
import { mediaPath, pickPages } from "./media.js";

/*
 덱 구조 (Realtime Database: decks/{YYYY-MM-DD})
 {
   date: "2026-12-13", title: "주일 오전 예배",
   items: [                       // 사람이 편집하는 '예배 순서' 단위
     { section: "묵도", type: "title", title: "묵도", subtitle: "" },
     { section: "성경봉독", type: "text", title: "요한복음 3:16", body: "성경 앱에서 복사해 붙여 넣은 본문..." },
     { section: "찬양", type: "lyrics", title: "곡 제목", body: "가사\n\n빈 줄마다 다음 화면" },
     ...
   ]
 }
 화면에 띄우는 slides는 items를 expandItems()로 펼친 결과입니다.
 긴 본문은 화면에 들어가는 분량만큼 자동으로 여러 장으로 나뉩니다.
 찬송가·성시교독·복음송가는 교회 구글 드라이브에서 그림으로 바꿔 media/{날짜}/{mkey}/{쪽}에 올려 두고
 항목에는 { no 또는 title, mkey, pages(장 수), pick("1-2" 같은 쪽 고르기) }만 적습니다.
*/

export const ITEM_TYPES = {
  cover: "표지",
  title: "제목 화면",
  text: "본문 (성경·광고 등, 길면 저절로 나눔)",
  hymn: "찬송가 (드라이브 악보·PPT)",
  responsive: "성시교독 (드라이브)",
  gospel: "복음송가 PPT·악보 (드라이브)",
  lyrics: "찬양 가사 (빈 줄마다 다음 화면)",
  image: "그림 (인터넷 주소)",
  ppt: "미리 만든 PPT·PDF (파일 올리기)",
  video: "유튜브 영상 (주소 붙여 넣기)",
  logo: "교회 로고",
  black: "검은 화면",
};

const CACHE_KEY = (id) => `wsl:deck:${id}`;

// 한 장에 들어갈 분량 (16:9, 큰 글씨 기준)
const MAX_LINES = 6;
const MAX_CHARS_PER_LINE = 28;
const lineCost = (line) => Math.max(1, Math.ceil([...line].length / MAX_CHARS_PER_LINE));

/** 긴 본문을 화면 분량 단위로 나눔. 빈 줄은 문단 경계로 우선 사용. '---' 줄이 있으면 그 자리에서만 나눔 */
export function paginateBody(body) {
  const text = String(body || "").replace(/\r/g, "");
  if (/^---$/m.test(text)) return text.split(/^---$/m).map((p) => p.trim()).filter(Boolean);
  const pages = [];
  let cur = [], cost = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (line === "") { // 문단 경계: 지금 장이 절반 이상 찼으면 넘김
      if (cost >= MAX_LINES / 2) { pages.push(cur); cur = []; cost = 0; }
      else if (cur.length) cur.push("");
      continue;
    }
    const c = lineCost(line);
    if (cost + c > MAX_LINES && cur.length) { pages.push(cur); cur = []; cost = 0; }
    cur.push(line); cost += c;
  }
  if (cur.some((l) => l !== "")) pages.push(cur);
  return pages.map((p) => p.join("\n").trim()).filter(Boolean);
}

/** 성경 앱에서 복사한 본문 정리: 한 줄로 붙어 온 절을 절 번호마다 줄 바꿈 */
export function tidyBible(text) {
  let t = String(text || "").replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  // "16 하나님이 … 17 하나님이" 처럼 한 줄에 여러 절이 있으면 절 번호 앞에서 줄 바꿈
  if (!t.includes("\n") && /\s\d{1,3}\s/.test(t)) t = t.replace(/\s(?=\d{1,3}\s)/g, "\n");
  return t;
}

/** 가사 → 화면별 글 (빈 줄 = 화면 나눔, 한 화면 4줄까지) */
export function lyricPages(text, max = 4) {
  const blocks = String(text || "").replace(/\r/g, "").split(/\n\s*\n/)
    .map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  const out = [];
  for (const b of blocks) for (let i = 0; i < b.length; i += max) out.push(b.slice(i, i + max).join("\n"));
  return out.length ? out : [""];
}

/* ---------- 유튜브 ----------
 PPT와 유튜브는 데이터베이스에 type "image"로 저장합니다 (보안 규칙을 다시 붙여 넣지 않아도 되게).
   - 미리 만든 PPT·PDF: { type: "image", mkey, pages, title }  (그림은 media/{날짜}/{mkey}/{쪽})
   - 유튜브 영상:       { type: "image", body: "https://youtu.be/…", title }
 화면에서는 각각 "ppt" · "video"로 다룹니다 (uiType). */
const YT = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/i;
/** 유튜브 주소 → { id, start(초) } . 유튜브 주소가 아니면 null */
export function parseYouTube(url) {
  const u = String(url || "").trim(), m = u.match(YT);
  if (!m) return null;
  const t = (u.match(/[?&#](?:t|start)=([\dhms]+)/) || [])[1] || "";
  let start = 0;
  if (/^\d+$/.test(t)) start = +t;
  else if (t) { const h = t.match(/(\d+)h/), mi = t.match(/(\d+)m/), se = t.match(/(\d+)s/); start = (h ? +h[1] * 3600 : 0) + (mi ? +mi[1] * 60 : 0) + (se ? +se[1] : 0); }
  return { id: m[1], start };
}
export const ytThumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** 저장된 항목 → 화면에서 쓰는 종류 (image 중 PPT·유튜브를 가려냄) */
export function uiType(it) {
  if (!it) return "title";
  if (it.type === "image" && it.mkey) return "ppt";
  if (it.type === "image" && parseYouTube(it.body)) return "video";
  return it.type || "title";
}
/** 화면 종류 → 저장할 종류 */
export const storeType = (t) => (t === "ppt" || t === "video" ? "image" : t || "title");

/** 찬송·교독·복음송가 항목의 이름표 */
export function itemLabel(it) {
  if (it.type === "hymn") return `찬송가 ${it.no || "?"}장${it.title ? " " + it.title : ""}`;
  if (it.type === "responsive") return `성시교독 ${it.no || "?"}번${it.title ? " " + it.title : ""}`;
  if (it.type === "gospel") return `찬양 ${it.title || ""}`;
  return it.title || "";
}

/** items → slides (자동 나누기 포함). deckId: 그림(media) 주소를 만들 때 씀 */
export function expandItems(items = [], deckId = "") {
  const slides = [];
  (Array.isArray(items) ? items : Object.values(items || {})).forEach((it, i) => {
    if (!it) return;
    const base = { section: it.section || "", itemIndex: i };
    if (it.type === "text") {
      const pages = paginateBody(it.body);
      if (!pages.length) { slides.push({ ...base, type: "title", title: it.title || "" }); return; }
      pages.forEach((body, p) => slides.push({ ...base, type: "text", title: it.title || "", body,
        page: pages.length > 1 ? `${p + 1}/${pages.length}` : "" }));
      return;
    }
    if (it.type === "lyrics") {
      const pages = lyricPages(it.body);
      pages.forEach((body, p) => slides.push({ ...base, type: "lyric", title: it.title || "", body,
        page: pages.length > 1 ? `${p + 1}/${pages.length}` : "" }));
      return;
    }
    if (it.type === "hymn" || it.type === "responsive" || it.type === "gospel") {
      const label = itemLabel(it);
      if (!it.mkey || !it.pages) {
        slides.push({ ...base, type: "title", title: label, subtitle: "⚠ 아직 그림을 준비하지 않았습니다 (예배 준비 화면을 열어 두면 저절로 준비됩니다)", warn: true });
        return;
      }
      const idx = pickPages(it.pick, +it.pages);
      idx.forEach((n, p) => slides.push({ ...base, type: "image", score: true, title: label,
        image: "rtdb:" + mediaPath(deckId, it.mkey, n), page: idx.length > 1 ? `${p + 1}/${idx.length}` : "" }));
      return;
    }
    const kind = uiType(it);
    if (kind === "ppt") {
      if (!it.mkey || !it.pages) { slides.push({ ...base, type: "title", title: it.title || "PPT", subtitle: "⚠ 아직 파일을 올리지 않았습니다", warn: true }); return; }
      const idx = pickPages(it.pick, +it.pages);
      idx.forEach((n, p) => slides.push({ ...base, type: "image", ppt: true, title: it.title || "PPT",
        image: "rtdb:" + mediaPath(deckId, it.mkey, n), page: idx.length > 1 ? `${p + 1}/${idx.length}` : "" }));
      return;
    }
    if (kind === "video" || it.type === "video") {
      const y = parseYouTube(it.body);
      if (!y) { slides.push({ ...base, type: "title", title: it.title || "유튜브 영상", subtitle: "⚠ 유튜브 주소가 없습니다", warn: true }); return; }
      slides.push({ ...base, type: "video", title: it.title || "유튜브 영상", vid: y.id, start: y.start });
      return;
    }
    if (it.type === "image") {
      const urls = String(it.body || it.image || "").split(/\s+/).filter((u) => /^https:\/\//.test(u));
      urls.forEach((image, p) => slides.push({ ...base, type: "image", title: it.title || "", image,
        page: urls.length > 1 ? `${p + 1}/${urls.length}` : "" }));
      if (!urls.length) slides.push({ ...base, type: "title", title: it.title || "그림", subtitle: "⚠ 그림 주소가 없습니다" });
      return;
    }
    slides.push({ ...base, type: it.type || "title", title: it.title || "", subtitle: it.subtitle || "" });
  });
  const cnt = {};
  slides.forEach((s) => { s.k = cnt[s.itemIndex] = (cnt[s.itemIndex] ?? -1) + 1; s.of = 0; });
  slides.forEach((s) => { s.of = cnt[s.itemIndex] + 1; });   // k: 그 순서 안에서 몇째 장(0부터), of: 그 순서의 장 수
  return slides;
}

/* ---------- 장 하나하나 옮기기 (발표자 화면 왼쪽 목록) ----------
 순서(item)는 그대로 두고, 옮긴 장만 떼어 새 순서 조각으로 만듭니다. (보안 규칙을 바꾸지 않도록 기존 칸만 씀)
 seq: 화면에 나올 차례대로 [{ it: 순서, k: 그 순서의 몇째 장 }] → 같은 순서가 이어진 묶음마다 조각 하나 */
const ranges = (nums) => {   // [1,2,3,5] → "1-3,5"
  const out = []; let a = null, b = null;
  for (const n of nums) { if (a !== null && n === b + 1) b = n; else { if (a !== null) out.push(a === b ? `${a}` : `${a}-${b}`); a = b = n; } }
  if (a !== null) out.push(a === b ? `${a}` : `${a}-${b}`);
  return out.join(",");
};
/** 순서 it에서 ks번째 장들만 담은 조각 (전부 그대로면 it 자체) */
export function pieceItem(it, ks) {
  const n = expandItems([it], "x").length;
  if (ks.length === n && ks.every((k, i) => k === i)) return it;
  const o = { ...it }, kind = uiType(it);
  if (it.type === "text") { const pages = paginateBody(it.body); if (pages.length) o.body = ks.map((k) => pages[k]).join("\n---\n"); }
  else if (it.type === "lyrics") { const pages = lyricPages(it.body); o.body = ks.map((k) => pages[k]).join("\n\n"); }
  else if ((kind === "ppt" || ["hymn", "responsive", "gospel"].includes(it.type)) && it.mkey && +it.pages) {
    const idx = pickPages(it.pick, +it.pages);
    o.pick = ranges(ks.map((k) => idx[k] + 1));
    if (o.pick.length > 20) throw new Error("이 곡은 장이 많아 이렇게 나눌 수 없습니다. 예배 준비 화면에서 '보일 쪽'으로 나눠 주세요.");
  } else if (it.type === "image" && kind === "image") {
    const urls = String(it.body || "").split(/\s+/).filter((u) => /^https:\/\//.test(u));
    if (urls.length) o.body = ks.map((k) => urls[k]).join("\n");
  }
  return o;
}
/** 지금 순서 → seq */
export const seqOf = (items) => expandItems(items, "x").map((s) => ({ it: items[s.itemIndex], k: s.k }));
/** seq → 새 순서 목록 */
export function itemsFromSeq(seq) {
  const runs = [];
  for (const r of seq) { const last = runs[runs.length - 1]; if (last && last.it === r.it) last.ks.push(r.k); else runs.push({ it: r.it, ks: [r.k] }); }
  return runs.map((r) => pieceItem(r.it, r.ks));
}

/** 순서 바로가기 목록 */
export function sectionsOf(slides) {
  const out = [];
  slides.forEach((s, i) => {
    if (s.section && (!out.length || out[out.length - 1].label !== s.section)) out.push({ label: s.section, index: i });
  });
  return out;
}

function cacheSave(id, deck) { try { localStorage.setItem(CACHE_KEY(id), JSON.stringify(deck)); } catch (e) {} }
function cacheLoad(id) { try { const s = localStorage.getItem(CACHE_KEY(id)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

/** 덱 이름: 날짜(주일 낮) 또는 날짜_방 (예: 2026-12-13_pm). js/rooms.js 참고 */
export const validDeckId = (id) => /^\d{4}-\d{2}-\d{2}(_[a-z0-9]{1,6})?$/.test(String(id || ""));

/** 덱 실시간 구독. 인터넷이 끊겨도 마지막으로 받은 덱(이 기기 저장분)을 먼저 보여 줌 */
export function watchDeck(id, onDeck, onError) {
  const cached = cacheLoad(id);
  if (cached) onDeck(cached, "cache");
  return onValue(ref(rtdb, "decks/" + id),
    (snap) => {
      if (!snap.exists()) { onDeck(null, "missing"); return; }
      const deck = snap.val();
      cacheSave(id, deck);
      onDeck(deck, "cloud");
    },
    (err) => onError && onError(err));
}

export async function loadDeck(id) {
  const snap = await get(ref(rtdb, "decks/" + id));
  return snap.exists() ? snap.val() : null;
}

export async function saveDeck(id, deck) {
  const clean = cleanDeck(id, deck);
  await set(ref(rtdb, "decks/" + id), clean);
  cacheSave(id, clean);
}

/** 저장 직전 정리 (보안 규칙에 맞는 모양으로) */
export function cleanDeck(id, deck) {
  if (!validDeckId(id)) throw new Error("예배 날짜(방) 형식이 맞지 않습니다.");
  const out = { date: id.slice(0, 10), title: String(deck.title || "").slice(0, 80), updatedAt: Date.now(), items: (deck.items || []).map(cleanItem) };
  // base: 발표자 화면에서 순서를 바꾸기 전, 예배 준비에서 저장한 순서 ([기본 정렬]로 되돌릴 때 씀)
  if (Array.isArray(deck.base) && deck.base.length) out.base = deck.base.map(cleanItem);
  return out;
}
function cleanItem(it) {
  const o = { type: storeType(it.type) };
  for (const k of ["section", "title", "subtitle", "body", "pick", "mkey"]) if (it[k]) o[k] = String(it[k]);
  if (!["text", "lyrics", "image"].includes(o.type)) delete o.body;   // 종류를 바꾸면 남은 본문은 버림
  if (o.type === "image") {   // PPT는 그림 열쇠만, 유튜브·그림 주소는 본문만 남김
    if (it.type === "ppt" || (it.type === "image" && it.mkey)) delete o.body;
    else { delete o.mkey; delete o.pages; }
  }
  if (+it.no > 0) o.no = Math.min(999, Math.floor(+it.no));
  if (+it.pages > 0) o.pages = Math.min(200, Math.floor(+it.pages));
  return o;
}

/** 다음(또는 오늘) 주일 날짜 YYYY-MM-DD (한국 시간 기준) */
export function nextSunday(from = new Date()) {
  const kst = new Date(from.getTime() + (9 * 60 + from.getTimezoneOffset()) * 60000);
  const d = new Date(kst.getFullYear(), kst.getMonth(), kst.getDate());
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 준비할 주일: 주일 저녁 6시가 지나면 다음 주일 */
export const upcomingSunday = () => nextSunday(new Date(Date.now() + 6 * 3600e3));

/** 처음 쓰는 교회를 위한 기본 순서 (준비 화면에서 [기본 순서 넣기]) */
export function starterItems(date) {
  return [
    { section: "예배 전", type: "cover", title: "주일 오전 예배", subtitle: date },
    { section: "예배 전 찬양", type: "lyrics", title: "찬양 제목", body: "가사 첫째 줄\n가사 둘째 줄\n\n빈 줄을 넣으면 다음 화면으로 넘어갑니다" },
    { section: "묵도", type: "title", title: "묵도" },
    { section: "찬송", type: "hymn", no: 1 },
    { section: "성시교독", type: "responsive", no: 1 },
    { section: "신앙고백", type: "title", title: "신앙고백", subtitle: "사도신경" },
    { section: "대표기도", type: "title", title: "대표기도", subtitle: "○○○ 장로" },
    { section: "성경봉독", type: "text", title: "본문", body: "성경 앱에서 본문을 복사해 여기에 붙여 넣으세요.\n길면 화면에 맞게 저절로 나뉩니다." },
    { section: "설교", type: "title", title: "설교 제목", subtitle: "○○○ 목사" },
    { section: "찬송", type: "hymn", no: 2 },
    { section: "교회 소식", type: "text", title: "교회 소식", body: "1. 소식 하나\n2. 소식 둘" },
    { section: "축도", type: "title", title: "축도" },
    { section: "예배 후", type: "logo" },
  ];
}

/** 발표자 화면에서 그때그때 넣은 것인지: 예배 준비 순서(base)에 없는 PPT·유튜브·'설교 중 성경' */
export function addedLive(it) { const k = uiType(it); return k === "ppt" || k === "video" || it.section === "설교 중 성경"; }

/** [기본 정렬]: 예배 준비에서 저장한 순서(base) 그대로 되돌림.
 *  ★2026-12-14 목사님: 발표자 화면에서 넣은 PPT가 기본 정렬에 남아 있으면 '기본'이 아님 → 그런 것(addedLive)은 뺌.
 *  예배 준비에서 나중에 더한 순서(찬송·본문 등 base에 없는 것)는 지우지 않고 바로 앞 순서 뒤에 둠 */
export const sameItem = (a, b) => !!(a && b && uiType(a) === uiType(b) && (a.section || "") === (b.section || "") && (a.title || "") === (b.title || "")
  && (a.mkey || "") === (b.mkey || "") && (+a.no || 0) === (+b.no || 0));
export function restoreBase(items, base) {
  const same = sameItem;
  const out = base.map((b) => ({ b, extras: [] })), head = [];
  let anchor = -1;
  for (const it of items) {
    const bi = base.findIndex((b) => same(b, it));
    if (bi >= 0) { anchor = bi; continue; }
    if (addedLive(it)) continue;
    (anchor < 0 ? head : out[anchor].extras).push(it);
  }
  return [...head, ...out.flatMap((o) => [o.b, ...o.extras])];
}
