"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signedInWorkspace } from "./server";

type Result = { message: string; error?: boolean; code?: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const read = (form: FormData, field: string) => String(form.get(field) ?? "").trim();
const failure = (message: string): Result => ({ message, error: true });

export async function createAgency(_state: Result, form: FormData): Promise<Result> {
  const name = read(form, "name");
  if (!name || name.length > 100) return failure("Enter an agency name of up to 100 characters.");
  const workspace = await signedInWorkspace();
  const agency = await workspace?.data.createAgency(name).catch(() => null);
  if (!agency) return failure("Could not create this agency.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${agency}`);
}

export async function inviteTeammate(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const email = read(form, "email");
  const role = read(form, "role");
  if (!uuid.test(agency) || !emailPattern.test(email) || email.length > 254 || (role !== "editor" && role !== "viewer")) {
    return failure("Enter a valid email and role.");
  }
  const workspace = await signedInWorkspace();
  const code = await workspace?.data.invite(agency, email, role).catch(() => null);
  return code ? { code, message: "Share this code with the invited teammate. It expires in seven days." }
    : failure("Could not create the invitation.");
}

export async function acceptInvite(_state: Result, form: FormData): Promise<Result> {
  const token = read(form, "token");
  if (!uuid.test(token)) return failure("Enter the invitation code you received.");
  const workspace = await signedInWorkspace();
  const agency = await workspace?.data.acceptInvite(token).catch(() => null);
  if (!agency) return failure("This invitation is expired, invalid, or for a different email address.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${agency}`);
}

export async function changeMember(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const user = read(form, "user");
  const role = read(form, "role");
  if (!uuid.test(agency) || !user || user.length > 128 || (role !== "viewer" && role !== "editor" && role !== "remove")) {
    return failure("Choose a valid role.");
  }
  const workspace = await signedInWorkspace();
  if (!(await workspace?.data.changeMember(agency, user, role).catch(() => false))) return failure("Could not change this teammate’s access.");
  revalidatePath("/workspace");
  return { message: "Team access updated." };
}

export async function createCloudClient(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const name = read(form, "name");
  if (!uuid.test(agency) || !name || name.length > 100) return failure("Enter a client name of up to 100 characters.");
  const workspace = await signedInWorkspace();
  const client = await workspace?.data.createClient(agency, name).catch(() => null);
  if (!client) return failure("Could not create the client. Check the name and your agency access.");
  revalidatePath("/workspace");
  redirect(`/workspace?agency=${agency}&client=${client}`);
}

export async function addIssue(_state: Result, form: FormData): Promise<Result> {
  const agency = read(form, "agency");
  const target = read(form, "client");
  const title = read(form, "title");
  const assignee = read(form, "assignee");
  if (!uuid.test(agency) || !uuid.test(target) || !title || title.length > 160 || assignee.length > 128) {
    return failure("Enter an issue title and a valid assignee.");
  }
  const workspace = await signedInWorkspace();
  if (!(await workspace?.data.addIssue(agency, target, title, assignee || null).catch(() => false))) return failure("Could not add the issue.");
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
  if (![id, agency, target].every((value) => uuid.test(value))
    || (status !== "open" && status !== "in_progress" && status !== "resolved")
    || assignee.length > 128 || (status === "resolved" && !uuid.test(report))) {
    return failure("Choose a status and attach a revision review before resolving the issue.");
  }
  const workspace = await signedInWorkspace();
  if (!(await workspace?.data.updateIssue(id, agency, target, status, assignee || null, status === "resolved" ? report : null).catch(() => false))) {
    return failure("Could not update the issue or attach that revision review.");
  }
  revalidatePath("/workspace");
  return { message: "Issue updated." };
}
