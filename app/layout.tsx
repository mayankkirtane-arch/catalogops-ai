import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { publicOrigin } from "./site";
import "./globals.css";
import { SiteTools, CookieSettingsButton } from "./help/site-tools";
import { SignupNavigation } from "./workspace/signup-navigation";

export const metadata: Metadata = {
  title: "CatalogOps AI",
  description: "Product feed auditing for Shopify and Google Shopping.",
  robots: { index: Boolean(publicOrigin()), follow: Boolean(publicOrigin()) },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#content">Skip to content</a>
        <header className="site-header">
          <Link className="wordmark" href="/">CatalogOps AI</Link>
          <nav aria-label="Main navigation">
            <Link href="/feed-checker">Free checker</Link>
            <Link href="/workspace">Agency workspace</Link>
            <Link href="/compare">Verify revisions</Link>
            <Link href="/guides">Guides</Link>
            <Link href="/pricing">Pricing</Link>
            <SignupNavigation />
          </nav>
        </header>
        <div id="content">{children}</div>
        <SiteTools />
        <footer className="site-footer">
          <Link href="/">CatalogOps AI</Link>
          <Link href="/sample-report">Sample report</Link>
          <Link href="/agencies">Agency checker</Link>
          <Link href="/cookies">Cookies</Link>
          <CookieSettingsButton />
        </footer>
      </body>
    </html>
  );
}
