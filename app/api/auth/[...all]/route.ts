import { cloudServer } from "../../../workspace/server";

async function handle(request: Request) {
  const cloud = cloudServer();
  if (!cloud) return Response.json({ error: "Shared workspaces are unavailable." }, { status: 503 });
  const path = new URL(request.url).pathname;
  // Expose only the authentication operations used by this workspace.
  if (!["/api/auth/email-otp/send-verification-otp", "/api/auth/sign-in/email-otp", "/api/auth/sign-out"].includes(path)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  const upstream = await cloud.auth.handler(request);
  const response = new Response(upstream.body, upstream);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export { handle as POST };
