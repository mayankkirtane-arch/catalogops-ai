import { pageMetadata } from "../site";
import { CookieSettingsButton } from "../help/site-tools";

export const metadata=pageMetadata("Cookie information | CatalogOps AI","Understand essential cookies and browser storage used by CatalogOps.","/cookies");

export default function Cookies() {
  return <main className="prose resource-page privacy-page"><header className="resource-heading"><h1>Cookies and site data</h1><p>Understand how CatalogOps AI stores your preferences and browser projects.</p></header>
    <section><h2>Essential cookies</h2><p>Sign-in uses session cookies to keep your account authenticated. The cookie notice stores your acknowledgment in a cookie named catalogops_cookie_notice for up to one year.</p></section>
    <section><h2>Browser storage</h2><p>Browser-only client projects can save audit history on your device. Clearing site data can remove that history. Download copies you need to keep.</p></section>
    <section><h2>Preferences</h2><p>The help assistant does not use advertising or analytics cookies. When AI help is enabled, the question and relevant public guide excerpts are sent to the AI provider. Chat messages remain in the current page session. You can manage browser cookies in your browser settings.</p><CookieSettingsButton /></section>
  </main>;
}
