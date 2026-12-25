"use client";
import { safeDigest } from "./observability";

export function ErrorRecovery({error,reset}:{error:Error & {digest?:string};reset:()=>void}) {
  const digest=safeDigest(error.digest);
  return <main style={{maxWidth:"42rem",margin:"3rem auto",padding:"1rem"}}>
    <h1>Something went wrong</h1>
    <p>Try again. If the problem continues, return to the homepage and contact your workspace administrator.</p>
    {digest&&<p>Reference: {digest}</p>}
    <div style={{display:"flex",gap:"1rem",alignItems:"center",flexWrap:"wrap"}}>
      <button onClick={reset}>Try again</button>
      <a href="/">Go to homepage</a>
    </div>
  </main>;
}
