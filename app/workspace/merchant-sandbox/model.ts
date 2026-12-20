export type Scenario = "normal" | "denied" | "limited";
export type Stage = "empty" | "synced" | "proposed" | "approved" | "published" | "verified";
export type Listing = { offerId: string; title: string; sourceTitle: string; issues: string[] };
export type Sandbox = { stage: Stage; scenario: Scenario; listings: Listing[]; message: string };

export function initialSandbox(scenario: Scenario = "normal"): Sandbox {
  return { stage: "empty", scenario, listings: [], message: "" };
}

// Synthetic fixtures only. No network requests, credentials or live catalog writes.
export function syncSandbox(state: Sandbox): Sandbox {
  if (state.scenario === "denied") return { ...initialSandbox(state.scenario), message: "Simulated HTTP 403: account access denied." };
  if (state.scenario === "limited") return { ...initialSandbox(state.scenario), message: "Simulated HTTP 429: rate limit reached." };
  return { ...state, stage: "synced", message: "Synthetic Merchant snapshot loaded.", listings: [
    { offerId: "demo-charger", title: "", sourceTitle: "Wireless Desk Charger", issues: ["Missing title"] },
    { offerId: "demo-cable", title: "USB-C Cable", sourceTitle: "USB-C Cable", issues: [] },
  ] };
}

export function advanceSandbox(state: Sandbox, action: "propose" | "approve" | "publish" | "verify"): Sandbox {
  if (action === "propose" && state.stage === "synced" && state.listings.some(item => item.issues.length))
    return { ...state, stage: "proposed", message: "Proposed titles match the synthetic source." };
  if (action === "approve" && state.stage === "proposed")
    return { ...state, stage: "approved", message: "Simulated reviewer approved the proposal." };
  if (action === "publish" && state.stage === "approved")
    return { ...state, stage: "published", listings: state.listings.map(item => item.issues.length ? { ...item, title: item.sourceTitle, issues: [] } : item), message: "Synthetic provider updated. No Google request was sent." };
  if (action === "verify" && state.stage === "published" && state.listings.every(item => item.title === item.sourceTitle && !item.issues.length))
    return { ...state, stage: "verified", message: "Synthetic read-back verified the corrected listings." };
  return state;
}
