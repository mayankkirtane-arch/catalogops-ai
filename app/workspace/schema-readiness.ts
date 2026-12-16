import type { Client } from "@libsql/client";

// Representative requirements from the workspace migrations. This is a structural
// check, not proof that every trigger or historical data migration has run.
const required: Record<string, string[]> = {
  user: ["id", "email", "emailVerified"],
  session: ["id", "userId", "expiresAt"],
  co_agencies: ["id", "name"],
  co_members: ["agency_id", "user_id", "role"],
  co_invites: ["agency_id", "email", "role", "expires_at"],
  co_monitors: ["id", "activity_actor_id"],
  co_monitor_runs: ["id", "activity_actor_id"],
  co_issues: ["id", "feed_offer_key", "feed_rule", "feed_profile", "activity_actor_id"],
  co_provider_connections: ["id", "credentials"],
  co_sync_schedules: ["connection_id", "next_sync"],
  co_agency_report_runs: ["id"],
  co_agency_plans: ["agency_id", "plan"],
  co_catalog_versions: ["id", "revision"],
  co_catalog_reviews: ["agency_id", "client_id", "revision", "status"],
  co_activity_events: ["id"],
  co_catalog_releases: ["id", "checked_at"],
  co_fix_jobs: ["id", "status"],
  co_fix_job_events: ["id"],
  co_priority_models: ["agency_id", "encrypted_key"],
};

export async function checkWorkspaceSchema(db: Client) {
  const objects = await db.execute("select name from sqlite_master where type='table'");
  const tables = new Set(objects.rows.map(row => String(row.name)));
  const missing: string[] = [];
  for (const [table, columns] of Object.entries(required)) {
    if (!tables.has(table)) { missing.push(table); continue; }
    // Table names come exclusively from the fixed list above.
    const info = await db.execute(`pragma table_info("${table}")`);
    const actual = new Set(info.rows.map(row => String(row.name)));
    for (const column of columns) if (!actual.has(column)) missing.push(`${table}.${column}`);
  }
  return { ready: missing.length === 0, missing };
}
