import { pathToFileURL } from "node:url";

const pages=[
  ["/","Find product feed errors. Verify your fixes."],
  ["/feed-checker","Free product feed checker"],
  ["/compare","Verify feed revisions"],
  ["/guides","Product feed troubleshooting guides"],
  ["/sample-report","Sample product feed audit"],
  ["/pricing","Start free. Grow when you need to."],
  ["/signup","Create your agency account"],
];

export function smokeOrigin(input) {
  const url=new URL(input);
  const local=url.protocol==="http:" && ["localhost","127.0.0.1"].includes(url.hostname);
  if((url.protocol!=="https:"&&!local)||url.username||url.password||
     url.pathname!=="/"||url.search||url.hash)throw Error("Use an HTTPS origin or local HTTP origin.");
  return url.origin;
}

// Read-only checks. Redirects are not followed, and no credentials are sent.
export async function runSmoke(input,fetcher=fetch) {
  const origin=smokeOrigin(input),results=[];
  for(const [path,heading] of pages) {
    try {
      const response=await fetcher(origin+path,{redirect:"manual",signal:AbortSignal.timeout(15000)});
      const html=response.status===200?await response.text():"";
      results.push({path,ok:response.status===200 && html.includes(heading),status:response.status});
    } catch {results.push({path,ok:false,status:0});}
  }
  for(const path of ["/api/cron/operations","/api/cron/feeds"]) {
    try {
      const response=await fetcher(origin+path,{redirect:"manual",signal:AbortSignal.timeout(15000)});
      results.push({path,ok:response.status===401,status:response.status});
    } catch {results.push({path,ok:false,status:0});}
  }
  return results;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const results=await runSmoke(process.argv[2]);
    for(const result of results)console.log(JSON.stringify(result));
    if(results.some(result=>!result.ok))process.exitCode=1;
  } catch {
    console.error("Usage: node scripts/smoke-web.mjs https://your-site.example");
    process.exitCode=1;
  }
}
