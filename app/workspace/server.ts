import "server-only";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import nodemailer from "nodemailer";
import { connectTurso, createWorkspaceAuth } from "./auth";
import { cloudConfig } from "./config";
import { workspaceData } from "./data";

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
  return { user: session.user, data: workspaceData(cloud.db, session.user) };
}
