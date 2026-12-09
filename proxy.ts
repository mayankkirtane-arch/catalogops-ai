import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions, cloudConfig } from "./app/workspace/config";

export async function proxy(request: NextRequest) {
  const configuration = cloudConfig();
  let response = NextResponse.next({ request });
  if (!configuration) return response;

  const client = createServerClient(configuration.url, configuration.key, {
    cookieOptions: authCookieOptions,
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (values) => {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
      },
    },
  });

  await client.auth.getClaims().catch(() => null);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: ["/workspace/:path*"] };
