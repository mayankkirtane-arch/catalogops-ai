"use client";

import { useState } from "react";
import Link from "next/link";
import { advanceSandbox, initialSandbox, syncSandbox, type Scenario } from "./model";

const steps = ["synced", "proposed", "approved", "published", "verified"];

export function MerchantSandbox({ backHref }: { backHref: string }) {
  const [state, setState] = useState(initialSandbox);
  const [scenario, setScenario] = useState<Scenario>("normal");
  const step = steps.indexOf(state.stage);
  return <section className="workspace-card" style={{maxWidth: 820, margin: "3rem auto"}}>
    <Link href={backHref}>Back to integrations</Link>
    <p className="muted">Development preview · Synthetic data only</p>
    <h1>Merchant Center simulator</h1>
    <p>Explore the catalog workflow without a Google account, real credentials or live product changes. This session resets when you reload.</p>
    <label>Provider response <select value={scenario} onChange={event => { const next = event.target.value as Scenario; setScenario(next); setState(initialSandbox(next)); }}>
      <option value="normal">Successful sync</option><option value="denied">Access denied (403)</option><option value="limited">Rate limited (429)</option>
    </select></label>
    <div style={{display: "flex", flexWrap: "wrap", gap: ".6rem", margin: "1rem 0"}}>
      <button type="button" disabled={state.stage !== "empty"} onClick={() => setState(syncSandbox({ ...state, scenario }))}>1. Sync</button>
      <button type="button" disabled={state.stage !== "synced"} onClick={() => setState(advanceSandbox(state, "propose"))}>2. Propose fix</button>
      <button type="button" disabled={state.stage !== "proposed"} onClick={() => setState(advanceSandbox(state, "approve"))}>3. Simulate approval</button>
      <button type="button" disabled={state.stage !== "approved"} onClick={() => setState(advanceSandbox(state, "publish"))}>4. Simulate publish</button>
      <button type="button" disabled={state.stage !== "published"} onClick={() => setState(advanceSandbox(state, "verify"))}>5. Verify</button>
      <button type="button" onClick={() => setState(initialSandbox(scenario))}>Reset</button>
    </div>
    <p role="status">{state.message || "Choose a response and start a simulated sync."}</p>
    {step >= 0 && <div><h2>Synthetic listings</h2><ul>{state.listings.map(item => <li key={item.offerId}>
      <strong>{item.offerId}</strong> · {item.title || "(missing title)"} · {item.issues.join(", ") || "No issues"}
      {step === 1 && item.issues.length > 0 && <p>Proposed title: {item.sourceTitle}</p>}
    </li>)}</ul></div>}
  </section>;
}
