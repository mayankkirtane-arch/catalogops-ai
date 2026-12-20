"use client";
import { ErrorRecovery } from "../error-recovery";
export default function WorkspaceError(props:{error:Error & {digest?:string};reset:()=>void}) {
  return <ErrorRecovery {...props}/>;
}
