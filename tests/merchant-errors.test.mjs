import test from "node:test";
import assert from "node:assert/strict";
import {merchantReason,merchantReasons} from "../app/workspace/merchant-errors.ts";
test("prefers documented Google reasons over generic status",()=>{
  assert.equal(merchantReason({error:{status:"PERMISSION_DENIED",details:[{reason:"PERMISSION_DENIED_ADMIN"}]}}),"PERMISSION_DENIED_ADMIN");
  assert.equal(merchantReason({error:{status:"PERMISSION_DENIED",message:"Error [PERMISSION_DENIED_NOT_ELIGIBLE_TO_USE_METHOD_TEST_ACCOUNT]"}}),"PERMISSION_DENIED_NOT_ELIGIBLE_TO_USE_METHOD_TEST_ACCOUNT");
});
test("never returns arbitrary provider messages or unknown codes",()=>{
  assert.equal(merchantReason({error:{message:"secret-token=abc",details:[{reason:"SECRET_TOKEN"}]}}),"");
  assert.equal(merchantReason(null),"");
  assert.ok(merchantReasons.ALREADY_REGISTERED);
});
