import { createClient, type Client } from "@libsql/client";
import { LibsqlDialect } from "@libsql/kysely-libsql";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { Kysely } from "kysely";

export function connectTurso(url: string, authToken?: string) {
  return createClient({ url, authToken });
}

export function createWorkspaceAuth(
  client: Client,
  options: {
    baseURL: string;
    secret: string;
    sendCode?: (email: string, otp: string) => Promise<void>;
    google?: { clientId: string; clientSecret: string };
  },
) {
  const database = new Kysely({ dialect: new LibsqlDialect({ client }) });
  const { sendCode } = options;
  return betterAuth({
    baseURL: options.baseURL,
    secret: options.secret,
    database: { db: database, type: "sqlite" },
    socialProviders: options.google ? { google: options.google } : undefined,
    rateLimit: { enabled: true, storage: "database", window: 60, max: 60 },
    plugins: sendCode ? [emailOTP({
      expiresIn: 300,
      allowedAttempts: 3,
      storeOTP: "hashed",
      async sendVerificationOTP({ email, otp, type }) {
        if (type !== "sign-in") throw new Error("Only workspace sign-in codes are supported.");
        await sendCode(email, otp);
      },
    })] : [],
  });
}
