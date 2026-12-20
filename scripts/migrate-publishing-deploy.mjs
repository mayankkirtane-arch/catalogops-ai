import { migrateClientInventory } from "./migrate-client-inventory.mjs";
import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
import { pathToFileURL } from "node:url";

export async function migrateInventoryPilot(db) {
  const columns=await db.execute("pragma table_info(co_inventory_publications)");
  if (!columns.rows.length) throw Error("Inventory publication schema is missing.");
  if (!columns.rows.some(row=>row.name==="pilot_test")) {
    await db.execute("alter table co_inventory_publications add column pilot_test integer not null default 0 check(pilot_test in (0,1))");
  }
}

export async function migratePublishing(db) {
  const columns=await db.execute("pragma table_info(co_publications)");
  if (!columns.rows.length) throw Error("Base publication schema is missing.");
  const field=columns.rows.some(row=>row.name==="change_field");
  const currency=columns.rows.some(row=>row.name==="currency");
  if (field!==currency) throw Error("Publication schema is partially migrated. Inspect it before deploying.");
  const files=[...(!field?["019_publication_fields.sql"]:[]),"020_inventory_publications.sql"];
  const sql=await Promise.all(files.map(file=>readFile(new URL("../turso/"+file,import.meta.url),"utf8")));
  await db.executeMultiple("begin;\n"+sql.join("\n")+"\ncommit;");
  await migrateInventoryPilot(db);
  await migrateClientInventory(db);
  await db.executeMultiple(await readFile(new URL("../turso/021_woocommerce.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/022_woo_authorization.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/025_help_quota.sql",import.meta.url),"utf8"));
  await db.executeMultiple(await readFile(new URL("../turso/026_publish_automation.sql",import.meta.url),"utf8"));
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href && process.env.VERCEL_ENV==="production") {
  if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) throw Error("Production database credentials are missing.");
  const db=createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
  try {
    await migratePublishing(db);
    console.log("Production publishing schema is ready.");
  } finally { db.close(); }
}

 // Initialize only the isolated design preview database. Never run against production.
 if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
   && process.env.VERCEL_ENV === "preview"
   && process.env.VERCEL_GIT_COMMIT_REF === "feat/catalogops-design-system") {
   const url = new URL(process.env.TURSO_DATABASE_URL || "about:blank");
   if (url.protocol !== "libsql:" || url.hostname !== "catalogops-preview-aiwithnova.aws-ap-south-1.turso.io"
     || !process.env.TURSO_AUTH_TOKEN) {
     throw Error("Isolated design preview database credentials are required.");
   }
   const { spawnSync } = await import("node:child_process");
   const result = spawnSync(process.execPath, ["scripts/migrate-turso.mjs"], { stdio: "inherit", env: process.env });
   if (result.error || result.status !== 0) throw Error("Design preview schema initialization failed.");
 }
