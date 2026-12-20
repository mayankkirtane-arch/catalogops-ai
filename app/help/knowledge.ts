import { publicPages } from "../site-public-pages.ts";
import { guides } from "../guides/content.ts";

export type HelpTopic = {id:string;title:string;keywords:string[];answer:string;href:string};
export const helpTopics:HelpTopic[]=[
  {id:"start",title:"Getting started",keywords:["start","setup","onboarding","begin","overview","catalogops","agency"],
    answer:"Start with the free feed checker to audit a CSV. For a shared team workspace, create an account, create or join an agency, and add a client. From the client workspace you can import a catalog, review changes and configure monitoring where your plan allows it.",href:"/signup"},
  {id:"checker",title:"Free feed checker",keywords:["csv","upload","checker","audit","validate","errors","warnings","free","shopify","google shopping","mapping"],
    answer:"Open the free checker, upload a Shopify or Google Shopping CSV and confirm the column mapping. Review errors and warnings by row. You can correct values and export a revised CSV. Free checks run in your browser; verify source data before importing changes into your store.",href:"/feed-checker"},
  {id:"compare",title:"Verify revisions",keywords:["compare","revision","verify","baseline","before","after","difference","fixed","cleared"],
    answer:"Use Verify revisions to compare a baseline CSV with a revised CSV. Review cleared and new findings and unmatched offers. Both files are processed in your browser.",href:"/compare"},
  {id:"projects",title:"Browser client projects",keywords:["client projects","browser history","local","save","download","report","history"],
    answer:"Browser-only client projects keep audit history on this device. Open Client projects to organize reports and download copies. Clearing browser site data can remove local history. Use the shared workspace for team access.",href:"/clients"},
  {id:"agency",title:"Shared agency workspace",keywords:["workspace","team","agency","client","invite","invitation","owner","editor","viewer","permissions","role","shared"],
    answer:"Sign in to the shared workspace and create an agency or join with an invitation code. Owners can invite editors or viewers and manage access. Add a client, then open its catalog, reports and integrations. Viewers have read-only access.",href:"/workspace"},
  {id:"monitor",title:"Feed monitoring",keywords:["monitor","monitoring","schedule","scheduled","automatic","daily","hourly","feed url","failure","alerts"],
    answer:"In a client workspace, use Automated feed monitoring to add a public HTTPS CSV feed and choose an available check frequency. Checks compare snapshots and surface failures or changed offers. Available frequencies and monitor counts depend on the workspace plan.",href:"/workspace#monitoring"},
  {id:"catalog",title:"Catalog review",keywords:["catalog","draft","edit","approval","approve","review","publish","fix","release","rollback"],
    answer:"Open a client’s product catalog to import or edit a draft. Submit a revision for an independent teammate to review. Publishing and verification depend on the configured integration and permissions. Review the proposed changes and evidence before applying them.",href:"/workspace"},
  {id:"integrations",title:"Store integrations",keywords:["connect","integration","shopify","woocommerce","woo","merchant center","oauth","store","authorization"],
    answer:"Open the client workspace’s Store integrations section. An owner can connect a supported account when the platform is configured and the plan permits it. Follow the provider’s authorization screen and check the first sync. WooCommerce requests read-only access for its catalog import.",href:"/workspace#integrations"},
  {id:"pricing",title:"Plans and checkout",keywords:["price","pricing","plan","cost","billing","payment","subscription","paid","free tier","limit"],
    answer:"The pricing page lists free tools and planned paid tiers with their current limits. Subscription checkout is not open yet. Check the workspace’s plan usage for available capacity.",href:"/pricing"},
  {id:"signup",title:"Sign in and signup",keywords:["login","log in","sign in","sign up","signup","account","google login","email code","password"],
    answer:"Create an account on the signup page or sign in from the workspace. Google sign-in and email codes appear when configured for the installation. Use the email associated with your agency invitation.",href:"/signup"},
  {id:"corrections",title:"Correct and export a CSV",keywords:["correct","correction","export","download","edit csv","fix csv"],
    answer:"After checking a CSV, review the flagged rows and use the correction tools to edit values. Export the revised CSV and compare it with the original. Verify values against your source catalog before importing the file into your store.",href:"/feed-checker"},
  {id:"reports",title:"Reports and downloads",keywords:["report","reports","schedule reports","download csv","report schedule"],
    answer:"In a shared agency workspace, save a client audit or revision report and download its CSV from the client reports section. Scheduled agency reports depend on plan availability. Browser-only projects store history on this device.",href:"/workspace"},
  {id:"data",title:"Account data and privacy questions",keywords:["delete account","delete data","personal data","privacy request","data removal"],
    answer:"Ask your workspace administrator about account or data requests. Shared workspace data is stored by the service, while browser-only projects can be removed by clearing site data. Download any browser reports you need first. Never share passwords or API keys in help questions.",href:"/workspace"},
  {id:"guides",title:"Troubleshooting guides",keywords:["guide","help","tutorial","troubleshoot","learn","documentation"],
    answer:"The guides explain how to investigate invalid GTINs, price mismatches and missing feed attributes. Each guide includes an example and checks to perform before updating source data.",href:"/guides"},
  {id:"cookies",title:"Cookie preferences",keywords:["cookie","cookies","consent","privacy","tracking","analytics","preferences"],
    answer:"Sign-in uses essential session cookies. The site also remembers cookie notice preferences and browser-only projects on your device. Open Cookie settings in the footer to review the notice. This interface does not enable advertising or analytics cookies.",href:"/cookies"},
  ...publicPages.map(page=>({id:"page-"+(page.path.slice(1)||"home"),title:page.title,
    keywords:[...page.keywords],answer:page.description,href:page.path})),
  ...guides.map(g=>({id:"guide-"+g.slug,title:g.title,keywords:g.slug.split("-").concat(g.title.toLowerCase().split(/\W+/)),
    answer:[g.description,g.example,...g.steps,g.limit].join(" "),href:"/guides/"+g.slug})),
];

const stop=new Set(["a","an","the","is","are","i","my","me","to","of","in","on","for","how","what","can","do","it","and","with","this","that","please","you","your","why","does","help"]);
function words(value:string) {
  return value.toLowerCase().match(/[a-z0-9]+/g)?.filter(w=>!stop.has(w))??[];
}
export function findHelpTopics(question:string,previous?:string):HelpTopic[] {
  const terms=new Set(words(question));
  if(!terms.size)return [];
  const ranked=helpTopics.map(topic=>{
    const title=new Set(words(topic.title));
    const keywords=new Set(words(topic.keywords.join(" ")));
    let score=0;
    for(const term of terms) {
      if(title.has(term))score+=2;
      if(keywords.has(term))score+=3;
    }
    if(topic.keywords.some(k=>k.includes(" ") && question.toLowerCase().includes(k)))score+=4;
    return {topic,score};
  }).sort((a,b)=>b.score-a.score);
  if(ranked[0]?.score===0 && previous && /\b(more|that|it|example|next)\b/i.test(question)) {
    const topic=helpTopics.find(t=>t.id===previous);
    return topic?[topic]:[];
  }
  const seen=new Set<string>();
  return ranked.filter(({score,topic})=>{
    if(score<=0||seen.has(topic.href))return false;
    seen.add(topic.href);
    return true;
  }).slice(0,3).map(r=>r.topic);
}
export function publicSources(topics:HelpTopic[]) {
  return topics.map(({id,title,href})=>({id,title,href}));
}
