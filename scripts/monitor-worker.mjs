import { setTimeout as sleep } from "node:timers/promises";
import { cloudConfig } from "../app/workspace/config.ts";
import { connectTurso } from "../app/workspace/auth.ts";
import { advanceFixJobs, verifyHarnessReleases } from "../app/workspace/fix-harness.ts";
import { syncDueConnections } from "../app/workspace/provider-data.ts";
import { runDueMonitors } from "../app/workspace/monitor-data.ts";
import { runDueAgencyReports } from "../app/workspace/reporting.ts";
import { checkPublications } from "../app/workspace/publishing.ts";

try { process.loadEnvFile(".env.local"); } catch (error) { if (error.code !== "ENOENT") throw error; }
const config=cloudConfig();
if (!config) throw new Error("Configure the shared workspace and migrate Turso first.");
let stopping=false;
const stop=new AbortController();
for (const signal of ["SIGINT","SIGTERM"]) process.on(signal,()=>{stopping=true;stop.abort();});
const db=connectTurso(config.url,config.token);
try {
  console.log("Feed monitoring worker ready.");
  do {
    try {
      const result=await runDueMonitors(db);
      if (result.failed && process.argv.includes("--once")) process.exitCode=1;
      if (result.checked || process.argv.includes("--once")) console.log(`Checked ${result.checked} feeds; ${result.failed} failed.`);
    } catch {
      console.error("Monitoring cycle failed. Check database access and migration.");
      if (process.argv.includes("--once")) process.exitCode=1;
    }
    try {
      const reports=await runDueAgencyReports(db);
      if(reports.generated||reports.failed||process.argv.includes("--once"))console.log(`Generated ${reports.generated} agency reports; ${reports.failed} failed.`);
      if(reports.failed&&process.argv.includes("--once"))process.exitCode=1;
    } catch {
      console.error("Agency reporting cycle failed. Check database access and migration.");
      if(process.argv.includes("--once"))process.exitCode=1;
    }
    try {
      await advanceFixJobs(db);
      const checks=await verifyHarnessReleases(db);
      if (checks.failed) {
        console.error("Release verification failed.");
        if (process.argv.includes("--once")) process.exitCode=1;
      }
    } catch {
      console.error("Catalog harness cycle failed. Check database access and migration.");
      if (process.argv.includes("--once")) process.exitCode=1;
    }
    try {
      const {synced,failed}=await syncDueConnections(db,config.baseURL);
      if (synced || failed || process.argv.includes("--once")) console.log(`Synced ${synced} connections. ${failed} failed.`);
      if (failed && process.argv.includes("--once")) process.exitCode=1;
    } catch {
      console.error("Scheduled catalog sync failed. Check database access and migration.");
      if (process.argv.includes("--once")) process.exitCode=1;
    }
    try {
      const checks=await checkPublications(db,config.baseURL);
      if (checks.failed) throw Error("Publication remains unconfirmed.");
    } catch {
      console.error("Check publication history for unconfirmed changes.");
      if (process.argv.includes("--once")) process.exitCode=1;
    }
    if (stopping || process.argv.includes("--once")) break;
    await sleep(60000,undefined,{signal:stop.signal}).catch(()=>{});
  } while(!stopping);
} finally { db.close(); }
