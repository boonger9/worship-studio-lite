export const getAuth = () => ({});
export class GoogleAuthProvider {}
export const signInWithPopup = async () => {};
export const signOut = async () => {};
export function onAuthStateChanged(a, cb) { setTimeout(() => cb({ email: "a@b.c", emailVerified: true, uid: "u1", displayName: "t" }), 10); return () => {}; }
