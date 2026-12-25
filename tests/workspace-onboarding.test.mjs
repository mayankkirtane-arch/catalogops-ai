import test from "node:test";
import assert from "node:assert/strict";
import { onboardingSteps } from "../app/workspace/onboarding-steps.ts";

test("new users start with agency setup and no inaccessible client links",()=>{
  const steps=onboardingSteps({hasCatalog:false,hasFeed:false,hasReport:false,hasConnection:false});
  assert.equal(steps[0].href,"#agency-setup");
  assert.equal(steps.filter(s=>s.done).length,0);
  assert.equal(steps[2].href,"");
});
test("viewer sees progress without editing links",()=>{
  const steps=onboardingSteps({agency:"a",client:"c",role:"viewer",hasCatalog:true,hasFeed:false,hasReport:false,hasConnection:false});
  assert.equal(steps[2].done,true);
  assert.equal(steps[3].href,"");
});
test("editor links retain the selected client",()=>{
  const steps=onboardingSteps({agency:"a",client:"c",role:"editor",hasCatalog:false,hasFeed:false,hasReport:false,hasConnection:false});
  assert.equal(steps[2].href,"/workspace/catalog?agency=a&client=c");
  assert.equal(steps[3].href,"/workspace?agency=a&client=c#monitoring");
});
