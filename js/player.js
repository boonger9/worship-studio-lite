// 유튜브 미디어: 목록 3칸(예배 전 찬양 · 예배 중 영상 · 기도회 음악)과 재생 조절
// - 무엇을 틀지(live/media)는 발표자 화면·폰 리모컨이 정하고, 실제 소리·영상은 송출 창(교회 음향에 연결된 PC)에서 나옴
// - '소리만'은 송출 화면에 영상이 안 보이고 소리만 나며, 슬라이드를 넘겨도 계속 재생
// - '화면으로'는 큰 화면에 영상이 나오고, 다른 장으로 넘기면 끝남
// - 같은 PC의 발표자 창 ↔ 송출 창은 BroadcastChannel("wsl-media")로도 주고받음 (인터넷이 느려도 바로 반응)
import { rtdb, ref, onValue, set, update } from "./firebase.js";
import { parseYouTube, ytThumb } from "./deck.js";
import { esc } from "./render.js";

export const LISTS = [
  { key: "bgm", name: "예배 전 찬양", icon: "🎵", audio: true, tip: "예배 전에 첫 화면을 띄워 놓고 찬양을 들려줄 때. 소리만 나가고, 슬라이드를 넘겨도 계속 나옵니다." },
  { key: "video", name: "예배 중 영상", icon: "📺", audio: false, tip: "광고·선교 보고처럼 큰 화면에 영상을 보여 줄 때. 다른 장으로 넘기면 영상이 끝납니다." },
  { key: "prayer", name: "기도회 음악", icon: "🙏", audio: true, tip: "기도회 때 잔잔한 음악. 소리만 나가고, 슬라이드를 넘겨도 계속 나옵니다." },
];
const LIST_OF = Object.fromEntries(LISTS.map((l) => [l.key, l]));
export const MAX_PER_LIST = 50;
const MEDIA = "live/media", PROG = "live/mprog", PL = "playlists";
const bc = "BroadcastChannel" in window ? new BroadcastChannel("wsl-media") : null;
export const mediaChannel = bc;

export const fmtTime = (t) => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`; };
const arr = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter((x) => x && x.v);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** 저장된 목록 3칸 { bgm: [{v,t,s,m}], video: [...], prayer: [...] } */
export function watchLists(fn) {
  return onValue(ref(rtdb, PL), (snap) => { const v = snap.val() || {}; fn(Object.fromEntries(LISTS.map((l) => [l.key, arr(v[l.key])]))); }, () => fn({ bgm: [], video: [], prayer: [] }));
}
const rulesMsg = (e) => String(e && (e.code || e.message)).includes("PERMISSION")
  ? new Error("보안 규칙이 옛 것이라 저장하지 못했습니다. 홈 → 🩺 설치 확인 ⑤에서 보안 규칙을 새로 붙여 넣어 주세요.") : e;
export async function saveList(key, list) {
  const clean = list.slice(0, MAX_PER_LIST).map((x) => {
    const o = { v: String(x.v), t: String(x.t || "").slice(0, 200) };
    if (x.s) o.s = Math.max(0, Math.floor(+x.s || 0));
    if (x.m === "a" || x.m === "s") o.m = x.m;
    return o;
  });
  try { await set(ref(rtdb, `${PL}/${key}`), clean.length ? clean : null); } catch (e) { throw rulesMsg(e); }
}
/** 항목이 '소리만'인지 (항목에 따로 정하지 않았으면 목록 기본값) */
export const isAudio = (entry, listKey) => (entry && entry.m ? entry.m === "a" : !!(LIST_OF[listKey] || {}).audio);

export async function ytTitle(id) {
  try {
    const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + id));
    if (r.ok) return String((await r.json()).title || "").slice(0, 200);
  } catch (e) {}
  return "";
}

/** 유튜브 재생기(IFrame API) 불러오기 — 송출 창·발표자 화면이 함께 씀 */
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

/* ---------- 조절하는 쪽 (발표자 화면 · 폰 리모컨) ---------- */
export function createMediaCtl(who) {
  let media = null, prog = null, progAt = 0;
  const subs = new Set();
  const fire = () => subs.forEach((f) => f({ media, prog: progFresh() }));
  const progFresh = () => (prog && Date.now() - progAt < 6000 ? prog : null);
  let bcAt = 0; const bcAlive = () => Date.now() - bcAt < 2500;
  onValue(ref(rtdb, MEDIA), (snap) => { media = snap.val(); fire(); }, () => {});
  onValue(ref(rtdb, PROG), (snap) => {
    const p = snap.val();
    if (!p) { if (prog && !bcAlive()) { prog = null; fire(); } return; }
    if (bcAlive()) return;   // 같은 PC 송출 창이 직접 알려 주는 중이면 그쪽(더 빠름)을 씀
    prog = p; progAt = Date.now(); fire();
  }, () => {});
  if (bc) bc.addEventListener("message", (e) => {
    const d = e.data || {};
    if (d.prog !== undefined) { bcAt = Date.now(); prog = d.prog; progAt = Date.now(); fire(); }
  });
  setInterval(() => { if (prog && Date.now() - progAt > 6000) fire(); }, 3000);
  let rulesOld = false;
  async function write(m) {
    media = m; fire();
    if (bc) bc.postMessage({ media: m });
    try { await set(ref(rtdb, MEDIA), m); }
    catch (e) { if (String(e && (e.code || e.message)).includes("PERMISSION")) { rulesOld = true; } }
  }
  const ctl = {
    get media() { return media; },
    get prog() { return progFresh(); },
    get rulesOld() { return rulesOld; },
    on(f) { subs.add(f); f({ media, prog: progFresh() }); return () => subs.delete(f); },
    /** 목록의 i번째 곡(또는 목록 없이 한 곡)을 틀기 */
    play(entry, listKey = "", i = -1) {
      const m = { go: uid(), v: entry.v, t: String(entry.t || "").slice(0, 200), list: listKey, i, audio: isAudio(entry, listKey), at: Date.now(), by: who };
      if (entry.s) m.s = entry.s;
      return write(m);
    },
    async cmd(op, val = 0) {
      if (!media) return;
      const c = { n: Date.now() + Math.random(), op, val: +val || 0 };
      media = { ...media, cmd: c }; fire();
      if (bc) bc.postMessage({ cmd: c, go: media.go });
      try { await update(ref(rtdb, MEDIA), { cmd: c }); } catch (e) {}
    },
    stop() { return media || progFresh() ? write(null) : null; },
    /** 3초 동안 소리를 줄이며 끝냄 */
    fade() { if (!media) return; ctl.cmd("fade"); const go = media.go; setTimeout(() => { if (media && media.go === go) write(null); }, 3400); },
    /** 슬라이드를 움직였을 때: '화면으로' 튼 영상은 끝냄 (소리만은 계속) */
    slideMoved() { if (media && !media.audio) write(null); },
    /** 지금 큰 화면을 영상이 차지하고 있으면 그 영상 */
    screenNow() { const p = progFresh(), m = media; if (!m || m.audio) return null; return { vid: (p && p.v) || m.v, title: (p && p.t) || m.t }; },
  };
  return ctl;
}

/* ---------- 화면: [🎵 유튜브 미디어] 단추 · 펼침 목록 · 늘 보이는 재생 막대 ----------
   full: 발표자 화면(주소 넣기·지우기·소리만/화면 바꾸기까지). 폰 리모컨은 틀고 끄기만.
   mirror: 발표자 화면에서만, 재생 중인 영상을 소리 없이 작게 보여 줌 */
export function mountMediaUI(root, ctl, { full = true, mirror = false } = {}) {
  root.classList.add("md");
  root.innerHTML = `
    <div class="md-now" data-k="now" hidden>
      <div class="md-now-hd">
        <div class="md-vid" data-k="vid"></div>
        <div class="md-now-txt"><span class="md-badge" data-k="badge"></span><b data-k="title"></b><span class="cap" data-k="stat"></span></div>
      </div>
      <div class="ybar">
        <button class="btn sm" data-c="prev" title="이전 곡">⏮</button>
        <button class="btn sm" data-c="back" title="10초 뒤로">⏪ 10초</button>
        <input type="range" class="yb-seek" data-k="seek" min="0" max="1000" value="0" step="1" title="끌어서 원하는 곳으로">
        <button class="btn sm md-play" data-c="toggle" title="멈춤/재생">⏯</button>
        <button class="btn sm" data-c="fwd" title="10초 앞으로">10초 ⏩</button>
        <button class="btn sm" data-c="next" title="다음 곡">⏭</button>
        <span class="yb-time" data-k="time">0:00 / 0:00</span>
        <button class="btn sm" data-c="mute" data-k="mute" title="소리 끄기/켜기">🔊</button>
        <input type="range" class="yb-vol" data-k="vol" min="0" max="100" value="100" title="소리 크기">
      </div>
      <div class="md-now-btns">
        <button class="btn sm" data-c="unmute" data-k="unmute" hidden>🔊 소리 켜기</button>
        <button class="btn sm" data-c="fade" title="3초 동안 소리를 줄이며 끝냄">🌙 천천히 끄기</button>
        <button class="btn sm" data-c="stop" title="바로 끝냄">■ 끄기</button>
      </div>
    </div>
    <button class="btn md-open" data-k="open">🎵 유튜브 · 음악 <span class="muted" data-k="openTxt">펼치기 ▾</span></button>
    <div class="md-pop" data-k="pop" hidden>
      <div class="md-tabs">${LISTS.map((l) => `<button class="md-tab" data-tab="${l.key}">${l.icon} ${l.name}</button>`).join("")}</div>
      <p class="cap md-tip" data-k="tip"></p>
      <div class="md-list" data-k="list"></div>
      ${full ? `<div class="md-add">
        <input type="url" data-k="url" placeholder="유튜브 주소 붙여 넣기 (유튜브 [공유] → [복사])" inputmode="url">
        <div class="md-add-prev" data-k="prev"></div>
        <div class="row"><button class="btn primary sm" data-k="add" disabled>＋ 이 목록에 넣기</button><button class="btn sm" data-k="once" disabled>▶ 넣지 않고 바로 틀기</button></div>
      </div>` : `<p class="cap">곡을 넣거나 빼는 일은 PC 발표자 화면에서 합니다.</p>`}
      <p class="cap md-msg" data-k="msg"></p>
    </div>`;
  const k = (n) => root.querySelector(`[data-k="${n}"]`);
  let lists = { bgm: [], video: [], prayer: [] };
  let tab = localStorage.getItem("wsl:md-tab") || "bgm"; if (!LIST_OF[tab]) tab = "bgm";
  let st = { media: null, prog: null }, seeking = false, voling = false;
  const msg = (t) => { k("msg").textContent = t || ""; };

  k("open").onclick = () => { const h = !k("pop").hidden; k("pop").hidden = h; k("openTxt").textContent = h ? "펼치기 ▾" : "접기 ▴"; root.classList.toggle("open", !h); };
  root.querySelector(".md-tabs").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (!b) return; tab = b.dataset.tab; try { localStorage.setItem("wsl:md-tab", tab); } catch (x) {} paintList(); };

  function playingKey() { const p = st.prog, m = st.media; if (!m) return ""; return `${(p && p.list) ?? m.list}|${(p && p.i != null) ? p.i : m.i}|${(p && p.v) || m.v}`; }
  function paintList() {
    root.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
    const L = LIST_OF[tab];
    k("tip").textContent = `${L.tip}`;
    const items = lists[tab] || [], pk = playingKey();
    k("list").innerHTML = items.map((x, i) => {
      const on = pk === `${tab}|${i}|${x.v}`, aud = isAudio(x, tab);
      return `<div class="md-it${on ? " on" : ""}" data-i="${i}">
        <button class="md-it-play" data-act="play" title="틀기"><img src="${ytThumb(x.v).replace("hqdefault", "mqdefault")}" alt="" referrerpolicy="no-referrer" loading="lazy"><span>${on ? "🔊" : "▶"}</span></button>
        <div class="md-it-txt"><b>${esc(x.t || "영상")}</b><span class="cap">${aud ? "🔈 소리만" : "📺 큰 화면"}${x.s ? ` · ${fmtTime(x.s)}부터` : ""}</span></div>
        ${full ? `<div class="md-it-act"><button class="btn sm" data-act="mode" title="소리만 ↔ 큰 화면">${aud ? "📺로" : "🔈로"}</button><button class="btn sm" data-act="up" title="위로"${i ? "" : " disabled"}>↑</button><button class="btn sm" data-act="del" title="목록에서 빼기">✕</button></div>` : ""}
      </div>`;
    }).join("") || `<p class="cap md-empty">${full ? "아직 곡이 없습니다. 아래에 유튜브 주소를 넣어 주세요." : "아직 곡이 없습니다. PC 발표자 화면에서 넣어 주세요."}</p>`;
  }
  k("list").onclick = async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const i = +b.closest("[data-i]").dataset.i, items = [...(lists[tab] || [])], x = items[i]; if (!x) return;
    const act = b.dataset.act;
    if (act === "play") { msg(""); ctl.play(x, tab, i); return; }
    if (act === "del") { if (!confirm(`'${x.t || "영상"}'을(를) 목록에서 뺄까요?`)) return; items.splice(i, 1); }
    if (act === "up" && i > 0) { items.splice(i - 1, 2, items[i], items[i - 1]); }
    if (act === "mode") items[i] = { ...x, m: isAudio(x, tab) ? "s" : "a" };
    try { await saveList(tab, items); msg(""); } catch (err) { msg("⚠ " + err.message); }
  };

  if (full) {
    let pick = null;
    const urlIn = k("url");
    urlIn.addEventListener("input", async () => {
      const y = parseYouTube(urlIn.value); pick = y ? { v: y.id, s: y.start || 0, t: "" } : null;
      k("add").disabled = k("once").disabled = !y;
      k("prev").innerHTML = y ? `<img src="${ytThumb(y.id)}" alt="" referrerpolicy="no-referrer"><b data-k="ptitle">영상</b>`
        : urlIn.value.trim() ? `<span class="bad">유튜브 주소가 아닙니다. 유튜브에서 [공유] → [복사]한 주소를 넣어 주세요.</span>` : "";
      if (!y) return;
      const t = await ytTitle(y.id);
      if (pick && pick.v === y.id) { pick.t = t; const el = k("prev").querySelector("[data-k=ptitle]"); if (el) el.textContent = t || "영상"; }
    });
    k("add").onclick = async () => {
      if (!pick) return;
      const items = [...(lists[tab] || [])];
      if (items.length >= MAX_PER_LIST) { msg(`한 목록에 ${MAX_PER_LIST}곡까지 넣을 수 있습니다.`); return; }
      items.push({ ...pick, t: pick.t || "영상" });
      try { await saveList(tab, items); urlIn.value = ""; pick = null; k("prev").innerHTML = ""; k("add").disabled = k("once").disabled = true; msg("목록에 넣었습니다. ▶을 누르면 바로 나갑니다."); }
      catch (err) { msg("⚠ " + err.message); }
    };
    k("once").onclick = () => { if (pick) ctl.play({ ...pick, t: pick.t || "영상" }, tab, -1); };
  }

  /* 재생 막대 */
  const seek = k("seek"), vol = k("vol");
  root.querySelector(".md-now").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    const c = b.dataset.c;
    if (c === "stop") ctl.stop();
    else if (c === "fade") ctl.fade();
    else if (c === "back") ctl.cmd("skip", -10);
    else if (c === "fwd") ctl.cmd("skip", 10);
    else ctl.cmd(c);
  });
  seek.addEventListener("pointerdown", () => seeking = true);
  seek.addEventListener("input", () => { seeking = true; const d = (st.prog && st.prog.dur) || 0; k("time").textContent = `${fmtTime(seek.value / 1000 * d)} / ${fmtTime(d)}`; });
  seek.addEventListener("change", () => { const d = (st.prog && st.prog.dur) || 0; if (d) ctl.cmd("seek", seek.value / 1000 * d); setTimeout(() => seeking = false, 800); });
  vol.addEventListener("input", () => { voling = true; ctl.cmd("vol", +vol.value); });
  vol.addEventListener("change", () => setTimeout(() => voling = false, 800));

  const STAT = { loading: "⏳ 불러오는 중…", playing: "", paused: "⏸ 멈춤", ended: "■ 끝남", fading: "🌙 줄이는 중…",
    muted: "🔇 소리 없이 재생 중: 송출 창을 마우스로 한 번 클릭하면 소리가 납니다", none: "" };
  let mir = null;
  function paintNow() {
    const m = st.media, p = st.prog, on = !!m;
    k("now").hidden = !on; root.classList.toggle("playing", on);
    if (!on) { if (mir) mir.set(null); return; }
    const audio = m.audio, L = LIST_OF[(p && p.list) ?? m.list];
    k("badge").textContent = audio ? "🔈 소리만 · 슬라이드를 넘겨도 계속" : "📺 큰 화면 · 다른 장으로 넘기면 끝남";
    k("badge").className = "md-badge " + (audio ? "a" : "s");
    k("title").textContent = `${L ? L.icon + " " : ""}${(p && p.v === m.v ? p.t : "") || (p && p.t) || m.t || "영상"}`;
    const stTxt = !p ? "송출 창의 대답을 기다리는 중… (송출 창이 켜져 있어야 소리가 납니다)" : p.st === "error" ? "⚠ " + (p.msg || "틀지 못했습니다") : (STAT[p.st] ?? "");
    k("stat").textContent = stTxt;
    k("unmute").hidden = !(p && p.st === "muted");
    const listed = (p ? p.list : m.list) && ((p ? p.i : m.i) ?? -1) >= 0;
    root.querySelectorAll('[data-c="prev"],[data-c="next"]').forEach((b) => b.disabled = !listed);
    if (p) {
      if (!seeking) { seek.value = p.dur ? Math.round(p.cur / p.dur * 1000) : 0; k("time").textContent = `${fmtTime(p.cur)} / ${fmtTime(p.dur)}`; }
      if (!voling) vol.value = p.muted ? 0 : (p.vol ?? 100);
      k("mute").textContent = p.muted || !p.vol ? "🔇" : "🔊";
      root.querySelector(".md-play").textContent = p.st === "playing" || p.st === "muted" ? "⏸" : "▶";
    }
    if (mir) mir.set(p && p.v ? p : { v: m.v, cur: m.s || 0, st: "loading" });
    else k("vid").innerHTML = `<img src="${ytThumb((p && p.v) || m.v).replace("hqdefault", "mqdefault")}" alt="" referrerpolicy="no-referrer">`;
  }
  if (mirror) mir = mountMirror(k("vid"));
  watchLists((l) => { lists = l; paintList(); });
  let lastKey = "";
  ctl.on((s) => { st = s; paintNow(); if (ctl.rulesOld && !k("msg").textContent) msg("⚠ 보안 규칙이 옛 것이라 폰 리모컨과 함께 쓸 수 없습니다(이 PC 송출 창으로는 나갑니다). 홈 → 🩺 설치 확인 ⑤에서 보안 규칙을 새로 붙여 넣어 주세요."); const pk = playingKey(); if (pk !== lastKey) { lastKey = pk; paintList(); } });
  paintList();
  return { open() { if (k("pop").hidden) k("open").click(); } };
}

/** 발표자 화면의 작은 영상: 소리 없이, 송출 창 시간에 맞춰 따라감 (조절은 송출 창 것을 함) */
function mountMirror(box) {
  let player = null, vid = "", ready = false, want = null, lastSeek = 0;
  box.innerHTML = `<div class="md-mir"></div><img class="md-mir-img" alt="" referrerpolicy="no-referrer">`;
  const img = box.querySelector("img");
  async function load(v, at) {
    vid = v; ready = false;
    try { if (player) player.destroy(); } catch (e) {}
    player = null; img.src = ytThumb(v).replace("hqdefault", "mqdefault"); img.hidden = false;
    let YT; try { YT = await loadYT(); } catch (e) { return; }
    if (vid !== v) return;
    const el = document.createElement("div"); el.id = "md-mir-" + Math.random().toString(36).slice(2, 8); box.querySelector(".md-mir").replaceChildren(el);
    player = new YT.Player(el.id, {
      width: "100%", height: "100%", videoId: v, host: "https://www.youtube-nocookie.com",
      playerVars: { autoplay: 1, mute: 1, start: Math.floor(at || 0), controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, disablekb: 1, origin: location.origin },
      events: { onReady: (e) => { ready = true; e.target.mute(); img.hidden = true; e.target.playVideo(); sync(); } },
    });
  }
  function sync() {
    if (!player || !ready || !want) return;
    try {
      const playing = want.st === "playing" || want.st === "muted";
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
      if (!p) { vid = ""; try { player && player.destroy(); } catch (e) {} player = null; box.querySelector(".md-mir").innerHTML = ""; img.hidden = true; return; }
      if (p.v !== vid) load(p.v, p.cur); else sync();
    },
  };
}

/* ---------- 송출 창 쪽: 실제로 틀고, 지금 상태를 알림 ---------- */
export function watchMedia(fn) {
  onValue(ref(rtdb, MEDIA), (snap) => fn(snap.val(), "cloud"), () => {});
  if (bc) bc.addEventListener("message", (e) => {
    const d = e.data || {};
    if ("media" in d) fn(d.media, "local");
    else if (d.cmd) fn({ __cmd: d.cmd, go: d.go }, "local");
  });
}
let lastCloud = 0, lastCloudNull = false;
/** 송출 창이 지금 재생 상태를 알림: 같은 PC는 0.5초마다, 폰 리모컨(인터넷)은 1초마다 */
export function reportProg(p) {
  if (bc) bc.postMessage({ prog: p });
  const now = Date.now();
  if (!p) { if (lastCloudNull) return; lastCloudNull = true; set(ref(rtdb, PROG), null).catch(() => {}); return; }
  lastCloudNull = false;
  if (now - lastCloud < 950 && p.st !== "ended" && p.st !== "error") return;
  lastCloud = now;
  const o = { v: p.v, t: String(p.t || "").slice(0, 200), list: p.list || "", i: p.i ?? -1, audio: !!p.audio, cur: Math.round((p.cur || 0) * 10) / 10, dur: Math.round(p.dur || 0), vol: Math.round(p.vol ?? 100), muted: !!p.muted, st: p.st || "", at: now };
  if (p.msg) o.msg = String(p.msg).slice(0, 200);
  set(ref(rtdb, PROG), o).catch(() => {});
}
