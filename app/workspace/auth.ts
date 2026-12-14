import { createClient, type Client } from "@libsql/client";
import { LibsqlDialect } from "@libsql/kysely-libsql";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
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
    socialProviders: options.google ? { google: { ...options.google, prompt: "select_account" } } : undefined,
    databaseHooks: {
      user: { create: { before: async (user, context) => {
        if (context?.path !== "/sign-in/email-otp") return;
        const name = user.name.trim();
        if (!name || name.length > 100) {
          throw new APIError("BAD_REQUEST", { code: "SIGNUP_NAME_REQUIRED", message: "Create an account with your full name first." });
        }
        return { data: { ...user, name } };
      } } },
    },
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
