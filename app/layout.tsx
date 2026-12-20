import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { publicOrigin } from "./site";
import "./globals.css";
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
        <SiteTools />
        <footer className="site-footer">
          <Wordmark />
          <Link href="/sample-report">Sample report</Link>
          <Link href="/agencies">Agency checker</Link>
          <Link href="/cookies">Cookies</Link>
          <CookieSettingsButton />
        </footer>
      </body>
    </html>
  );
}
