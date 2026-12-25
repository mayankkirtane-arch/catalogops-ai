import Link from "next/link";
import { onboardingSteps, type OnboardingState } from "./onboarding-steps";
import styles from "./workspace-onboarding.module.css";

export function WorkspaceOnboarding(state:OnboardingState) {
  const steps=onboardingSteps(state),complete=steps.filter(step=>step.done).length;
  const finished=complete===steps.length;
  return <section className={"workspace-card "+styles.panel} aria-labelledby="onboarding-title">
    <details open={!finished}>
      <summary id="onboarding-title">Workspace setup · {complete} of {steps.length} complete</summary>
      <p>{state.clientName?`Setup progress for ${state.clientName}.`:"Follow these steps to prepare your first client workspace."}</p>
      <ol className={styles.steps}>{steps.map(step=><li key={step.title}>
        <div><strong>{step.title}</strong> <span className={step.done?styles.done:styles.pending}>{step.done?"Complete":"To do"}</span></div>
        <p>{step.description}</p>
        {!step.done&&step.href&&<Link href={step.href}>Open {step.title.toLowerCase()}</Link>}
        {!step.done&&!step.href&&<small>Complete the earlier steps or ask an agency owner or editor for help.</small>}
      </li>)}</ol>
      {state.hasConnection&&<p>Store integration connected.</p>}
      {!state.hasConnection&&state.client&&state.role==="owner"&&state.agency&&
        <p>Optional: <Link href={`/workspace?agency=${encodeURIComponent(state.agency)}&client=${encodeURIComponent(state.client)}#integrations`}>Connect a store or channel</Link>.</p>}
    </details>
  </section>;
}
