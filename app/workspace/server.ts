import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { authCookieOptions, cloudConfig } from "./config";

export async function cloudClient(writable = false) {
  const config = cloudConfig();
  if (!config) return null;
  const jar = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: authCookieOptions,
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        if (writable) for (const { name, value, options } of values) jar.set(name, value, options);
      },
    },
  });
}
