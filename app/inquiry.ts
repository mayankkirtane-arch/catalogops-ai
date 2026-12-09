"use server";

type Result = { status: "idle" | "received" | "error"; message: string };
let attempts: number[] = [];

export async function submitInquiry(service: "store" | "agency", _previous: Result, data: FormData): Promise<Result> {
  const error = (message: string): Result => ({ status: "error", message });
  const read = (key: string) => String(data.get(key) ?? "").trim();
  const name = read("name");
  const email = read("email");
  const details = read("details");
  if (!["store", "agency"].includes(service) || read("website") || !name || name.length > 100 ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || details.length < 10 || details.length > 1500) {
    return error("Check your name, email, and issue description, then try again.");
  }

  let endpoint: URL;
  try {
    endpoint = new URL(process.env.AUDIT_INQUIRY_WEBHOOK_URL ?? "");
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) throw new Error();
  } catch {
    return error("Inquiry delivery is unavailable. Your request was not sent.");
  }

  const now = Date.now();
  attempts = attempts.filter((time) => now - time < 60_000);
  if (attempts.length >= 10) return error("Inquiry delivery is busy. Try again in a minute.");
  attempts.push(now);

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = process.env.AUDIT_INQUIRY_WEBHOOK_TOKEN?.trim();
  if (token) headers.Authorization = "Bearer " + token;
  try {
    const response = await fetch(endpoint, {
      method: "POST", headers, redirect: "error", cache: "no-store",
      body: JSON.stringify({ service, name, email, details }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return { status: "received", message: "Your request was received. We’ll reply by email to confirm scope and next steps." };
  } catch {
    // Delivery failures leave the form available for retry.
  }
  return error("We couldn’t confirm delivery. Please try again.");
}
