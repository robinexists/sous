// Run with: node tests/run.mjs
import { runAll } from './harness.js';
import './sous.test.js';
import './sync.test.js';

const results = await runAll();
let failed = 0;
for (const r of results) {
  if (r.ok) console.log(`ok   ${r.name}`);
  else { failed++; console.log(`FAIL ${r.name}\n     ${r.error}`); }
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
