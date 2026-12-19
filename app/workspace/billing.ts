import Stripe from "stripe";
import type {Client} from "@libsql/client";
import {randomUUID} from "node:crypto";
import {plans,type Plan} from "../plans.ts";

export const paidPlans=["lite","pro","ultra"] as const;
export type PaidPlan=typeof paidPlans[number];
export function billingConfig(){
  const secret=process.env.STRIPE_SECRET_KEY?.trim()??"",webhook=process.env.STRIPE_WEBHOOK_SECRET?.trim()??"";
  const prices={lite:process.env.STRIPE_PRICE_LITE?.trim()??"",pro:process.env.STRIPE_PRICE_PRO?.trim()??"",ultra:process.env.STRIPE_PRICE_ULTRA?.trim()??""};
  if(!/^sk_(test|live)_[A-Za-z0-9]+$/.test(secret)||
    !/^whsec_[A-Za-z0-9]+$/.test(webhook)||Object.values(prices).some(p=>!/^price_[A-Za-z0-9]+$/.test(p))||
    new Set(Object.values(prices)).size!==3||
    (process.env.VERCEL_ENV==="production"&&!secret.startsWith("sk_live_")))return null;
  return {secret,webhook,prices,enabled:process.env.STRIPE_BILLING_ENABLED==="true",live:secret.startsWith("sk_live_")};
}
export function planForSubscription(sub:Pick<Stripe.Subscription,"status"|"items">,prices:Record<PaidPlan,string>,paid:boolean):Plan{
  if(!paid||sub.status!=="active"||sub.items.data.length!==1||sub.items.data[0].quantity!==1)return "free";
  return paidPlans.find(p=>prices[p]===sub.items.data[0].price.id)??"free";
}
export function validPrice(price:Stripe.Price,plan:PaidPlan){
  return price.active&&price.currency==="usd"&&price.unit_amount===plans[plan].price*100&&
    price.type==="recurring"&&price.recurring?.interval==="month"&&price.recurring.interval_count===1;
}
const owner=`exists(select 1 from co_members m where m.agency_id=a.agency_id and m.user_id=? and m.role='owner')`;
export function billingClient(secret:string){return new Stripe(secret,{timeout:15000,maxNetworkRetries:1});}

export async function checkout(db:Client,user:string,agency:string,plan:PaidPlan,base:string){
  const config=billingConfig();if(!config?.enabled||!paidPlans.includes(plan))throw Error("Billing unavailable.");
  const stripe=billingClient(config.secret),token=randomUUID(),now=Date.now();
  await db.execute({sql:`insert into co_billing_accounts(agency_id) select agency_id from co_members
    where agency_id=? and user_id=? and role='owner' on conflict do nothing`,args:[agency,user]});
  const claim=await db.execute({sql:`update co_billing_accounts as a set lease_token=?,lease_until=?
    where agency_id=? and lease_until<=? and ${owner} returning *`,args:[token,now+90000,agency,now,user]});
  const account=claim.rows[0];if(!account)throw Error("Billing is busy or access is denied.");
  try{
    if(account.subscription_id&&account.subscription_status!=="canceled"&&account.subscription_status!=="incomplete_expired")
      throw Error("Manage your existing subscription in the billing portal.");
    const price=await stripe.prices.retrieve(config.prices[plan]);
    if(!validPrice(price,plan)||price.livemode!==config.live)throw Error("Stripe price configuration is invalid.");
    let customer=typeof account.customer_id==="string"?account.customer_id:null;
    if(!customer){
      const created=await stripe.customers.create({metadata:{catalogops_agency:agency}},{idempotencyKey:"catalogops-customer-"+agency});
      customer=created.id;
      const saved=await db.execute({sql:"update co_billing_accounts set customer_id=? where agency_id=? and lease_token=?",args:[customer,agency,token]});
      if(saved.rowsAffected!==1)throw Error("Billing lease expired.");
    }
    if(typeof account.checkout_id==="string"){
      const existing=await stripe.checkout.sessions.retrieve(account.checkout_id);
      if(existing.status==="open"&&existing.url){
        if(account.checkout_plan===plan)return existing.url;
        await stripe.checkout.sessions.expire(existing.id);
      }
    }
    const session=await stripe.checkout.sessions.create({mode:"subscription",customer,
      line_items:[{price:price.id,quantity:1}],
      subscription_data:{metadata:{catalogops_agency:agency}},metadata:{catalogops_agency:agency},
      success_url:base+"/workspace?agency="+encodeURIComponent(agency)+"&billing=return#billing",
      cancel_url:base+"/workspace?agency="+encodeURIComponent(agency)+"&billing=canceled#billing",
      expires_at:Math.floor(Date.now()/1000)+1800},{idempotencyKey:"catalogops-checkout-"+token});
    const saved=await db.execute({sql:"update co_billing_accounts set checkout_id=?,checkout_plan=? where agency_id=? and lease_token=?",
      args:[session.id,plan,agency,token]});
    if(saved.rowsAffected!==1||!session.url)throw Error("Could not save checkout.");
    return session.url;
  }finally{await db.execute({sql:"update co_billing_accounts set lease_token=null,lease_until=0 where agency_id=? and lease_token=?",args:[agency,token]});}
}

export async function portal(db:Client,user:string,agency:string,base:string){
  const config=billingConfig();if(!config)throw Error("Billing unavailable.");
  const r=await db.execute({sql:`select customer_id from co_billing_accounts a where agency_id=? and ${owner}`,args:[agency,user]});
  const customer=r.rows[0]?.customer_id;if(typeof customer!=="string")throw Error("No billing account.");
  return (await billingClient(config.secret).billingPortal.sessions.create({customer,return_url:base+"/workspace?agency="+encodeURIComponent(agency)+"#billing"})).url;
}

export async function billingStatus(db:Client,user:string,agency:string){
  const r=await db.execute({sql:`select subscription_id,subscription_status from co_billing_accounts a
    where agency_id=? and ${owner}`,args:[agency,user]});
  const row=r.rows[0];
  return Boolean(row?.subscription_id&&!["canceled","incomplete_expired"].includes(String(row.subscription_status)));
}

export async function applySubscription(db:Client,eventId:string,eventTime:number,sub:Stripe.Subscription,prices:Record<PaidPlan,string>,paid:boolean){
  const customer=typeof sub.customer==="string"?sub.customer:sub.customer.id;
  const agency=sub.metadata.catalogops_agency;
  if(!agency||!/^sub_[A-Za-z0-9]+$/.test(sub.id))return false;
  const plan=planForSubscription(sub,prices,paid&&sub.collection_method==="charge_automatically");
  // Store the event and entitlement change in the same transaction.
  const results=await db.batch([
    {sql:`insert into co_billing_events(id,received_at) select ?,? where exists(
      select 1 from co_billing_accounts where agency_id=? and customer_id=?)
      on conflict do nothing`,args:[eventId,Date.now(),agency,customer]},
    {sql:`update co_agency_plans set plan=?,source=?,updated_at=? where agency_id=? and exists(
      select 1 from co_billing_accounts where agency_id=? and customer_id=? and last_event_at<=?
        and (subscription_id is null or subscription_id=? or subscription_status in ('canceled','incomplete_expired')))
      and changes()=1`,args:[plan,plan==="free"?"free":"billing",Date.now(),agency,agency,customer,eventTime,sub.id]},
    {sql:`update co_billing_accounts set subscription_id=?,subscription_status=?,last_event_at=?,checkout_id=null,checkout_plan=null
      where agency_id=? and customer_id=? and last_event_at<=?
      and (subscription_id is null or subscription_id=? or subscription_status in ('canceled','incomplete_expired'))
      and changes()=1`,args:[sub.id,sub.status,eventTime,agency,customer,eventTime,sub.id]},
  ],"write");
  return results[2].rowsAffected===1;
}
