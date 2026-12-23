// Tiny test harness that runs both in Node (tests/run.mjs) and in a browser (tests/index.html).
export const tests = [];
export function test(name, fn) { tests.push({ name, fn }); }
export function eq(actual, expected, msg = '') {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg ? `${msg}: ` : ''}expected ${e}, got ${a}`);
}
export function ok(v, msg = 'expected truthy') { if (!v) throw new Error(msg); }
export async function runAll() {
  const results = [];
  for (const t of tests) {
    try { await t.fn(); results.push({ name: t.name, ok: true }); }
    catch (err) { results.push({ name: t.name, ok: false, error: String(err && err.message || err) }); }
  }
  return results;
}
