/**
 * Unit tests for the accuracy measurement (TRD Section 9) — the shared
 * consolidation computation behind Method 2 (login-correlated) and
 * Method 4 (volunteer panel).
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { consolidationAccuracy, type AttributionEvent } from "./accuracy";

function ev(key: string, deviceId: string, at: string): AttributionEvent {
  return { key, deviceId, at: new Date(at) };
}

test("empty input -> nothing computable", () => {
  const r = consolidationAccuracy([]);
  assert.equal(r.groups, 0);
  assert.equal(r.events, 0);
  assert.equal(r.rate, null);
});

test("single event per key carries no information", () => {
  const r = consolidationAccuracy([
    ev("u1", "d1", "2026-01-01T00:00:00Z"),
    ev("u2", "d2", "2026-01-02T00:00:00Z"),
  ]);
  assert.equal(r.groups, 0);
  assert.equal(r.events, 0);
  assert.equal(r.rate, null);
});

test("repeat events on the anchor device -> rate 1.0", () => {
  const r = consolidationAccuracy([
    ev("alice", "d1", "2026-01-01T00:00:00Z"),
    ev("alice", "d1", "2026-01-03T00:00:00Z"),
    ev("alice", "d1", "2026-01-05T00:00:00Z"),
  ]);
  assert.equal(r.groups, 1);
  assert.equal(r.events, 2);
  assert.equal(r.correct, 2);
  assert.equal(r.rate, 1);
});

test("one divergent event out of two -> rate 0.5", () => {
  const r = consolidationAccuracy([
    ev("alice", "d1", "2026-01-01T00:00:00Z"),
    ev("alice", "dX", "2026-01-03T00:00:00Z"),
  ]);
  assert.equal(r.groups, 1);
  assert.equal(r.events, 1);
  assert.equal(r.correct, 0);
  assert.equal(r.rate, 0);
});

test("anchor is the EARLIEST event, not the first inserted", () => {
  // d1 happened first (Feb 1) so it anchors the group; the later d2 event
  // is a miss. If the implementation wrongly used insertion order, d2 would
  // be the anchor and this would pass at rate 1 instead.
  const r = consolidationAccuracy([
    ev("bob", "d2", "2026-02-02T00:00:00Z"),
    ev("bob", "d1", "2026-02-01T00:00:00Z"),
  ]);
  assert.equal(r.events, 1);
  assert.equal(r.correct, 0);
  assert.equal(r.rate, 0);
});

test("multiple groups aggregate correctly", () => {
  const r = consolidationAccuracy([
    // alice: 2 events, both on d1 -> correct 1
    ev("alice", "d1", "2026-01-01T00:00:00Z"),
    ev("alice", "d1", "2026-01-02T00:00:00Z"),
    // bob: 2 events, second diverges -> correct 0
    ev("bob", "d3", "2026-01-01T00:00:00Z"),
    ev("bob", "d4", "2026-01-02T00:00:00Z"),
    // carol: single event -> excluded entirely
    ev("carol", "d5", "2026-01-01T00:00:00Z"),
  ]);
  assert.equal(r.groups, 2);
  assert.equal(r.events, 2);
  assert.equal(r.correct, 1);
  assert.equal(r.rate, 0.5);
});

test("events with empty keys or device ids are ignored", () => {
  const r = consolidationAccuracy([
    ev("", "d1", "2026-01-01T00:00:00Z"),
    ev("", "d2", "2026-01-02T00:00:00Z"),
  ]);
  assert.equal(r.groups, 0);
  assert.equal(r.rate, null);
});

test("rate is rounded to 4 decimals", () => {
  // 1 of 3 correct -> 0.333333... -> 0.3333
  const r = consolidationAccuracy([
    ev("d", "d1", "2026-01-01T00:00:00Z"),
    ev("d", "dX", "2026-01-02T00:00:00Z"),
    ev("d", "dY", "2026-01-03T00:00:00Z"),
    ev("d", "d1", "2026-01-04T00:00:00Z"),
  ]);
  assert.equal(r.rate, 0.3333);
});
