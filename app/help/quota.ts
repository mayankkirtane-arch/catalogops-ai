import type { Client } from "@libsql/client";

// One atomic statement enforces the shared daily and per-minute budgets.
export async function reserveHelpRequest(db:Client,now:number,dailyLimit:number) {
  const day=Math.floor(now/86400000),minute=Math.floor(now/60000);
  const result=await db.execute({sql:`insert into co_help_quota(bucket,day,used,minute,minute_used)
    values('public',?,1,?,1)
    on conflict(bucket) do update set
      used=case when day<>excluded.day then 1 else used+1 end,
      minute_used=case when minute<>excluded.minute then 1 else minute_used+1 end,
      day=excluded.day,minute=excluded.minute
    where (day<>excluded.day or used<?) and (minute<>excluded.minute or minute_used<20)
    returning used`,args:[day,minute,dailyLimit]});
  return result.rows.length>0;
}
