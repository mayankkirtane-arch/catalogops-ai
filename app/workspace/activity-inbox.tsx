import Link from "next/link";
import { WorkspaceForm } from "./forms";
import { markActivityRead, markAllActivityRead } from "./actions";
import type { ActivityEvent, ActivityFilter } from "./activity-data";

const categories: { value: ActivityFilter; label: string }[] = [
  {value:"all",label:"All activity"},{value:"feed",label:"Feed checks"},
  {value:"store",label:"Store connections"},{value:"catalog",label:"Catalog changes"},
  {value:"review",label:"Reviews"},{value:"issue",label:"Issues"},{value:"report",label:"Reports"},
];
function eventUrl(agency:string,event:ActivityEvent){
  if(!event.client_id)return `/workspace?agency=${agency}`;
  if(event.category==="catalog"||event.category==="review")return `/workspace/catalog?agency=${agency}&client=${event.client_id}#review`;
  if(event.category==="feed")return `/workspace?agency=${agency}&client=${event.client_id}#monitoring`;
  if(event.category==="store")return `/workspace?agency=${agency}&client=${event.client_id}#integrations`;
  if(event.category==="issue")return `/workspace?agency=${agency}&client=${event.client_id}#issues`;
  return `/workspace?agency=${agency}&client=${event.client_id}#reports`;
}
const date=(value:number)=>new Date(value).toISOString().slice(0,16).replace("T"," ")+" UTC";

export function ActivityInbox({agency,client,events,unread,filter,unreadOnly}:{
  agency:string;client:string|undefined;events:ActivityEvent[];unread:number;filter:ActivityFilter;unreadOnly:boolean;
}){
  return <section id="activity" className="workspace-card activity-inbox">
    <div className="activity-heading">
      <div><h2>Activity inbox</h2><p>{unread} unread · showing up to 50 newest events</p></div>
      {unread>0&&<WorkspaceForm action={markAllActivityRead} label="Mark all read"><input type="hidden" name="agency" value={agency}/></WorkspaceForm>}
    </div>
    <form method="get" className="activity-filters">
      <input type="hidden" name="agency" value={agency}/>{client&&<input type="hidden" name="client" value={client}/>}
      <label>Category<select name="activity" defaultValue={filter}>{categories.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label>Read status<select name="activityStatus" defaultValue={unreadOnly?"unread":"all"}><option value="all">All</option><option value="unread">Unread only</option></select></label>
      <button type="submit">Filter activity</button>
    </form>
    {events.length===0?<p>{unreadOnly?"You have no unread activity for this filter.":"No activity yet. Feed checks, catalog reviews, store syncs and issue updates will appear here."}</p>:
      <ul className="activity-list">{events.map(event=><li key={event.id} className={event.is_read?"activity-item":"activity-item activity-unread"}>
        <div className="activity-copy">
          <span className="activity-category">{event.category}</span>
          <Link href={eventUrl(agency,event)}><strong>{event.title}</strong></Link>
          {event.client_name&&<p className="muted">{event.client_name}</p>}
          {event.detail&&<p>{event.detail}</p>}
          <p className="activity-meta">{event.actor?`By ${event.actor} · `:""}{date(event.created_at)}{event.is_read?" · Read":" · Unread"}</p>
        </div>
        {!event.is_read&&<WorkspaceForm action={markActivityRead} label="Mark read"><input type="hidden" name="agency" value={agency}/><input type="hidden" name="event" value={event.id}/></WorkspaceForm>}
      </li>)}</ul>}
  </section>;
}
