// 날짜 칸: 누르면 달력이 열리고, 달력에서 고르면 바로 / 자판으로 치는 중이면 1.5초 기다렸다가 / Enter는 바로 불러옴
// (숫자를 칠 때마다 2026-12-0, 2026-12-01 … 같은 중간 날짜를 불러오던 문제를 막음)
const OK = /^20\d\d-\d\d-\d\d$/;

export function onDatePick(input, fn) {
  let typedAt = 0, timer = null;
  const fire = () => {
    clearTimeout(timer); timer = null;
    const v = input.value;
    if (OK.test(v)) { rememberDate(v); fn(v); }
  };
  input.addEventListener("click", () => { try { input.showPicker && input.showPicker(); } catch (e) {} });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); fire(); return; }
    typedAt = Date.now();
  });
  input.addEventListener("change", () => {
    clearTimeout(timer);
    if (Date.now() - typedAt < 600) timer = setTimeout(fire, 1500); else fire();
  });
  input.addEventListener("blur", () => { if (timer) fire(); });
}

/* 마지막으로 작업한 예배 날짜를 이 기기에 기억 → 예배 준비·주보·콘티·인쇄를 오가도 같은 날짜로 열림.
   지난 날짜(오늘까지)는 버리고 다가오는 주일로 (단, 6시간 안에 고른 날짜는 지난 날짜라도 따라감) */
const KEY = "wsl:workDate";
const todayKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
export function rememberDate(v) { try { if (OK.test(v)) { localStorage.setItem(KEY, v); localStorage.setItem(KEY + ":at", String(Date.now())); } } catch (e) {} }
/** 주소의 ?date= > 기억한 날짜(오늘 이후) > fallback */
export function startDate(fallback) {
  const q = new URLSearchParams(location.search).get("date");
  if (OK.test(q || "")) { rememberDate(q); return q; }
  let m = "", at = 0; try { m = localStorage.getItem(KEY) || ""; at = +localStorage.getItem(KEY + ":at") || 0; } catch (e) {}
  // 방금(6시간 안) 다른 화면에서 고른 날짜면 지난 날짜라도 그대로 (주보에서 12-13을 만들고 예배 준비로 오면 12-13)
  const recent = Date.now() - at < 6 * 3600e3;
  return OK.test(m) && (m >= fallback || m > todayKst() || recent) ? m : fallback;
}
