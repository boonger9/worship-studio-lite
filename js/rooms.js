// 예배 방: 주일 낮 · 주일 오후·저녁 · 수요기도회 · 금요기도회 + 교회가 더하는 특별예배 방
// 방마다 예배 순서·슬라이드를 따로 둡니다.
//   덱 이름(deckId): 주일 낮 = "2026-12-13" (예전과 같음), 다른 방 = "2026-12-13_pm" 처럼 날짜_방
//   방 목록: Realtime Database rooms/{방} = { name, day(요일 0=주일 … 6=토, 특별예배는 -1), order }
//   rooms가 비어 있으면 기본 4개를 씁니다 (규칙을 다시 붙이기 전에도 기본 방은 그대로 됨).
import { rtdb, ref, onValue, set, remove } from "./firebase.js";

export const MAIN_ROOM = "am";
export const DEFAULT_ROOMS = {
  am: { name: "주일 낮 예배", day: 0, order: 1 },
  pm: { name: "주일 오후·저녁 예배", day: 0, order: 2 },
  wed: { name: "수요기도회", day: 3, order: 3 },
  fri: { name: "금요기도회", day: 5, order: 4 },
};
const DAY = ["주일", "월", "화", "수", "목", "금", "토"];
export const dayName = (d) => (d >= 0 ? DAY[d] + (d ? "요일" : "") : "특별");

const ROOM_RE = /^[a-z0-9]{1,6}$/;
export const deckIdOf = (date, room) => (!room || room === MAIN_ROOM ? date : `${date}_${room}`);
export function parseDeckId(id) {
  const m = String(id || "").match(/^(\d{4}-\d{2}-\d{2})(?:_([a-z0-9]{1,6}))?$/);
  return m ? { date: m[1], room: m[2] || MAIN_ROOM } : null;
}

/** 방 목록 (정렬된 배열 [{key,name,day,order}]) 실시간. 기본 4개는 늘 있음(이름만 바꿀 수 있음) */
let rooms = sortRooms(DEFAULT_ROOMS);
const subs = new Set();
let started = false;
function sortRooms(obj) {
  const all = { ...DEFAULT_ROOMS, ...(obj || {}) };
  return Object.entries(all).filter(([k, v]) => ROOM_RE.test(k) && v && v.name)
    .map(([key, v]) => ({ key, name: String(v.name), day: Number.isInteger(+v.day) ? +v.day : -1, order: +v.order || 99, special: !DEFAULT_ROOMS[key] }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}
export function watchRooms(cb) {
  subs.add(cb); cb(rooms);
  if (!started && rtdb) {
    started = true;
    onValue(ref(rtdb, "rooms"), (s) => { rooms = sortRooms(s.val()); subs.forEach((f) => f(rooms)); }, () => {});
  }
  return () => subs.delete(cb);
}
export const getRooms = () => rooms;
export const roomOf = (key) => rooms.find((r) => r.key === key) || rooms[0];

/** 특별예배 방 더하기 → 새 방 열쇠 */
export async function addRoom(name) {
  name = String(name || "").trim().slice(0, 30);
  if (!name) throw new Error("방 이름을 적어 주세요.");
  let n = 1; while (rooms.some((r) => r.key === "sp" + n)) n++;
  const key = "sp" + n;
  await set(ref(rtdb, "rooms/" + key), { name, day: -1, order: 10 + n });
  return key;
}
export async function renameRoom(key, name) {
  const r = roomOf(key); name = String(name || "").trim().slice(0, 30);
  if (!name) return;
  await set(ref(rtdb, "rooms/" + key), { name, day: r.day, order: r.order });
}
/** 특별예배 방 빼기 (그 방에 만든 예배는 그대로 남음) */
export async function deleteRoom(key) {
  if (DEFAULT_ROOMS[key]) throw new Error("기본 방은 뺄 수 없습니다.");
  await remove(ref(rtdb, "rooms/" + key));
}

/** 그 요일의 가장 가까운 날 (오늘 포함, 한국 시간). 주일 방은 저녁 6시가 지나면 다음 주일 */
export function nextDay(day, from = new Date()) {
  const t = new Date(from.getTime() + 6 * 3600e3);   // 저녁 6시 이후면 내일부터
  const kst = new Date(t.getTime() + (9 * 60 + t.getTimezoneOffset()) * 60000);
  const d = new Date(kst.getFullYear(), kst.getMonth(), kst.getDate());
  if (day >= 0) d.setDate(d.getDate() + ((7 + day - d.getDay()) % 7));
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 방마다 처음 쓰는 교회를 위한 기본 순서 */
export function starterFor(room, date) {
  const r = typeof room === "string" ? roomOf(room) : room;
  const cover = { section: "예배 전", type: "cover", title: r.name, subtitle: date };
  if (r.key === "wed" || r.key === "fri") return [
    cover,
    { section: "찬양", type: "lyrics", title: "찬양 제목", body: "가사 첫째 줄\n가사 둘째 줄\n\n빈 줄을 넣으면 다음 화면으로 넘어갑니다" },
    { section: "기도", type: "title", title: "기도", subtitle: "○○○ 집사" },
    { section: "성경봉독", type: "text", title: "본문", body: "성경 본문" },
    { section: "말씀", type: "title", title: "말씀 제목", subtitle: "○○○ 목사" },
    { section: "기도회", type: "title", title: "합심 기도" },
    { section: "주기도문", type: "title", title: "주기도문" },
    { section: "예배 후", type: "logo" },
  ];
  if (r.key === "pm") return [
    cover,
    { section: "찬송", type: "hymn", no: 1 },
    { section: "대표기도", type: "title", title: "대표기도", subtitle: "○○○ 집사" },
    { section: "성경봉독", type: "text", title: "본문", body: "성경 본문" },
    { section: "설교", type: "title", title: "설교 제목", subtitle: "○○○ 목사" },
    { section: "찬송", type: "hymn", no: 2 },
    { section: "주기도문", type: "title", title: "주기도문" },
    { section: "예배 후", type: "logo" },
  ];
  return null;   // 주일 낮·특별예배: deck.js starterItems
}
