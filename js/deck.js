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
        slides.push({ ...base, type: "title", title: label, subtitle: "⚠ 아직 그림을 준비하지 않았습니다 (예배 준비에서 [저장])", warn: true });
        return;
      }
      const idx = pickPages(it.pick, +it.pages);
      idx.forEach((n, p) => slides.push({ ...base, type: "image", score: true, title: label,
        image: "rtdb:" + mediaPath(deckId, it.mkey, n), page: idx.length > 1 ? `${p + 1}/${idx.length}` : "" }));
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
  return slides;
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

export const validDeckId = (id) => /^\d{4}-\d{2}-\d{2}$/.test(String(id || ""));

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
  if (!validDeckId(id)) throw new Error("날짜 형식이 맞지 않습니다.");
  const clean = { date: id, title: String(deck.title || "").slice(0, 80), updatedAt: Date.now(),
    items: (deck.items || []).map((it) => {
      const o = { type: it.type || "title" };
      for (const k of ["section", "title", "subtitle", "body", "pick", "mkey"]) if (it[k]) o[k] = String(it[k]);
      if (!["text", "lyrics", "image"].includes(o.type)) delete o.body;   // 종류를 바꾸면 남은 본문은 버림
      if (+it.no > 0) o.no = Math.min(999, Math.floor(+it.no));
      if (+it.pages > 0) o.pages = Math.min(200, Math.floor(+it.pages));
      return o;
    }) };
  await set(ref(rtdb, "decks/" + id), clean);
  cacheSave(id, clean);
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
