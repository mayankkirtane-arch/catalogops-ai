"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "../ui/brand";

const links = [
  ["/feed-checker", "Free checker"], ["/compare", "Verify revisions"],
  ["/guides", "Guides"], ["/pricing", "Pricing"], ["/workspace", "Agency workspace"],
] as const;

export function SiteNavigation() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const active = (href:string) => pathname === href || pathname.startsWith(href + "/");
  return <nav aria-label="Main navigation" className="main-nav"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (open && event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
    <button className="menu-toggle outline-button" type="button" ref={toggle} aria-expanded={open}
      aria-controls="main-links" onClick={() => setOpen(!open)}>
      <Icon name={open ? "close" : "menu"} /> Menu
    </button>
    <div className="main-links" id="main-links" data-open={open} onClick={event => {
      if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
    }}>
      {links.map(([href,label]) => <Link key={href} href={href}
        aria-current={active(href) ? "page" : undefined}>{label}</Link>)}
      {!active("/workspace") && !active("/signup") &&
        <Link className="signup-nav-link" href="/signup">Sign up <Icon name="arrow" size={16}/></Link>}
    </div>
  </nav>;
}
