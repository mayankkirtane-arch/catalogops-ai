import {billingConfig,paidPlans} from "./billing";
import {startCheckout,openBillingPortal} from "./billing-actions";
import {plans} from "../plans";
import Link from "next/link";

export function BillingPanel({agency,owner,source,status,hasSubscription}:{
  agency:string;owner:boolean;source:string;status?:string;hasSubscription:boolean;
}){
  const config=billingConfig();
  return <section className="workspace-card" id="billing"><h2>Billing</h2>
    {status==="return"&&<p role="status">Checkout returned. Your plan updates after Stripe confirms the subscription.</p>}
    {status==="canceled"&&<p role="status">Checkout canceled.</p>}
    {status==="error"&&<p role="alert">Billing could not be opened. Check your access or existing subscription and retry.</p>}
    {owner&&hasSubscription&&config?<form action={openBillingPortal.bind(null,agency)}><button>Manage billing</button></form>:
      !config?.enabled?<p>Subscription checkout is not open yet.</p>:owner&&<>
      {source==="preview"&&<p>Your current plan is a complimentary development preview.</p>}
      <div>{paidPlans.map(p=><form key={p} action={startCheckout.bind(null,agency,p)}>
          <button>Subscribe to {plans[p].name} · ${plans[p].price}/month</button></form>)}</div>
      <p>Payment and cancellation are managed securely by Stripe. <Link href="/pricing">Compare plans</Link></p>
    </>}
  </section>;
}
