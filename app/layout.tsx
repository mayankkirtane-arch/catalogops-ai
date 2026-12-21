import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { publicOrigin } from "./site";
import "./globals.css";
import { ScrollReveal } from "./ui/scroll-reveal";
import { SiteTools, CookieSettingsButton } from "./help/site-tools";
import { Geist } from "next/font/google";
import { Wordmark } from "./ui/brand";
import { SiteNavigation } from "./workspace/signup-navigation";

const geist = Geist({ subsets: ["latin"], display: "swap", variable: "--font-geist" });

export const metadata: Metadata = {
  title: "CatalogOps AI",
  description: "Product feed auditing for Shopify and Google Shopping.",
  robots: { index: Boolean(publicOrigin()), follow: Boolean(publicOrigin()) },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={geist.variable}>
      <body>
        <a className="skip-link" href="#content">Skip to content</a>
        <header className="site-header">
          <div className="site-bar"><Wordmark /><SiteNavigation /></div>
        </header>
        <div id="content" tabIndex={-1}>{children}</div>
        <ScrollReveal />
        <SiteTools />
        <footer className="site-footer">
          <div className="footer-brand"><Wordmark/><p>Catalog auditing, corrections and revision verification for commerce teams.</p></div>
          <nav aria-label="Product tools"><strong>Product</strong><Link href="/feed-checker">Free checker</Link><Link href="/agencies">Agency checker</Link><Link href="/compare">Verify revisions</Link><Link href="/workspace">Agency workspace</Link></nav>
          <nav aria-label="Resources"><strong>Resources</strong><Link href="/guides">Feed guides</Link><Link href="/sample-report">Sample report</Link><Link href="/pricing">Pricing</Link></nav>
          <nav aria-label="Privacy"><strong>Privacy</strong><Link href="/cookies">Cookies</Link><CookieSettingsButton/></nav>
        </footer>
      </body>
    </html>
  );
}
