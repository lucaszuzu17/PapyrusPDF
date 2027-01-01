// Unit tests for the engine worker priority scheduler.
// node --test test/worker-scheduler.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSchedulerCancelled, SchedulerCancelledError, WorkerScheduler } from "../src/main/worker-scheduler.ts";

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("executes tasks in strict 4-lane priority order: urgent > interactive > normal > background", async () => {
  const sched = new WorkerScheduler({ starvationQuota: 100, agingIntervalMs: 60_000 });
  const order: string[] = [];

  // Gate the first running task so all queued tasks compete fairly once released.
  const gate = deferred();
  const blocker = sched.enqueue({
    docId: 99,
    priority: "urgent",
    run: async () => {
      await gate.promise;
      order.push("blocker");
    },
  });

  const pBg = sched.enqueue({ docId: 1, priority: "background", run: () => order.push("background") });
  const pNorm = sched.enqueue({ docId: 2, priority: "normal", run: () => order.push("normal") });
  const pInter = sched.enqueue({ docId: 3, priority: "interactive", run: () => order.push("interactive") });
  const pUrg = sched.enqueue({ docId: 4, priority: "urgent", run: () => order.push("urgent") });

  gate.resolve();
  await Promise.all([blocker, pBg, pNorm, pInter, pUrg]);
  assert.deepEqual(order, ["blocker", "urgent", "interactive", "normal", "background"]);
});

test("prevents starvation via dispatch quota and time-based aging", async () => {
  let clock = 0;
  const sched = new WorkerScheduler({
    starvationQuota: 3,
    agingIntervalMs: 100,
    now: () => clock,
  });
  const order: string[] = [];
  const gate = deferred();
  const pGate = sched.enqueue({
    docId: 0,
    priority: "urgent",
    run: async () => {
      await gate.promise;
    },
  });

  const pBg = sched.enqueue({ docId: 10, priority: "background", run: () => order.push("bg") });
  const pUrg = Array.from({ length: 6 }, (_, i) =>
    sched.enqueue({ docId: i + 1, priority: "urgent", run: () => order.push(`u${i}`) }),
  );

  gate.resolve();
  await Promise.all([pGate, pBg, ...pUrg]);

  const bgIdx = order.indexOf("bg");
  assert.ok(bgIdx > 0 && bgIdx <= 3, `background task must run after starvationQuota (got index ${bgIdx}): ${order}`);

  // Time-based aging promotes a waiting normal task to urgent once agingIntervalMs elapses.
  const order2: string[] = [];
  const gate2 = deferred();
  const pGate2 = sched.enqueue({
    docId: 0,
    priority: "urgent",
    run: async () => {
      await gate2.promise;
    },
  });
  const pOldNormal = sched.enqueue({ docId: 20, priority: "normal", run: () => order2.push("old-normal") });
  clock += 350; // promotes normal (2) by 3 lanes -> effective priority 0 (urgent), earlier seq wins
  const pFreshUrgent = sched.enqueue({ docId: 21, priority: "urgent", run: () => order2.push("fresh-urgent") });

  gate2.resolve();
  await Promise.all([pGate2, pOldNormal, pFreshUrgent]);
  assert.deepEqual(order2, ["old-normal", "fresh-urgent"]);
});

test("supersedes obsolete queued tasks with the same cancelKey without executing them", async () => {
  const sched = new WorkerScheduler();
  const executed: string[] = [];
  const gate = deferred();
  const pGate = sched.enqueue({
    docId: 0,
    priority: "urgent",
    run: async () => {
      await gate.promise;
    },
  });

  const p1 = sched.enqueue({
    id: 101,
    docId: 1,
    priority: "urgent",
    cancelKey: "page:1:0",
    run: () => executed.push("scale-1.0"),
  });
  const p2 = sched.enqueue({
    id: 102,
    docId: 1,
    priority: "urgent",
    cancelKey: "page:1:0",
    run: () => executed.push("scale-1.5"),
  });
  const p3 = sched.enqueue({
    id: 103,
    docId: 1,
    priority: "urgent",
    cancelKey: "page:1:0",
    run: () => executed.push("scale-2.0"),
  });

  gate.resolve();
  await pGate;
  await assert.rejects(p1, (e) => isSchedulerCancelled(e));
  await assert.rejects(p2, (e) => isSchedulerCancelled(e));
  await p3;
  assert.deepEqual(executed, ["scale-2.0"]);
});

test("cancel(id) removes queued tasks and aborts running cooperative tasks", async () => {
  const sched = new WorkerScheduler({ yieldSliceMs: 0 });
  const started = deferred();
  const gate = deferred();
  let stepsRun = 0;

  const pRunning = sched.enqueue({
    id: 50,
    docId: 1,
    priority: "urgent",
    run: async (ctx) => {
      stepsRun++;
      started.resolve();
      await gate.promise;
      await ctx.yieldIfNeeded();
      stepsRun++;
    },
  });
  await started.promise;

  const pQueued = sched.enqueue({
    id: 51,
    docId: 2,
    priority: "normal",
    run: () => {
      stepsRun += 100;
    },
  });

  assert.equal(sched.cancel(51), true);
  assert.equal(sched.cancel(51), false, "second cancel returns false");
  assert.equal(sched.cancel(50), true);

  gate.resolve();
  await assert.rejects(pQueued, SchedulerCancelledError);
  await assert.rejects(pRunning, SchedulerCancelledError);
  assert.equal(stepsRun, 1, "aborted task stops before second step and queued task never runs");
});

test("coalesces identical pure reads, upgrades priority, and reports shared ownership", async () => {
  const sched = new WorkerScheduler();
  let runCount = 0;
  const gate = deferred();
  const pGate = sched.enqueue({
    docId: 0,
    priority: "urgent",
    run: async () => {
      await gate.promise;
    },
  });

  const order: string[] = [];
  const pThumb = sched.enqueueDetailed({
    id: 1,
    docId: 1,
    priority: "normal",
    mode: "read",
    dedupeKey: "render:1:0:15000",
    run: () => {
      runCount++;
      order.push("render-0");
      return { width: 10, height: 10, tag: "ok" };
    },
  });
  const pOther = sched.enqueue({
    id: 2,
    docId: 2,
    priority: "interactive",
    run: () => order.push("interactive-other"),
  });
  // Urgent caller joins the exact same dedupeKey -> promotes priority above interactive!
  const pVisible = sched.enqueueDetailed({
    id: 3,
    docId: 1,
    priority: "urgent",
    mode: "read",
    dedupeKey: "render:1:0:15000",
    run: () => {
      runCount += 10;
      return { width: 0, height: 0, tag: "never" };
    },
  });
  const pThird = sched.enqueueDetailed({
    id: 4,
    docId: 1,
    priority: "normal",
    mode: "read",
    dedupeKey: "render:1:0:15000",
    run: () => ({ width: 0, height: 0, tag: "never" }),
  });

  // Cancelling one coalesced waiter must NOT cancel the remaining two waiters.
  assert.equal(sched.cancel(4), true);

  gate.resolve();
  await pGate;
  await assert.rejects(pThird, SchedulerCancelledError);
  const [r1, r2] = await Promise.all([pThumb, pVisible]);
  await pOther;

  assert.equal(runCount, 1, "underlying read ran exactly once");
  assert.deepEqual(order, ["render-0", "interactive-other"], "priority promoted ahead of interactive");
  assert.equal(r1.shared, true);
  assert.equal(r2.shared, true);
  assert.equal(r1.shareCount, 2);
  assert.equal(r2.shareCount, 2);
  assert.equal(r1.value.tag, "ok");
  assert.equal(r2.value.tag, "ok");
  assert.equal(sched.stats().coalesced, 2);
});

test("enforces per-doc edit/save mutation barrier without blocking other docs or stale coalescing", async () => {
  const sched = new WorkerScheduler();
  const events: string[] = [];
  let doc1State = "v0";
  const editGate = deferred();

  const pReadBefore = sched.enqueue({
    docId: 1,
    priority: "normal",
    mode: "read",
    dedupeKey: "doc1-text",
    run: async () => {
      events.push(`read-before:${doc1State}`);
      return doc1State;
    },
  });

  const pEdit1 = sched.enqueue({
    docId: 1,
    priority: "interactive",
    mode: "write",
    run: async () => {
      events.push("edit1-start");
      await editGate.promise;
      doc1State = "v1";
      events.push("edit1-end");
    },
  });

  const pEdit2 = sched.enqueue({
    docId: 1,
    priority: "interactive",
    mode: "write",
    run: () => {
      doc1State = "v2";
      events.push("edit2");
    },
  });

  const pSave = sched.enqueue({
    docId: 1,
    priority: "interactive",
    mode: "write",
    run: () => {
      events.push(`save:${doc1State}`);
      return doc1State;
    },
  });

  // Read submitted AFTER writes must NOT coalesce onto pReadBefore and must observe v2.
  const pReadAfter = sched.enqueue({
    docId: 1,
    priority: "urgent",
    mode: "read",
    dedupeKey: "doc1-text",
    run: () => {
      events.push(`read-after:${doc1State}`);
      return doc1State;
    },
  });

  editGate.resolve();
  const [beforeVal, savedVal, afterVal] = await Promise.all([pReadBefore, pSave, pReadAfter, pEdit1, pEdit2]);

  assert.equal(beforeVal, "v0");
  assert.equal(savedVal, "v2");
  assert.equal(afterVal, "v2");
  assert.deepEqual(events, ["read-before:v0", "edit1-start", "edit1-end", "edit2", "save:v2", "read-after:v2"]);
});

test("cooperative background job yields to urgent active-tab renders on same and other docs", async () => {
  const sched = new WorkerScheduler({ yieldSliceMs: 0, starvationQuota: 10 });
  const trace: string[] = [];
  let urgentOtherPromise: Promise<void> | null = null;
  let urgentSamePromise: Promise<void> | null = null;

  const pPrint = sched.enqueue({
    docId: 1,
    priority: "background",
    mode: "read",
    run: async (ctx) => {
      for (let page = 0; page < 4; page++) {
        trace.push(`print-p${page}`);
        if (page === 0) {
          urgentOtherPromise = sched.enqueue({
            docId: 2,
            priority: "urgent",
            mode: "read",
            run: () => {
              trace.push("urgent-doc2");
            },
          });
          urgentSamePromise = sched.enqueue({
            docId: 1,
            priority: "urgent",
            mode: "read",
            run: () => {
              trace.push("urgent-doc1");
            },
          });
        }
        await ctx.yieldIfNeeded();
      }
    },
  });

  await pPrint;
  await Promise.all([urgentOtherPromise, urgentSamePromise]);
  assert.deepEqual(trace, ["print-p0", "urgent-doc2", "urgent-doc1", "print-p1", "print-p2", "print-p3"]);
});

test("runOffload releases worker slot so urgent renders run while off-thread work is pending", async () => {
  const sched = new WorkerScheduler();
  const trace: string[] = [];
  const offloadGate = deferred<string>();

  const pOcr = sched.enqueue({
    docId: 1,
    priority: "background",
    mode: "write",
    run: async (ctx) => {
      trace.push("ocr-prep");
      const text = await ctx.runOffload(() => offloadGate.promise);
      trace.push(`ocr-commit:${text}`);
    },
  });

  await new Promise((r) => setImmediate(r));
  const pUrgentDoc2 = sched.enqueue({
    docId: 2,
    priority: "urgent",
    mode: "read",
    run: () => {
      trace.push("urgent-doc2-during-offload");
    },
  });

  await pUrgentDoc2;
  assert.deepEqual(trace, ["ocr-prep", "urgent-doc2-during-offload"]);

  offloadGate.resolve("hello");
  await pOcr;
  assert.deepEqual(trace, ["ocr-prep", "urgent-doc2-during-offload", "ocr-commit:hello"]);
});

test("cancelDoc cancels only reads when readsOnly=true and cancels everything when false", async () => {
  const sched = new WorkerScheduler();
  const gate = deferred();
  const pGate = sched.enqueue({
    docId: 0,
    priority: "urgent",
    run: async () => {
      await gate.promise;
    },
  });

  const pRead1 = sched.enqueue({ docId: 1, priority: "normal", mode: "read", run: () => "r1" });
  const pWrite1 = sched.enqueue({ docId: 1, priority: "interactive", mode: "write", run: () => "w1" });
  const pRead2 = sched.enqueue({ docId: 2, priority: "normal", mode: "read", run: () => "r2" });

  assert.equal(sched.cancelDoc(1, { readsOnly: true }), 1);
  gate.resolve();
  await pGate;
  await assert.rejects(pRead1, SchedulerCancelledError);
  assert.equal(await pWrite1, "w1");
  assert.equal(await pRead2, "r2");

  // Full cancelDoc on doc 3 drops both queued reads and writes.
  const gate2 = deferred();
  const pGate2 = sched.enqueue({
    docId: 0,
    priority: "urgent",
    run: async () => {
      await gate2.promise;
    },
  });
  const pRead3 = sched.enqueue({ docId: 3, priority: "normal", mode: "read", run: () => "r3" });
  const pWrite3 = sched.enqueue({ docId: 3, priority: "interactive", mode: "write", run: () => "w3" });
  assert.equal(sched.cancelDoc(3), 2);
  gate2.resolve();
  await pGate2;
  await assert.rejects(pRead3, SchedulerCancelledError);
  await assert.rejects(pWrite3, SchedulerCancelledError);
});
