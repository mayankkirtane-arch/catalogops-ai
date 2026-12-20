import type { Client } from "@libsql/client";

export async function checkWorkspaceReadiness(db:Client):Promise<boolean> {
  try {
    await db.batch([
      "select id from co_agencies limit 0",
      "select agency_id,user_id,role from co_members limit 0",
      "select id from co_monitors limit 0",
      "select id from co_catalog_versions limit 0",
      "select id from co_publications limit 0",
    ],"read");
    return true;
  } catch {
    return false;
  }
}
