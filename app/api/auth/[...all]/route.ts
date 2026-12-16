import { cloudServer } from "../../../workspace/server";
import { cloudConfig } from "../../../workspace/config";

async function handle(request: Request) {
  const cloud = cloudServer();
  const config = cloudConfig();
  if (!cloud || !config) return Response.json({ error: "Shared workspaces are unavailable." }, { status: 503 });
  const path = new URL(request.url).pathname;
  // Expose only the authentication operations used by this workspace.
  const email = request.method === "POST" && config.mail
    && ["/api/auth/email-otp/send-verification-otp", "/api/auth/sign-in/email-otp"].includes(path);
  const google = config.google && ((request.method === "POST" && path === "/api/auth/sign-in/social")
    || (request.method === "GET" && path === "/api/auth/callback/google"));
  if (!email && !google && !(request.method === "POST" && path === "/api/auth/sign-out")) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  const upstream = await cloud.auth.handler(request);
  const response = new Response(upstream.body, upstream);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export { handle as GET, handle as POST };
