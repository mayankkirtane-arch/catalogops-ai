"use client";

import { useMemo, useState } from "react";
import { importCatalog, suggestMapping, maxFileBytes, type Feed, type Mapping } from "./catalog";
import { validateCatalog, type Profile, type Finding } from "./validation";
import { encodeCsv, guidance, isCheckCode, summarizeFindings } from "./audit";
import { appendFeedColumn, applyCellEdits, changesBetween, correctedCsv, correctionKey, findingColumn, suggestCorrections, type CellEdit } from "./corrections";
import { downloadCsv } from "./download";

const size=15;
const labels={availability:"Stock status",price:"Price format",currency:"Currency code",gtin:"GTIN formatting"};

export default function CorrectionPanel({feed,mapping,profile,source}:{feed:Feed;mapping:Mapping;profile:Profile;source:string}) {
  const [working,setWorking]=useState(feed);
  const [workingMapping,setWorkingMapping]=useState(mapping);
  const [notice,setNotice]=useState("");
  const [kind,setKind]=useState<"all"|keyof typeof labels>("all");
  const [filter,setFilter]=useState("all");
  const [suggestPage,setSuggestPage]=useState(0);
  const [findingPage,setFindingPage]=useState(0);
  const [changePage,setChangePage]=useState(0);
  const [row,setRow]=useState("");
  const [column,setColumn]=useState(-1);
  const [value,setValue]=useState("");
  const [bulk,setBulk]=useState(false);
  const [header,setHeader]=useState("");
  const base=useMemo(()=>summarizeFindings(validateCatalog(importCatalog(feed,mapping).variants,profile)),[feed,mapping,profile]);
  const catalog=useMemo(()=>importCatalog(working,workingMapping),[working,workingMapping]);
  const findings=useMemo(()=>validateCatalog(catalog.variants,profile),[catalog,profile]);
  const summary=useMemo(()=>summarizeFindings(findings),[findings]);
  const suggestions=useMemo(()=>suggestCorrections(working,workingMapping,profile,new Set(catalog.variants.map(v=>v.row))),[working,workingMapping,profile,catalog]);
  const visibleSuggestions=useMemo(()=>suggestions.filter(s=>kind==="all"||s.kind===kind),[suggestions,kind]);
  const visibleFindings=useMemo(()=>findings.filter(f=>filter==="all"||f.code===filter),[findings,filter]);
  const edits=useMemo(()=>changesBetween(feed,working),[feed,working]);
  const records=useMemo(()=>new Map(working.records.map(r=>[r.row,r])),[working]);
  const record=records.get(Number(row));
  const bulkRows=useMemo(()=>filter!=="all" && column>=0 ? [...new Set(visibleFindings.filter(f=>findingColumn(f,workingMapping)===column).map(f=>f.row))]:[],[filter,column,visibleFindings,workingMapping]);
  const newColumns=working.headers.length-feed.headers.length;

  function commit(changes:CellEdit[]) {
    try {setWorking(applyCellEdits(working,changes));setNotice(`${changes.length.toLocaleString()} cell changes applied. Audit refreshed.`);setSuggestPage(0);setFindingPage(0);setChangePage(0);setBulk(false);}
    catch {setNotice("Could not apply those changes. Review the current cell and try again.");}
  }
  function pick(f:Finding){const c=findingColumn(f,workingMapping);setRow(String(f.row));setColumn(c);setValue(c>=0?records.get(f.row)?.values[c]??"":"");setBulk(false);}
  function setCell(rowValue:string,col:number){setRow(rowValue);setColumn(col);setValue(records.get(Number(rowValue))?.values[col]??"");setBulk(false);}
  function addColumn(){
    try {const next=appendFeedColumn(working,header);const inferred=suggestMapping(next.headers);const nextMapping={...workingMapping};
      for(const field of Object.keys(nextMapping) as (keyof Mapping)[]) if(nextMapping[field]<0&&inferred[field]===next.headers.length-1)nextMapping[field]=inferred[field];
      setWorking(next);setWorkingMapping(nextMapping);setHeader("");setNotice(`Added ${next.headers.at(-1)}. Fill its values using the cell editor.`);}
    catch(error){setNotice(error instanceof Error?error.message:"Unable to add column.");}
  }
  function exportFeed(){const csv=correctedCsv(working);if(new TextEncoder().encode(csv).length>maxFileBytes){setNotice("Corrected file exceeds the 5 MB checker limit; split the feed before exporting.");return;}downloadCsv(`${source.replace(/\.csv$/i,"")}-corrected.csv`,csv);}
  function exportChanges(){downloadCsv("catalogops-corrections.csv",encodeCsv([["CSV row","Column","Original","Corrected"],...edits.map(e=>[e.row,working.headers[e.column],e.before,e.after]),...working.headers.slice(feed.headers.length).map(h=>["","Added column", "",h]) ]));}
  const current=record?.values[column];
  const page=(total:number,index:number,set:(n:number)=>void)=><div className="actions"><button className="outline-button" type="button" disabled={index===0} onClick={()=>set(index-1)}>Previous</button><span>{Math.min(index+1,Math.max(1,Math.ceil(total/size)))} / {Math.max(1,Math.ceil(total/size))}</span><button className="outline-button" type="button" disabled={(index+1)*size>=total} onClick={()=>set(index+1)}>Next</button></div>;
  const checkLabel=(code:string)=>isCheckCode(code)?guidance[code][0]:code;

  return <section className="correction-workspace" aria-labelledby="correction-title">
    <h2 id="correction-title">Smart feed corrections</h2>
    <p>Review safe formatting suggestions or edit verified values yourself. The audit above shows your original upload; the current audit below updates after each correction. All changes stay in your browser.</p>
    <div className="correction-metrics"><div><span>Original errors</span><strong>{base.errors}</strong></div><div><span>Current errors</span><strong>{summary.errors}</strong></div><div><span>Current warnings</span><strong>{summary.warnings}</strong></div><div><span>Edited cells</span><strong>{edits.length}</strong></div></div>
    <div className="correction-block"><h3>Safe formatting suggestions ({suggestions.length})</h3><p>These normalize existing stock status, prices, currencies or valid GTINs. Missing or uncertain product facts require review.</p>
      <div className="actions"><label>Suggestion type<select value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setSuggestPage(0);}}><option value="all">All safe suggestions</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button type="button" disabled={!visibleSuggestions.length} onClick={()=>commit(visibleSuggestions)}>{kind==="all"?`Apply all ${visibleSuggestions.length} safe fixes`:`Apply ${visibleSuggestions.length} ${labels[kind]} fixes`}</button></div>
      {visibleSuggestions.length?<><div className="table-scroll"><table><thead><tr><th>Row / field</th><th>Original</th><th>Suggested</th><th>Action</th></tr></thead><tbody>{visibleSuggestions.slice(suggestPage*size,(suggestPage+1)*size).map(s=><tr key={correctionKey(s)}><td>{s.row} · {working.headers[s.column]}</td><td>{s.before}</td><td>{s.after}<small>{s.reason}</small></td><td><button type="button" onClick={()=>commit([s])}>Apply</button></td></tr>)}</tbody></table></div>{page(visibleSuggestions.length,suggestPage,setSuggestPage)}</>:<p>No safe formatting corrections available in this selection.</p>}
    </div>
    <div className="correction-block"><h3>Remaining findings and manual corrections</h3><p>Use source-of-truth product information. We never generate missing values or automatically change ambiguous prices, identifiers or URLs.</p>
      <label>Finding type<select value={filter} onChange={e=>{setFilter(e.target.value);setFindingPage(0);setBulk(false);}}><option value="all">All findings</option>{summary.groups.map(g=><option key={g.code} value={g.code}>{checkLabel(g.code)}</option>)}</select></label>
      {visibleFindings.length?<><div className="table-scroll"><table><thead><tr><th>Row</th><th>Finding</th><th>Evidence</th><th>Action</th></tr></thead><tbody>{visibleFindings.slice(findingPage*size,(findingPage+1)*size).map((f,i)=><tr key={`${f.row}:${f.code}:${i}`}><td>{f.row}</td><td>{checkLabel(f.code)}<small>{f.severity}</small></td><td>{f.value||"Missing"}</td><td><button type="button" onClick={()=>pick(f)}>Review cell</button></td></tr>)}</tbody></table></div>{page(visibleFindings.length,findingPage,setFindingPage)}</>:<p>No findings in this selection.</p>}
      <div className="correction-editor"><h4>Edit feed cells</h4><div className="mapping"><label>CSV row<input type="number" min="2" value={row} onChange={e=>setCell(e.target.value,column)}/></label><label>Column<select value={column} onChange={e=>setCell(row,Number(e.target.value))}><option value={-1}>Choose column</option>{working.headers.map((h,i)=><option value={i} key={i}>{h||`Column ${i+1}`}</option>)}</select></label></div>
      {current!==undefined && <><p>Current cell: <strong>{current||"(empty)"}</strong></p><label>Corrected value<textarea value={value} onChange={e=>{setValue(e.target.value);setBulk(false);}} rows={3}/></label><button type="button" disabled={value===current} onClick={()=>commit([{row:Number(row),column,before:current,after:value}])}>Apply cell edit</button>
        {bulkRows.length>1&&<div className="correction-bulk"><label><input type="checkbox" checked={bulk} onChange={e=>setBulk(e.target.checked)}/> I confirm this exact value is correct for all {bulkRows.length} matching rows.</label><button type="button" disabled={!bulk} onClick={()=>commit(bulkRows.flatMap(r=>{const before=records.get(r)?.values[column];return before!==undefined&&before!==value?[{row:r,column,before,after:value}]:[];}))}>Apply to matching finding rows</button></div>}</>}
      <div className="actions"><label>Missing column?<input placeholder="Exact source header, e.g. availability" value={header} maxLength={100} onChange={e=>setHeader(e.target.value)}/></label><button type="button" className="outline-button" disabled={!header.trim()} onClick={addColumn}>Add column</button></div></div>
    </div>
    <div className="correction-block"><h3>Review and export</h3><p>{edits.length} changed cells · {newColumns} added columns · {base.errors-summary.errors} net errors cleared · {base.warnings-summary.warnings} net warnings cleared.</p>
      {edits.length>0&&<details><summary>Review individual changes</summary><div className="table-scroll"><table><thead><tr><th>Row / column</th><th>Original</th><th>Corrected</th><th>Undo</th></tr></thead><tbody>{edits.slice(changePage*size,(changePage+1)*size).map(e=><tr key={correctionKey(e)}><td>{e.row} · {working.headers[e.column]}</td><td>{e.before}</td><td>{e.after}</td><td><button type="button" className="outline-button" onClick={()=>commit([{...e,before:e.after,after:e.before}])}>Undo</button></td></tr>)}</tbody></table></div>{page(edits.length,changePage,setChangePage)}</details>}
      <p className="filename">The corrected CSV is for machine import, and preserves cell values including spreadsheet formula prefixes. Do not open untrusted feeds as spreadsheets. Remaining audit findings should be reviewed before upload.</p>
      <div className="actions"><button type="button" disabled={!edits.length&&!newColumns} onClick={exportFeed}>Download corrected CSV</button><button className="outline-button" type="button" disabled={!edits.length&&!newColumns} onClick={exportChanges}>Download change log</button><button className="outline-button" type="button" disabled={!edits.length&&!newColumns} onClick={()=>{setWorking(feed);setWorkingMapping(mapping);setNotice("All corrections reset.");setRow("");setColumn(-1);setValue("");setBulk(false);setSuggestPage(0);setFindingPage(0);setChangePage(0);setFilter("all");}}>Reset all changes</button></div>
      {notice&&<p role="status">{notice}</p>}
    </div>
  </section>;
}
