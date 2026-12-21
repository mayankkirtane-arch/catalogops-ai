import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./brand";

const tools = [
  {href:"/feed-checker",label:"Free checker",icon:"report"},
  {href:"/agencies",label:"Agency audit",icon:"folder"},
  {href:"/compare",label:"Compare feeds",icon:"compare"},
  {href:"/clients",label:"Client projects",icon:"folder"},
] as const;

export function ToolHeader({active,title,description,children}:{active:string;title:string;description:string;children?:ReactNode}) {
  return <>
    <nav className="tool-nav workspace-nav" aria-label="Agency tools">
      {tools.map(item=><Link key={item.href} href={item.href} aria-current={item.href===active?"page":undefined}><Icon name={item.icon} size={16}/>{item.label}</Link>)}
      <Link className="tool-shared-link" href="/workspace">Shared workspace <Icon name="arrow" size={16}/></Link>
    </nav>
    <header className="tool-heading">
      <div><h1>{title}</h1><p>{description}</p></div>
      {children&&<div className="tool-heading-actions">{children}</div>}
    </header>
  </>;
}
