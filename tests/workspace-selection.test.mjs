import test from "node:test";
import assert from "node:assert/strict";
import { selectWorkspaceItem } from "../app/workspace/selection.ts";

test("workspace selection defaults only when no selection was requested",()=>{
  const items=[{id:"a"},{id:"b"}];
  assert.equal(selectWorkspaceItem(items)?.id,"a");
  assert.equal(selectWorkspaceItem(items,"b")?.id,"b");
  assert.equal(selectWorkspaceItem(items,"missing"),undefined);
  assert.equal(selectWorkspaceItem(items,""),undefined);
  assert.equal(selectWorkspaceItem([],undefined),undefined);
});
