import { findHelpTopics, helpTopics, type HelpTopic } from "./knowledge.ts";
import { guides } from "../guides/content.ts";

const walkthroughs:Record<string,string[]>={
  start:["Open the free feed checker to try a CSV audit.","For shared work, create an account or sign in.","Create or join an agency, then add a client."],
  checker:["Open the free feed checker and choose your Shopify or Google Shopping CSV.","Confirm the column mapping before running the check.","Review errors and warnings by row. Verify values against the source catalog before exporting a correction."],
  compare:["Open Verify revisions and select your baseline CSV.","Select the revised CSV and confirm the comparison.","Review cleared issues, new findings and unmatched offers."],
  projects:["Open Client projects on this device.","Save an audit to the appropriate browser project.","Download reports you need to keep. Clearing site data can remove local history."],
  agency:["Sign in and open the shared workspace.","Create an agency or join using an invitation code.","Add a client, then open its catalog, reports or integrations. Owners can manage team access."],
  monitor:["Open a client workspace and find Automated feed monitoring.","Add a public HTTPS CSV feed and choose an available check frequency.","Review check history and any failures or changed offers."],
  catalog:["Open the client catalog and import or edit a draft.","Submit the revision for independent review.","Review the approved changes and configured publishing permissions before applying them. Verify the result."],
  integrations:["Open the client workspace and find Store integrations.","As an owner, choose a supported connection if configured and available on your plan.","Follow the provider’s authorization flow, then review the first sync."],
  pricing:["Open the pricing page.","Compare the free tools and planned workspace limits.","Check your workspace’s plan usage. Checkout is not open yet."],
  signup:["Open the signup page or workspace sign-in.","Choose an available sign-in method.","Use the email associated with your agency invitation."],
  corrections:["Run a CSV check and open a flagged row.","Verify the correct value against your source catalog, then edit it.","Export the revised CSV and compare it with the original."],
  reports:["Open the client workspace’s reports section.","Save an audit or revision report.","Download the report as CSV. Scheduling depends on plan availability."],
  guides:["Open the troubleshooting guides.","Choose the issue that matches your feed finding.","Follow the guide’s checks and verify source data before updating it."],
  cookies:["Open Cookie settings in the footer.","Read the essential cookie and browser storage information.","Use your browser settings to manage stored site data."],
};

function stepsFor(topic:HelpTopic):string[] {
  const guide=guides.find(g=>"guide-"+g.slug===topic.id);
  if(guide)return guide.steps;
  if(walkthroughs[topic.id])return walkthroughs[topic.id];
  const primary=helpTopics.find(t=>t.href===topic.href&&walkthroughs[t.id]);
  return primary?walkthroughs[primary.id]:[];
}

export type HelpContext={topicId:string;step:number};
export function resolveHelp(question:string,previous?:string,step=-1) {
  const prior=helpTopics.find(t=>t.id===previous);
  const q=question.trim().toLowerCase().replace(/[?!.,]+$/,"").trim();
  // Only short, explicit follow-ups reuse context. A new topic searches normally.
  const follow=/^(?:please )?(?:next|next step|what next|what now|what do i do next|continue|go on|step by step|walk me through it|how do i do that|how do i do it|tell me more|more|show me an example|give me an example|example)(?: please)?$/.test(q);
  if(prior&&follow) {
    const steps=stepsFor(prior);
    if(steps.length) {
      const example=/\bexample\b/.test(q);
      const guide=guides.find(g=>"guide-"+g.slug===prior.id);
      if(example&&guide)return {topics:[prior],answer:guide.example,context:{topicId:prior.id,step},guided:true};
      if(example)return {topics:[prior],answer:"I don’t have a verified example for this topic. I can walk you through the steps instead.",context:{topicId:prior.id,step},guided:true};
      const index=/^(?:please )?(?:step by step|walk me through it|how do i do that|how do i do it)/.test(q)?0:Math.max(0,step+1);
      if(index>=steps.length)return {topics:[prior],answer:"You’ve reached the end of these steps. Open the linked page to continue, or ask about another feature.",context:{topicId:prior.id,step:steps.length-1},guided:true};
      return {topics:[prior],answer:"Step "+(index+1)+" of "+steps.length+". "+steps[index]+(index<steps.length-1?" Ask ‘next’ to continue.":""),context:{topicId:prior.id,step:index},guided:true};
    }
  }
  const topics=findHelpTopics(question);
  if(topics.length&&/\b(?:step by step|walk me through)\b/.test(q)) {
    const steps=stepsFor(topics[0]);
    if(steps.length)return {topics:[topics[0]],answer:"Step 1 of "+steps.length+". "+steps[0]+(steps.length>1?" Ask ‘next’ to continue.":""),context:{topicId:topics[0].id,step:0},guided:true};
  }
  return {topics,answer:topics[0]?.answer??"",context:topics.length?{topicId:topics[0].id,step:-1}:undefined,guided:false};
}
