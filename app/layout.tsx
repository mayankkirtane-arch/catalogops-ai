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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#content">Skip to content</a>
        <header className="site-header">
          <Link className="wordmark" href="/">CatalogOps AI</Link>
          <nav aria-label="Main navigation">
            <Link href="/feed-checker">Free checker</Link>
            <Link href="/paid-audit">Paid audit</Link>
            <Link href="/agencies">For agencies</Link>
            <Link href="/guides">Guides</Link>
          </nav>
        </header>
        <div id="content">{children}</div>
        <footer className="site-footer">
          <Link href="/">CatalogOps AI</Link>
          <Link href="/sample-report">Sample report</Link>
          <Link href="/paid-audit">Request an audit</Link>
        </footer>
      </body>
    </html>
  );
}
