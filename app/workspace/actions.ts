"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cloudClient } from "./server";

type Result = { message: string; error?: boolean; email?: string; code?: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const read = (form: FormData, field: string) => String(form.get(field) ?? "").trim();
const failure = (message: string): Result => ({ message, error: true });

export async function sendCode(_state: Result, form: FormData): Promise<Result> {
  const email = read(form, "email").toLowerCase();
  if (email.length > 254 || !emailPattern.test(email)) return failure("Enter a valid email address.");
  const client = await cloudClient(true);
  if (!client) return failure("Shared workspaces are unavailable.");
  const { error } = await client.auth.signInWithOtp({ email });
  return error ? failure("Could not send a sign-in code. Try again shortly.") : { email, message: "Check your email for the sign-in code." };
}

export async function verifyCode(_state: Result, form: FormData): Promise<Result> {
  const email = read(form, "email").toLowerCase();
  const token = read(form, "token");
  if (!emailPattern.test(email) || email.length > 254 || !/^\d{6,10}$/.test(token)) return failure("Enter the code sent to your email.");
  const client = await cloudClient(true);
  if (!client) return failure("Shared workspaces are unavailable.");
  const { error } = await client.auth.verifyOtp({ email, token, type: "email" });
  if (error) return failure("The code is invalid or expired. Request a new one.");
  redirect("/workspace");
}

export async function signOut() {
  const client = await cloudClient(true);
  await client?.auth.signOut({ scope: "local" });
  redirect("/workspace");
}

export async function createAgency(_state: Result, form: FormData): Promise<Result> {
  const name = read(form, "name");
  if (!name || name.length > 100) return failure("Enter an agency name of up to 100 characters.");
  const client = await cloudClient(true);
  const result = await client?.rpc("co_create_agency", { agency_name: name });
  if (!result?.data || result.error) return failure("Could not create this agency.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${result.data}`);
}

export async function inviteTeammate(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const email = read(form, "email");
  const role = read(form, "role");
  if (!uuid.test(agency) || !emailPattern.test(email) || email.length > 254 || !["editor", "viewer"].includes(role)) return failure("Enter a valid email and role.");
  const client = await cloudClient(true);
  const result = await client?.rpc("co_create_invite", { target_agency: agency, invite_email: email, invite_role: role });
  return result?.data && !result.error
    ? { code: result.data, message: "Share this code with the invited teammate. It expires in seven days." }
    : failure("Could not create the invitation.");
}

export async function acceptInvite(_state: Result, form: FormData): Promise<Result> {
  const token = read(form, "token");
  if (!uuid.test(token)) return failure("Enter the invitation code you received.");
  const client = await cloudClient(true);
  const result = await client?.rpc("co_accept_invite", { invite_token: token });
  if (!result?.data || result.error) return failure("This invitation is expired, invalid, or for a different email address.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${result.data}`);
}

export async function changeMember(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const user = read(form, "user");
  const role = read(form, "role");
  if (!uuid.test(agency) || !uuid.test(user) || !["viewer", "editor", "remove"].includes(role)) return failure("Choose a valid role.");
  const client = await cloudClient(true);
  const result = await client?.rpc("co_change_member", { target_agency: agency, target_user: user, next_role: role });
  if (result?.data !== true || result.error) return failure("Could not change this teammate’s access.");
  revalidatePath("/workspace");
  return { message: "Team access updated." };
}

export async function createCloudClient(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const name = read(form, "name");
  if (!uuid.test(agency) || !name || name.length > 100) return failure("Enter a client name of up to 100 characters.");
  const client = await cloudClient(true);
  const result = await client?.from("co_clients").insert({ agency_id: agency, name }).select("id").single();
  if (!result?.data || result.error) return failure(result?.error?.code === "23505" ? "This client name already exists." : "Could not create the client.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${agency}&client=${result.data.id}`);
}

export async function addIssue(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const target = read(form, "client");
  const title = read(form, "title");
  const assignee = read(form, "assignee");
  if (!uuid.test(agency) || !uuid.test(target) || !title || title.length > 160 || (assignee && !uuid.test(assignee))) {
    return failure("Enter an issue title and a valid assignee.");
  }
  const client = await cloudClient(true);
  const result = await client?.from("co_issues").insert({ agency_id: agency, client_id: target, title, assignee_id: assignee || null });
  if (!result || result.error) return failure("Could not add the issue.");
  revalidatePath("/workspace");
  return { message: "Issue added." };
}

export async function updateIssue(_state: Result, form: FormData): Promise<Result> {
  const id = read(form, "issue");
  const agency = read(form, "agency");
  const target = read(form, "client");
  const status = read(form, "status");
  const assignee = read(form, "assignee");
  const report = read(form, "report");
  if (![id, agency, target].every((value) => uuid.test(value)) || !["open", "in_progress", "resolved"].includes(status)
    || (assignee && !uuid.test(assignee)) || (status === "resolved" && !uuid.test(report))) {
    return failure("Choose a status and attach a revision review before resolving the issue.");
  }
  const client = await cloudClient(true);
  const result = await client?.from("co_issues").update({
    status, assignee_id: assignee || null, resolution_report_id: status === "resolved" ? report : null,
  }).eq("id", id).eq("agency_id", agency).eq("client_id", target).select("id").maybeSingle();
  if (!result?.data || result.error) return failure("Could not update the issue or attach that revision review.");
  revalidatePath("/workspace");
  return { message: "Issue updated." };
}
