import Link from "next/link";
import { Icon } from "../ui/brand";

type NavIcon = Parameters<typeof Icon>[0]["name"];
export type WorkspaceNavGroup = {label:string;links:{label:string;href:string;icon:NavIcon;count?:number}[]};

export function WorkspaceSidebar({agency,client,home,groups,clients=[]}:{agency?:string;client?:string;home:string;groups:WorkspaceNavGroup[];clients?:{label:string;href:string;selected:boolean}[]}) {
  return <aside className="app-sidebar">
    <Link href={home} className="sidebar-context"><span className="sidebar-avatar" aria-hidden="true">{(agency||"C").charAt(0).toUpperCase()}</span><span><strong>{agency||"Your agency"}</strong><small>{client||"CatalogOps workspace"}</small></span></Link>
    {clients.length>0&&<details className="sidebar-clients"><summary>Switch client</summary><div>{clients.map(item=><Link key={item.href} href={item.href} aria-current={item.selected?"page":undefined}>{item.label}</Link>)}</div></details>}
    <nav aria-label="Workspace navigation" className="sidebar-nav">
      {groups.map(group=><div className="sidebar-group" key={group.label}>
        <div className="sidebar-label">{group.label}</div>
        {group.links.map(item=><Link key={item.href} href={item.href} className="sidebar-link"><Icon name={item.icon} size={17}/><span>{item.label}</span>{Boolean(item.count)&&<span className="sidebar-count">{item.count}</span>}</Link>)}
      </div>)}
    </nav>
  </aside>;
}
