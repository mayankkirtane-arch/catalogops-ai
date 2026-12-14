"use client";

import { useActionState, useMemo, useState } from "react";
import { parseFeed } from "../../catalog";
import { bulkLimit, bulkOfferOptions, prepareBulkFix, type BulkFixInput } from "../bulk-fix";
import { applyBulkFix } from "./actions";

type Props = { agency: string; client: string; revision: number; csv: string; versionId: string };

export function BulkFixPanel(props: Props) {
  const [result, submit, pending] = useActionState(applyBulkFix, { message: "", error: false });
  return <section className="workspace-card" id="bulk-fix">
    <h2>Bulk fix and verify</h2>
    {result.message && <p role={result.error ? "alert" : "status"}>{result.message}</p>}
    {result.message && !result.error && <div className="actions">
      <a href={`/api/catalog/download?id=${props.versionId}`}>Download current draft CSV</a>
      <a href="#review">Open revision review</a>
    </div>}
    <Editor key={props.versionId} {...props} submit={submit} pending={pending} />
  </section>;
}

function Editor({ agency, client, revision, csv, submit, pending }: Props & { submit: (form: FormData) => void; pending: boolean }) {
  const feed = useMemo(() => parseFeed(csv), [csv]);
  const options = useMemo(() => bulkOfferOptions(feed), [feed]);
  const [rows, setRows] = useState<number[]>([]);
  const [mode, setMode] = useState<BulkFixInput["mode"]>("format");
  const [column, setColumn] = useState(options.columns[0] ?? 0);
  const [value, setValue] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const matching = options.offers.filter(offer =>
    (offer.label + " " + offer.findings).toLowerCase().includes(filter.trim().toLowerCase()));
  const visible = matching.slice(page * 20, (page + 1) * 20);
  const preview = useMemo(() => {
    if (!rows.length || (mode === "replace" && !value.trim())) return null;
    try { return prepareBulkFix(feed, { rows, mode, column, value }); }
    catch { return null; }
  }, [feed, rows, mode, column, value]);

  function select(row: number) {
    setConfirmed(false);
    setRows(current => current.includes(row) ? current.filter(id => id !== row) : [...current, row]);
  }

  return <>
    <p>Choose up to {bulkLimit} offers in draft revision {revision}. Preview exact changes before saving.</p>
    {!options.offers.length ? <p>No uniquely identified offers are available to edit.</p> : <>
      <label>Find offers<input value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }} placeholder="Offer ID or finding" /></label>
      <p>{rows.length} selected · {matching.length} matching</p>
      <div className="table-scroll"><table>
        <thead><tr><th>Select</th><th>Draft row</th><th>Offer</th><th>Findings</th></tr></thead>
        <tbody>{visible.map(offer => <tr key={offer.row}>
          <td><input type="checkbox" aria-label={`Select offer on row ${offer.row}`} checked={rows.includes(offer.row)}
            disabled={rows.length >= bulkLimit && !rows.includes(offer.row)} onChange={() => select(offer.row)} /></td>
          <td>{offer.row}</td><td>{offer.label}</td><td>{offer.findings || "None"}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="actions">
        {page > 0 && <button type="button" onClick={() => setPage(page - 1)}>Previous offers</button>}
        {(page + 1) * 20 < matching.length && <button type="button" onClick={() => setPage(page + 1)}>Next offers</button>}
        {rows.length > 0 && <button type="button" onClick={() => { setRows([]); setConfirmed(false); }}>Clear selection</button>}
      </div>
      <div className="rule-grid">
        <label>Edit mode<select value={mode} onChange={event => { setMode(event.target.value === "replace" ? "replace" : "format"); setConfirmed(false); }}>
          <option value="format">Normalize existing values</option>
          <option value="replace" disabled={!options.columns.length}>Apply a value I provide</option>
        </select></label>
        {mode === "replace" && <>
          <label>Column<select value={column} onChange={event => { setColumn(Number(event.target.value)); setConfirmed(false); }}>
            {options.columns.map(index => <option key={index} value={index}>{feed.headers[index]}</option>)}
          </select></label>
          <label>Replacement value<textarea value={value} maxLength={10000} onChange={event => { setValue(event.target.value); setConfirmed(false); }} /></label>
        </>}
      </div>
      {preview && <>
        <h3>Preview · {preview.edits.length} cell edits</h3>
        <p>Selected offers: {preview.beforeErrors} → {preview.afterErrors} errors · {preview.beforeWarnings} → {preview.afterWarnings} warnings</p>
        {preview.edits.length === 0 ? <p>No changes available for this selection.</p> : <>
          <div className="table-scroll"><table>
            <thead><tr><th>Row</th><th>Column</th><th>Before</th><th>After</th></tr></thead>
            <tbody>{preview.edits.map(edit => <tr key={`${edit.row}:${edit.column}`}>
              <td>{edit.row}</td><td>{feed.headers[edit.column]}</td><td>{edit.before || "Blank"}</td><td>{edit.after}</td>
            </tr>)}</tbody>
          </table></div>
          <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> I reviewed these changes</label>
          {confirmed && <form action={submit} className="actions">
            {Object.entries({ agency, client, revision, mode, column, value }).map(([name, value]) =>
              <input key={name} type="hidden" name={name} value={value} />)}
            {rows.map(row => <input key={row} type="hidden" name="row" value={row} />)}
            <button disabled={pending}>{pending ? "Saving…" : "Save as one draft revision"}</button>
          </form>}
        </>}
      </>}
    </>}
  </>;
}
