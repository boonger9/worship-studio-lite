// 날짜 칸: 누르면 달력이 열리고, 달력에서 고르면 바로 / 자판으로 치는 중이면 1.5초 기다렸다가 / Enter는 바로 불러옴
// (숫자를 칠 때마다 2026-12-0, 2026-12-01 … 같은 중간 날짜를 불러오던 문제를 막음)
const OK = /^20\d\d-\d\d-\d\d$/;

export function onDatePick(input, fn) {
  let typedAt = 0, timer = null;
  const fire = () => {
    clearTimeout(timer); timer = null;
    const v = input.value;
    if (OK.test(v)) fn(v);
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
