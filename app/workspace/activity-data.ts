import type { Client } from "@libsql/client";

export type ActivityFilter = "all" | "feed" | "store" | "catalog" | "review" | "issue" | "report";
export type ActivityEvent = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  category: Exclude<ActivityFilter,"all">;
  event_type: string;
  title: string;
  detail: string;
  actor: string | null;
  created_at: number;
  is_read: number;
};

const member = (agency: string) =>
  `exists(select 1 from co_members m where m.agency_id=${agency} and m.user_id=?)`;

export function activityData(db: Client, userId: string) {
  return {
    async list(agency: string, filter: ActivityFilter = "all", unreadOnly = false) {
      const safeFilter: ActivityFilter = ["all","feed","store","catalog","review","issue","report"].includes(filter) ? filter : "all";
      const result = await db.execute({
        sql: `select e.id,e.client_id,c.name client_name,e.category,e.event_type,e.title,e.detail,
            u.email actor,e.created_at,case when r.event_id is null then 0 else 1 end is_read
          from co_activity_events e
          left join co_clients c on c.agency_id=e.agency_id and c.id=e.client_id
          left join user u on u.id=e.actor_id
          left join co_activity_reads r on r.event_id=e.id and r.user_id=?
          where e.agency_id=? and ${member("e.agency_id")}
            and (?='all' or e.category=?) and (?=0 or r.event_id is null)
          order by e.created_at desc,e.id desc limit 50`,
        args: [userId, agency, userId, safeFilter, safeFilter, Number(unreadOnly)],
      });
      return result.rows as unknown as ActivityEvent[];
    },

    async unreadCount(agency: string) {
      const result = await db.execute({
        sql: `select count(*) total from co_activity_events e where e.agency_id=?
          and ${member("e.agency_id")}
          and not exists(select 1 from co_activity_reads r where r.event_id=e.id and r.user_id=?)`,
        args: [agency,userId,userId],
      });
      return Number(result.rows[0]?.total ?? 0);
    },

    async markRead(agency: string, eventId: string) {
      const result = await db.execute({
        sql: `insert into co_activity_reads(event_id,user_id,read_at)
          select e.id,?,? from co_activity_events e where e.id=? and e.agency_id=?
            and ${member("e.agency_id")}
          on conflict(event_id,user_id) do update set read_at=excluded.read_at`,
        args: [userId,Date.now(),eventId,agency,userId],
      });
      return result.rowsAffected === 1;
    },

    async markAllRead(agency: string) {
      const now = Date.now();
      const result = await db.execute({
        sql: `insert into co_activity_reads(event_id,user_id,read_at)
          select e.id,?,? from co_activity_events e where e.agency_id=?
            and ${member("e.agency_id")}
            and not exists(select 1 from co_activity_reads r where r.event_id=e.id and r.user_id=?)
          on conflict(event_id,user_id) do nothing`,
        args: [userId,now,agency,userId,userId],
      });
      return result.rowsAffected;
    },
  };
}
