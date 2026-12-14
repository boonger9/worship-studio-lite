// 가짜 유튜브 IFrame API. BLK…=퍼가기 막힘(150), PAU…=2초 뒤 스스로 멈춤, SLOW…=준비 1.5초
(function () {
  window.__yt = { created: 0, log: [] };
  const L = (...a) => { window.__yt.log.push(a.join(" ")); (window.__yt.tl = window.__yt.tl || []).push([Date.now(), a.join(" ")]); };
  class Player {
    constructor(id, o) {
      window.__yt.created++; window.__yt.last = this; (window.__yt.all = window.__yt.all || []).push(this); this.o = o; this.ev = o.events || {}; this.vol = 100; this.muted = !!(o.playerVars && o.playerVars.mute); this.state = -1; this.t0 = 0; this.base = 0; this.vid = o.videoId; this.dead = false;
      const el = document.getElementById(id); const f = document.createElement("iframe"); f.id = id; f.className = "fakeyt"; f.dataset.vid = o.videoId; el.replaceWith(f); this.f = f;
      L("new", o.videoId);
      setTimeout(() => { if (this.dead) return; this.ready = true; this.ev.onReady && this.ev.onReady({ target: this }); }, /^SLOW/.test(o.videoId) ? 1500 : 120);
    }
    _st(s) { if (this.dead) return; this.state = s; L("state", this.vid, s); this.ev.onStateChange && this.ev.onStateChange({ data: s, target: this }); }
    _begin(v, at) {
      this.vid = v; this.f.dataset.vid = v; this.base = at || 0; this.t0 = 0; const my = (this.gen = (this.gen || 0) + 1);
      if (/^BLK/.test(v)) { setTimeout(() => { if (this.gen === my && !this.dead) { L("error", v); this.ev.onError && this.ev.onError({ data: 150, target: this }); } }, 80); return; }
      this._st(3); setTimeout(() => { if (this.gen !== my) return; this.t0 = Date.now(); this._st(1);
        if (/^PAU/.test(v)) setTimeout(() => { if (this.gen === my && this.state === 1) { this.base = this.getCurrentTime(); this.t0 = 0; this._st(2); } }, 2000);
      }, 150);
    }
    playVideo() { if (this.state === 1) return; if (this.state === -1 && !this.t0 && this.vid && this.gen == null) return this._begin(this.vid, (this.o.playerVars && this.o.playerVars.start) || 0); this.t0 = Date.now(); this._st(1); }
    pauseVideo() { if (this.state !== 1) return; this.base = this.getCurrentTime(); this.t0 = 0; this._st(2); }
    stopVideo() { console.log("STOPVIDEO " + new Error().stack.split("\n").slice(2, 7).join(" | ")); this.gen = (this.gen || 0) + 1; this.base = 0; this.t0 = 0; this.state = 5; L("stop", this.vid); }
    loadVideoById(x) { const v = typeof x === "string" ? x : x.videoId, s = typeof x === "string" ? 0 : x.startSeconds || 0; L("load", v); this._begin(v, s); }
    seekTo(t) { L("seek", this.vid, Math.round(t)); this.base = t; if (this.t0) this.t0 = Date.now(); }
    getCurrentTime() { return this.base + (this.t0 ? (Date.now() - this.t0) / 1000 : 0); }
    getDuration() { return 300; }
    getVolume() { return this.vol; } setVolume(v) { this.vol = v; }
    isMuted() { return this.muted; } mute() { this.muted = true; } unMute() { this.muted = false; }
    getPlayerState() { return this.state; }
    getVideoData() { return { video_id: this.vid }; }
    destroy() { this.dead = true; L("destroy", this.vid); this.f.remove(); }
  }
  window.YT = { Player, PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } };
  setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 30);
})();
