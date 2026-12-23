// Accounts and sync. Each account's recipes, shopping list and week plan live in Firestore
// under users/<uid>/..., and the security rules let only that account read or write them.
// This browser keeps working from localStorage; sync pushes local changes up and pulls
// changes made on other devices down. When two devices change the same recipe, the most
// recent change wins.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/11.0.2';
const STATE_KEY = 'sous-sync';
const OWNER_KEY = 'sous-owner';

export const syncAvailable = () => !!(firebaseConfig && firebaseConfig.apiKey);

let fb = null; // loaded SDK pieces
let auth = null, db = null, user = null;
let adapter = null; // { get(kind), set(kind, value), wipe(), onUser(user), onStatus(text) }
let unsubs = [];
let ready = { recipes: false, list: false, plan: false };
let timer = null;
let pending = new Set();

let ls = globalThis.localStorage; // swapped for a pretend device in the tests
const readState = () => { try { return JSON.parse(ls.getItem(STATE_KEY)) || {}; } catch { return {}; } };
let st = {};
const saveState = () => ls.setItem(STATE_KEY, JSON.stringify(st));
function resetState(uid) { st = { uid, recipes: {}, shared: {}, list: null, plan: null }; saveState(); }

// The recipe as it is compared and stored, without the sync timestamp
export function recipeJson(r) { const { modAt, ...rest } = r; return JSON.stringify(rest); }

async function loadSdk() {
  if (fb) return fb;
  const [app, a, f] = await Promise.all([
    import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`),
  ]);
  fb = { ...app, ...a, ...f };
  return fb;
}

// opts.sdk / opts.config / opts.storage are only for the tests
export async function initSync(ad, opts = {}) {
  adapter = ad;
  if (opts.storage) ls = opts.storage;
  st = readState();
  if (opts.sdk) fb = opts.sdk;
  else {
    if (!syncAvailable()) return false;
    try {
      await loadSdk();
    } catch {
      adapter.onStatus('Couldn’t reach the sync service. Your changes are kept on this device.');
      return false;
    }
  }
  const app = fb.initializeApp(opts.config || firebaseConfig);
  auth = fb.getAuth(app);
  db = fb.getFirestore(app);
  fb.onAuthStateChanged(auth, (u) => {
    stop();
    user = u; profile = null;
    if (u) start(u);
    adapter.onUser(u);
  });
  return true;
}

// ---------------------------------------------------------------- account actions
const MESSAGES = {
  'auth/invalid-email': 'That email address doesn’t look right.',
  'auth/missing-password': 'Enter a password.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/email-already-in-use': 'There’s already an account with that email. Sign in instead.',
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No internet connection.',
  'auth/operation-not-allowed': 'Email sign-in isn’t switched on in Firebase yet.',
};
export const authMessage = (e) => MESSAGES[e && e.code] || `Something went wrong (${(e && e.code) || e}).`;

export async function signUp(email, password) {
  const c = await fb.createUserWithEmailAndPassword(auth, email, password);
  if (c && c.user) user = c.user; // so a username can be set straight away
}
export async function signIn(email, password) { await fb.signInWithEmailAndPassword(auth, email, password); }
export async function resetPassword(email) { await fb.sendPasswordResetEmail(auth, email); }
export async function signOutNow() {
  await flush();
  await fb.signOut(auth);
  // Leave nothing of this account behind on a shared device
  ls.removeItem(OWNER_KEY);
  resetState(null);
  adapter.wipe();
}
export const currentUser = () => user;

// ---------------------------------------------------------------- sync
function stop() {
  unsubs.forEach((u) => u()); unsubs = [];
  ready = { recipes: false, list: false, plan: false };
}

function start(u) {
  const owner = ls.getItem(OWNER_KEY);
  if (owner && owner !== u.uid) adapter.wipe(); // another account used this device last
  if (st.uid !== u.uid) resetState(u.uid);
  ls.setItem(OWNER_KEY, u.uid);
  adapter.onStatus('Syncing…');

  const base = `users/${u.uid}`;
  unsubs.push(fb.onSnapshot(fb.collection(db, `${base}/recipes`), (snap) => {
    let changed = false;
    const list = adapter.get('recipes');
    for (const ch of snap.docChanges()) {
      if (ch.type === 'removed') continue;
      const d = ch.doc.data(); const id = ch.doc.id;
      const i = list.findIndex((r) => r.id === id);
      const local = i >= 0 ? list[i] : null;
      if (d.deleted) {
        if (local && (local.modAt || 0) <= d.modAt) { list.splice(i, 1); changed = true; }
        delete st.recipes[id];
        continue;
      }
      if (!local || (local.modAt || 0) < d.modAt) {
        let r; try { r = JSON.parse(d.data); } catch { continue; }
        r.id = id; r.modAt = d.modAt;
        if (i >= 0) list[i] = r; else list.unshift(r);
        st.recipes[id] = d.data;
        changed = true;
      } else if (local && recipeJson(local) === d.data) st.recipes[id] = d.data;
    }
    saveState();
    if (changed) adapter.set('recipes', list);
    if (!ready.recipes) { ready.recipes = true; schedule('recipes', 0); syncShared().catch(() => {}); }
    status();
  }, onError));

  for (const kind of ['list', 'plan']) {
    unsubs.push(fb.onSnapshot(fb.doc(db, `${base}/meta/${kind}`), (snap) => {
      const d = snap.exists() ? snap.data() : null;
      const localAt = (st[kind] && st[kind].modAt) || 0;
      if (d && d.modAt > localAt && !(st[kind] && st[kind].dirty)) {
        try { adapter.set(kind, JSON.parse(d.data)); } catch { /* ignore a broken doc */ }
        st[kind] = { modAt: d.modAt, json: d.data };
        saveState();
      }
      if (!ready[kind]) { ready[kind] = true; schedule(kind, 0); }
      status();
    }, onError));
  }
}

function onError(e) {
  adapter.onStatus(e && e.code === 'permission-denied'
    ? 'Sync was refused: check the Firestore rules in the README.'
    : 'Sync paused (offline?). Your changes are kept on this device.');
}

function status() {
  if (ready.recipes && ready.list && ready.plan && !pending.size) adapter.onStatus('');
}

// Called by the app after every local save
export function changed(kind) {
  if (kind === 'list' || kind === 'plan') {
    const json = JSON.stringify(adapter.get(kind));
    if (!st[kind] || st[kind].json !== json) { st[kind] = { ...(st[kind] || {}), json, dirty: true, modAt: Date.now() }; saveState(); }
  }
  if (user) schedule(kind, 800);
}

function schedule(kind, ms) {
  pending.add(kind);
  clearTimeout(timer);
  timer = setTimeout(() => { flush(); }, ms);
}

export async function flush() {
  if (!user || !db) return;
  const kinds = [...pending].filter((k) => ready[k]);
  if (!kinds.length) return;
  kinds.forEach((k) => pending.delete(k));
  const base = `users/${user.uid}`;
  const batch = fb.writeBatch(db);
  let writes = 0;
  let touchedRecipes = false;
  const undo = []; // put things back if the write fails, so they're retried
  const MAX = 400; // Firestore allows 500 writes per batch
  if (kinds.includes('recipes')) {
    const list = adapter.get('recipes');
    const seen = new Set();
    for (const r of list) {
      if (!r.id) continue;
      seen.add(r.id);
      const json = recipeJson(r);
      if (st.recipes[r.id] === json) continue;
      if (writes >= MAX) { pending.add('recipes'); break; }
      r.modAt = Date.now();
      { const id = r.id, prev = st.recipes[id]; undo.push(() => { if (prev === undefined) delete st.recipes[id]; else st.recipes[id] = prev; }); }
      batch.set(fb.doc(db, `${base}/recipes/${r.id}`), { data: json, modAt: r.modAt, deleted: false });
      st.recipes[r.id] = json; writes++; touchedRecipes = true;
    }
    for (const id of Object.keys(st.recipes)) {
      if (seen.has(id)) continue;
      if (writes >= MAX) { pending.add('recipes'); break; }
      { const prev = st.recipes[id]; undo.push(() => { st.recipes[id] = prev; }); }
      batch.set(fb.doc(db, `${base}/recipes/${id}`), { data: '', modAt: Date.now(), deleted: true });
      delete st.recipes[id]; writes++;
    }
  }
  for (const kind of ['list', 'plan']) {
    if (!kinds.includes(kind) || !st[kind] || !st[kind].dirty) continue;
    batch.set(fb.doc(db, `${base}/meta/${kind}`), { data: st[kind].json, modAt: st[kind].modAt });
    st[kind].dirty = false; writes++;
    undo.push(() => { if (st[kind]) st[kind].dirty = true; });
  }
  saveState();
  if (touchedRecipes) adapter.set('recipes', adapter.get('recipes'), { quiet: true });
  if (!writes) { status(); return; }
  try {
    await batch.commit();
    if (kinds.includes('recipes')) syncShared().catch(() => {});
    if (pending.size) schedule([...pending][0], 0); else status();
  } catch (e) {
    undo.forEach((f) => f()); saveState();
    onError(e); kinds.forEach((k) => pending.add(k));
  }
}

// ---------------------------------------------------------------- usernames & shared recipes
// profiles/<uid> = { username }, usernames/<lowercase name> = { uid } (keeps names unique),
// shared/<uid>_<recipeId> = a copy of a recipe anyone signed in can find and copy.
export const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;
let profile = null;

export async function getProfile() {
  if (!user) return null;
  if (profile && profile.uid === user.uid) return profile;
  const snap = await fb.getDoc(fb.doc(db, `profiles/${user.uid}`));
  profile = snap.exists() ? { uid: user.uid, ...snap.data() } : { uid: user.uid, username: '' };
  return profile;
}
export async function usernameFree(name) {
  const snap = await fb.getDoc(fb.doc(db, `usernames/${name.toLowerCase()}`));
  return !snap.exists();
}
export async function setUsername(name) {
  if (!USERNAME_RE.test(name)) throw { code: 'sous/bad-username' };
  if (!(await usernameFree(name))) throw { code: 'sous/username-taken' };
  const batch = fb.writeBatch(db);
  batch.set(fb.doc(db, `usernames/${name.toLowerCase()}`), { uid: user.uid });
  batch.set(fb.doc(db, `profiles/${user.uid}`), { username: name });
  try { await batch.commit(); } catch (e) { throw e && e.code === 'permission-denied' ? { code: 'sous/username-taken' } : e; }
  profile = { uid: user.uid, username: name };
  syncShared().catch(() => {});
  return profile;
}
MESSAGES['sous/bad-username'] = 'Usernames are 3–20 letters, numbers, dots, dashes or underscores.';
MESSAGES['sous/username-taken'] = 'That username is taken. Try another.';
MESSAGES['sous/no-username'] = 'Choose a username first.';

const sharedId = (recipeId) => `${user.uid}_${recipeId}`;
// What goes public: the recipe itself, without your private marks
export function publicCopy(r) {
  const { modAt, made, madeAt, mult, shared, hideShared, sharedBy, sharedFrom, tags, ...rest } = r;
  return { ...rest, tags: (tags || []).filter((t) => !/^(made it|not tried yet)$/i.test(t)) };
}
export async function shareRecipe(r) {
  const p = await getProfile();
  if (!p || !p.username) throw { code: 'sous/no-username' };
  const copy = publicCopy(r);
  await fb.setDoc(fb.doc(db, `shared/${sharedId(r.id)}`), {
    ownerUid: user.uid, username: p.username, recipeId: r.id,
    title: copy.title || 'Untitled', data: JSON.stringify(copy), sharedAt: Date.now(),
  });
}
export async function unshareRecipe(recipeId) {
  await fb.deleteDoc(fb.doc(db, `shared/${sharedId(recipeId)}`));
}
export async function listShared() {
  const snap = await fb.getDocs(fb.query(fb.collection(db, 'shared'), fb.orderBy('sharedAt', 'desc'), fb.limit(1000)));
  const out = [];
  snap.docs.forEach((d) => {
    const v = d.data();
    try { out.push({ ...JSON.parse(v.data), sharedKey: d.id, sharedBy: v.username, sharedByUid: v.ownerUid, sharedAt: v.sharedAt }); } catch { /* skip */ }
  });
  return out;
}

// Recipes are in the shared database unless hidden (hideShared). This keeps it in step:
// adds new or changed recipes, takes out hidden and deleted ones.
export const isShared = (r) => !r.hideShared;
let sharing = false, shareAgain = false;
export async function syncShared() {
  if (!user || !db) return;
  if (sharing) { shareAgain = true; return; }
  sharing = true;
  try {
    const p = await getProfile();
    if (!p || !p.username) return; // nothing is shared until there's a username
    st.shared = st.shared || {};
    const list = adapter.get('recipes');
    const want = new Map();
    for (const r of list) if (r.id && isShared(r)) want.set(r.id, JSON.stringify(publicCopy(r)));
    for (const [id, json] of want) {
      if (st.shared[id] === json) continue;
      if (st.shared[id] === undefined) { // maybe another of your devices already shared it
        const cur = await fb.getDoc(fb.doc(db, `shared/${sharedId(id)}`));
        if (cur.exists() && cur.data().data === json) { st.shared[id] = json; saveState(); continue; }
      }
      await fb.setDoc(fb.doc(db, `shared/${sharedId(id)}`), {
        ownerUid: user.uid, username: p.username, recipeId: id,
        title: JSON.parse(json).title || 'Untitled', data: json, sharedAt: Date.now(),
      });
      st.shared[id] = json; saveState();
    }
    for (const id of Object.keys(st.shared)) {
      if (want.has(id)) continue;
      try { await fb.deleteDoc(fb.doc(db, `shared/${sharedId(id)}`)); } catch { /* already gone */ }
      delete st.shared[id]; saveState();
    }
  } finally {
    sharing = false;
    if (shareAgain) { shareAgain = false; syncShared().catch(() => {}); }
  }
}
