import { AuthBenefits } from "../ui/auth-benefits";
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

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const config = cloudConfig();
  const query = await searchParams;
  if (config && await signedInWorkspace()) redirect("/workspace");
  return <main className="signup-page">
    <AuthBenefits mode="signup" />
    <section className="signup-card" aria-labelledby="signup-heading">
      <h2 id="signup-heading">Get started</h2><p className="auth-subtitle">Create an account with your work email.</p>
      {query.google === "error" && <p role="alert">Google sign-in wasn’t completed. Try again.</p>}
      {config ? <SignInForm mode="signup" canEmail={Boolean(config.mail)} canGoogle={Boolean(config.google)} /> : <>
        <p>Team signup is currently unavailable on this installation.</p>
        <Link className="button-link" href="/clients">Use browser-only projects</Link>
      </>}
      <p className="muted">Already have an account? <Link href="/workspace">Sign in</Link></p>
    </section>
  </main>;
}
