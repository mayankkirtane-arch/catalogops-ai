"use client";
import { ErrorRecovery } from "./error-recovery";
export default function GlobalError(props:{error:Error & {digest?:string};reset:()=>void}) {
  return <html lang="en"><body><ErrorRecovery {...props}/></body></html>;
}
