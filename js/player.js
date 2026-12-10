// 유튜브: 목록 하나 + 두 가지 틀기
// - [📺 송출]  : 송출 창(큰 화면)에 영상. 슬라이드를 넘기면 소리를 줄이며 자연스럽게 멈춤
// - [🔈 소리만]: 발표자 화면을 띄운 PC에서 영상·소리가 나고, 송출 창엔 슬라이드 그대로. 슬라이드를 넘겨도 계속
// 무엇을 틀지(live/media)는 발표자 화면·폰 리모컨이 정하고, 실제로 트는 쪽(송출 창 또는 발표자 화면)이
// 지금 상태(live/mprog)를 알려 줌. 같은 PC 창끼리는 BroadcastChannel("wsl-media")로도 바로 주고받음
import { rtdb, ref, onValue, set, update } from "./firebase.js";
import { parseYouTube, ytThumb } from "./deck.js";
import { esc } from "./render.js";

export const MAX_LIST = 60;
const MEDIA = "live/media", PROG = "live/mprog", PL = "playlists";
const MAIN = "bgm";   // 목록은 하나 (보안 규칙 3의 이름을 그대로 씀 → 규칙을 다시 붙일 필요 없음)
const OLD = ["video", "prayer"];   // 예전 3칸 → 하나로 합침
const bc = "BroadcastChannel" in window ? new BroadcastChannel("wsl-media") : null;

export const fmtTime = (t) => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`; };
const arr = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter((x) => x && x.v);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const small = (v) => ytThumb(v).replace("hqdefault", "mqdefault");
// 같은 창 안에서도 알림이 가게 (BroadcastChannel은 보낸 창에는 안 옴)
const local = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));

/** 저장된 목록 [{v,t,s}] — 예전 3칸에 넣어 둔 곡도 하나로 모아 보여 줌 */
export function watchList(fn) {
  return onValue(ref(rtdb, PL), (snap) => {
    const v = snap.val() || {}, seen = new Set(), out = [];
    for (const k of [MAIN, ...OLD]) for (const x of arr(v[k])) if (!seen.has(x.v)) { seen.add(x.v); out.push(x); }
    fn(out, OLD.some((k) => arr(v[k]).length));
  }, () => fn([], false));
}
const rulesMsg = (e) => String(e && (e.code || e.message)).includes("PERMISSION")
  ? new Error("보안 규칙이 옛 것이라 저장하지 못했습니다. 홈 → 🩺 설치 확인 ⑤에서 보안 규칙을 새로 붙여 넣어 주세요.") : e;
export async function saveList(list) {
  const clean = list.slice(0, MAX_LIST).map((x) => { const o = { v: String(x.v), t: String(x.t || "").slice(0, 200) }; if (x.s) o.s = Math.max(0, Math.floor(+x.s || 0)); return o; });
  try { await update(ref(rtdb, PL), { [MAIN]: clean.length ? clean : null, video: null, prayer: null }); } catch (e) { throw rulesMsg(e); }
}
export async function ytTitle(id) {
  try {
    const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + id));
    if (r.ok) return String((await r.json()).title || "").slice(0, 200);
  } catch (e) {}
  return "";
}

/** 유튜브 재생기(IFrame API) 불러오기 */
let ytApi = null;
export function loadYT() {
  if (ytApi) return ytApi;
  ytApi = new Promise((ok, bad) => {
    if (window.YT && window.YT.Player) return ok(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) try { prev(); } catch (e) {} ok(window.YT); };
    const sc = document.createElement("script"); sc.src = "https://www.youtube.com/iframe_api";
    sc.onerror = () => { ytApi = null; bad(new Error("유튜브에 연결하지 못했습니다 (인터넷 확인)")); };
    document.head.appendChild(sc);
  });
  return ytApi;
}

/* ---------- 정하는 쪽 (발표자 화면 · 폰 리모컨) ---------- */
export function createMediaCtl(who) {
  let media = null, prog = null, progAt = 0, bcAt = 0, rulesOld = false;
  const subs = new Set();
  const fresh = () => (prog && Date.now() - progAt < 10000 ? prog : null);
  const fire = () => subs.forEach((f) => f({ media, prog: fresh() }));
  const nearAt = () => Date.now() - bcAt < 2500;
  onValue(ref(rtdb, MEDIA), (snap) => { media = snap.val(); fire(); }, () => {});
  onValue(ref(rtdb, PROG), (snap) => {
    if (nearAt()) return;   // 같은 PC가 직접 알려 주는 중이면 그쪽(더 빠름)
    const p = snap.val(); prog = p; progAt = p ? Date.now() : 0; fire();
  }, () => {});
  const gotNear = (p) => { bcAt = Date.now(); prog = p; progAt = p ? Date.now() : 0; fire(); };
  if (bc) bc.addEventListener("message", (e) => { const d = e.data || {}; if ("prog" in d) gotNear(d.prog); });
  window.addEventListener("wsl-mprog", (e) => gotNear(e.detail));
  setInterval(() => { if (prog && Date.now() - progAt > 10000) fire(); }, 3000);
  // 송출 창이 다른 창에 가려져 있으면 크롬이 그 창의 시계를 느리게 돌려서 상태 알림이 늦어짐
  // → 1초마다 "지금 어때?"를 물어봄 (물음에 대한 대답은 느려지지 않음)
  setInterval(() => { if (media) { if (bc) bc.postMessage({ ask: 1 }); local("wsl-media", { ask: 1 }); } }, 1000);

  async function write(m) {
    media = m; fire();
    if (bc) bc.postMessage({ media: m });
    local("wsl-media", { media: m });
    try { await set(ref(rtdb, MEDIA), m); }
    catch (e) { if (String(e && (e.code || e.message)).includes("PERMISSION")) { rulesOld = true; fire(); } }
  }
  const ctl = {
    get media() { return media; },
    get rulesOld() { return rulesOld; },
    on(f) { subs.add(f); f({ media, prog: fresh() }); return () => subs.delete(f); },
    /** audio=true: 소리만(발표자 화면 PC에서) · false: 송출 창 큰 화면에 */
    play(entry, i, audio) {
      const m = { go: uid(), v: entry.v, t: String(entry.t || "").slice(0, 200), list: i >= 0 ? MAIN : "", i: i >= 0 ? i : -1, audio: !!audio, at: Date.now(), by: who };
      if (entry.s) m.s = Math.floor(entry.s);
      return write(m);
    },
    /** 틀던 곡을 그 자리부터 다른 방식으로 */
    switchMode() {
      if (!media) return;
      const p = fresh();   // 목록에서 다음 곡으로 넘어갔을 수 있으니 지금 실제로 나오는 곡으로
      if (p && p.v) return ctl.play({ v: p.v, t: p.t, s: p.cur }, p.i ?? -1, !media.audio);
      return ctl.play({ v: media.v, t: media.t, s: media.s || 0 }, media.i ?? -1, !media.audio);
    },
    async cmd(op, val = 0) {
      if (!media) return;
      const c = { n: Date.now() + Math.random(), op, val: +val || 0 };
      media = { ...media, cmd: c }; fire();
      if (bc) bc.postMessage({ cmd: c, go: media.go });
      local("wsl-media", { cmd: c, go: media.go });
      try { await update(ref(rtdb, MEDIA), { cmd: c }); } catch (e) {}
    },
    stop() { return media || fresh() ? write(null) : null; },
    /** 소리를 줄이며 끝냄 (기본 3초) */
    fade(ms = 3000) { if (!media) return; const go = media.go; ctl.cmd("fade", ms); setTimeout(() => { if (media && media.go === go) write(null); }, ms + 400); },
    /** 슬라이드를 움직였을 때: 송출 중인 영상은 소리를 줄이며 멈춤 (소리만은 계속) */
    slideMoved() { if (!media || media.audio) return; const go = media.go; ctl.cmd("slide", 1500); setTimeout(() => { if (media && media.go === go) write(null); }, 1900); },
    /** 지금 큰 화면을 영상이 차지하고 있으면 그 영상 */
    screenNow() { const m = media; if (!m || m.audio) return null; const p = fresh(); if (p && p.st === "fading") return null; return { vid: m.v, title: m.t }; },
  };
  return ctl;
}

/* ---------- 실제로 트는 쪽 ----------
   송출 창: audio=false 인 것만 (큰 화면) · 발표자 화면: audio=true 인 것만 (소리만)
   host: { box(c) → 재생기를 넣을 자리의 id, drop(), changed(), hide?() } */
export function createEngine(audio, host) {
  let go = "", dead = "", cur = null, player = null, timer = 0, fadeT = 0, first = true, stat = "none", err = "", vol = 100, was = false;
  let list = [];
  watchList((l) => list = l);
  const seen = new Set();
  function stop() {
    clearTimeout(timer); clearInterval(fadeT); fadeT = 0;
    try { player && player.destroy(); } catch (e) {}
    player = null; if (cur) host.drop(); cur = null; stat = "none"; err = "";
  }
  function end() { dead = go; stop(); host.changed(); report(); }
  async function start(c) {
    stop(); cur = c; stat = "loading";
    const id = host.box(c);
    host.changed();
    let YT;
    try { YT = await loadYT(); } catch (e) { if (cur === c) { stat = "error"; err = e.message; report(); } return; }
    if (cur !== c) return;
    player = new YT.Player(id, {
      width: "100%", height: "100%", videoId: c.v, host: "https://www.youtube.com",
      playerVars: { autoplay: 1, start: c.s || 0, controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, disablekb: 1, origin: location.origin },
      events: {
        onReady: (e) => {
          if (cur !== c) return;
          e.target.unMute(); e.target.setVolume(vol); e.target.playVideo();
          // 이 창을 한 번도 누르지 않아 브라우저가 소리 있는 자동 재생을 막을 때만 소리 없이 재생 (→ 창을 한 번 클릭하면 소리가 남)
          // 이미 누른 적이 있으면 소리 없이 바꾸지 않음 (광고·느린 인터넷으로 늦게 시작하는 것까지 소리를 꺼 버리던 문제)
          const clicked = !navigator.userActivation || navigator.userActivation.hasBeenActive;
          if (!clicked) timer = setTimeout(() => { if (cur !== c || !player) return; const st = player.getPlayerState(); if (st === -1 || st === 5) { player.mute(); player.playVideo(); } }, 3000);
        },
        onStateChange: (e) => {
          if (cur !== c || !player) return;
          if (e.data === 1 && !fadeT) stat = player.isMuted() ? "muted" : "playing";
          else if (e.data === 2 && !fadeT) stat = "paused";
          else if (e.data === 0) {
            // 목록에서 틀었으면 다음 곡으로 이어서 (마지막 곡 뒤엔 처음으로), 아니면 끝
            if (c.i >= 0 && list.length > 1) { next(1); return; }
            stat = "ended"; report(); end(); return;
          }
          report();
        },
        onError: (e) => {
          if (cur !== c) return;
          stat = "error";
          err = e.data === 101 || e.data === 150 || e.data === 153 ? "이 영상은 올린 사람이 다른 곳에서 틀지 못하게 막아 두었습니다. 다른 영상을 넣어 주세요."
            : e.data === 100 ? "영상을 찾을 수 없습니다 (지워졌거나 비공개)." : "영상을 틀지 못했습니다 (오류 " + e.data + ").";
          report();
        },
      },
    });
  }
  function next(d) {
    const c = cur; if (!c || c.i < 0 || !list.length) return;
    const i = ((c.i + d) % list.length + list.length) % list.length, x = list[i];
    start({ v: x.v, t: x.t || "", s: x.s || 0, i, audio });
  }
  function fade(ms) {
    if (fadeT) return;
    if (!player) { end(); return; }
    let v0 = 0; try { v0 = player.isMuted() ? 0 : player.getVolume(); } catch (e) {}
    const t0 = Date.now(); stat = "fading"; report();
    fadeT = setInterval(() => { const k = Math.min(1, (Date.now() - t0) / ms); try { player.setVolume(Math.round(v0 * (1 - k))); } catch (e) {} if (k >= 1) { clearInterval(fadeT); fadeT = 0; end(); } }, 80);
  }
  function runCmd(cm) {
    if (!cm || seen.has(cm.n)) return; seen.add(cm.n); if (seen.size > 60) seen.delete(seen.values().next().value);
    if (!cur) return;
    if (cm.op === "next") return next(1);
    if (cm.op === "prev") return next(-1);
    if (cm.op === "fade") return fade(cm.val || 3000);
    if (cm.op === "slide") return api.slideMoved(cm.val || 1500);   // 슬라이드로 넘어감: 영상은 바로 내리고 소리는 줄이며
    const p = player; if (!p) return;
    try {
      if (cm.op === "pause") { p.pauseVideo(); stat = "paused"; }
      if (cm.op === "play") { if (p.isMuted() && vol > 0 && stat === "muted") p.unMute(); p.playVideo(); }
      if (cm.op === "toggle") { if (p.getPlayerState() === 1 || p.getPlayerState() === 3) { p.pauseVideo(); stat = "paused"; } else p.playVideo(); }
      if (cm.op === "seek") p.seekTo(Math.max(0, cm.val || 0), true);
      if (cm.op === "skip") p.seekTo(Math.max(0, p.getCurrentTime() + (cm.val || 0)), true);
      if (cm.op === "vol") { vol = Math.max(0, Math.min(100, cm.val || 0)); p.setVolume(vol); if (vol > 0) p.unMute(); else p.mute(); }
      if (cm.op === "mute") { if (p.isMuted()) p.unMute(); else p.mute(); }
      if (cm.op === "unmute") { p.unMute(); p.setVolume(vol || 100); if (p.getPlayerState() !== 1) p.playVideo(); }
    } catch (e) {}
    report();
  }
  function onMedia(m) {
    if (m && m.__cmd) { if (m.go === go) runCmd(m.__cmd); return; }
    const mine = m && m.v && !!m.audio === audio;
    if (!mine) { first = false; if (go) { go = ""; if (cur) { stop(); host.changed(); report(); } } return; }
    if (m.cmd && (first || m.go !== go)) seen.add(m.cmd.n);   // 창을 새로 열기 전에 보낸 옛 명령은 무시
    if (first && m.at && Date.now() - m.at > 3 * 3600e3) dead = m.go;   // 몇 시간 전에 끄지 않고 둔 곡은 창을 새로 열 때 틀지 않음
    first = false;
    if (m.go !== go) {
      if (m.go === dead) return;   // 이미 끝낸 것 (넘겨서 멈춘 영상 · 천천히 끈 곡)
      go = m.go; start({ v: m.v, t: m.t || "", s: m.s || 0, i: m.i ?? -1, audio });
    }
    if (m.cmd) runCmd(m.cmd);
  }
  onValue(ref(rtdb, MEDIA), (snap) => onMedia(snap.val()), () => {});
  const fromMsg = (d) => { if (d.ask) { if (cur) report(); return; } if ("media" in d) onMedia(d.media); else if (d.cmd) onMedia({ __cmd: d.cmd, go: d.go }); };
  if (bc) bc.addEventListener("message", (e) => fromMsg(e.data || {}));
  window.addEventListener("wsl-media", (e) => fromMsg(e.detail || {}));
  function report() {
    if (!cur) { if (was) { was = false; reportProg(null); } return; }
    was = true;
    let c = 0, dur = 0, v = vol, muted = false;
    try { if (player && player.getCurrentTime) { c = player.getCurrentTime() || 0; dur = player.getDuration() || 0; v = player.getVolume(); muted = player.isMuted(); } } catch (e) {}
    reportProg({ v: cur.v, t: cur.t, list: cur.i >= 0 ? MAIN : "", i: cur.i, audio, cur: c, dur, vol: v, muted, st: stat, msg: stat === "error" ? err : "" });
  }
  setInterval(report, 500);
  // 소리 없이 재생 중이면 이 창 아무 데나 한 번 클릭해도 소리가 남
  document.addEventListener("click", () => { try { if (player && player.isMuted() && stat === "muted") { player.unMute(); player.setVolume(vol || 100); stat = "playing"; } } catch (e) {} }, true);
  const api = {
    /** 지금 큰 화면을 차지하고 있나 (소리를 줄이는 중이면 이미 슬라이드로 돌아간 것) */
    get active() { return !!cur && stat !== "fading"; },
    /** 송출 창: 슬라이드가 바뀌면 영상은 바로 내리고 소리는 줄이며 멈춤 */
    slideMoved(ms = 1500) { if (!cur || fadeT) return; dead = go; stat = "fading"; if (host.hide) host.hide(); fade(ms); },
  };
  return api;
}

let lastCloud = 0, lastCloudNull = false;
/** 지금 재생 상태 알림: 같은 PC는 0.5초마다, 폰 리모컨(인터넷)은 1초마다 */
export function reportProg(p) {
  if (bc) bc.postMessage({ prog: p });
  local("wsl-mprog", p);
  const now = Date.now();
  if (!p) { if (lastCloudNull) return; lastCloudNull = true; set(ref(rtdb, PROG), null).catch(() => {}); return; }
  lastCloudNull = false;
  if (now - lastCloud < 950 && p.st !== "ended" && p.st !== "error" && p.st !== "fading") return;
  lastCloud = now;
  const o = { v: p.v, t: String(p.t || "").slice(0, 200), list: p.list || "", i: p.i ?? -1, audio: !!p.audio, cur: Math.round((p.cur || 0) * 10) / 10, dur: Math.round(p.dur || 0), vol: Math.round(p.vol ?? 100), muted: !!p.muted, st: p.st || "", at: now };
  if (p.msg) o.msg = String(p.msg).slice(0, 200);
  set(ref(rtdb, PROG), o).catch(() => {});
}

/* ---------- 화면: 유튜브 화면 하나 + 재생 막대 + [▶ 유튜브] 목록 펼침 ----------
   full(발표자 화면): 유튜브 화면이 보이고(소리만은 여기서 소리까지 남), 목록에 넣기·빼기
   폰 리모컨: 작은 그림 + 목록에서 골라 틀기·멈추기 */
export function mountMediaUI(root, ctl, { full = true } = {}) {
  root.classList.add("md");
  root.innerHTML = `
    <div class="md-now" data-k="now" hidden>
      <div class="md-screen" data-k="screen"><div class="md-own" data-k="own"></div><div class="md-mir" data-k="mir"></div><img class="md-thumb" data-k="thumb" alt="" referrerpolicy="no-referrer"></div>
      <div class="md-info"><span class="md-badge" data-k="badge"></span><b data-k="title"></b><span class="cap" data-k="stat"></span></div>
      <input type="range" class="yb-seek" data-k="seek" min="0" max="1000" value="0" step="1" title="끌어서 원하는 곳으로">
      <div class="md-ctl">
        <button class="btn sm" data-c="prev" title="이전 곡">⏮</button>
        <button class="btn sm" data-c="back" title="10초 뒤로">-10초</button>
        <button class="btn sm md-play" data-c="toggle" title="멈춤/재생">⏸</button>
        <button class="btn sm" data-c="fwd" title="10초 앞으로">+10초</button>
        <button class="btn sm" data-c="next" title="다음 곡">⏭</button>
        <span class="yb-time" data-k="time">0:00 / 0:00</span>
      </div>
      <div class="md-ctl">
        <button class="btn sm" data-c="mute" data-k="mute" title="소리 끄기/켜기">🔊</button>
        <input type="range" class="yb-vol" data-k="vol" min="0" max="100" value="100" title="소리 크기">
        <span class="grow"></span>
        <button class="btn sm" data-c="unmute" data-k="unmute" hidden>🔊 소리 켜기</button>
      </div>
      <div class="md-ctl">
        <button class="btn sm" data-c="switch" data-k="switch"></button>
        <button class="btn sm" data-c="fade" title="3초 동안 소리를 줄이며 끝냄">🌙 천천히 끄기</button>
        <button class="btn sm" data-c="stop" title="바로 끝냄">■ 끄기</button>
      </div>
    </div>
    <button class="btn md-open" data-k="open">▶ 유튜브 <span class="muted" data-k="openTxt">목록 펼치기 ▾</span></button>
    <div class="md-pop" data-k="pop" hidden>
      <p class="cap md-tip"><b>📺 송출</b> 큰 화면에 영상 · 슬라이드를 넘기면 소리를 줄이며 멈춤<br><b>🔈 소리만</b> 큰 화면은 슬라이드 그대로 · ${full ? "이 PC에서" : "발표자 화면 PC에서"} 영상과 소리 · 넘겨도 계속</p>
      <div class="md-list" data-k="list"></div>
      ${full ? `<div class="md-add">
        <input type="url" data-k="url" placeholder="유튜브 주소 붙여 넣기 (유튜브 [공유] → [복사])" inputmode="url">
        <div class="md-add-prev" data-k="prev"></div>
        <button class="btn primary sm" data-k="add" disabled>＋ 목록에 넣기</button>
      </div>` : `<p class="cap">곡을 넣거나 빼는 일은 PC 발표자 화면에서 합니다.</p>`}
      <p class="cap md-msg" data-k="msg"></p>
    </div>`;
  const k = (n) => root.querySelector(`[data-k="${n}"]`);
  let list = [], st = { media: null, prog: null }, seeking = false, voling = false;
  const msg = (t) => { k("msg").textContent = t || ""; };

  k("open").onclick = () => { const h = !k("pop").hidden; k("pop").hidden = h; k("openTxt").textContent = h ? "목록 펼치기 ▾" : "접기 ▴"; root.classList.toggle("open", !h); };
  const nowIdx = () => { const p = st.prog, m = st.media; if (!m) return -1; return p && p.v ? p.i ?? -1 : m.i ?? -1; };
  function paintList() {
    const ni = nowIdx(), m = st.media;
    k("list").innerHTML = list.map((x, i) => {
      const on = !!m && i === ni && ((st.prog && st.prog.v) || m.v) === x.v;
      return `<div class="md-it${on ? " on" : ""}" data-i="${i}">
        <img class="md-it-img" src="${small(x.v)}" alt="" referrerpolicy="no-referrer" loading="lazy">
        <div class="md-it-txt"><b>${on ? "🔊 " : ""}${esc(x.t || "영상")}</b>${x.s ? `<span class="cap">${fmtTime(x.s)}부터</span>` : ""}
          <div class="md-it-btns"><button class="btn sm md-go-s" data-act="screen" title="송출 창 큰 화면에">📺 송출</button><button class="btn sm md-go-a" data-act="audio" title="큰 화면은 슬라이드 그대로, 소리만">🔈 소리만</button>
          ${full ? `<span class="grow"></span><button class="btn sm" data-act="up" title="위로"${i ? "" : " disabled"}>↑</button><button class="btn sm" data-act="del" title="목록에서 빼기">✕</button>` : ""}</div></div>
      </div>`;
    }).join("") || `<p class="cap md-empty">${full ? "아직 곡이 없습니다. 아래에 유튜브 주소를 넣어 주세요. 여러 개 넣어 두고 골라 틀 수 있습니다." : "아직 곡이 없습니다. PC 발표자 화면에서 넣어 주세요."}</p>`;
  }
  k("list").onclick = async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const i = +b.closest("[data-i]").dataset.i, items = [...list], x = items[i]; if (!x) return;
    const act = b.dataset.act;
    if (act === "screen" || act === "audio") { msg(""); ctl.play(x, i, act === "audio"); return; }
    if (act === "del") {
      if (!confirm(`'${x.t || "영상"}'을(를) 목록에서 뺄까요?`)) return;
      items.splice(i, 1);
      const nowV = (st.prog && st.prog.v) || (st.media && st.media.v);
      if (nowV === x.v || !items.length) ctl.stop();   // 틀고 있던 곡을 빼거나 목록을 다 비우면 멈추고 화면도 깨끗이
    }
    if (act === "up" && i > 0) items.splice(i - 1, 2, items[i], items[i - 1]);
    try { await saveList(items); msg(""); } catch (err) { msg("⚠ " + err.message); }
  };
  if (full) {
    let pick = null;
    const urlIn = k("url");
    urlIn.addEventListener("input", async () => {
      const y = parseYouTube(urlIn.value); pick = y ? { v: y.id, s: y.start || 0, t: "" } : null;
      k("add").disabled = !y;
      k("prev").innerHTML = y ? `<img src="${small(y.id)}" alt="" referrerpolicy="no-referrer"><b data-k="ptitle">영상</b>`
        : urlIn.value.trim() ? `<span class="bad">유튜브 주소가 아닙니다. 유튜브에서 [공유] → [복사]한 주소를 넣어 주세요.</span>` : "";
      if (!y) return;
      const t = await ytTitle(y.id);
      if (pick && pick.v === y.id) { pick.t = t; const el = k("prev").querySelector("[data-k=ptitle]"); if (el) el.textContent = t || "영상"; }
    });
    k("add").onclick = async () => {
      if (!pick) return;
      if (list.length >= MAX_LIST) { msg(`${MAX_LIST}곡까지 넣을 수 있습니다.`); return; }
      try { await saveList([...list, { ...pick, t: pick.t || "영상" }]); urlIn.value = ""; pick = null; k("prev").innerHTML = ""; k("add").disabled = true; msg("목록에 넣었습니다. [📺 송출] 또는 [🔈 소리만]을 누르면 바로 나갑니다."); }
      catch (err) { msg("⚠ " + err.message); }
    };
  }

  const seek = k("seek"), vol = k("vol");
  root.querySelector(".md-now").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    const c = b.dataset.c;
    if (c === "stop") ctl.stop();
    else if (c === "fade") ctl.fade();
    else if (c === "switch") ctl.switchMode();
    else if (c === "back") ctl.cmd("skip", -10);
    else if (c === "fwd") ctl.cmd("skip", 10);
    else if (c === "toggle") { const s2 = st.prog && st.prog.st; ctl.cmd(s2 === "paused" || s2 === "ended" ? "play" : "pause"); }
    else ctl.cmd(c);
  });
  seek.addEventListener("pointerdown", () => seeking = true);
  seek.addEventListener("input", () => { seeking = true; const d = (st.prog && st.prog.dur) || 0; k("time").textContent = `${fmtTime(seek.value / 1000 * d)} / ${fmtTime(d)}`; });
  seek.addEventListener("change", () => { const d = (st.prog && st.prog.dur) || 0; if (d) ctl.cmd("seek", seek.value / 1000 * d); setTimeout(() => seeking = false, 800); });
  vol.addEventListener("input", () => { voling = true; ctl.cmd("vol", +vol.value); });
  vol.addEventListener("change", () => setTimeout(() => voling = false, 800));

  const STAT = { loading: "⏳ 불러오는 중…", playing: "", paused: "⏸ 멈춤", ended: "■ 끝남", fading: "🌙 소리를 줄이며 멈추는 중…", none: "" };
  const mir = full ? mountMirror(k("mir")) : null;
  function paintNow() {
    const m = st.media, p = st.prog, on = !!m;
    k("now").hidden = !on; root.classList.toggle("playing", on);
    if (!on) { if (mir) mir.set(null); return; }
    const a = !!m.audio;
    k("badge").textContent = a ? "🔈 소리만 · 큰 화면은 슬라이드 그대로" : "📺 큰 화면에 송출 중";
    k("badge").className = "md-badge " + (a ? "a" : "s");
    k("title").textContent = (p && p.v ? p.t : "") || m.t || "영상";
    const where = a ? "발표자 화면" : "송출 창";
    k("stat").textContent = !p ? `${where}의 대답을 기다리는 중… (${a ? "발표자 화면을 연 PC" : "송출 창"}이 켜져 있어야 나옵니다)`
      : p.st === "error" ? "⚠ " + (p.msg || "틀지 못했습니다")
      : p.st === "muted" ? `🔇 소리 없이 재생 중: ${where}을 마우스로 한 번 클릭하면 소리가 납니다`
      : (STAT[p.st] ?? "");
    k("unmute").hidden = !(p && p.st === "muted");
    k("switch").textContent = a ? "📺 큰 화면으로 바꾸기" : "🔈 소리만으로 바꾸기";
    const listed = ((p && p.v ? p.i : m.i) ?? -1) >= 0 && list.length > 1;
    root.querySelectorAll('[data-c="prev"],[data-c="next"]').forEach((b) => b.disabled = !listed);
    if (p) {
      if (!seeking) { seek.value = p.dur ? Math.round(p.cur / p.dur * 1000) : 0; k("time").textContent = `${fmtTime(p.cur)} / ${fmtTime(p.dur)}`; }
      if (!voling) vol.value = p.muted ? 0 : (p.vol ?? 100);
      k("mute").textContent = p.muted || !p.vol ? "🔇" : "🔊";
      root.querySelector(".md-play").textContent = p.st === "playing" || p.st === "muted" ? "⏸" : "▶";
    }
    const vid = (p && p.v) || m.v;
    // 발표자 화면: 소리만이면 여기서 직접 트는 재생기가 보이고, 송출이면 송출 창 영상을 소리 없이 따라 보여 줌
    if (full) {
      k("own").hidden = !a; k("mir").hidden = a; k("thumb").hidden = true;
      if (a) mir.set(null); else mir.set(p && p.v ? p : { v: m.v, cur: m.s || 0, st: "loading" });
    } else { k("thumb").hidden = false; if (k("thumb").dataset.v !== vid) { k("thumb").dataset.v = vid; k("thumb").src = small(vid); } }
  }
  watchList((l, hasOld) => {
    list = l; paintList(); paintNow();
    if (full && !l.length && st.media) ctl.stop();   // 목록이 비면 틀던 것도 멈춤
    if (full && hasOld) saveList(l).catch(() => {});   // 예전 3칸에 넣은 곡을 하나로 합쳐 저장
  });
  let lastKey = "";
  ctl.on((s) => {
    st = s; paintNow();
    if (ctl.rulesOld && !k("msg").textContent) msg("⚠ 보안 규칙이 옛 것이라 폰 리모컨과 함께 쓸 수 없습니다(이 PC에서는 됩니다). 홈 → 🩺 설치 확인 ⑤에서 보안 규칙을 새로 붙여 넣어 주세요.");
    const key = `${nowIdx()}|${(s.prog && s.prog.v) || (s.media && s.media.v) || ""}`;
    if (key !== lastKey) { lastKey = key; paintList(); }
  });
  paintList();
  return {
    /** 발표자 화면이 '소리만'을 직접 틀 때 재생기를 넣을 자리 */
    ownBox() { const el = k("own"); el.innerHTML = `<div id="md-own-player"></div>`; return "md-own-player"; },
    clearOwn() { k("own").innerHTML = ""; },
  };
}

/** 발표자 화면의 작은 영상: 송출 창에서 나오는 영상을 소리 없이 시간 맞춰 따라감 */
function mountMirror(box) {
  let player = null, vid = "", ready = false, want = null, lastSeek = 0;
  box.innerHTML = `<div class="md-mir-p"></div><img class="md-mir-img" alt="" referrerpolicy="no-referrer">`;
  const img = box.querySelector("img");
  async function load(v, at) {
    vid = v; ready = false;
    try { if (player) player.destroy(); } catch (e) {}
    player = null; img.src = small(v); img.hidden = false;
    let YT; try { YT = await loadYT(); } catch (e) { return; }
    if (vid !== v) return;
    const el = document.createElement("div"); el.id = "md-mir-" + Math.random().toString(36).slice(2, 8); box.querySelector(".md-mir-p").replaceChildren(el);
    player = new YT.Player(el.id, {
      width: "100%", height: "100%", videoId: v, host: "https://www.youtube.com",
      playerVars: { autoplay: 1, mute: 1, start: Math.floor(at || 0), controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, disablekb: 1, origin: location.origin },
      events: { onReady: (e) => { ready = true; e.target.mute(); img.hidden = true; e.target.playVideo(); sync(); } },
    });
  }
  function sync() {
    if (!player || !ready || !want) return;
    try {
      const playing = want.st === "playing" || want.st === "muted" || want.st === "fading";
      const ps = player.getPlayerState();
      if (playing && ps !== 1 && ps !== 3) player.playVideo();
      if (!playing && ps === 1) player.pauseVideo();
      const d = Math.abs((player.getCurrentTime() || 0) - (want.cur || 0));
      if (d > 2.5 && Date.now() - lastSeek > 3000) { lastSeek = Date.now(); player.seekTo(want.cur || 0, true); }
    } catch (e) {}
  }
  return {
    set(p) {
      want = p;
      if (!p) { if (!vid) return; vid = ""; try { player && player.destroy(); } catch (e) {} player = null; box.querySelector(".md-mir-p").innerHTML = ""; img.hidden = true; return; }
      if (p.v !== vid) load(p.v, p.cur); else sync();
    },
  };
}
