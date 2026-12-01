"use client";

import { useState } from "react";
import { Dialog, Status, useOperation } from "./ui";

type Review = { rows: {row:number;email:string;outcome:string}[]; ready:number; previewToken:string };

export function PermissionImport({ close }: {close:() => void}) {
  const run = useOperation();
  const [source,setSource] = useState("");
  const [review,setReview] = useState<Review>();
  const [busy,setBusy] = useState(false);
  const [confirmed,setConfirmed] = useState(false);
  const [error,setError] = useState("");
  return <Dialog title="Import verified opt-ins" close={close} wide><div className="dialog-body form-stack">
    <p>Use records that show permission to receive marketing from this sender. Import contacts first.</p>
    <p className="muted-copy">CSV headers <code>email,permission_date,source,evidence_reference</code>. Use YYYY-MM-DD for the permission date.</p>
    <label>Permission CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={async (event) => {
      setSource(""); setReview(undefined); setConfirmed(false); setError("");
      const file = event.currentTarget.files?.[0];
      if (!file) return;
      if (file.size > 500_000) { setError("Choose a CSV under 500 KB."); return; }
      setBusy(true);
      try { setSource(await file.text()); }
      catch { setError("Could not read the permission CSV."); }
      finally { setBusy(false); }
    }}/></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button" disabled={busy || !source} onClick={async () => {
      setBusy(true); setConfirmed(false);
      try { setReview(await run<Review>({action:"permission.preview",csv:source})); }
      finally { setBusy(false); }
    }}>Review permission records</button>
    {review && <>
      <p><strong>{review.ready} ready</strong> · {review.rows.length-review.ready} excluded</p>
      <div className="table-scroll preview-table"><table>
        <thead><tr><th>Row</th><th>Email</th><th>Outcome</th></tr></thead>
        <tbody>{review.rows.map((row) => <tr key={row.row}><td>{row.row}</td><td>{row.email}</td><td><Status value={row.outcome}/></td></tr>)}</tbody>
      </table></div>
      <label className="check-label"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)}/>
        I verified the evidence applies to this sender and these updates.</label>
      <button className="button primary" disabled={busy || !confirmed || !review.ready} onClick={async () => {
        setBusy(true);
        try {
          if (await run({action:"permission.import",csv:source,previewToken:review.previewToken,verified:true},"Verified permissions imported")) close();
        } finally { setBusy(false); }
      }}>Approve permission import</button>
    </>}
  </div></Dialog>;
}
