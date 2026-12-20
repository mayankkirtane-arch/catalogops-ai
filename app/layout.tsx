import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { publicOrigin } from "./site";
import "./globals.css";

export const metadata: Metadata = {
  title: "CatalogOps AI",
  description: "Product feed auditing for Shopify and Google Shopping.",
  robots: { index: Boolean(publicOrigin()), follow: Boolean(publicOrigin()) },
};

const navigation = [
  ["/feed-checker", "Free checker"], ["/workspace", "Agency workspace"],
  ["/compare", "Verify revisions"], ["/guides", "Guides"], ["/pricing", "Pricing"],
  ["/signup", "Sign up"],
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#content">Skip to content</a>
        <header className="site-header">
          <Link className="wordmark" href="/">CatalogOps AI</Link>
          <nav className="desktop-navigation" aria-label="Main navigation">
            {navigation.map(([href,label])=><Link key={href} href={href} className={href==="/signup"?"signup-nav-link":undefined}>{label}</Link>)}
          </nav>
          <details className="mobile-navigation">
            <summary>Menu</summary>
            <nav aria-label="Mobile navigation">
              {navigation.map(([href,label])=><a key={href} href={href} className={href==="/signup"?"signup-nav-link":undefined}>{label}</a>)}
            </nav>
          </details>
        </header>
        <div id="content">{children}</div>
        <footer className="site-footer">
          <Link href="/">CatalogOps AI</Link>
          <Link href="/sample-report">Sample report</Link>
          <Link href="/agencies">Agency checker</Link>
        </footer>
      </body>
    </html>
  );
}
