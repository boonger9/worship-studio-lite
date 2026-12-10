// 자동 저장 (구글 문서처럼): 고치면 잠시 뒤 저절로 저장, 화면 오른쪽 아래에 '저장됨 ✓'
//  - 클라우드(Realtime Database)에 날짜별로 저장 → 다른 PC·폰에서 열어도 그대로
//  - 고치는 즉시 이 기기(localStorage)에도 적어 둠 → 저장 전에 창을 닫거나 인터넷이 끊겨도 다시 열면 되살림
//  - 클라우드 저장이 끝나면 이 기기 사본은 지움
const DRAFT = (key) => "wsl:draft:" + key;

/** 이 기기 사본: { at, data } */
export function readDraft(key) { try { const s = localStorage.getItem(DRAFT(key)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
export function writeDraft(key, data) { try { localStorage.setItem(DRAFT(key), JSON.stringify({ at: Date.now(), data })); } catch (e) { /* 꽉 차면 클라우드만 */ } }
export function dropDraft(key, at) {
  try { const d = readDraft(key); if (d && (!at || d.at <= at)) localStorage.removeItem(DRAFT(key)); } catch (e) {}
}

/* ---------- 화면 구석 표시 ---------- */
let badge = null;
function ensureBadge() {
  if (badge) return badge;
  badge = document.createElement("div");
  badge.id = "save-badge";
  badge.setAttribute("role", "status");
  badge.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:250;padding:7px 14px;border-radius:999px;font-size:14px;"
    + "background:#fff;border:1px solid #e5e7eb;box-shadow:0 2px 10px rgba(0,0,0,.08);color:#555;pointer-events:none;max-width:calc(100vw - 28px)";
  badge.hidden = true;
  document.body.appendChild(badge);
  return badge;
}
/** state: "saving" | "saved" | "local" | "error" | "" (숨김) */
export function showSave(state, note = "") {
  const b = ensureBadge();
  if (!state) { b.hidden = true; return; }
  b.hidden = false;
  const t = { saving: ["⏳ 저장 중…", "#555"], saved: ["저장됨 ✓", "#138a52"], local: ["⚠ 이 기기에만 저장됨", "#b45309"], error: ["⚠ 저장 못 함", "#c0262d"] }[state] || [state, "#555"];
  b.textContent = t[0] + (note ? " · " + note : "");
  b.style.color = t[1];
  b.style.pointerEvents = state === "local" || state === "error" ? "auto" : "none";
  b.title = note;
}

/**
 * 고칠 때마다 touch() → delay 뒤 save() 한 번. 저장 중에 또 고치면 끝난 뒤 다시 저장.
 * save()가 { local: true, note } 를 돌려주면 '이 기기에만 저장됨'으로 표시.
 */
export function autosaver(save, { delay = 1000 } = {}) {
  let timer = null, running = null, again = false, pending = false;
  async function run() {
    clearTimeout(timer); timer = null;
    if (running) { again = true; return running; }
    pending = false;
    showSave("saving");
    running = (async () => {
      try {
        const r = await save();
        if (r && r.skip) showSave("");
        else if (r && r.local) showSave("local", r.note || "");
        else showSave("saved", r && r.note || "");
      } catch (e) { pending = true; showSave("error", (e && e.message) || String(e)); }
    })();
    await running; running = null;
    if (again) { again = false; return run(); }
  }
  const api = {
    touch() { pending = true; showSave("saving"); clearTimeout(timer); timer = setTimeout(run, delay); },
    /** 기다리지 말고 지금 저장 (다른 날짜로 갈 때·창을 닫을 때) */
    flush() { if (timer || pending) return run(); return running || Promise.resolve(); },
    get dirty() { return !!(timer || running || pending); },
    /** 날짜를 바꿔 새로 불러올 때: 남은 저장 없이 처음 상태로 */
    reset() { clearTimeout(timer); timer = null; pending = false; again = false; },
  };
  // 창을 숨기거나 닫으면 남은 것을 바로 저장 (이 기기 사본은 이미 있으니 못 끝내도 다음에 되살림)
  addEventListener("pagehide", () => { api.flush(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") api.flush(); });
  // (닫을 때 "나가시겠습니까?"는 묻지 않음: 이 기기에 사본이 있어 다음에 열면 되살림)
  return api;
}

/** 권한 거절(옛 보안 규칙)인가 */
export const isPermission = (e) => /permission/i.test(String(e && (e.code || e.message)));
