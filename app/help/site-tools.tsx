"use client";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Icon } from "../ui/brand";
import styles from "./site-tools.module.css";

type Source={id:string;title:string;href:string};
type Message={role:"user"|"assistant";text:string;sources?:Source[]};
let preferencesOpen=false;
const eventName="catalogops-cookie-settings";
function subscribe(callback:()=>void) {
  window.addEventListener(eventName,callback);
  return ()=>window.removeEventListener(eventName,callback);
}
function snapshot() {
  if(preferencesOpen)return "settings";
  return document.cookie.split(";").some(v=>v.trim()==="catalogops_cookie_notice=1")?"saved":"notice";
}
function updatePreferences(open:boolean) {
  preferencesOpen=open;
  window.dispatchEvent(new Event(eventName));
}
function acceptEssential() {
  document.cookie="catalogops_cookie_notice=1; Path=/; Max-Age=31536000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");
  updatePreferences(false);
}
export function CookieSettingsButton() {
  return <button className={styles.linkButton} type="button" onClick={()=>updatePreferences(true)}>Cookie settings</button>;
}

export function SiteTools() {
  const cookie=useSyncExternalStore(subscribe,snapshot,()=>"saved");
  const [open,setOpen]=useState(false);
  const [question,setQuestion]=useState("");
  const [messages,setMessages]=useState<Message[]>([]);
  const [context,setContext]=useState<{topicId:string;step:number}>();
  const [busy,setBusy]=useState(false);
  async function ask(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text=question.trim();
    if(!text||busy)return;
    setMessages(m=>[...m,{role:"user" as const,text}].slice(-20));setQuestion("");setBusy(true);
    try {
      const response=await fetch("/api/help",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({question:text,previous:context?.topicId,step:context?.step})});
      if(!response.ok)throw Error("Unavailable");
      const result=await response.json() as {answer:string;sources:Source[];context?:{topicId:string;step:number}};
      if(typeof result.answer!=="string"||!Array.isArray(result.sources))throw Error("Invalid response");
      setMessages(m=>[...m,{role:"assistant" as const,text:result.answer,sources:result.sources}].slice(-20));
      setContext(result.context && typeof result.context.topicId==="string" && Number.isSafeInteger(result.context.step) ? result.context : undefined);
    } catch {
      setMessages(m=>[...m,{role:"assistant" as const,text:"Help is temporarily unavailable. Visit the guides at /guides."}].slice(-20));
    } finally {setBusy(false);}
  }
  return <div className={styles.dock}>
    {open && <aside className={styles.chat} aria-label="CatalogOps help" onKeyDown={e=>{if(e.key==="Escape")setOpen(false);}}>
      <header><strong>CatalogOps help</strong><button type="button" onClick={()=>setOpen(false)} aria-label="Close help">Close</button></header>
      <p className={styles.note}>Answers use public site guides. Questions may be sent to the AI provider when enabled. Avoid sharing secrets or private data.</p>
      <div className={styles.messages} role="log" aria-live="polite">
        {!messages.length&&<p>Ask about CSV checks, monitoring, integrations or your workspace. After an answer, ask for steps or say “next”.</p>}
        {messages.map((m,i)=><div key={i} className={m.role==="user"?styles.user:styles.answer}>
          <strong>{m.role==="user"?"You":"Help"}</strong><p>{m.text}</p>
          {m.sources?.map(s=><a key={s.id} href={s.href}>{s.title}</a>)}
        </div>)}
        {busy&&<p>Finding an answer…</p>}
      </div>
      <form onSubmit={ask}><label htmlFor="catalogops-help-question">Your question</label>
        <input id="catalogops-help-question" autoFocus value={question} onChange={e=>setQuestion(e.target.value)} maxLength={500} placeholder="How do I check a CSV?" required/>
        <button disabled={busy||!question.trim()} type="submit">Ask</button>
      </form>
    </aside>}
    <button className={styles.launch} type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Icon name={open?"close":"chat"} size={19}/><span>{open?"Close help":"Ask CatalogOps"}</span></button>
    {cookie!=="saved"&&<section className={styles.notice} aria-label="Cookie preferences">
      <strong>{cookie==="settings"?"Cookie settings":"Cookies and site data"}</strong>
      <p>We use essential cookies for sign-in and to remember this notice. Browser projects use local storage.</p>
      <div><a href="/cookies">Cookie details</a><button type="button" onClick={acceptEssential}>Essential cookies only</button>
        {cookie==="settings"&&<button type="button" onClick={()=>updatePreferences(false)}>Close settings</button>}</div>
    </section>}
  </div>;
}
