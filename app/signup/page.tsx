import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cloudConfig } from "../workspace/config";
import { SignInForm } from "../workspace/forms";
import { signedInWorkspace } from "../workspace/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create your agency account | CatalogOps AI",
  description: "Create a CatalogOps account to manage product feed audits with your agency.",
  robots: { index: false, follow: false },
};

export default async function SignupPage() {
  const configured = Boolean(cloudConfig());
  if (configured && await signedInWorkspace()) redirect("/workspace");
  return <main className="signup-page">
    <div className="signup-benefits">
      <h1>Create your agency account</h1>
      <p>Give your team one place to review client feeds, track fixes, and share audit reports.</p>
      <ul>
        <li><strong>Audit client feeds</strong><span>Find the affected CSV rows and see what to fix.</span></li>
        <li><strong>Verify revisions</strong><span>See which findings cleared after a feed update.</span></li>
        <li><strong>Work together</strong><span>Create an agency or join a team using its invitation code.</span></li>
      </ul>
    </div>
    <section className="signup-card" aria-labelledby="signup-heading">
      <h2 id="signup-heading">Get started with your work email</h2>
      {configured ? <SignInForm mode="signup" /> : <>
        <p>Team signup is currently unavailable on this installation.</p>
        <Link className="button-link" href="/clients">Use browser-only projects</Link>
      </>}
      <p className="muted">Already have an account? <Link href="/workspace">Sign in</Link></p>
    </section>
  </main>;
}
