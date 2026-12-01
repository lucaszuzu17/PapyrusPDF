// Auto-save selection: every tab with unsaved changes gets a crash-recovery draft, not only the front one.
// node --test test/autosave.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { autosaveTabs, tabsToAutosave } from "../src/renderer/src/autosave.ts";

const tab = (id: number, dirty: boolean) => ({ id, name: `doc${id}.pdf`, path: null, dirty });

test("two tabs with unsaved changes, the background one is included (R8)", () => {
  const tabs = [tab(1, true), tab(2, true)];
  const picked = tabsToAutosave(tabs, 2).map((t) => t.id);
  assert.ok(picked.includes(1), `the background tab 1 must get a draft, got ${JSON.stringify(picked)}`);
  assert.ok(picked.includes(2), "the front tab 2 must get a draft");
  assert.deepEqual(picked, [2, 1], "the front tab is saved first");
});

test("a tab with no unsaved changes is skipped", () => {
  const tabs = [tab(1, false), tab(2, true), tab(3, false), tab(4, true)];
  assert.deepEqual(
    tabsToAutosave(tabs, 1).map((t) => t.id),
    [2, 4],
  );
  assert.deepEqual(tabsToAutosave([tab(5, false)], 5), [], "a clean front tab is skipped too");
});

test("no tabs gives an empty list", async () => {
  assert.deepEqual(tabsToAutosave([], null), []);
  assert.deepEqual(tabsToAutosave([], 3), []);
  let calls = 0;
  const report = await autosaveTabs([], async () => {
    calls++;
  });
  assert.deepEqual(report, { saved: [], failed: [] });
  assert.equal(calls, 0);
});

test("a tab whose save fails does not stop the others, and the failure is reported", async () => {
  const tabs = tabsToAutosave([tab(1, true), tab(2, true), tab(3, true)], 1);
  const order: number[] = [];
  const report = await autosaveTabs(tabs, async (t) => {
    order.push(t.id);
    if (t.id === 2) throw new Error("disk full");
  });
  assert.deepEqual(order, [1, 2, 3], "every tab is attempted, one at a time, in order");
  assert.deepEqual(report.saved, [1, 3]);
  assert.deepEqual(report.failed, [{ id: 2, error: "disk full" }]);
});

test("saves run one at a time, never in parallel", async () => {
  let running = 0;
  let maxRunning = 0;
  const report = await autosaveTabs([tab(1, true), tab(2, true)], async () => {
    running++;
    maxRunning = Math.max(maxRunning, running);
    await new Promise((r) => setTimeout(r, 5));
    running--;
  });
  assert.equal(maxRunning, 1);
  assert.deepEqual(report.saved, [1, 2]);
});
