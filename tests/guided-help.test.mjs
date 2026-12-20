import test from "node:test";
import assert from "node:assert/strict";
import { resolveHelp } from "../app/help/context.ts";

test("guided help advances and stops at the last step",()=>{
  const first=resolveHelp("How do I check a CSV step by step?");
  assert.equal(first.context?.step,0);
  assert.match(first.answer,/Step 1 of/);
  const next=resolveHelp("next",first.context.topicId,first.context.step);
  assert.equal(next.context?.step,1);
  const last=resolveHelp("next",next.context.topicId,next.context.step);
  assert.equal(last.context?.step,2);
  const end=resolveHelp("next",last.context.topicId,last.context.step);
  assert.match(end.answer,/end of these steps/);
});

test("new questions replace context and unknown questions remain unanswered",()=>{
  const result=resolveHelp("pricing","checker",1);
  assert.equal(result.context?.topicId,"pricing");
  assert.equal(result.context?.step,-1);
  assert.equal(resolveHelp("xyzzy unrelated","checker",1).topics.length,0);
  assert.equal(resolveHelp("next","unknown",1).topics.length,0);
});

test("guide examples and explicit follow-ups use public information",()=>{
  const result=resolveHelp("show me an example","guide-invalid-gtin",-1);
  assert.equal(result.guided,true);
  assert.equal(result.context?.topicId,"guide-invalid-gtin");
  assert.ok(result.answer.length>20);
});
