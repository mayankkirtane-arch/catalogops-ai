import type { Client, InArgs, InStatement } from "@libsql/client";

export type Role = "owner" | "editor" | "viewer";
export type Account = { id: string; email: string; emailVerified: boolean };
type Project = { agency_id: string; id: string; name: string };
type ReportKind = "audit" | "revision";
type ReportInput = { id: string; clientId: string; kind: ReportKind; source: string; metrics: { label: string; value: number }[]; csv: string };
type IssueStatus = "open" | "in_progress" | "resolved";

function member(agency: string, roles?: "write" | "owner") {
  return `exists(select 1 from co_members m where m.agency_id=${agency} and m.user_id=?${roles === "owner"
    ? " and m.role='owner'" : roles === "write" ? " and m.role in ('owner','editor')" : ""})`;
}

export function workspaceData(db: Client, user: Account) {
  const uid = user.id;
  const query = async <T>(sql: string, args: InArgs = []) =>
    (await db.execute({ sql, args })).rows as unknown as T[];
  const write = (sql: string, args: InArgs) => db.execute({ sql, args });
  const changed = async (sql: string, args: InArgs) => (await write(sql, args)).rowsAffected > 0;
  const assigned = "(? is null or exists(select 1 from co_members where agency_id=? and user_id=? and role in ('owner','editor')))";

  return {
    agencies: () => query<{id: string; name: string; role: Role}>(
      "select a.id,a.name,m.role from co_agencies a join co_members m on a.id=m.agency_id where m.user_id=? order by a.name", [uid]),

    clients: (agency: string) => query<Project>(
      `select id,name,agency_id from co_clients c where c.agency_id=? and ${member("c.agency_id")} order by name limit 100`, [agency,uid]),

    team: (agency: string) => query<{ user_id: string; email: string; role: Role }>(
      `select m.user_id,u.email,m.role from co_members m join user u on u.id=m.user_id
        where m.agency_id=? and ${member("m.agency_id")} order by u.email`, [agency,uid]),

    reports: (agency: string, client: string) => query<{ id: string; kind: ReportKind; source: string; created_at: string }>(
      `select id,kind,source,created_at from co_reports r where r.agency_id=? and r.client_id=? and ${member("r.agency_id")}
        order by created_at desc limit 50`, [agency,client,uid]),

    issues: (agency: string, client: string, focusedIssue = "") => query<{ id: string; title: string; status: IssueStatus; assignee_id: string | null; resolution_report_id: string | null; feed_monitor_id: string | null; feed_offer_key: string | null; feed_error: string | null; feed_failed_at: number | null; feed_recovered_at: number | null }>(
      `select id,title,status,assignee_id,resolution_report_id,feed_monitor_id,feed_offer_key,feed_error,feed_failed_at,feed_recovered_at from co_issues i where i.agency_id=? and i.client_id=?
        and ${member("i.agency_id")} order by (i.id=?) desc, created_at desc limit 50`, [agency,client,uid,focusedIssue]),

    async offerIssue(agency: string, client: string, id: string) {
      const [issue] = await query<{ id: string; title: string; feed_offer_key: string; feed_rule: string; feed_profile: string; feed_error: string; status: IssueStatus }>(
        `select id,title,feed_offer_key,feed_rule,feed_profile,feed_error,status from co_issues i
         where i.agency_id=? and i.client_id=? and i.id=? and i.feed_offer_key is not null and ${member("i.agency_id")}`,
        [agency,client,id,uid]);
      return issue ?? null;
    },

    unresolvedIssues: (agency: string) => query<{
      id: string; client_id: string; client_name: string; title: string;
      status: Exclude<IssueStatus, "resolved">; feed_offer_key: string | null; feed_error: string | null; assignee: string | null; assignee_id: string | null;
    }>(
      `select i.id, i.client_id, c.name as client_name, i.title, i.status, i.feed_offer_key, i.feed_error, u.email as assignee, m.user_id as assignee_id
       from co_issues i
       join co_clients c on c.agency_id=i.agency_id and c.id=i.client_id
       left join co_members m on m.agency_id=i.agency_id and m.user_id=i.assignee_id
       left join user u on u.id=m.user_id
       where i.agency_id=? and i.status in ('open','in_progress') and ${member("i.agency_id")}
       order by i.created_at desc, i.id`, [agency,uid]),

    async createAgency(name: string) {
      if (!user.emailVerified) throw new Error("Verify your email first.");
      const id = crypto.randomUUID();
      const statements: InStatement[] = [
        { sql: "insert into co_agencies(id,name) values(?,?)", args: [id,name] },
        { sql: "insert into co_members(agency_id,user_id,role) values(?,?,'owner')", args: [id,uid] },
      ];
      await db.batch(statements, "write");
      return id;
    },

    async invite(agency: string, email: string, role: "editor" | "viewer") {
      const token = crypto.randomUUID();
      const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
      const saved = await changed(`insert into co_invites(token,agency_id,email,role,expires_at)
        select ?,?,?,?,? where ${member("?", "owner")}
        on conflict(agency_id,email) do update set token=excluded.token,role=excluded.role,expires_at=excluded.expires_at`,
        [token,agency,email.toLowerCase(),role,expiresAt,agency,uid]);
      return saved ? token : null;
    },

    async acceptInvite(token: string) {
      if (!user.emailVerified) return null;
      const criteria = [token,user.email.toLowerCase(),Date.now()];
      const [, consumed] = await db.batch([
        { sql: `insert into co_members(agency_id,user_id,role) select agency_id,?,role from co_invites
            where token=? and email=? and expires_at>? on conflict do nothing`, args: [uid,...criteria] },
        { sql: "delete from co_invites where token=? and email=? and expires_at>? returning agency_id", args: criteria },
      ], "write");
      const agency = consumed.rows[0]?.agency_id;
      return typeof agency === "string" ? agency : null;
    },

    async changeMember(agency: string, targetUser: string, role: "viewer" | "editor" | "remove") {
      if (role !== "remove") {
        return changed(`update co_members set role=? where agency_id=? and user_id=? and role<>'owner'
          and ${member("?", "owner")}`, [role,agency,targetUser,agency,uid]);
      }
      const [, removed] = await db.batch([
        { sql: `delete from co_invites where agency_id=? and email=(select lower(email) from user where id=?)
            and exists(select 1 from co_members where agency_id=? and user_id=? and role<>'owner') and ${member("?", "owner")}`,
          args: [agency,targetUser,agency,targetUser,agency,uid] },
        { sql: `delete from co_members where agency_id=? and user_id=? and role<>'owner' and ${member("?", "owner")}`,
          args: [agency,targetUser,agency,uid] },
      ], "write");
      return removed.rowsAffected > 0;
    },

    async createClient(agency: string, name: string) {
      const id = crypto.randomUUID();
      const permitted = await changed(`insert into co_clients(id,agency_id,name) select ?,?,? where ${member("?", "write")}`,
        [id,agency,name,agency,uid]);
      return permitted ? id : null;
    },

    saveTargets: () => query<Project & { agency: string }>(
      `select c.id,c.agency_id,c.name,a.name agency from co_clients c join co_agencies a on a.id=c.agency_id
        where ${member("c.agency_id", "write")} order by a.name,c.name limit 200`, [uid]),

    async saveReport(report: ReportInput) {
      const [item] = await query<{agency_id: string}>(`insert into co_reports(id,agency_id,client_id,kind,source,metrics,csv,created_by)
        select ?,c.agency_id,c.id,?,?,?,?,? from co_clients c where c.id=? and ${member("c.agency_id", "write")}
        on conflict(id) do nothing returning agency_id`,
        [report.id,report.kind,report.source,JSON.stringify(report.metrics),report.csv,uid,report.clientId,uid]);
      if (item) return item.agency_id;
      const [existing] = await query<{agency_id: string}>(`select agency_id from co_reports r where id=? and client_id=? and created_by=?
        and ${member("r.agency_id", "write")}`, [report.id,report.clientId,uid,uid]);
      return existing?.agency_id ?? null;
    },

    async download(id: string) {
      const [report] = await query<{csv: string; kind: ReportKind}>(`select csv,kind from co_reports r where id=? and ${member("r.agency_id")}`, [id,uid]);
      return report ?? null;
    },

    addIssue: (agency: string, client: string, title: string, assignee: string | null) => changed(
      `insert into co_issues(id,agency_id,client_id,title,assignee_id,activity_actor_id) select ?,?,?,?,?,?
        where ${member("?", "write")} and ${assigned} and exists(select 1 from co_clients where agency_id=? and id=?)`,
      [crypto.randomUUID(),agency,client,title,assignee,uid,agency,uid,assignee,agency,assignee,agency,client]),

    updateIssue: (id: string, agency: string, client: string, status: IssueStatus, assignee: string | null, report: string | null) => changed(
      `update co_issues set status=?,assignee_id=?,resolution_report_id=?,activity_actor_id=? where id=? and agency_id=? and client_id=?
        and ${member("co_issues.agency_id", "write")} and ${assigned}
        and (feed_monitor_id is null or (status <> 'resolved' and ? <> 'resolved'))
        and (? is null or exists(select 1 from co_reports r where r.id=? and r.agency_id=? and r.client_id=? and r.kind='revision'))`,
      [status,assignee,report,uid,id,agency,client,uid,assignee,agency,assignee,status,report,report,agency,client]),
  };
}
