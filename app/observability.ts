export function safeDigest(value:unknown):string|undefined {
  return typeof value==="string" && /^[0-9a-f]{1,32}$/i.test(value) ? value : undefined;
}

export function requestErrorEvent(routePath:string,routeType:string,digest?:string) {
  const area=routePath.startsWith("/api/cron")?"cron"
    :routePath.startsWith("/api")?"api"
    :routePath.startsWith("/workspace")?"workspace":"public";
  const type=["render","route","action","middleware"].includes(routeType)?routeType:"other";
  return {event:"catalogops.request_error",area,type,digest:safeDigest(digest)};
}
