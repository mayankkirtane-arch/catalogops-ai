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
  options: { baseURL: string; secret: string; sendCode: (email: string, otp: string) => Promise<void> },
) {
  const database = new Kysely({ dialect: new LibsqlDialect({ client }) });
  return betterAuth({
    baseURL: options.baseURL,
    secret: options.secret,
    database: { db: database, type: "sqlite" },
    rateLimit: { enabled: true, storage: "database", window: 60, max: 60 },
    plugins: [emailOTP({
      expiresIn: 300,
      allowedAttempts: 3,
      storeOTP: "hashed",
      async sendVerificationOTP({ email, otp, type }) {
        if (type !== "sign-in") throw new Error("Only workspace sign-in codes are supported.");
        await options.sendCode(email, otp);
      },
    })],
  });
}
