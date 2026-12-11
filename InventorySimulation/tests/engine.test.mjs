// Node test runner version of the reference tests.
// Run from the InventorySimulation folder:  node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAllTests } from './reference-tests.js';

for (const g of runAllTests()) {
  test(`${g.id}. ${g.title}`, async (t) => {
    for (const c of g.checks) {
      await t.test(c.name, () => {
        assert.ok(c.pass, c.detail || c.name);
      });
    }
  });
}
