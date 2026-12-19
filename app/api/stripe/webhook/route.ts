import {billingClient,billingConfig,applySubscription} from "../../../workspace/billing";
import {cloudServer} from "../../../workspace/server";
import type Stripe from "stripe";

export const runtime="nodejs";
export async function POST(request:Request){
  const config=billingConfig(),db=cloudServer()?.db,signature=request.headers.get("stripe-signature");
  if(!config||!db)return new Response(null,{status:503});
  if(!signature)return new Response(null,{status:400});
  const reader=request.body?.getReader();if(!reader)return new Response(null,{status:400});
  const chunks:Uint8Array[]=[];let size=0;
  try{
    for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;
      if(size>1048576){await reader.cancel();return new Response(null,{status:413});}chunks.push(part.value);}
  }catch{return new Response(null,{status:400});}
  const stripe=billingClient(config.secret);let event:Stripe.Event;
  try{event=stripe.webhooks.constructEvent(Buffer.concat(chunks),signature,config.webhook);}
  catch{return new Response(null,{status:400});}
  if(event.livemode!==config.live)return new Response(null,{status:400});
  try{
    let id:string|undefined;
    if(["customer.subscription.created","customer.subscription.updated","customer.subscription.deleted",
      "customer.subscription.paused","customer.subscription.resumed"].includes(event.type))id=(event.data.object as Stripe.Subscription).id;
    else if(["invoice.paid","invoice.payment_failed"].includes(event.type)){
      const sub=(event.data.object as Stripe.Invoice).parent?.subscription_details?.subscription;
      id=typeof sub==="string"?sub:sub?.id;
      if(!id)return new Response(null,{status:200});
    }else return new Response(null,{status:200});
    if(!/^sub_[A-Za-z0-9]+$/.test(id))return new Response(null,{status:400});
    // Read the current state to avoid replaying stale subscription snapshots.
    const subscription=await stripe.subscriptions.retrieve(id,{expand:["latest_invoice"]});
    if(subscription.livemode!==config.live)return new Response(null,{status:400});
    const invoice=subscription.latest_invoice;
    const paid=typeof invoice==="object"&&invoice!==null&&invoice.status==="paid";
    await applySubscription(db,event.id,event.created,subscription,config.prices,paid);
    return new Response(null,{status:200});
  }catch{return new Response(null,{status:500});}
}
