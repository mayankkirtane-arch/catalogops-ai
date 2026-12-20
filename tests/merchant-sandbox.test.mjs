import test from "node:test";
import assert from "node:assert/strict";
import { initialSandbox, syncSandbox, advanceSandbox } from "../app/workspace/merchant-sandbox/model.ts";

test("synthetic workflow requires approval before publishing and verifies read-back", () => {
  let state = syncSandbox(initialSandbox());
  assert.equal(state.listings[0].title, "");
  assert.equal(advanceSandbox(state, "publish"), state);
  for (const action of ["propose", "approve", "publish", "verify"]) state = advanceSandbox(state, action);
  assert.equal(state.stage, "verified");
  assert.equal(state.listings[0].title, state.listings[0].sourceTitle);
  assert.deepEqual(state.listings[0].issues, []);
});

test("provider failures cannot progress to publishing", () => {
  for (const scenario of ["denied", "limited"]) {
    const state = syncSandbox(initialSandbox(scenario));
    assert.equal(state.stage, "empty");
    assert.equal(advanceSandbox(state, "publish"), state);
    assert.match(state.message, scenario === "denied" ? /403/ : /429/);
  }
});
