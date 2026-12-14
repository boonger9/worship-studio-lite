// 가짜 RTDB: 시험 프로그램(node)이 진짜 나무 하나를 들고, 모든 창에 바뀐 나무를 보내 줌
const subs = new Set();
const parts = (p) => String(p || "").split("/").filter(Boolean);
const getAt = (t, p) => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), t);
const clone = (v) => v === undefined ? null : JSON.parse(JSON.stringify(v));
let tree = await window.__dbGet();
const snap = (p) => { const v = p === ".info/connected" ? true : clone(getAt(tree, p)); return { val: () => v, exists: () => v != null, key: parts(p).pop() }; };
function notify() { for (const s of subs) { const j = JSON.stringify(snap(s.p).val()); if (j !== s.last) { s.last = j; try { s.cb(snap(s.p)); } catch (e) { console.error(e); } } } }
window.__dbPush = (t) => { tree = t; notify(); };
const op = (o) => window.__dbOp(o);
window.__fakedb = { get: (p) => clone(getAt(tree, p)), set: (p, v) => op({ k: "set", p, v }), update: (o) => op({ k: "update", p: "", v: o }) };
export const getDatabase = () => ({});
export const ref = (db, p = "") => ({ p });
export function onValue(r, cb) { const s = { p: r.p, cb, last: undefined }; subs.add(s); setTimeout(() => { s.last = JSON.stringify(snap(r.p).val()); cb(snap(r.p)); }, 5); return () => subs.delete(s); }
export const get = async (r) => snap(r.p);
export const set = async (r, v) => op({ k: "set", p: r.p, v: v === undefined ? null : v });
export const update = async (r, o) => op({ k: "update", p: r.p, v: o });
export const remove = async (r) => op({ k: "set", p: r.p, v: null });
export const onDisconnect = () => ({ set: async () => {}, remove: async () => {}, update: async () => {}, cancel: async () => {} });
