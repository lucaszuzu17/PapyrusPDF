// Unit tests for renderer-side bounded render queue, pre-IPC cancellation, priority, and stale token checks.
// node --test test/render-queue.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatScaleKey,
  RenderQueue,
  type RenderToken,
  rgbaToImageData,
  tokensEqual,
} from "../src/renderer/src/viewer/render-queue.ts";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tok = (docId: number, rev: number, gen: number, page: number, zoom = 1, dpr = 1): RenderToken => ({
  docId,
  rev,
  gen,
  page,
  scaleKey: formatScaleKey(zoom, dpr),
});

test("enforces maxConcurrent cap and runs higher-priority viewer pages ahead of thumbnails", async () => {
  const queue = new RenderQueue(2);
  const gates = [deferred<string>(), deferred<string>(), deferred<string>(), deferred<string>()];
  const started: string[] = [];

  const j0 = queue.enqueue({
    key: "page:1:0",
    priority: 0,
    token: tok(1, 1, 1, 0),
    run: () => {
      started.push("p0");
      return gates[0].promise;
    },
  });
  const j1 = queue.enqueue({
    key: "page:1:1",
    priority: 0,
    token: tok(1, 1, 1, 1),
    run: () => {
      started.push("p1");
      return gates[1].promise;
    },
  });
  // Queued while 2 slots are active: thumbnail first, then a higher-priority viewer page.
  const thumb = queue.enqueue({
    key: "thumb:1:5",
    priority: 1,
    token: tok(1, 1, 1, 5, 0.2),
    run: () => {
      started.push("thumb5");
      return gates[2].promise;
    },
  });
  const urgent = queue.enqueue({
    key: "page:1:2",
    priority: 0,
    token: tok(1, 1, 1, 2),
    run: () => {
      started.push("p2");
      return gates[3].promise;
    },
  });

  assert.equal(queue.inFlightCount, 2);
  assert.equal(queue.queuedCount, 2);
  assert.deepEqual(started, ["p0", "p1"]);

  // Finishing p0 must start p2 (priority 0) before thumb5 (priority 1).
  gates[0].resolve("ok0");
  const r0 = await j0.promise;
  assert.equal(r0.status, "ok");
  assert.deepEqual(started, ["p0", "p1", "p2"]);

  gates[1].resolve("ok1");
  gates[3].resolve("ok2");
  gates[2].resolve("okT");
  const [r1, rUrgent, rThumb] = await Promise.all([j1.promise, urgent.promise, thumb.promise]);
  assert.equal(r1.status, "ok");
  assert.equal(rUrgent.status, "ok");
  assert.equal(rThumb.status, "ok");
  assert.equal(queue.inFlightCount, 0);
  assert.equal(queue.queuedCount, 0);
});

test("cancelling scrolled-out queued jobs drops them before invoking run()", async () => {
  const queue = new RenderQueue(1);
  const gate = deferred<number>();
  let droppedRunCalled = false;

  const active = queue.enqueue({
    key: "page:1:0",
    priority: 0,
    token: tok(1, 1, 1, 0),
    run: () => gate.promise,
  });
  const scrolledAway = queue.enqueue({
    key: "page:1:99",
    priority: 0,
    token: tok(1, 1, 1, 99),
    run: async () => {
      droppedRunCalled = true;
      return 99;
    },
  });

  scrolledAway.cancel();
  assert.equal(queue.queuedCount, 0);
  const cancelledRes = await scrolledAway.promise;
  assert.equal(cancelledRes.status, "cancelled");

  gate.resolve(0);
  await active.promise;
  assert.equal(droppedRunCalled, false);
});

test("replacing a queued key and cancelAllExcept drop stale tab, zoom, and revision jobs", async () => {
  const queue = new RenderQueue(1);
  const blocker = deferred<string>();
  const executed: string[] = [];

  const first = queue.enqueue({
    key: "page:1:0",
    priority: 0,
    token: tok(1, 1, 1, 0),
    run: () => blocker.promise,
  });
  const oldZoom = queue.enqueue({
    key: "page:1:5",
    priority: 0,
    token: tok(1, 1, 1, 5, 1.0),
    run: async () => {
      executed.push("oldZoom");
      return "old";
    },
  });
  const newZoom = queue.enqueue({
    key: "page:1:5",
    priority: 0,
    token: tok(1, 1, 1, 5, 2.0),
    run: async () => {
      executed.push("newZoom");
      return "new";
    },
  });
  const otherTab = queue.enqueue({
    key: "page:2:3",
    priority: 0,
    token: tok(2, 5, 2, 3, 1.0),
    run: async () => {
      executed.push("tab2");
      return "tab2";
    },
  });

  // oldZoom was superseded immediately before running.
  assert.equal((await oldZoom.promise).status, "cancelled");

  // Switching to tab 2 (docId=2, gen=2) drops queued tab-1 jobs before IPC.
  queue.cancelAllExcept(2, 2);
  assert.equal((await newZoom.promise).status, "cancelled");

  // Cancelling an already in-flight job suppresses its stale resolution.
  first.cancel();
  blocker.resolve("stale-tab1");
  assert.equal((await first.promise).status, "cancelled");

  const tab2Res = await otherTab.promise;
  assert.equal(tab2Res.status, "ok");
  assert.deepEqual(executed, ["tab2"]);
});

test("rejected in-flight jobs propagate unless cancelled and never wedge the queue", async () => {
  const queue = new RenderQueue(1);
  const failing = queue.enqueue({
    key: "page:1:0",
    priority: 0,
    token: tok(1, 1, 1, 0),
    run: async () => {
      throw new Error("boom");
    },
  });
  const after = queue.enqueue({
    key: "page:1:1",
    priority: 0,
    token: tok(1, 1, 1, 1),
    run: async () => "recovered",
  });

  await assert.rejects(failing.promise, /boom/);
  const res = await after.promise;
  assert.equal(res.status, "ok");
  if (res.status === "ok") assert.equal(res.value, "recovered");
  assert.equal(queue.inFlightCount, 0);
});

test("tokensEqual distinguishes docId, rev, gen, page, zoom, and dpr; rgbaToImageData avoids copying ArrayBuffer", () => {
  const base = tok(1, 2, 3, 4, 1.5, 1.25);
  assert.equal(tokensEqual(base, tok(1, 2, 3, 4, 1.5, 1.25)), true);
  assert.equal(tokensEqual(base, tok(2, 2, 3, 4, 1.5, 1.25)), false); // different tab
  assert.equal(tokensEqual(base, tok(1, 3, 3, 4, 1.5, 1.25)), false); // different rev/rotation
  assert.equal(tokensEqual(base, tok(1, 2, 4, 4, 1.5, 1.25)), false); // different gen
  assert.equal(tokensEqual(base, tok(1, 2, 3, 5, 1.5, 1.25)), false); // different page
  assert.equal(tokensEqual(base, tok(1, 2, 3, 4, 2.0, 1.25)), false); // different zoom
  assert.equal(tokensEqual(base, tok(1, 2, 3, 4, 1.5, 2.0)), false); // different dpr
  assert.equal(tokensEqual(base, null), false);

  // Verify zero-copy ArrayBuffer sharing when global ImageData is available.
  const prevImageData = (globalThis as { ImageData?: unknown }).ImageData;
  class FakeImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  }
  (globalThis as { ImageData?: unknown }).ImageData = FakeImageData;
  try {
    const raw = new Uint8Array(16);
    const img = rgbaToImageData(raw, 2, 2);
    assert.equal(img.data.buffer, raw.buffer, "Uint8Array backed by ArrayBuffer should not be copied");
    const clamped = new Uint8ClampedArray(16);
    const img2 = rgbaToImageData(clamped, 2, 2);
    assert.equal(img2.data, clamped, "Uint8ClampedArray backed by ArrayBuffer should be reused directly");
  } finally {
    (globalThis as { ImageData?: unknown }).ImageData = prevImageData;
  }
});
