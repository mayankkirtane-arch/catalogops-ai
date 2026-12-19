import "server-only";
import { publishing } from "./publishing";
import { inventoryData } from "./inventory-data";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import nodemailer from "nodemailer";
import { connectTurso, createWorkspaceAuth } from "./auth";
import { cloudConfig } from "./config";
import { workspaceData } from "./data";
import { priorityModel } from "./priority-model";
import { outputSettings } from "./feed-output";
import { monitorData } from "./monitor-data";
import { integrationData } from "./provider-data";
import { reportingData } from "./reporting";
import { agencyPlan } from "./plan-data";
import { catalogData } from "./catalog-data";
import { reviewData } from "./review-data";
import { fixHarness } from "./fix-harness";
import { releaseData } from "./release-data";
import { activityData } from "./activity-data";
import { wooData } from "./woo-data";

let server: { db: ReturnType<typeof connectTurso>; auth: ReturnType<typeof createWorkspaceAuth> } | undefined;

export function cloudServer() {
  const config = cloudConfig();
  if (!config) return null;
  if (server) return server;
  const db = connectTurso(config.url, config.token);
  const mail = config.mail?.url;
  const mailer = mail ? nodemailer.createTransport({
    host: mail.hostname,
    port: Number(mail.port || (mail.protocol === "smtps:" ? 465 : 587)),
    secure: mail.protocol === "smtps:",
    requireTLS: true,
    auth: mail.username ? {
      user: decodeURIComponent(mail.username), pass: decodeURIComponent(mail.password),
    } : undefined,
  }) : undefined;
  const auth = createWorkspaceAuth(db, {
    baseURL: config.baseURL, secret: config.secret,
    google: config.google,
    sendCode: mailer ? async (to, otp) => {
      await mailer.sendMail({ from: config.mail?.sender, to, subject: "Your CatalogOps sign-in code",
        text: `Your CatalogOps sign-in code is ${otp}. It expires in five minutes.` });
    } : undefined,
  });
  server = { db, auth };
  return server;
}

export async function signedInWorkspace() {
  const requestHeaders = await headers();
  if (!getSessionCookie(requestHeaders)) return null;
  const cloud = cloudServer();
  if (!cloud) return null;
  const session = await cloud.auth.api.getSession({ headers: requestHeaders });
  if (!session?.user.emailVerified) return null;
  const config=cloudConfig();
  if(!config)return null;
  return { user: session.user, woo:wooData(cloud.db,session.user.id), inventory:inventoryData(cloud.db,session.user.id,config.baseURL), publishing:publishing(cloud.db,session.user.id,config.baseURL), priority:priorityModel(cloud.db,session.user.id), outputs:outputSettings(cloud.db, session.user.id), data: workspaceData(cloud.db, session.user), monitors: monitorData(cloud.db,session.user.id), integrations:integrationData(cloud.db,session.user.id,config.baseURL), reporting:reportingData(cloud.db,session.user.id), plan:(agency:string)=>agencyPlan(cloud.db,agency,session.user.id), catalog:catalogData(cloud.db,session.user.id), reviews:reviewData(cloud.db,session.user.id), activity:activityData(cloud.db,session.user.id), releases:releaseData(cloud.db,session.user.id), harness:fixHarness(cloud.db,session.user.id) };
}
