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
  console.log("Turso authentication and workspace schemas are ready.");
} finally {
  db.close();
}
