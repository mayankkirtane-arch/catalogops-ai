import { Icon } from "./brand";

export function AuthBenefits({mode}:{mode:"signup"|"signin"}) {
  return <div className="signup-benefits">
    <div className="auth-art" aria-hidden="true"><div className="auth-orbit"/><div className="auth-orbit auth-orbit-inner"/><div className="auth-symbol"><Icon name="compare" size={36}/></div></div>
    <h1>{mode==="signup"?"Create your agency account":"Sign in to your agency"}</h1>
    <p>{mode==="signup"?"Give your team one place to review client feeds, track fixes, and share audit reports.":"Pick up where your team left off. Use the work email associated with your agency or invitation."}</p>
    <ul>
      <li><Icon name="report" size={20}/><div><strong>Audit client feeds</strong><span>Find the affected rows and see what to fix.</span></div></li>
      <li><Icon name="compare" size={20}/><div><strong>Verify revisions</strong><span>Track which findings cleared after changes.</span></div></li>
      <li><Icon name="folder" size={20}/><div><strong>Work together</strong><span>Manage client catalogs and team access.</span></div></li>
    </ul>
  </div>;
}
