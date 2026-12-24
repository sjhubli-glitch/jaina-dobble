// One small data API with two back ends: Firebase Realtime Database (live) and this browser (demo).
// get, set, tx(path, fn), on(path, cb) -> off, top(path, n), now(), uid, bye(path, value)

function localStore() {
  // One localStorage entry per value, so two tabs writing at the same moment never overwrite each other.
  const PRE = 'jd1/', leaf = new Map(), subs = new Set();
  let wait = 0;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PRE)) leaf.set(k.slice(PRE.length), JSON.parse(localStorage.getItem(k))); } } catch (e) {}
  const save = (p, v) => {
    if (v == null) leaf.delete(p); else leaf.set(p, v);
    try { v == null ? localStorage.removeItem(PRE + p) : localStorage.setItem(PRE + p, JSON.stringify(v)); } catch (e) {}
  };
  const dig = p => {
    if (leaf.has(p)) return leaf.get(p);
    let out = null;
    for (const [k, v] of leaf) if (k.startsWith(p + '/')) {
      const ks = k.slice(p.length + 1).split('/'), last = ks.pop();
      let o = out ??= {};
      for (const x of ks) o = o[x] ??= {};
      o[last] = v;
    }
    return out;
  };
  const flat = (p, v, to) => { if (v && typeof v === 'object') for (const k in v) flat(p + '/' + k, v[k], to); else if (v != null) to.set(p, v); return to; };
  const put = (p, v) => {
    const next = flat(p, v, new Map());
    for (const k of [...leaf.keys()]) if ((k === p || k.startsWith(p + '/')) && !next.has(k)) save(k, null);
    next.forEach((x, k) => { if (leaf.get(k) !== x) save(k, x); });
    fire();
  };
  const fire = () => { wait ||= setTimeout(() => { wait = 0; subs.forEach(s => { const v = dig(s.p), j = JSON.stringify(v); if (j !== s.j) { s.j = j; s.cb(v); } }); }, 15); };
  addEventListener('storage', e => { if (!e.key?.startsWith(PRE)) return; const k = e.key.slice(PRE.length); if (e.newValue == null) leaf.delete(k); else leaf.set(k, JSON.parse(e.newValue)); fire(); });
  // each tab is its own player, so two tabs can test a room
  let uid;
  try { uid = sessionStorage.getItem('jd-uid'); } catch (e) {}
  uid ||= 'u' + Math.random().toString(36).slice(2, 10);
  try { sessionStorage.setItem('jd-uid', uid); } catch (e) {}
  return {
    demo: true, uid, now: () => Date.now(), stamp: () => Date.now(),
    get: async p => dig(p),
    set: async (p, v) => put(p, v),
    tx: async (p, fn) => { const v = fn(dig(p)); if (v === undefined) return { ok: false, v: dig(p) }; put(p, v); return { ok: true, v }; },
    on: (p, cb) => { const s = { p, cb, j: null }; subs.add(s); s.j = JSON.stringify(dig(p)); setTimeout(() => subs.has(s) && cb(dig(p))); return () => subs.delete(s); },
    top: async (p, n) => Object.fromEntries(Object.entries(dig(p) || {}).sort((a, b) => b[1].m - a[1].m).slice(0, n)),
    bye: (p, v) => { const f = () => { if (dig(p.replace(/\/[^/]+$/, ''))) put(p, v); }; addEventListener('pagehide', f); return () => removeEventListener('pagehide', f); },
  };
}

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const addScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Firebase लोड नहीं हुआ')); document.head.append(s); });

function wrapFirebase(app, uid) {
  const db = app.database();
  let off = 0;
  db.ref('.info/serverTimeOffset').on('value', s => { off = s.val() || 0; });
  return {
    demo: false, uid, now: () => Date.now() + off, stamp: () => firebase.database.ServerValue.TIMESTAMP,
    get: async p => (await db.ref(p).get()).val(),
    set: (p, v) => db.ref(p).set(v ?? null),
    // the first pass can see null before the server answers, so fn must accept null
    tx: async (p, fn) => { const r = await db.ref(p).transaction(fn, undefined, false); return { ok: r.committed, v: r.snapshot.val() }; },
    on: (p, cb) => { const r = db.ref(p), f = r.on('value', s => cb(s.val()), e => console.warn(p, e.code)); return () => r.off('value', f); },
    top: async (p, n) => (await db.ref(p).orderByChild('m').limitToLast(n).get()).val() || {},
    bye: (p, v) => {
      const r = db.ref(p), c = db.ref('.info/connected'), f = c.on('value', s => { if (s.val()) r.onDisconnect().set(v); });
      return () => { c.off('value', f); r.onDisconnect().cancel(); };
    },
  };
}

async function openStore() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg) return localStore();
  await addScript(FB + 'firebase-app-compat.js');
  await Promise.all([addScript(FB + 'firebase-auth-compat.js'), addScript(FB + 'firebase-database-compat.js')]);
  const app = firebase.initializeApp(cfg);
  await new Promise(ok => { const un = app.auth().onAuthStateChanged(() => { un(); ok(); }); });
  if (!app.auth().currentUser) await app.auth().signInAnonymously();
  return wrapFirebase(app, app.auth().currentUser.uid);
}

// The admin signs in on a second Firebase app, so the same phone can also play as a student.
let adminApp;
async function openAdmin(email, pass) {
  if (!window.FIREBASE_CONFIG) return window.store;
  adminApp ||= firebase.initializeApp(window.FIREBASE_CONFIG, 'admin');
  const au = adminApp.auth();
  if (email) await au.signInWithEmailAndPassword(email, pass);
  else await new Promise(ok => { const un = au.onAuthStateChanged(() => { un(); ok(); }); });
  return au.currentUser ? wrapFirebase(adminApp, au.currentUser.uid) : null;
}
const closeAdmin = () => adminApp && adminApp.auth().signOut();
