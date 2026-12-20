"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
  const launcher=useRef<HTMLButtonElement>(null);
  const history=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(open && history.current) history.current.scrollTop=history.current.scrollHeight;
  },[open,messages,busy]);
  function close() {
    setOpen(false);
    requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));
  }
  async function ask(value:string) {
    const text=value.trim();
    if(!text||busy)return;
    input.current?.focus({preventScroll:true});
    setMessages(m=>[...m,{role:"user" as const,text}].slice(-20));
    if(value===question)setQuestion("");
    setBusy(true);
    try {
      const response=await fetch("/api/help",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({question:text,previous:context?.topicId,step:context?.step})});
      if(!response.ok)throw Error("Unavailable");
      const result=await response.json() as {answer:string;sources:Source[];context?:{topicId:string;step:number}};
      if(typeof result.answer!=="string"||!Array.isArray(result.sources))throw Error("Invalid response");
      setMessages(m=>[...m,{role:"assistant" as const,text:result.answer,sources:result.sources}].slice(-20));
      setContext(result.context && typeof result.context.topicId==="string" && Number.isSafeInteger(result.context.step) ? result.context : undefined);
    } catch {
      setMessages(m=>[...m,{role:"assistant" as const,text:"Help is temporarily unavailable. Try again or browse the guides.",sources:[{id:"guides",title:"Browse guides",href:"/guides"}]}].slice(-20));
    } finally {setBusy(false);}
  }
  return <div className={styles.dock}>
    {open && <aside className={styles.chat} aria-label="CatalogOps help" id="catalogops-help"
      onKeyDown={e=>{if(e.key==="Escape")close();}}>
      <header>
        <span className={styles.mark} aria-hidden="true"><Icon name="chat" size={21}/></span>
        <div><strong>CatalogOps</strong><span>Product guide</span></div>
        <button type="button" onClick={close} aria-label="Close help"><Icon name="close" size={18}/></button>
      </header>
      <div className={styles.messages} ref={history}>
        {!messages.length && <div className={styles.welcome}>
          <h2>How can I help?</h2>
          <p>Choose a question or ask your own.</p>
          {["How do I check a CSV?","How do I fix a price mismatch?","How do I set up monitoring?"].map(prompt=>
            <button key={prompt} type="button" onClick={()=>void ask(prompt)}>{prompt}<Icon name="arrow" size={16}/></button>)}
        </div>}
        <div role="log" aria-live="polite" aria-label="Conversation">
          {messages.map((m,i)=><div key={i} className={m.role==="user"?styles.user:styles.answer}>
            <span className={styles.sr}>{m.role==="user"?"You":"CatalogOps"}</span>
            <p>{m.text}</p>
            {m.sources?.map(s=><a key={s.id} href={s.href}><Icon name="report" size={15}/>{s.title}<Icon name="arrow" size={14}/></a>)}
          </div>)}
          {busy&&<p className={styles.wait}>Finding an answer…</p>}
        </div>
      </div>
      <form onSubmit={e=>{e.preventDefault();void ask(question);}}>
        <label className={styles.sr} htmlFor="catalogops-help-question">Your question</label>
        <input id="catalogops-help-question" ref={input} autoFocus autoComplete="off" value={question}
          onChange={e=>setQuestion(e.target.value)} maxLength={500} placeholder="Ask CatalogOps…" required/>
        <button disabled={busy||!question.trim()} type="submit" aria-label="Send question"><Icon name="arrow" size={20}/></button>
      </form>
      <p className={styles.note}>Answers use public guides. Questions may go to an AI provider when enabled. Keep private data out of chat.</p>
    </aside>}
    <button className={styles.launch} ref={launcher} type="button" aria-expanded={open}
      aria-controls={open?"catalogops-help":undefined} hidden={open} onClick={()=>setOpen(true)}>
      <Icon name="chat" size={22}/><span>Ask CatalogOps</span>
    </button>
    {!open&&cookie!=="saved"&&<section className={styles.notice} aria-label="Cookie preferences">
      <strong>{cookie==="settings"?"Cookie settings":"Cookies and site data"}</strong>
      <p>We use essential cookies for sign-in and to remember this notice. Browser projects use local storage.</p>
      <div><a href="/cookies">Cookie details</a><button type="button" onClick={acceptEssential}>Essential cookies only</button>
        {cookie==="settings"&&<button type="button" onClick={()=>updatePreferences(false)}>Close settings</button>}</div>
    </section>}
  </div>;
}
