"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function SignupNavigation() {
  const pathname=usePathname();
  // Workspace pages already provide the appropriate sign-in or account controls.
  if(pathname==="/workspace"||pathname.startsWith("/workspace/"))return null;
  return <Link className="signup-nav-link" href="/signup">Sign up</Link>;
}
