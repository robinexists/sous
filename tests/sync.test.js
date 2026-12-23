// Sync tests: a pretend Firebase (shared "server") and pretend devices, each with its own
// copy of sync.js and its own storage, so we can check that changes travel between devices
// and that accounts stay apart.
import { test, eq, ok } from './harness.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeServer() {
  return { docs: new Map(), listeners: new Set(), users: new Map(), nextUid: 1 };
}
const parentOf = (path) => path.split('/').slice(0, -1).join('/');

function fakeSdk(server) {
  let user = null; let authCb = null;
  const setUser = (u) => { user = u; Promise.resolve().then(() => authCb && authCb(u)); };
  const notify = (changedPaths) => {
    for (const l of server.listeners) {
      if (l.kind === 'col') {
        const changes = changedPaths.filter((p) => parentOf(p) === l.path)
          .map((p) => ({ type: 'modified', doc: { id: p.split('/').pop(), data: () => server.docs.get(p) } }));
        if (changes.length) setTimeout(() => l.active && l.cb({ docChanges: () => changes }), 0);
      } else if (changedPaths.includes(l.path)) {
        const d = server.docs.get(l.path);
        setTimeout(() => l.active && l.cb({ exists: () => !!d, data: () => d }), 0);
      }
    }
  };
  // the same checks as the Firestore rules in the README
  const allowed = (p, d) => {
    if (!user) return false;
    const [top, id] = p.split('/');
    const existing = server.docs.get(p);
    if (top === 'users') return id === user.uid;
    if (top === 'usernames') return !existing && d && d.uid === user.uid;
    if (top === 'profiles') { const n = d && server.docs.get(`usernames/${String(d.username).toLowerCase()}`); return id === user.uid && (!d || true) && (n === undefined || n.uid === user.uid); }
    if (top === 'shared') {
      if (existing && existing.ownerUid !== user.uid) return false;
      if (!d) return true;
      const prof = server.docs.get(`profiles/${user.uid}`);
      return d.ownerUid === user.uid && prof && prof.username === d.username;
    }
    return false;
  };
  return {
    initializeApp: () => ({}),
    getAuth: () => ({}),
    getFirestore: () => ({}),
    onAuthStateChanged: (a, cb) => { authCb = cb; Promise.resolve().then(() => cb(user)); },
    createUserWithEmailAndPassword: async (a, email, pass) => {
      if (server.users.has(email)) throw { code: 'auth/email-already-in-use' };
      const u = { uid: `u${server.nextUid++}`, email, pass };
      server.users.set(email, u); setUser({ uid: u.uid, email });
    },
    signInWithEmailAndPassword: async (a, email, pass) => {
      const u = server.users.get(email);
      if (!u || u.pass !== pass) throw { code: 'auth/invalid-credential' };
      setUser({ uid: u.uid, email });
    },
    signOut: async () => setUser(null),
    sendPasswordResetEmail: async () => {},
    collection: (db, path) => ({ kind: 'col', path }),
    doc: (db, path) => ({ kind: 'doc', path }),
    onSnapshot: (ref, cb, err) => {
      // Only the owner may read: same check as the real security rules
      const l = { ...ref, cb, active: true };
      if (!user || !ref.path.startsWith(`users/${user.uid}/`) && ref.path !== `users/${user.uid}`) { setTimeout(() => err({ code: 'permission-denied' }), 0); return () => {}; }
      server.listeners.add(l);
      setTimeout(() => {
        if (!l.active) return;
        if (ref.kind === 'col') {
          const changes = [...server.docs.keys()].filter((p) => parentOf(p) === ref.path)
            .map((p) => ({ type: 'added', doc: { id: p.split('/').pop(), data: () => server.docs.get(p) } }));
          cb({ docChanges: () => changes });
        } else { const d = server.docs.get(ref.path); cb({ exists: () => !!d, data: () => d }); }
      }, 0);
      return () => { l.active = false; server.listeners.delete(l); };
    },
    writeBatch: () => {
      const ops = [];
      return {
        set: (ref, data) => ops.push([ref.path, data]),
        commit: async () => {
          for (const [p, d] of ops) if (!allowed(p, d)) throw { code: 'permission-denied' };
          for (const [p, d] of ops) server.docs.set(p, JSON.parse(JSON.stringify(d)));
          notify(ops.map(([p]) => p));
        },
      };
    },
    getDoc: async (ref) => { const d = server.docs.get(ref.path); return { exists: () => !!d, data: () => d }; },
    setDoc: async (ref, data) => { if (!allowed(ref.path, data)) throw { code: 'permission-denied' }; server.docs.set(ref.path, JSON.parse(JSON.stringify(data))); },
    deleteDoc: async (ref) => { if (!allowed(ref.path, null)) throw { code: 'permission-denied' }; server.docs.delete(ref.path); },
    query: (col, ...parts) => ({ ...col, parts }),
    orderBy: (f, dir) => ({ orderBy: f, dir }),
    limit: (n) => ({ limit: n }),
    getDocs: async (q) => {
      if (!user) throw { code: 'permission-denied' };
      const docs = [...server.docs.entries()].filter(([p]) => parentOf(p) === q.path)
        .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }))
        .sort((x, y) => y.data().sharedAt - x.data().sharedAt);
      return { docs };
    },
  };
}

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

let deviceCount = 0;
async function makeDevice(server, { recipes = [], list = [], plan = { days: {} } } = {}) {
  const sync = await import(`../js/sync.js?device=${++deviceCount}`);
  const dev = { sync, recipes, list, plan, status: '' };
  await sync.initSync({
    get: (k) => (k === 'recipes' ? dev.recipes : k === 'list' ? dev.list : dev.plan),
    set: (k, v) => { if (k === 'recipes') dev.recipes = v; else if (k === 'list') dev.list = v; else dev.plan = v; },
    wipe: () => { dev.recipes = []; dev.list = []; dev.plan = { days: {} }; },
    onUser: () => {},
    onStatus: (t) => { dev.status = t; },
  }, { sdk: fakeSdk(server), config: {}, storage: memoryStorage() });
  // what the app does after a local save
  dev.save = async (kind) => { sync.changed(kind); await sync.flush(); await sleep(20); };
  return dev;
}
const titles = (d) => d.recipes.map((r) => r.title).sort();

test('sync: recipes, edits, deletes, list and plan travel between devices', async () => {
  const server = makeServer();
  const phone = await makeDevice(server, { recipes: [{ id: 'a', title: 'Soup' }, { id: 'b', title: 'Stew' }] });
  await phone.sync.signUp('me@example.com', 'secret1');
  await sleep(40);
  eq([...server.docs.keys()].filter((k) => k.includes('/recipes/')).length, 2, 'recipes already on the phone are uploaded');

  const ipad = await makeDevice(server);
  await ipad.sync.signIn('me@example.com', 'secret1');
  await sleep(40);
  eq(titles(ipad), ['Soup', 'Stew'], 'iPad gets them');

  ipad.recipes.find((r) => r.id === 'a').title = 'Tomato soup';
  await ipad.save('recipes');
  await sleep(20);
  eq(titles(phone), ['Stew', 'Tomato soup'], 'an edit on the iPad reaches the phone');

  phone.recipes = phone.recipes.filter((r) => r.id !== 'b');
  await phone.save('recipes');
  await sleep(20);
  eq(titles(ipad), ['Tomato soup'], 'a delete on the phone reaches the iPad');

  phone.list = [{ id: 'l1', name: 'eggs', checked: false }];
  await phone.save('list');
  ipad.plan = { days: { '2026-12-28': [{ id: 's1', recipeId: 'a', mult: 1 }] } };
  await ipad.save('plan');
  await sleep(20);
  eq(ipad.list.map((x) => x.name), ['eggs'], 'shopping list syncs');
  eq(Object.keys(phone.plan.days), ['2026-12-28'], 'week plan syncs');

  // a recipe added while the phone is signed in arrives too
  phone.recipes.push({ id: 'c', title: 'Pie' });
  await phone.save('recipes');
  await sleep(20);
  eq(titles(ipad), ['Pie', 'Tomato soup']);
});

test('sync: each account sees only its own recipes', async () => {
  const server = makeServer();
  const mine = await makeDevice(server, { recipes: [{ id: 'm', title: 'Mine' }] });
  await mine.sync.signUp('me@example.com', 'secret1');
  await sleep(40);

  const friend = await makeDevice(server);
  await friend.sync.signUp('friend@example.com', 'secret2');
  await sleep(40);
  eq(friend.recipes, [], 'friend starts empty');
  friend.recipes.push({ id: 'f', title: 'Theirs' });
  await friend.save('recipes');
  await sleep(20);
  eq(titles(mine), ['Mine'], 'my device never gets the friend’s recipe');

  // the friend signs out on a shared device, then I sign in there
  await friend.sync.signOutNow();
  await sleep(20);
  eq(friend.recipes, [], 'signing out clears the device');
  await friend.sync.signIn('me@example.com', 'secret1');
  await sleep(40);
  eq(titles(friend), ['Mine'], 'I see only my recipes there');

  let err = null;
  try { await friend.sync.signIn('me@example.com', 'wrong'); } catch (e) { err = e; }
  ok(err && /Wrong email or password/.test(friend.sync.authMessage(err)), 'wrong password gets a plain message');
});

test('sync: the newer change wins when two devices edit the same recipe', async () => {
  const server = makeServer();
  const a = await makeDevice(server, { recipes: [{ id: 'x', title: 'Cake' }] });
  await a.sync.signUp('me@example.com', 'secret1');
  await sleep(40);
  const b = await makeDevice(server);
  await b.sync.signIn('me@example.com', 'secret1');
  await sleep(40);
  a.recipes[0].title = 'Lemon cake';
  await a.save('recipes');
  await sleep(5);
  b.recipes[0].title = 'Chocolate cake';
  await b.save('recipes');
  await sleep(30);
  eq(titles(a), ['Chocolate cake']);
  eq(titles(b), ['Chocolate cake']);
});

test('sync: shared recipes show who shared them and only the owner can change them', async () => {
  const server = makeServer();
  const me = await makeDevice(server, { recipes: [{ id: 'r1', title: 'Dal', tags: ['easy', 'made it'], made: true }] });
  await me.sync.signUp('me@example.com', 'secret1');
  await sleep(30);
  let err = null;
  try { await me.sync.shareRecipe(me.recipes[0]); } catch (e) { err = e; }
  eq(err && err.code, 'sous/no-username', 'needs a username first');
  await me.sync.setUsername('Robin');
  await me.sync.shareRecipe(me.recipes[0]);

  const friend = await makeDevice(server);
  await friend.sync.signUp('friend@example.com', 'secret2');
  await sleep(30);
  err = null;
  try { await friend.sync.setUsername('robin'); } catch (e) { err = e; }
  eq(friend.sync.authMessage(err), 'That username is taken. Try another.', 'usernames are unique, ignoring case');
  await friend.sync.setUsername('Sam');

  const seen = await friend.sync.listShared();
  eq(seen.map((r) => [r.title, r.sharedBy]), [['Dal', 'Robin']], 'friend finds it, with my username');
  eq(seen[0].tags, ['easy'], 'private marks are not shared');
  ok(!('made' in seen[0]), 'made-it tick stays private');
  eq(friend.recipes, [], 'it is not added to their recipes until they save it');

  // the friend can't remove or overwrite my shared recipe
  err = null;
  try { await friend.sync.unshareRecipe('r1'); } catch (e) { err = e; }
  eq((await friend.sync.listShared()).length, 1, 'still shared');

  await me.sync.unshareRecipe('r1');
  eq((await friend.sync.listShared()).length, 0, 'I can stop sharing it');
});

test('sync: saved recipes are shared automatically unless hidden', async () => {
  const server = makeServer();
  const me = await makeDevice(server, { recipes: [{ id: 'a', title: 'Dal' }, { id: 'b', title: 'Secret sauce', hideShared: true }] });
  await me.sync.signUp('me@example.com', 'secret1');
  await me.sync.setUsername('Robin');
  await sleep(60);
  const friend = await makeDevice(server);
  await friend.sync.signUp('friend@example.com', 'secret2');
  await sleep(30);
  const names = async () => (await friend.sync.listShared()).map((r) => `${r.title} by ${r.sharedBy}`).sort();
  eq(await names(), ['Dal by Robin'], 'shared by default; hidden one stays private');

  me.recipes.push({ id: 'c', title: 'Pie' });
  await me.save('recipes'); await sleep(40);
  eq(await names(), ['Dal by Robin', 'Pie by Robin'], 'a newly saved recipe is shared');

  me.recipes.find((r) => r.id === 'a').hideShared = true;
  await me.save('recipes'); await sleep(40);
  eq(await names(), ['Pie by Robin'], 'Hide from shared database takes it out');

  me.recipes.find((r) => r.id === 'c').title = 'Apple pie';
  await me.save('recipes'); await sleep(40);
  eq(await names(), ['Apple pie by Robin'], 'edits update the shared copy');

  me.recipes = me.recipes.filter((r) => r.id !== 'c');
  await me.save('recipes'); await sleep(40);
  eq(await names(), [], 'deleting a recipe removes it from the shared database');
  ok(!(await friend.sync.listShared()).some((r) => 'hideShared' in r), 'no private fields leak');
});
