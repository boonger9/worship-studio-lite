// 유튜브: 목록 하나 + 두 가지 틀기
// - [📺 송출]  : 송출 창(큰 화면)에 영상. 슬라이드를 넘기면 소리를 줄이며 자연스럽게 멈춤
// - [🔈 소리만]: 발표자 화면을 띄운 PC에서 영상·소리가 나고, 송출 창엔 슬라이드 그대로. 슬라이드를 넘겨도 계속
// - 예배 순서에 넣은 '유튜브 장'도 같은 재생기로 틀고, 같은 단추로 조절함 (예전엔 따로 놀던 두 벌 장치)
// 무엇을 틀지(live/media)는 발표자 화면·폰 리모컨이 정하고, 실제로 트는 쪽(송출 창 또는 발표자 화면)이
// 지금 상태(live/mprog)를 알려 줌. 같은 PC 창끼리는 BroadcastChannel("wsl-media")로도 바로 주고받음
//
// 안정화 (2026-12-13):
// - 재생기는 한 번만 만들고 곡만 갈아 끼움(loadVideoById) → 곡 바꿀 때 검은 화면·끊김이 줄어듦
// - 올린 사람이 '퍼가기'를 막은 영상은 넣을 때 미리 시험해 알려 주고, 틀다가 막히면 다음 곡/슬라이드로
// - 단추는 누르는 즉시 모양이 바뀌고, 재생기 준비 전에 누른 명령은 기억했다가 실행
// - 우리가 멈추지 않았는데 유튜브가 스스로 멈추면 다시 틀고, '왜 멈췄는지'를 발표자 화면에 남김
import { rtdb, ref, onValue, set, update } from "./firebase.js";
import { parseYouTube, ytThumb } from "./deck.js";
import { esc } from "./render.js";
import { APP_VERSION } from "./version.js";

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

/* ---------- 송출이 막힌 영상 (이 PC에 기억: 발표자 화면·송출 창이 같은 PC라 함께 씀) ---------- */
const BAD_KEY = "wsl:yt-blocked";
export function blockedSet() { try { return new Set(JSON.parse(localStorage.getItem(BAD_KEY) || "[]")); } catch (e) { return new Set(); } }
export function markBlocked(v, on = true) {
  const s = blockedSet(); if (s.has(v) === on) return;
  if (on) s.add(v); else s.delete(v);
  try { localStorage.setItem(BAD_KEY, JSON.stringify([...s].slice(-200))); } catch (e) {}
  local("wsl-blocked", v);
}
const VOL_KEY = "wsl:yt-vol";
const savedVol = () => { const v = parseInt(localStorage.getItem(VOL_KEY), 10); return isFinite(v) ? Math.max(0, Math.min(100, v)) : 100; };
const isBlockCode = (c) => c === 101 || c === 150;
export const errText = (c) => isBlockCode(c) ? "이 영상은 올린 사람이 다른 곳에서 틀지 못하게 막아 두었습니다 (유튜브 사이트에서만 나옴)."
  : c === 153 ? "유튜브 재생기가 이 사이트를 확인하지 못했습니다 (오류 153). 송출 창을 닫았다가 다시 열어 주세요."
  : c === 100 ? "영상을 찾을 수 없습니다 (지워졌거나 비공개)."
  : c === 5 ? "이 컴퓨터에서 영상을 재생하지 못했습니다 (오류 5). 크롬을 껐다 켜 주세요."
  : "영상을 틀지 못했습니다 (오류 " + c + ").";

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

/** 목록에 넣기 전에 화면 밖에서 소리 없이 한 번 틀어 봄 → { ok: true | false | null(확인 못 함), code, msg } */
export async function testEmbed(v, ms = 9000) {
  let YT; try { YT = await loadYT(); } catch (e) { return { ok: null }; }
  return new Promise((done) => {
    const wrap = document.createElement("div"), el = document.createElement("div");
    wrap.style.cssText = "position:fixed;left:-10000px;top:0;width:320px;height:180px;opacity:0;pointer-events:none";
    el.id = "yt-test-" + uid(); wrap.appendChild(el); document.body.appendChild(wrap);
    let p = null, fin = false;
    const finish = (r) => { if (fin) return; fin = true; clearTimeout(t); setTimeout(() => { try { p && p.destroy(); } catch (e) {} wrap.remove(); }, 0); done(r); };
    const t = setTimeout(() => finish({ ok: null }), ms);
    try {
      p = new YT.Player(el.id, {
        width: "320", height: "180", videoId: v, host: "https://www.youtube.com",
        playerVars: { autoplay: 1, mute: 1, controls: 0, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: (e) => { try { e.target.mute(); e.target.playVideo(); } catch (x) {} },
          onStateChange: (e) => { if (e.data === 1) finish({ ok: true }); },
          onError: (e) => finish({ ok: false, code: e.data, msg: errText(e.data) }),
        },
      });
    } catch (e) { finish({ ok: null }); }
  });
}

/* ---------- 정하는 쪽 (발표자 화면 · 폰 리모컨) ---------- */
export function createMediaCtl(who) {
  let media = null, prog = null, progAt = 0, bcAt = 0, rulesOld = false, want = null, why = null;
  const subs = new Set();
  // 단추를 누르면 송출 창의 대답(0.5~1초)을 기다리지 않고 바로 그 모양으로 보여 줌 (대답이 오면 그대로 맞춤)
  const fresh = () => {
    const p = prog && Date.now() - progAt < 10000 ? prog : null;
    if (!p || !want) return p;
    if (Date.now() > want.until || p.st === want.st || p.v !== want.v) { want = null; return p; }
    return { ...p, st: want.st };
  };
  const fire = () => subs.forEach((f) => f({ media, prog: fresh(), why }));
  const nearAt = () => Date.now() - bcAt < 2500;
  onValue(ref(rtdb, MEDIA), (snap) => { media = snap.val(); fire(); }, () => {});
  onValue(ref(rtdb, PROG), (snap) => {
    if (nearAt()) return;   // 같은 PC가 직접 알려 주는 중이면 그쪽(더 빠름)
    const p = snap.val(); prog = p; progAt = p ? Date.now() : 0; fire();
  }, () => {});
  const gotNear = (p) => { bcAt = Date.now(); prog = p; progAt = p ? Date.now() : 0; fire(); };
  const gotWhy = (w) => { why = w; fire(); };
  if (bc) bc.addEventListener("message", (e) => { const d = e.data || {}; if ("prog" in d) gotNear(d.prog); if (d.why) gotWhy(d.why); });
  window.addEventListener("wsl-mprog", (e) => gotNear(e.detail));
  window.addEventListener("wsl-mwhy", (e) => gotWhy(e.detail));
  setInterval(() => { if (prog && Date.now() - progAt > 10000) fire(); }, 3000);
  // 송출 창이 다른 창에 가려져 있으면 크롬이 그 창의 시계를 느리게 돌려서 상태 알림이 늦어짐
  // → 1초마다 "지금 어때?"를 물어봄 (물음에 대한 대답은 느려지지 않음)
  setInterval(() => { if (media || prog) { if (bc) bc.postMessage({ ask: 1 }); local("wsl-media", { ask: 1 }); } }, 1000);

  async function write(m) {
    media = m; want = null; fire();
    if (bc) bc.postMessage({ media: m });
    local("wsl-media", { media: m });
    try { await set(ref(rtdb, MEDIA), m); }
    catch (e) { if (String(e && (e.code || e.message)).includes("PERMISSION")) { rulesOld = true; fire(); } }
  }
  const isSlide = (p) => !!p && (p.slide || p.list === "slide");
  const ctl = {
    get media() { return media; },
    get rulesOld() { return rulesOld; },
    get prog() { return fresh(); },
    on(f) { subs.add(f); f({ media, prog: fresh(), why }); return () => subs.delete(f); },
    /** audio=true: 소리만(발표자 화면 PC에서) · false: 송출 창 큰 화면에 */
    play(entry, i, audio) {
      // 지금 나오는 곡을 [📺 송출] ↔ [🔈 소리만]으로 바꿔 누르면 처음부터가 아니라 보던 곳부터 이어서
      const p = fresh();
      if (p && p.v === entry.v && !isSlide(p) && p.cur > 1 && p.st !== "ended" && p.st !== "error") entry = { ...entry, s: p.cur };
      const m = { go: uid(), v: entry.v, t: String(entry.t || "").slice(0, 200), list: i >= 0 ? MAIN : "", i: i >= 0 ? i : -1, audio: !!audio, at: Date.now(), by: who };
      if (entry.s) m.s = Math.floor(entry.s);
      return write(m);
    },
    /** 틀던 곡을 그 자리부터 다른 방식으로 */
    switchMode() {
      if (!media) return;
      const p = fresh();   // 목록에서 다음 곡으로 넘어갔을 수 있으니 지금 실제로 나오는 곡으로
      if (p && p.v && !isSlide(p)) return ctl.play({ v: p.v, t: p.t, s: p.cur }, p.i ?? -1, !media.audio);
      return ctl.play({ v: media.v, t: media.t, s: media.s || 0 }, media.i ?? -1, !media.audio);
    },
    async cmd(op, val = 0) {
      const p = fresh();
      // 목록에서 튼 곡은 live/media의 go, 예배 순서의 '유튜브 장'은 송출 창이 알려 준 go (같은 PC에서만 조절)
      const go = media ? media.go : isSlide(p) && p.go ? p.go : "";
      if (!go) return;
      const c = { n: Date.now() + Math.random(), op, val: +val || 0 };
      if (p && (op === "pause" || op === "play")) { want = { st: op === "pause" ? "paused" : (p.muted ? "muted" : "playing"), v: p.v, until: Date.now() + 2500 }; }
      if (media) media = { ...media, cmd: c };
      fire();
      if (bc) bc.postMessage({ cmd: c, go });
      local("wsl-media", { cmd: c, go });
      if (media) { try { await update(ref(rtdb, MEDIA), { cmd: c }); } catch (e) {} }
    },
    /** 멈춤 ↔ 재생 (단추 · 스페이스 키) */
    toggle() { const p = fresh(); if (!p) return; const s = p.st; if (s === "error") return; ctl.cmd(s === "paused" || s === "ended" ? "play" : "pause"); },
    /** 지금 영상이 나오는 중(멈춤 포함)인가 — 스페이스를 '멈춤/재생'으로 쓸지 정할 때 */
    busy() { const p = fresh(); return !!p && !!p.v && !["error", "fading", "ended"].includes(p.st) && (!!media || isSlide(p)) && !(media && media.audio); },
    stop() {
      const p = fresh();
      if (isSlide(p)) ctl.cmd("stop");
      if (media) { const go = media.go; if (bc) bc.postMessage({ cmd: { n: Date.now() + Math.random(), op: "stop", val: 0 }, go }); return write(null); }
      if (p && !isSlide(p)) return write(null);
    },
    /** 소리를 줄이며 끝냄 (기본 3초) */
    fade(ms = 3000) { if (!media) { if (isSlide(fresh())) ctl.cmd("fade", ms); return; } const go = media.go; ctl.cmd("fade", ms); setTimeout(() => { if (media && media.go === go) write(null); }, ms + 400); },
    /** 슬라이드를 움직였을 때: 송출 중인 영상은 소리를 줄이며 멈춤 (소리만은 계속) */
    slideMoved() { if (!media || media.audio) return; const go = media.go; ctl.cmd("slide", 1500); setTimeout(() => { if (media && media.go === go) write(null); }, 1900); },
    /** 지금 큰 화면을 (목록에서 튼) 영상이 차지하고 있으면 그 영상 */
    screenNow() { const m = media; if (!m || m.audio) return null; const p = fresh(); if (p && (p.st === "fading" || p.st === "error")) return null; return { vid: m.v, title: m.t }; },
  };
  return ctl;
}

/* ---------- 실제로 트는 쪽 ----------
   송출 창: audio=false 인 것만 (큰 화면) + 예배 순서의 '유튜브 장' · 발표자 화면: audio=true 인 것만 (소리만)
   host: { box() → 재생기를 넣을 새 자리의 id, show(on) 보이기/숨기기, changed() 큰 화면을 다시 그릴 때 } */
export function createEngine(audio, host) {
  let go = "", dead = "", cur = null, player = null, ready = false, builtFor = null, first = true;
  let timer = 0, fadeT = 0, dogT = 0, stat = "none", err = "", code = 0, vol = savedVol(), was = false, slideKey = "", volSet = null;
  let iPaused = 0, resumeTry = 0, bufAt = 0, bufTold = false, errRun = 0, rebuilt = false, adTold = false;
  let pend = [];   // 재생기가 준비되기 전에 누른 명령
  // [📺 송출] ↔ [🔈 소리만] 넘겨주기: 새 쪽이 영상을 불러 준비될 때까지 옛 쪽이 계속 소리를 내다가,
  // 새 쪽이 "준비됨"을 알리면 그 순간의 시간을 넘겨주고 멈춤 → 새 쪽이 그 시간부터 바로 이어서 (소리 끊김 최소)
  let handOld = null, other = null;   // other: 같은 PC의 다른 쪽(송출 창 ↔ 발표자 화면)이 지금 트는 상태
  // 대기 재생(shadow): 다른 쪽이 목록 곡을 트는 동안, 이쪽도 같은 곡을 소리 없이 같은 시간에 틀어 둠
  // → [📺 송출] ↔ [🔈 소리만]으로 바꾸면 불러올 필요 없이 소리만 옮겨 와서 바로 이어짐 (같은 PC에서만)
  let lastMedia = null, shSeek = 0, early = null;   // early: 이쪽이 알기 전에 먼저 온 "준비됨"
  let list = [];
  watchList((l) => list = l);
  const seen = new Set();
  // 음량은 이 PC에 하나로 기억: 송출 창에서 줄인 음량이 소리만(발표자 화면)으로 바꿔도, 다음 곡에서도 그대로
  const keepVol = (v) => { vol = v; try { localStorage.setItem(VOL_KEY, String(v)); } catch (e) {} };
  window.addEventListener("storage", (e) => { if (e.key !== VOL_KEY) return; vol = savedVol(); try { if (player && ready && !fadeT && stat !== "fading") { player.setVolume(vol); if (vol > 0 && stat !== "muted") player.unMute(); } } catch (x) {} });
  // (옛 화면 부품과 섞여도 멈추지 않게: show가 없으면 숨길 때 자리를 지움 → 다음 곡에 재생기를 새로 만듦)
  const show = (on) => { if (host.show) host.show(on); else if (!on && host.drop) { host.drop(); kill(); } };
  function note(t) {
    const o = { at: Date.now(), t, title: (cur && cur.t) || "", v: (cur && cur.v) || "" };
    if (bc) bc.postMessage({ why: o });
    local("wsl-mwhy", o);
  }
  function kill() { try { player && player.destroy(); } catch (e) {} player = null; ready = false; builtFor = null; }
  function clearTimers() { clearTimeout(timer); timer = 0; clearInterval(fadeT); fadeT = 0; clearTimeout(dogT); dogT = 0; }
  /** 곡을 내림. 재생기는 남겨 두고 다음 곡에 다시 씀 */
  function stop(why) {
    clearTimers(); pend = [];
    if (player && ready) { try { player.stopVideo(); player.setVolume(vol); } catch (e) { kill(); } }
    if (cur) { show(false); if (why) note(why); }
    cur = null; stat = "none"; err = ""; code = 0;
  }
  function end(why) { dead = go; stop(why); host.changed(); report(); }

  /** 새 곡: 지금 소리가 나는 곡이 있으면 짧게 줄인 뒤 바꿈 (뚝 끊기지 않게) */
  function start(c, fadeMs = 0) {
    if (handOld) { clearTimeout(handOld.t); handOld = null; }
    const p = player, playing = cur && p && ready && (stat === "playing" || stat === "muted");
    clearTimers(); pend = [];
    cur = c; stat = "loading"; err = ""; code = 0;
    if (fadeMs && playing) {
      let v0 = vol; try { v0 = p.isMuted() ? 0 : p.getVolume(); } catch (e) {}
      const t0 = Date.now(); report();
      fadeT = setInterval(() => {
        const k = Math.min(1, (Date.now() - t0) / fadeMs);
        try { p.setVolume(Math.round(v0 * (1 - k))); } catch (e) {}
        if (k >= 1) { clearInterval(fadeT); fadeT = 0; if (cur === c) load(c); }
      }, 60);
      return;
    }
    load(c);
  }
  async function load(c) {
    vol = savedVol();   // 다른 쪽에서 바꾼 음량을 늘 새로 읽음
    iPaused = 0; resumeTry = 0; bufAt = 0; bufTold = false; adTold = false;
    host.changed(); report();
    if (player && ready) {
      try { player.setVolume(vol); if (c.shadow) player.mute(); player.loadVideoById({ videoId: c.v, startSeconds: c.s || 0 }); show(!c.shadow); if (!c.shadow) watchdog(c); return; }
      catch (e) { kill(); }
    }
    if (player) return;   // 만드는 중 → 준비되면 지금 곡(cur)을 틂
    const id = host.box();
    let YT;
    try { YT = await loadYT(); } catch (e) { if (cur === c) { stat = "error"; err = e.message; report(); note("⚠ " + e.message); } return; }
    if (cur !== c || player) return;
    builtFor = c;
    player = new YT.Player(id, {
      width: "100%", height: "100%", videoId: c.v, host: "https://www.youtube.com",
      playerVars: { autoplay: 1, start: Math.floor(c.s || 0), controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, disablekb: 1, origin: location.origin },
      events: { onReady, onStateChange, onError },
    });
    show(!c.shadow); if (!c.shadow) watchdog(c);
  }
  /** 20초가 지나도 시작을 안 하면 재생기를 새로 만들어 한 번 더 (광고·느린 인터넷은 그 뒤로 기다림) */
  function watchdog(c) {
    clearTimeout(dogT);
    dogT = setTimeout(() => {
      if (cur !== c || stat !== "loading") return;
      if (!rebuilt) { rebuilt = true; note("영상이 20초 동안 시작하지 않아 재생기를 새로 만들었습니다"); kill(); load(c); }
      else note("아직 영상을 불러오는 중입니다 (광고 또는 느린 인터넷)");
    }, 20000);
  }
  function onReady(e) {
    ready = true;
    const p = e.target;
    if (!cur) { try { p.stopVideo(); } catch (x) {} return; }
    try { p.setVolume(vol); if (cur.shadow) p.mute(); else p.unMute(); } catch (x) {}
    if (builtFor !== cur) { try { p.loadVideoById({ videoId: cur.v, startSeconds: cur.s || 0 }); } catch (x) {} } else { try { p.playVideo(); } catch (x) {} }
    // 이 창을 한 번도 누르지 않아 브라우저가 소리 있는 자동 재생을 막을 때만 소리 없이 재생 (→ 창을 한 번 클릭하면 소리가 남)
    const c = cur, clicked = !navigator.userActivation || navigator.userActivation.hasBeenActive;
    if (!clicked && !c.shadow) timer = setTimeout(() => { if (cur !== c || !player) return; const st = player.getPlayerState(); if (st === -1 || st === 5) { player.mute(); player.playVideo(); } }, 3000);
    const q = pend; pend = []; q.forEach((cm) => runCmd(cm, true));
  }
  function onStateChange(e) {
    if (!cur || !player || fadeT) return;   // 곡을 바꾸려고 소리를 줄이는 중이면 앞 곡의 소식은 무시
    const s = e.data;
    if (cur.shadow) {   // 대기 재생: 소리는 늘 꺼 두고, 끝나면 그냥 내림 (다음 곡은 다른 쪽을 따라감)
      if (s === 1) { try { if (!player.isMuted()) player.mute(); } catch (x) {} }
      if (s === 0) stop();
      return;
    }
    if (s === 1) {
      bufAt = 0; errRun = 0; rebuilt = false; clearTimeout(dogT);
      // 새 곡이 시작되면 음량·시작 위치를 다시 맞춤 (유튜브가 곡마다 자기가 기억한 음량으로 바꾸는 일이 있음)
      if (volSet !== cur) {
        volSet = cur;
        try { player.setVolume(vol); if (vol > 0 && !player.isMuted()) player.unMute(); if (cur.s > 2 && player.getCurrentTime() < cur.s - 2) player.seekTo(cur.s, true); } catch (x) {}
      }
      // 넘겨받는 중: 준비됐으니 잠깐 멈추고 옛 쪽에 "지금 몇 초야?"를 물음 (2.5초 안에 대답이 없으면 그냥 틂)
      if (cur.hand && !cur.handDone) {
        if (!cur.handAsked) {
          cur.handAsked = true; try { player.pauseVideo(); } catch (x) {}
          const c = cur; tell({ handReady: c.go });
          clearTimeout(timer); timer = setTimeout(() => handGo(c, null), 2500);
        }
        return;
      }
      // 불러오는 중에 [멈춤]을 눌렀으면 시작하자마자 다시 멈춤
      if (stat === "paused" && iPaused && Date.now() - iPaused < 15000) { try { player.pauseVideo(); } catch (x) {} show(true); report(); return; }
      if (stat !== "fading") { stat = player.isMuted() ? "muted" : "playing"; show(true); }
    } else if (s === 2 && cur.hand && !cur.handDone) {
      return;   // 넘겨받으려고 우리가 잠깐 멈춘 것
    } else if (s === 2 && stat !== "fading") {
      if (stat === "paused" || Date.now() - iPaused < 4000) stat = "paused";
      else if (resumeTry < 3) {
        // 우리가 멈추지 않았는데 멈춤 (송출 창 클릭·유튜브 쪽 사정) → 다시 틂
        resumeTry++; note("유튜브 쪽에서 영상이 멈춰 다시 틀었습니다");
        const c = cur; setTimeout(() => { try { if (cur === c && stat !== "paused" && player) player.playVideo(); } catch (x) {} }, 700);
      } else stat = "paused";
    } else if (s === 3) { if (!bufAt) bufAt = Date.now(); }
    else if (s === 0) { ended(); return; }
    report();
  }
  function ended() {
    const c = cur;
    if (c.slide) { stat = "ended"; show(false); note("영상이 끝났습니다"); host.changed(); report(); return; }   // 유튜브 장: 끝나면 검은 화면 (다시 틀지 않음)
    // 목록에서 틀었으면 다음 곡으로 이어서 (마지막 곡 뒤엔 처음으로), 아니면 끝
    if (c.i >= 0 && list.length > 1) { next(1, 0); return; }
    stat = "ended"; report(); end("영상이 끝났습니다");
  }
  function onError(e) {
    if (!cur || fadeT) return;
    if (cur.shadow) { kill(); cur = null; stat = "none"; return; }
    const c = cur, cd = +e.data;
    code = cd; err = errText(cd); stat = "error"; errRun++;
    if (isBlockCode(cd)) markBlocked(c.v);
    note("⚠ " + (c.t ? `'${c.t}': ` : "") + err);
    kill(); show(false); host.changed(); report();   // 오류 난 재생기는 버리고 다음엔 새로 만듦 · 검은 화면에 갇히지 않게 바로 슬라이드로
    timer = setTimeout(() => {
      if (cur !== c) return;
      if (c.slide) return;   // 유튜브 장: 슬라이드(검은 화면) 그대로, 오류는 발표자 화면에 보임
      if (c.i >= 0 && list.length > 1 && errRun < list.length) next(1, 0);
      else end("송출할 수 없는 영상이라 멈췄습니다");
    }, 2000);
  }
  function next(d, fadeMs = 700) {
    const c = cur; if (!c || c.i < 0 || !list.length) return;
    const bad = blockedSet();
    let i = c.i, x = null;
    for (let n = 0; n < list.length; n++) { i = ((i + d) % list.length + list.length) % list.length; if (!bad.has(list[i].v)) { x = list[i]; break; } }
    if (!x) { end("목록의 영상이 모두 송출이 막힌 영상입니다"); return; }
    start({ v: x.v, t: x.t || "", s: x.s || 0, i, audio, go: c.go }, fadeMs);
  }
  function fade(ms, why) {
    if (stat === "fading" && fadeT) return;
    clearTimers();
    if (!player || !ready) { end(why); return; }
    let v0 = 0; try { v0 = player.isMuted() ? 0 : player.getVolume(); } catch (e) {}
    const t0 = Date.now(), p = player; stat = "fading"; report();
    fadeT = setInterval(() => { const k = Math.min(1, (Date.now() - t0) / ms); try { p.setVolume(Math.round(v0 * (1 - k))); } catch (e) {} if (k >= 1) { clearInterval(fadeT); fadeT = 0; end(why); } }, 80);
  }
  function runCmd(cm, again) {
    if (!cm) return;
    if (!again) { if (seen.has(cm.n)) return; seen.add(cm.n); if (seen.size > 60) seen.delete(seen.values().next().value); }
    if (!cur) return;
    if (cm.op === "stop") return end("");   // 직접 끈 것은 기록하지 않음 (예상 못 한 멈춤만 남김)
    if (cm.op === "next") return next(1);
    if (cm.op === "prev") return next(-1);
    if (cm.op === "fade") return fade(cm.val || 3000, "");
    if (cm.op === "slide") return api.slideMoved(cm.val || 1500);   // 슬라이드로 넘어감: 영상은 바로 내리고 소리는 줄이며
    if (stat === "error") return;
    const p = player;
    if (!p || !ready || fadeT) { pend.push(cm); if (pend.length > 10) pend.shift(); if (cm.op === "pause") { stat = "paused"; iPaused = Date.now(); } report(); return; }
    try {
      const pause = () => { iPaused = Date.now(); p.pauseVideo(); stat = "paused"; };
      const play = () => {
        if (stat === "ended" && cur.slide) { p.seekTo(cur.s || 0, true); show(true); }
        if (p.isMuted() && vol > 0 && stat === "muted") p.unMute();
        iPaused = 0; resumeTry = 0; p.playVideo(); stat = p.isMuted() ? "muted" : "playing";
      };
      if (cm.op === "pause") pause();
      if (cm.op === "play") play();
      if (cm.op === "toggle") { if (stat === "paused" || stat === "ended") play(); else pause(); }
      if (cm.op === "restart") { p.seekTo(cur.s || 0, true); play(); }
      if (cm.op === "seek") p.seekTo(Math.max(0, cm.val || 0), true);
      if (cm.op === "skip") p.seekTo(Math.max(0, p.getCurrentTime() + (cm.val || 0)), true);
      if (cm.op === "vol") { keepVol(Math.max(0, Math.min(100, cm.val || 0))); p.setVolume(vol); if (vol > 0) p.unMute(); else p.mute(); }
      if (cm.op === "mute") { if (p.isMuted()) p.unMute(); else p.mute(); }
      if (cm.op === "unmute") { p.unMute(); p.setVolume(vol || 100); if (p.getPlayerState() !== 1) p.playVideo(); stat = "playing"; }
    } catch (e) {}
    report();
  }
  /** 대기 재생 맞추기: 다른 쪽이 트는 목록 곡을 소리 없이 같은 시간에 */
  function syncShadow() {
    const o = other, m = lastMedia;
    const want = !!o && Date.now() - o.at < 2500 && !!o.v && !o.slide && !!m && !!m.v && !!m.audio !== audio && m.v !== undefined
      && ["playing", "muted", "paused", "loading"].includes(o.st);
    if (handOld) return;
    if (!want) { if (cur && cur.shadow) stop(); return; }
    if (cur && !cur.shadow) return;   // 이쪽이 트는 중 (잠깐 겹친 순간)
    if (o.st === "loading") return;
    if (!cur || cur.v !== o.v) { clearTimers(); cur = { v: o.v, t: o.t || "", s: o.cur + 0.5, i: o.i, audio, go: "", shadow: true }; stat = "shadow"; load(cur); return; }
    if (!player || !ready) return;
    try {
      const st = player.getPlayerState(), playing = o.st === "playing" || o.st === "muted";
      if (!player.isMuted()) player.mute();
      if (playing && st !== 1 && st !== 3) player.playVideo();
      if (!playing && st === 1) player.pauseVideo();
      const target = o.cur + (playing ? (Date.now() - o.at) / 1000 : 0), d = Math.abs(player.getCurrentTime() - target);
      if (d > (playing ? 0.5 : 0.3) && Date.now() - shSeek > 800) { shSeek = Date.now(); player.seekTo(target + (playing ? 0.15 : 0), true); }
    } catch (x) {}
  }
  function handGo(c, t) {
    if (cur !== c || c.handDone) return;
    c.handDone = true; clearTimeout(timer);
    try { if (t != null) player.seekTo(t + 0.1, true); player.setVolume(vol); if (vol > 0) player.unMute(); player.playVideo(); } catch (x) {}
    stat = "playing"; show(true); host.changed(); report();
  }
  /** 옛 쪽: 새 쪽이 준비되면 지금 시간을 알려 주고 멈춤 (6초 안에 소식이 없으면 그냥 멈춤) */
  function finishHand(sendTo, promoted) {
    let exact = false; if (promoted) exact = true;
    if (!handOld) return;
    const h = handOld; handOld = null; clearTimeout(h.t); was = false;   // 새 쪽이 곧 알리므로 '없음'을 알리지 않음 (발표자 화면 깜빡임 방지)
    let t = null; try { t = player.getCurrentTime(); } catch (x) {}
    // 멈추지 않고 소리만 끄고 대기 재생으로 (다시 바꾸면 바로 이어지게)
    if (cur && player && ready) { clearTimers(); cur = { ...cur, shadow: true, go: "" }; stat = "shadow"; try { player.mute(); } catch (x) {} show(false); }
    else stop();
    slideKey = ""; host.changed();
    if (sendTo) tell({ handGo: sendTo, t, exact });
  }
  const tell = (o) => { if (bc) bc.postMessage(o); local("wsl-media", o); };
  function onMedia(m) {
    if (m && m.__cmd) { if (cur && m.go === cur.go) runCmd(m.__cmd); return; }
    lastMedia = m || null;
    const mine = m && m.v && !!m.audio === audio;
    if (!mine) {
      first = false;
      if (handOld && (!m || m.go !== handOld.go)) finishHand(null);   // 넘겨주는 중에 다른 곡·끄기가 오면 바로 멈춤
      if (go) {
        go = "";
        if (cur && !cur.slide) {
          // 같은 곡을 다른 방식으로 바꿈 → 새 쪽이 준비될 때까지 소리는 계속 (송출 창 화면은 바로 슬라이드로)
          if (m && m.v === cur.v && player && ready && (stat === "playing" || stat === "muted")) {
            handOld = { go: m.go, t: setTimeout(() => finishHand(null), 6000) };
            if (!audio) show(false);
            host.changed();
            if (early && early.go === m.go && Date.now() - early.at < 5000) { const e2 = early; early = null; finishHand(e2.go, e2.promoted); }
            return;
          }
          stop(); slideKey = ""; host.changed(); report();
        }
      }
      syncShadow();
      return;
    }
    if (m.cmd && (first || m.go !== go)) seen.add(m.cmd.n);   // 창을 새로 열기 전에 보낸 옛 명령은 무시
    if (first && m.at && Date.now() - m.at > 3 * 3600e3) dead = m.go;   // 몇 시간 전에 끄지 않고 둔 곡은 창을 새로 열 때 틀지 않음
    first = false;
    if (m.go !== go) {
      if (m.go === dead) return;   // 이미 끝낸 것 (넘겨서 멈춘 영상 · 천천히 끈 곡)
      go = m.go; errRun = 0; rebuilt = false;
      // 대기 재생 중인 바로 그 곡이면: 불러올 필요 없이 소리만 켜고 이어서 (바로 나옴)
      if (cur && cur.shadow && cur.v === m.v && player && ready) {
        clearTimers(); pend = [];
        cur = { ...cur, shadow: false, go: m.go, i: m.i ?? -1, t: m.t || cur.t || "", s: m.s || 0 }; volSet = cur;
        try { player.setVolume(vol); if (vol > 0) player.unMute(); if (player.getPlayerState() !== 1) player.playVideo(); } catch (x) {}
        stat = "playing"; show(true); host.changed(); tell({ handReady: m.go, promoted: 1 }); report();
        if (m.cmd && cur.go === m.go) runCmd(m.cmd);
        return;
      }
      if (cur && cur.shadow) stop();
      // 같은 PC의 다른 쪽이 이 곡을 지금 틀고 있으면 넘겨받기
      const hand = !!other && other.v === m.v && Date.now() - other.at < 3000 && (other.st === "playing" || other.st === "muted");
      start({ v: m.v, t: m.t || "", s: m.s || 0, i: m.i ?? -1, audio, go: m.go, hand }, 700);
    }
    if (m.cmd && cur && cur.go === m.go) runCmd(m.cmd);
  }
  onValue(ref(rtdb, MEDIA), (snap) => onMedia(snap.val()), () => {});
  const fromMsg = (d) => {
    if (d.ask) { if (cur) report(); return; }
    if (d.verAsk) { if (!audio) tell({ dispVer: APP_VERSION }); return; }   // 송출 창: 내 판 번호 알려 주기
    if (d.handReady) { if (handOld && handOld.go === d.handReady) finishHand(d.handReady, d.promoted); else early = { go: d.handReady, promoted: d.promoted, at: Date.now() }; return; }
    if (d.handGo) {
      if (cur && cur.go === d.handGo) {
        if (d.exact) { try { if (d.t != null && Math.abs(player.getCurrentTime() - d.t) > 0.4) player.seekTo(d.t + 0.05, true); } catch (x) {} }   // 소리만 옮긴 뒤 시간이 어긋났으면 맞춤
        else handGo(cur, d.t);
      }
      return;
    }
    if ("media" in d) onMedia(d.media); else if (d.cmd) onMedia({ __cmd: d.cmd, go: d.go });
  };
  if (bc) bc.addEventListener("message", (e) => {
    const d = e.data || {};
    if ("prog" in d) {
      const p = d.prog;
      other = p && !!p.audio !== audio ? { v: p.v, t: p.t, st: p.st, cur: p.cur || 0, i: p.i ?? -1, slide: !!(p.slide || p.list === "slide"), at: Date.now() } : p ? other : null;
      syncShadow(); return;
    }
    fromMsg(d);
  });
  window.addEventListener("wsl-media", (e) => fromMsg(e.detail || {}));
  function report() {
    if (handOld || (cur && cur.shadow)) return;   // 넘겨주는 중·대기 재생 중에는 다른 쪽이 알림
    if (!cur) { if (was) { was = false; reportProg(null); } return; }
    was = true;
    let c = 0, dur = 0, v = vol, muted = false, ad = false;
    try {
      if (player && ready && player.getCurrentTime) {
        c = player.getCurrentTime() || 0; dur = player.getDuration() || 0; v = player.getVolume(); muted = player.isMuted();
        // 광고 추정: 재생 중인데 유튜브가 알려 주는 영상 번호가 우리 곡과 다름 (정확하지 않을 수 있음)
        const vd = player.getVideoData && player.getVideoData();
        ad = stat === "playing" && !!(vd && vd.video_id) && vd.video_id !== cur.v;
      }
    } catch (e) {}
    if (ad && !adTold) { adTold = true; note("📢 광고가 나오는 것 같습니다 (프리미엄이면 [광고가 나오나요?] 안내를 봐 주세요)"); }
    if (bufAt && !bufTold && Date.now() - bufAt > 15000) { bufTold = true; note("인터넷이 느려 영상이 15초 넘게 멈춰 있었습니다"); }
    reportProg({ v: cur.v, t: cur.t, list: cur.slide ? "slide" : cur.i >= 0 ? MAIN : "", i: cur.i, audio, cur: c, dur, vol: v, muted, st: stat, msg: stat === "error" ? err : "", go: cur.go, slide: !!cur.slide, code, ad });
  }
  setInterval(report, 500);
  // 소리 없이 재생 중이면 이 창 아무 데나 한 번 클릭해도 소리가 남
  document.addEventListener("click", () => { try { if (player && player.isMuted() && stat === "muted") { player.unMute(); player.setVolume(vol || 100); stat = "playing"; } } catch (e) {} }, true);
  const api = {
    /** 지금 큰 화면을 차지하고 있나 (소리를 줄이는 중이거나 오류면 이미 슬라이드로 돌아간 것) */
    get active() { return !!cur && !cur.shadow && !handOld && stat !== "fading" && stat !== "error"; },
    /** 송출 창: 슬라이드가 바뀌면 영상은 바로 내리고 소리는 줄이며 멈춤 */
    slideMoved(ms = 1500) {
      if (!cur || cur.shadow || stat === "fading") return;
      dead = go; if (cur.slide) slideKey = "";
      if (stat === "error" || stat === "ended") { end(); return; }
      stat = "fading"; show(false); host.changed(); fade(ms, "");
    },
    /** 송출 창: 지금 장이 예배 순서의 '유튜브 장'이면 그 영상 (x=null이면 유튜브 장이 아님) */
    slideVideo(x) {
      if (!x) { if (cur && cur.slide && stat !== "fading") api.slideMoved(600); slideKey = ""; return; }
      if (cur && cur.shadow && x.key !== slideKey) stop();
      if (x.key === slideKey) return;
      if (cur && !cur.slide && !cur.shadow && stat !== "fading" && stat !== "error") return;   // 목록에서 튼 영상이 큰 화면에 나오는 중이면 그게 먼저
      slideKey = x.key; errRun = 0; rebuilt = false;
      start({ v: x.v, t: x.t || "", s: x.s || 0, i: -1, audio, slide: true, go: "s" + uid() }, 300);
    },
  };
  return api;
}

let lastCloud = 0, lastCloudNull = false;
/** 지금 재생 상태 알림: 같은 PC는 0.5초마다(모든 정보), 폰 리모컨(인터넷)은 1초마다(보안 규칙에 있는 칸만) */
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

/* ---------- 프리미엄인데 광고가 나올 때 안내 ---------- */
const adGuide = () => `
  <details class="md-ad" data-k="ad">
    <summary>📢 유튜브 프리미엄인데 광고가 나오나요?</summary>
    <ol>
      <li><b>송출 창을 띄운 크롬</b>이 프리미엄 계정으로 유튜브에 로그인돼 있어야 합니다. 그 크롬에서 <b>youtube.com</b>을 열어 오른쪽 위 사진이 프리미엄 계정인지 봐 주세요. (시크릿 창, 다른 크롬 사용자는 안 됩니다)</li>
      <li>크롬이 '다른 사이트 안의 유튜브'에 로그인을 숨길 수 있습니다. 송출 창 주소창 오른쪽에 <b>눈 모양(👁) 아이콘</b>이 보이면 눌러 <b>[서드 파티 쿠키 허용]</b>을 켜 주세요.</li>
      <li>눈 아이콘이 없으면: 크롬 <b>⋮ → 설정 → 개인 정보 보호 및 보안 → 서드 파티 쿠키</b> → 아래 <b>'서드 파티 쿠키 사용이 허용된 사이트' [추가]</b> → <code>${esc(location.origin)}</code> 를 넣고 [추가].</li>
      <li>송출 창을 닫았다가 [송출 창 열기]로 다시 열면 적용됩니다.</li>
    </ol>
  </details>`;

/* ---------- 화면: 유튜브 화면 하나 + 재생 막대 + [▶ 유튜브] 목록 펼침 ----------
   full(발표자 화면): 유튜브 화면(소리만은 여기서 소리까지 남, 송출은 그림), 목록에 넣기·빼기
   폰 리모컨: 작은 그림 + 목록에서 골라 틀기·멈추기 */
export function mountMediaUI(root, ctl, { full = true } = {}) {
  root.classList.add("md");
  root.innerHTML = `
    <div class="md-now" data-k="now" hidden>
      <div class="md-screen" data-k="screen"><div class="md-own" data-k="own"></div><img class="md-thumb" data-k="thumb" alt="" referrerpolicy="no-referrer"></div>
      <div class="md-info"><span class="md-badge" data-k="badge"></span><b data-k="title"></b><span class="cap" data-k="stat"></span></div>
      <input type="range" class="yb-seek" data-k="seek" min="0" max="1000" value="0" step="1" title="끌어서 원하는 곳으로">
      <div class="md-ctl">
        <button class="btn sm" data-c="prev" title="이전 곡">⏮</button>
        <button class="btn sm" data-c="back" title="10초 뒤로">-10초</button>
        <button class="btn sm md-play" data-c="toggle" title="멈춤/재생 (스페이스)">⏸</button>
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
    <p class="md-old" data-k="old" hidden>⚠ 송출 창이 옛 판입니다. 이대로 두면 유튜브가 이상하게 나올 수 있습니다. <button class="btn sm" data-k="reopen">↻ 송출 창 새로 고침</button><span class="cap">(새로 고친 뒤 송출 창을 한 번 클릭하면 다시 전체 화면이 됩니다)</span></p>
    <p class="cap md-why" data-k="why" hidden></p>
    <button class="btn md-open" data-k="open">▶ 유튜브 <span class="muted" data-k="openTxt">목록 펼치기 ▾</span></button>
    <div class="md-pop" data-k="pop" hidden>
      <p class="cap md-tip"><b>📺 송출</b> 큰 화면에 영상 · 슬라이드를 넘기면 소리를 줄이며 멈춤 · 나오는 동안 <b>스페이스</b> = 멈춤/재생<br><b>🔈 소리만</b> 큰 화면은 슬라이드 그대로 · ${full ? "이 PC에서" : "발표자 화면 PC에서"} 영상과 소리 · 넘겨도 계속</p>
      <div class="md-list" data-k="list"></div>
      ${full ? `<div class="md-add">
        <input type="url" data-k="url" placeholder="유튜브 주소 붙여 넣기 (유튜브 [공유] → [복사])" inputmode="url">
        <div class="md-add-prev" data-k="prev"></div>
        <button class="btn primary sm" data-k="add" disabled>＋ 목록에 넣기</button>
      </div>${adGuide()}` : `<p class="cap">곡을 넣거나 빼는 일은 PC 발표자 화면에서 합니다.</p>`}
      <p class="cap md-msg" data-k="msg"></p>
    </div>`;
  const k = (n) => root.querySelector(`[data-k="${n}"]`);
  let list = [], st = { media: null, prog: null, why: null }, seeking = false, voling = false, bad = blockedSet();
  const msg = (t) => { k("msg").textContent = t || ""; };
  const isSlide = (p) => !!p && (p.slide || p.list === "slide");

  const setOpen = (on) => { k("pop").hidden = !on; k("openTxt").textContent = on ? "접기 ▴" : "목록 펼치기 ▾"; root.classList.toggle("open", on); };
  k("open").onclick = () => setOpen(k("pop").hidden);
  const nowIdx = () => { const p = st.prog, m = st.media; if (!m) return -1; return p && p.v && !isSlide(p) ? p.i ?? -1 : m.i ?? -1; };
  function paintList() {
    const ni = nowIdx(), m = st.media;
    k("list").innerHTML = list.map((x, i) => {
      const on = !!m && i === ni && ((st.prog && !isSlide(st.prog) && st.prog.v) || m.v) === x.v, no = bad.has(x.v);
      return `<div class="md-it${on ? " on" : ""}${no ? " bad" : ""}" data-i="${i}">
        <img class="md-it-img" src="${small(x.v)}" alt="" referrerpolicy="no-referrer" loading="lazy">
        <div class="md-it-txt"><b>${on ? "🔊 " : ""}${esc(x.t || "영상")}</b>${no ? `<span class="md-bad">⛔ 송출이 막힌 영상 (누르면 다시 확인)</span>` : ""}${x.s ? `<span class="cap">${fmtTime(x.s)}부터</span>` : ""}
          <div class="md-it-btns"><button class="btn sm md-go-s" data-act="screen" title="송출 창 큰 화면에">📺 송출</button><button class="btn sm md-go-a" data-act="audio" title="큰 화면은 슬라이드 그대로, 소리만">🔈 소리만</button>
          ${full ? `<span class="grow"></span><button class="btn sm" data-act="up" title="위로"${i ? "" : " disabled"}>↑</button><button class="btn sm" data-act="del" title="목록에서 빼기">✕</button>` : ""}</div></div>
      </div>`;
    }).join("") || `<p class="cap md-empty">${full ? "아직 곡이 없습니다. 아래에 유튜브 주소를 넣어 주세요. 여러 개 넣어 두고 골라 틀 수 있습니다." : "아직 곡이 없습니다. PC 발표자 화면에서 넣어 주세요."}</p>`;
  }
  k("list").onclick = async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const i = +b.closest("[data-i]").dataset.i, items = [...list], x = items[i]; if (!x) return;
    const act = b.dataset.act;
    if (act === "screen" || act === "audio") {
      if (bad.has(x.v)) {   // 막혔던 영상: 올린 사람이 풀었을 수도 있으니 다시 확인
        msg("🔎 송출되는지 다시 확인하는 중…");
        const r = await testEmbed(x.v);
        if (r.ok === false) { msg("⛔ " + r.msg + " 비슷한 다른 영상을 넣어 주세요."); return; }
        markBlocked(x.v, false);
      }
      msg(""); ctl.play(x, i, act === "audio"); return;
    }
    if (act === "del") {
      if (!confirm(`'${x.t || "영상"}'을(를) 목록에서 뺄까요?`)) return;
      items.splice(i, 1);
      const nowV = (st.prog && !isSlide(st.prog) && st.prog.v) || (st.media && st.media.v);
      if (nowV === x.v || !items.length) ctl.stop();   // 틀고 있던 곡을 빼거나 목록을 다 비우면 멈추고 화면도 깨끗이
    }
    if (act === "up" && i > 0) items.splice(i - 1, 2, items[i], items[i - 1]);
    try { await saveList(items); msg(""); } catch (err) { msg("⚠ " + err.message); }
  };
  if (full) {
    let pick = null;
    const urlIn = k("url");
    urlIn.addEventListener("input", async () => {
      const y = parseYouTube(urlIn.value); pick = y ? { v: y.id, s: y.start || 0, t: "", ok: undefined } : null;
      k("add").disabled = true;
      k("prev").innerHTML = y ? `<img src="${small(y.id)}" alt="" referrerpolicy="no-referrer"><div><b data-k="ptitle">영상</b><div class="cap" data-k="ptest">🔎 송출되는지 확인하는 중…</div></div>`
        : urlIn.value.trim() ? `<span class="bad">유튜브 주소가 아닙니다. 유튜브에서 [공유] → [복사]한 주소를 넣어 주세요.</span>` : "";
      if (!y) return;
      const me = pick;
      ytTitle(y.id).then((t) => { if (pick === me) { me.t = t; const el = k("prev").querySelector("[data-k=ptitle]"); if (el) el.textContent = t || "영상"; } });
      // 넣기 전에 몰래 한 번 틀어 봄: 올린 사람이 다른 곳 재생을 막은 영상은 넣지 않음
      const r = await testEmbed(y.id);
      if (pick !== me) return;
      me.ok = r.ok;
      const el = k("prev").querySelector("[data-k=ptest]");
      if (r.ok === false) {
        if (isBlockCode(r.code)) markBlocked(y.id);
        if (el) el.innerHTML = `<span class="bad">⛔ ${esc(r.msg)}<br>이 영상은 큰 화면에 틀 수 없습니다. 유튜브에서 비슷한 다른 영상을 찾아 주세요.</span>`;
        return;
      }
      markBlocked(y.id, false);
      if (el) el.textContent = r.ok ? "✅ 송출할 수 있는 영상입니다" : "확인하지 못했지만 넣을 수 있습니다 (인터넷이 느림)";
      k("add").disabled = false;
    });
    k("add").onclick = async () => {
      if (!pick || pick.ok === false || pick.ok === undefined) return;
      if (list.length >= MAX_LIST) { msg(`${MAX_LIST}곡까지 넣을 수 있습니다.`); return; }
      try { await saveList([...list, { v: pick.v, s: pick.s, t: pick.t || "영상" }]); urlIn.value = ""; pick = null; k("prev").innerHTML = ""; k("add").disabled = true; msg("목록에 넣었습니다. [📺 송출] 또는 [🔈 소리만]을 누르면 바로 나갑니다."); }
      catch (err) { msg("⚠ " + err.message); }
    };
  }
  // 같은 PC의 송출 창이 옛 판이면(새 판을 받은 뒤 송출 창만 새로 고치지 않은 경우) 알려 주고 한 번에 새로 고침
  if (full && bc) {
    bc.addEventListener("message", (e) => { const d = e.data || {}; if (d.dispVer) k("old").hidden = d.dispVer === APP_VERSION; });
    const askVer = () => bc.postMessage({ verAsk: 1 });
    askVer(); setInterval(askVer, 15000);
    k("reopen").onclick = () => { k("old").hidden = true; window.open("display.html", "wsl-display", "popup,width=1280,height=720"); };
  }
  const reBad = () => { bad = blockedSet(); paintList(); };
  window.addEventListener("wsl-blocked", reBad);
  window.addEventListener("storage", (e) => { if (e.key === BAD_KEY) reBad(); });   // 같은 PC의 송출 창이 막힌 영상을 찾았을 때

  const seek = k("seek"), vol = k("vol");
  root.querySelector(".md-now").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    const c = b.dataset.c;
    if (c === "stop") ctl.stop();
    else if (c === "fade") ctl.fade();
    else if (c === "switch") ctl.switchMode();
    else if (c === "back") ctl.cmd("skip", -10);
    else if (c === "fwd") ctl.cmd("skip", 10);
    else if (c === "toggle") ctl.toggle();
    else ctl.cmd(c);
  });
  seek.addEventListener("pointerdown", () => seeking = true);
  seek.addEventListener("input", () => { seeking = true; const d = (st.prog && st.prog.dur) || 0; k("time").textContent = `${fmtTime(seek.value / 1000 * d)} / ${fmtTime(d)}`; });
  seek.addEventListener("change", () => { const d = (st.prog && st.prog.dur) || 0; if (d) ctl.cmd("seek", seek.value / 1000 * d); setTimeout(() => seeking = false, 800); });
  vol.addEventListener("input", () => { voling = true; ctl.cmd("vol", +vol.value); });
  vol.addEventListener("change", () => setTimeout(() => voling = false, 800));

  const STAT = { loading: "⏳ 불러오는 중…", playing: "", paused: "⏸ 멈춤", ended: "■ 끝남", fading: "🌙 소리를 줄이며 멈추는 중…", none: "" };
  function paintWhy() {
    const w = st.why, el = k("why");
    if (!full || !w || Date.now() - w.at > 15 * 60e3) { el.hidden = true; return; }
    const d = new Date(w.at), hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
    el.hidden = false; el.textContent = `${hm} ${w.title ? `'${w.title.slice(0, 30)}' · ` : ""}${w.t}`;
  }
  function paintNow() {
    const m = st.media, p = st.prog, sl = !m && isSlide(p) && full, on = !!m || sl;
    k("now").hidden = !on; root.classList.toggle("playing", on);
    paintWhy();
    if (!on) return;
    const a = !!(m && m.audio);
    k("badge").textContent = sl ? "🎞 예배 순서의 유튜브 장 · 큰 화면" : a ? "🔈 소리만 · 큰 화면은 슬라이드 그대로" : "📺 큰 화면에 송출 중";
    k("badge").className = "md-badge " + (a ? "a" : "s");
    k("title").textContent = (p && p.v ? p.t : "") || (m && m.t) || "영상";
    const where = a ? "발표자 화면" : "송출 창";
    k("stat").textContent = !p ? `${where}의 대답을 기다리는 중… (${a ? "발표자 화면을 연 PC" : "송출 창"}이 켜져 있어야 나옵니다)`
      : p.st === "error" ? "⛔ " + (p.msg || "틀지 못했습니다") + (p.i >= 0 && list.length > 1 ? " → 다음 곡으로 넘어갑니다" : " → 슬라이드로 돌아갑니다")
      : p.st === "muted" ? `🔇 소리 없이 재생 중: ${where}을 마우스로 한 번 클릭하면 소리가 납니다`
      : p.ad ? "📢 광고가 나오는 것 같습니다 · 프리미엄이면 목록 아래 [광고가 나오나요?]를 봐 주세요"
      : (STAT[p.st] ?? "");
    k("unmute").hidden = !(p && p.st === "muted");
    k("switch").hidden = sl;
    k("switch").textContent = a ? "📺 큰 화면으로 바꾸기" : "🔈 소리만으로 바꾸기";
    const listed = !sl && ((p && p.v && !isSlide(p) ? p.i : m && m.i) ?? -1) >= 0 && list.length > 1;
    root.querySelectorAll('[data-c="prev"],[data-c="next"]').forEach((b) => b.disabled = !listed);
    if (p) {
      if (!seeking) { seek.value = p.dur ? Math.round(p.cur / p.dur * 1000) : 0; k("time").textContent = `${fmtTime(p.cur)} / ${fmtTime(p.dur)}`; }
      if (!voling) vol.value = p.muted ? 0 : (p.vol ?? 100);
      k("mute").textContent = p.muted || !p.vol ? "🔇" : "🔊";
      root.querySelector(".md-play").textContent = p.st === "paused" || p.st === "ended" || p.st === "error" ? "▶" : "⏸";
    }
    const vid = (p && p.v) || (m && m.v);
    // 발표자 화면: 소리만이면 여기서 직접 트는 재생기가 보이고, 송출이면 그림만 (같은 영상을 두 번 틀면 인터넷·컴퓨터가 두 배로 일함)
    k("own").classList.toggle("off", !(full && a)); k("thumb").hidden = full && a;   // own은 숨겨도 계속 돌게 visibility로 (대기 재생)
    if (!(full && a) && vid && k("thumb").dataset.v !== vid) { k("thumb").dataset.v = vid; k("thumb").src = small(vid); }
    if (p && p.ad && full) { setOpen(true); k("ad").open = true; }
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
  setInterval(paintWhy, 30000);
  paintList();
  let ownEl = null;
  return {
    /** 발표자 화면이 '소리만'을 직접 틀 때 재생기를 넣을 자리 (재생기를 새로 만들 때만 부름) */
    ownBox() { const id = "md-own-" + uid(); k("own").innerHTML = `<div id="${id}"></div>`; ownEl = k("own"); return id; },
    showOwn(on) { if (ownEl) ownEl.style.visibility = on ? "" : "hidden"; },
  };
}
