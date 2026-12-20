type CronName = "feeds" | "operations" | "reports" | "fixes" | "verification" | "connections" | "publications" | "approved-publishing";

// Log only operational metadata. Never include request headers, URLs or provider errors.
export function cronEvent(name:CronName, started:number, outcome:"success"|"failed", counts?:Record<string,number>) {
  const safeCounts:Record<string,number> = {};
  for (const key of ["checked","failed","synced","generated","processed","verified"]) {
    const value=counts?.[key];
    if (typeof value === "number" && Number.isSafeInteger(value) && value>=0) safeCounts[key]=value;
  }
  console.log(JSON.stringify({event:"catalogops.cron",job:name,outcome,
    durationMs:Math.max(0,Date.now()-started),counts:safeCounts}));
}
