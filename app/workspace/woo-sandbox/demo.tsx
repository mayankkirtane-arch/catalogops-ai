"use client";
import { useState } from "react";
import Link from "next/link";

const samples=[
  {sku:"WOO-101",name:"Desk lamp",price:"29.00",stock:"In stock"},
  {sku:"WOO-102-BL",name:"Canvas bag · Blue",price:"18.00",stock:"In stock"},
  {sku:"WOO-102-RD",name:"Canvas bag · Red",price:"18.00",stock:"Out of stock"}
];
export function WooDemo({backHref}:{backHref:string}){
  const [step,setStep]=useState(0);
  return <section className="workspace-card" style={{maxWidth:820,margin:"3rem auto"}}>
    <Link href={backHref}>Back to integrations</Link>
    <p className="muted">Development preview · Synthetic data only</p>
    <h1>WooCommerce connection demo</h1>
    <p>Explore a read-only store connection, product sync and draft preview. No store credentials are used and nothing is published.</p>
    <div style={{display:"flex",gap:".6rem",flexWrap:"wrap",margin:"1rem 0"}}>
      <button disabled={step!==0} onClick={()=>setStep(1)}>1. Simulate approval</button>
      <button disabled={step!==1} onClick={()=>setStep(2)}>2. Sync products</button>
      <button disabled={step!==2} onClick={()=>setStep(3)}>3. Preview draft</button>
      <button onClick={()=>setStep(0)}>Reset</button>
    </div>
    <p role="status">{["Waiting for simulated store approval.","Read-only access approved in the demo.","Demo products and variations synced.","Draft preview ready. The store remains unchanged."][step]}</p>
    {step>=2&&<><h2>{step===3?"Draft preview":"Synced sample products"}</h2>
      <div style={{overflowX:"auto"}}><table><thead><tr><th>SKU</th><th>Product</th><th>Price (USD)</th><th>Stock</th></tr></thead>
      <tbody>{samples.map(p=><tr key={p.sku}><td>{p.sku}</td><td>{p.name}</td><td>{p.price}</td><td>{p.stock}</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
