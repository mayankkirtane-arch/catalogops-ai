import { createClient } from "@libsql/client";
import { checkWorkspaceSchema } from "../app/workspace/schema-readiness.ts";

try { process.loadEnvFile(".env.local"); } catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const url = process.env.TURSO_DATABASE_URL;
const token = process.env.TURSO_AUTH_TOKEN;
if (!url || !token) {
  console.error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for the intended database.");
  process.exitCode = 1;
} else {
  const db = createClient({ url, authToken: token });
  try {
    const result = await checkWorkspaceSchema(db);
    if (result.ready) console.log("Workspace schema structural checks passed.");
    else { console.error("Missing schema objects:", result.missing.join(", ")); process.exitCode = 1; }
  } catch {
    console.error("Could not check the database. Check connectivity and token permissions.");
    process.exitCode = 1;
  } finally { db.close(); }
}
