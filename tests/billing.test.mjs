import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createClient} from "@libsql/client";
import Stripe from "stripe";
import {applySubscription,planForSubscription,validPrice} from "../app/workspace/billing.ts";

const prices={lite:"price_lite",pro:"price_pro",ultra:"price_ultra"};
const subscription=(status="active",price="price_pro")=>({id:"sub_test",customer:"cus_test",
  metadata:{catalogops_agency:"a"},status,collection_method:"charge_automatically",
  items:{data:[{quantity:1,price:{id:price}}]}});

test("billing grants only paid, active, known single-quantity subscriptions",()=>{
  assert.equal(planForSubscription(subscription(),prices,true),"pro");
  assert.equal(planForSubscription(subscription(),prices,false),"free");
  assert.equal(planForSubscription(subscription("past_due"),prices,true),"free");
  assert.equal(planForSubscription(subscription("active","price_unknown"),prices,true),"free");
  const multi=subscription();multi.items.data[0].quantity=2;
  assert.equal(planForSubscription(multi,prices,true),"free");
  assert.equal(validPrice({active:true,currency:"usd",unit_amount:5900,type:"recurring",recurring:{interval:"month",interval_count:1}},"pro"),true);
  assert.equal(validPrice({active:true,currency:"usd",unit_amount:100,type:"recurring",recurring:{interval:"month",interval_count:1}},"pro"),false);
});

test("signed subscription updates are tenant-bound, idempotent and ordered",async t=>{
  const db=createClient({url:"file::memory:"});t.after(()=>db.close());
  await db.executeMultiple(`create table co_agencies(id text primary key);insert into co_agencies values('a'),('b');
    create table co_agency_plans(agency_id text primary key,plan text,source text,updated_at integer);
    insert into co_agency_plans values('a','free','free',0),('b','free','free',0);`);
  await db.executeMultiple(await readFile(new URL("../turso/023_billing.sql",import.meta.url),"utf8"));
  await db.execute("insert into co_billing_accounts(agency_id,customer_id) values('a','cus_test')");
  assert.equal(await applySubscription(db,"evt_one",10,subscription(),prices,true),true);
  assert.equal(await applySubscription(db,"evt_one",10,subscription("canceled"),prices,false),false);
  assert.equal(await applySubscription(db,"evt_old",9,subscription("canceled"),prices,false),false);
  assert.equal((await db.execute("select plan from co_agency_plans where agency_id='a'")).rows[0].plan,"pro");
  const other=subscription();other.metadata.catalogops_agency="b";
  assert.equal(await applySubscription(db,"evt_other",11,other,prices,true),false);
  assert.equal(await applySubscription(db,"evt_end",12,subscription("canceled"),prices,false),true);
  assert.equal((await db.execute("select plan from co_agency_plans where agency_id='a'")).rows[0].plan,"free");
  assert.equal((await db.execute("select plan from co_agency_plans where agency_id='b'")).rows[0].plan,"free");
});

test("Stripe webhook signature verification rejects modified payloads",()=>{
  const stripe=new Stripe("sk_test_fixture"),secret="whsec_fixture";
  const payload=JSON.stringify({id:"evt_fixture",object:"event",type:"customer.subscription.updated"});
  const header=stripe.webhooks.generateTestHeaderString({payload,secret});
  assert.equal(stripe.webhooks.constructEvent(payload,header,secret).id,"evt_fixture");
  assert.throws(()=>stripe.webhooks.constructEvent(payload+" ",header,secret));
});
