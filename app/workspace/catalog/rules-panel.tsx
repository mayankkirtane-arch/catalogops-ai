"use client";

import { useMemo, useState, useTransition } from "react";
import { parseFeed } from "../../catalog";
import { canTarget, conditions, needsMatch, needsValue, operations, RuleError, runRules, type Rule, type RuleSet } from "../catalog-rules";
import { updateRules } from "./actions";

type Props = {
  agency:string; client:string; csv:string; revision:number; canWrite:boolean;
  settings:{version:number; config:RuleSet};
};

export function RulesPanel(props:Props){
  const [notice,setNotice]=useState<{message:string;error?:boolean}>({message:""});
  return <section className="workspace-card rule-panel" id="rules">
    <h2>Automation rules</h2>
    <p>Apply rules in order across the whole draft, including rows outside your search. Each rule sees the previous edits. Text matching ignores case.</p>
    <Builder key={[props.client,props.revision,props.settings.version].join("-")} {...props} notify={setNotice}/>
    {notice.message && <p role={notice.error?"alert":"status"}>{notice.message}</p>}
  </section>;
}

function Builder({agency,client,revision,csv,canWrite,settings,notify}:Props & {notify:(n:{message:string;error?:boolean})=>void}){
  const [config,setConfig]=useState(settings.config);
  const [page,setPage]=useState(0);
  const [pending,start]=useTransition();
  const headers=useMemo(()=>parseFeed(csv).headers,[csv]);
  const fields=headers.filter(h=>h && h.length<=200 && !/[\r\n]/.test(h));
  const targets=fields.filter(canTarget);
  const dirty=JSON.stringify(config)!==JSON.stringify(settings.config);
  const preview=useMemo(()=>{
    try{return {result:runRules(csv,config)};}
    catch(e){return {error:e instanceof RuleError?e.message:"Check the draft and rules."};}
  },[csv,config]);
  const {rules}=config;
  const result=preview.result;
  function change(next:RuleSet){
    notify({message:""});setConfig(next);setPage(0);
  }
  function edit(index:number,patch:Partial<Rule>){
    change({...config,rules:rules.map((r,i)=>i===index?{...r,...patch}:r)});
  }
  function move(index:number,by:number){
    const next=rules.slice();
    next.splice(index+by,0,...next.splice(index,1));
    change({...config,rules:next});
  }
  function add(){
    const title=targets.find(h=>/^title$/i.test(h))??targets[0];
    change({...config,rules:[...rules,{enabled:true,field:title,condition:"all",match:"",target:title,operation:"tidy",value:""}]});
  }
  function submit(mode:"save"|"apply"){
    const data=new FormData();
    for(const [key,value] of Object.entries({agency,client,revision,version:settings.version,mode,config:JSON.stringify(config)}))
      data.set(key,String(value));
    start(async()=>{
      try {notify(await updateRules(data));}
      catch {notify({message:"Connection interrupted. Refresh to check the saved version.",error:true});}
    });
  }
  const options=(choices:string[],current:string)=><>
    {!choices.includes(current)&&<option value={current}>{current} (missing)</option>}
    {choices.map(h=><option key={h}>{h}</option>)}
  </>;
  return <>
    <div className="monitor-metrics">
      <strong>{rules.filter(r=>r.enabled).length} active</strong>
      <span className="outcome">{settings.config.automatic?"Automatic on import":"Manual only"}</span>
      {dirty&&<strong>Unsaved changes</strong>}
    </div>
    {!rules.length&&<p>For example, add your brand to titles containing “bottle” or fill missing colors. Start with a rule to see the results.</p>}
    <fieldset className="rule-controls" disabled={!canWrite||pending}>
      <legend>Rules for this client</legend>
      {rules.map((r,i)=><div className="rule-item" key={i}>
        <div className="monitor-metrics">
          <label><input type="checkbox" checked={r.enabled} onChange={e=>edit(i,{enabled:e.target.checked})}/> Rule {i+1}</label>
          <span>{!r.enabled?"Paused":result?result.counts[i]+" edits":""}</span>
          {canWrite&&<div className="actions">
            <button className="outline-button" disabled={!i} onClick={()=>move(i,-1)} aria-label={"Move rule "+(i+1)+" up"}>Up</button>
            <button className="outline-button" disabled={i===rules.length-1} onClick={()=>move(i,1)} aria-label={"Move rule "+(i+1)+" down"}>Down</button>
            <button className="outline-button" onClick={()=>change({...config,rules:rules.filter((_,j)=>i!==j)})}>Remove</button>
          </div>}
        </div>
        <div className="rule-grid">
          <label>When<select value={r.condition} onChange={e=>edit(i,{condition:e.target.value as Rule["condition"]})}>
            {Object.entries(conditions).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select></label>
          {r.condition!=="all"&&<label>Check column<select value={r.field} onChange={e=>edit(i,{field:e.target.value})}>{options(fields,r.field)}</select></label>}
          {needsMatch(r)&&<label>Match text<input maxLength={200} value={r.match} onChange={e=>edit(i,{match:e.target.value})}/></label>}
        </div>
        <div className="rule-grid">
          <label>Then<select value={r.operation} onChange={e=>edit(i,{operation:e.target.value as Rule["operation"]})}>
            {Object.entries(operations).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select></label>
          <label>Edit column<select value={r.target} onChange={e=>edit(i,{target:e.target.value})}>{options(targets,r.target)}</select></label>
          {needsValue(r)&&<label>New text<input maxLength={200} value={r.value} onChange={e=>edit(i,{value:e.target.value})}/></label>}
        </div>
      </div>)}
      {canWrite&&<button className="outline-button" disabled={!targets.length||rules.length>=20} onClick={add}>+ Add rule</button>}
      {!targets.length&&<p>Add a supported column such as title, brand, color or product_type to create a rule.</p>}
      <label className="rule-auto"><input type="checkbox" checked={config.automatic} onChange={e=>change({...config,automatic:e.target.checked})}/> Run saved rules on future CSV and provider imports</label>
      <small>When an import changes, history keeps both the original and the edited version. Restores skip automation.</small>
    </fieldset>
    {preview.error&&<p role="alert">{preview.error}</p>}
    {result&&rules.length>0&&<>
      <h3>Preview · {result.changes.length} changed cells in {result.rows} rows</h3>
      {!!result.changes.length&&<>
        <div className="table-scroll"><table><thead><tr><th>Row</th><th>Column</th><th>Before</th><th>After</th></tr></thead>
        <tbody>{result.changes.slice(page*10,page*10+10).map(c=><tr key={c.row+"-"+c.column}><td>{c.row}</td><td>{headers[c.column]}</td><td>{c.before||<em>Empty</em>}</td><td>{c.after}</td></tr>)}</tbody></table></div>
        {result.changes.length>10&&<div className="actions"><button disabled={!page} onClick={()=>setPage(page-1)}>Previous changes</button>
          Page {page+1} of {Math.ceil(result.changes.length/10)}
          <button disabled={(page+1)*10>=result.changes.length} onClick={()=>setPage(page+1)}>Next changes</button></div>}
      </>}
    </>}
    {canWrite&&<div className="actions">
      <button disabled={pending||!dirty||!!(config.automatic&&preview.error)} onClick={()=>submit("save")}>Save rules</button>
      {dirty&&<button className="outline-button" disabled={pending} onClick={()=>change(settings.config)}>Discard changes</button>}
      <button disabled={pending||dirty||!result?.changes.length} onClick={()=>submit("apply")}>Apply to draft</button>
    </div>}
    {pending&&<p role="status">Saving…</p>}
    {dirty&&<p>Save your rules before applying them to this draft. Saving rules alone keeps the current draft as it is.</p>}
  </>;
}
