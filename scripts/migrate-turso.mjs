import { migrateClientInventory } from "./migrate-client-inventory.mjs";
import { migrateInventoryPilot } from "./migrate-publishing-deploy.mjs";
import { readFile } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { cloudConfig } from "../app/workspace/config.ts";
import { connectTurso, createWorkspaceAuth } from "../app/workspace/auth.ts";

try {
  process.loadEnvFile(".env.local");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const config = cloudConfig();
if (!config) throw new Error("Set the Turso and Better Auth variables and configure Google or SMTP before migrating.");
const db = connectTurso(config.url, config.token);
try {
  const auth = createWorkspaceAuth(db, {
    baseURL: config.baseURL, secret: config.secret,
    google: config.google,
    sendCode: config.mail ? async () => { throw new Error("Migration does not send email."); } : undefined,
  });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  await db.executeMultiple(await readFile(new URL("../turso/001_workspace.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/002_monitoring.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/003_integrations.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/004_reporting.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/005_plans.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/006_catalog.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/007_catalog_rules.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/008_catalog_reviews.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/009_activity_inbox.sql", import.meta.url), "utf8"));
  const columns = await db.execute("pragma table_info(co_monitor_runs)");
  if (!columns.rows.some(row => row.name === "activity_actor_id")) {
    const migration = await readFile(new URL("../turso/010_activity_actors.sql", import.meta.url), "utf8");
    await db.executeMultiple("begin;\n" + migration + "\ncommit;");
  }
  const issueColumns = await db.execute("pragma table_info(co_issues)");
  if (!issueColumns.rows.some(row => row.name === "feed_monitor_id")) {
    const migration = await readFile(new URL("../turso/011_feed_failure_issues.sql", import.meta.url), "utf8");
    await db.executeMultiple("begin;\n" + migration + "\ncommit;");
  }
  const offerIssueColumns = await db.execute("pragma table_info(co_issues)");
  if (!offerIssueColumns.rows.some(row => row.name === "feed_offer_key")) {
    const migration = await readFile(new URL("../turso/012_offer_error_issues.sql", import.meta.url), "utf8");
    await db.executeMultiple("begin;\n" + migration + "\ncommit;");
  }
  await db.executeMultiple(await readFile(new URL("../turso/013_catalog_releases.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/014_fix_harness.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/015_harness_history.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/016_automation.sql", import.meta.url), "utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/017_publications.sql", import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/018_shopify_outputs.sql", import.meta.url),"utf8"));
  const publicationColumns=await db.execute("pragma table_info(co_publications)");
  if (!publicationColumns.rows.some(row=>row.name==="change_field")) {
    const migration=await readFile(new URL("../turso/019_publication_fields.sql",import.meta.url),"utf8");
    await db.executeMultiple("begin;\n"+migration+"\ncommit;");
  }
  await db.executeMultiple(await readFile(new URL("../turso/020_inventory_publications.sql",import.meta.url),"utf8"));
  await migrateInventoryPilot(db);
  await migrateClientInventory(db);
  await db.executeMultiple(await readFile(new URL("../turso/021_woocommerce.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/022_woo_authorization.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/025_help_quota.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/026_publish_automation.sql", import.meta.url), "utf8"));
  console.log("Turso authentication and workspace schemas are ready.");
} finally {
  db.close();
}
