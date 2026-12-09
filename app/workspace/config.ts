export function cloudConfig() {
  const database = process.env.TURSO_DATABASE_URL?.trim();
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  const smtp = process.env.SMTP_URL?.trim();
  const sender = process.env.SMTP_FROM?.trim();
  try {
    const url = new URL(database ?? "");
    const baseURL = new URL(process.env.BETTER_AUTH_URL ?? "");
    const mail = new URL(smtp ?? "");
    const development = process.env.NODE_ENV !== "production";
    const local = development && url.protocol === "file:";
    const hosted = ["libsql:", "https:"].includes(url.protocol) && token;
    const localOrigin = development && baseURL.protocol === "http:" && ["localhost", "127.0.0.1"].includes(baseURL.hostname);
    if (!database || (!local && !hosted) || url.username || url.password || !secret || secret.length < 32
      || !sender || !["smtp:", "smtps:"].includes(mail.protocol)
      || (baseURL.protocol !== "https:" && !localOrigin) || baseURL.username || baseURL.password) return null;
    return { url: database, token, secret, baseURL: baseURL.origin, mail, sender };
  } catch {
    return null;
  }
}

