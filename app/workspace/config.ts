export function cloudConfig() {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  try {
    const url = new URL(process.env.SUPABASE_URL ?? "");
    const local = process.env.NODE_ENV !== "production" && url.protocol === "http:"
      && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (!key?.startsWith("sb_publishable_") || (url.protocol !== "https:" && !local) || url.username || url.password) return null;
    return { url: url.origin, key };
  } catch {
    return null;
  }
}

export const authCookieOptions = {
  name: "catalogops-shared-auth",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
