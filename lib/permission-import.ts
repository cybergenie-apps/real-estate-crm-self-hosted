import { createHash } from "node:crypto";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { requireManager, type Member } from "./auth";
import { UserError } from "./config";
import { makeToken, readToken } from "./content";
import { logActivity } from "./crm";
import type { Tx } from "./db";
import { email, type Action } from "./domain";

const columns = ["email","permission_date","source","evidence_reference"] as const;
const entry = z.object({
  email,
  permission_date: z.iso.date(),
  source: z.string().trim().min(2).max(300),
  evidence_reference: z.string().trim().min(2).max(500),
});
type PermissionRow = { row: number; email: string; outcome: string; id?: string; proof?: z.infer<typeof entry>; key?: string };

async function preview(sql: Tx, csv: string) {
  let rows: string[][];
  try { rows = parse(csv, { bom: true, skip_empty_lines: true, trim: true, max_record_size: 3000 }); }
  catch { throw new UserError("Use a CSV with four fields per row."); }
  const [header, ...values] = rows;
  if (!header || header.length !== columns.length || new Set(header).size !== columns.length ||
      columns.some((column) => !header.includes(column)) || !values.length || values.length > 2000) {
    throw new UserError("Use email, permission_date, source, and evidence_reference headers with up to 2,000 rows.");
  }
  const parsed = values.map((row) => entry.safeParse(Object.fromEntries(header.map((name, index) => [name,row[index]]))));
  const addresses = parsed.flatMap((item) => item.success ? [item.data.email] : []);
  const occurrences = new Map<string,number>();
  for (const address of addresses) occurrences.set(address, (occurrences.get(address) ?? 0) + 1);
  const people = addresses.length ? await sql<{id: string; email: string; archived: boolean; suppressed: boolean;
    latest: Date | null; withdrawal: Date | null; opted_in: boolean}[]>`select c.id,c.email,c.status='archived' as archived,
      s.email is not null as suppressed,c.opted_in,h.latest,h.withdrawal from crm.contacts c
      left join crm.suppression s on s.email=c.email left join lateral (
        select max(effective_at) as latest,max(greatest(effective_at,recorded_at)) filter(where not opted_in) as withdrawal
        from crm.consent_history h where h.email=c.email
      ) h on true where c.email in ${sql([...occurrences.keys()])}` : [];
  const byEmail = new Map(people.map((person) => [person.email,person]));
  return parsed.map((item, index): PermissionRow => {
    const row = index + 2;
    const base = { row, email: values[index][header.indexOf("email")] ?? "" };
    if (!item.success) return { ...base, outcome: "Invalid permission evidence" };
    const proof = item.data;
    const person = byEmail.get(proof.email);
    const effective = new Date(proof.permission_date + "T00:00:00Z");
    if (effective > new Date()) return { ...base, outcome: "Future permission date" };
    if ((occurrences.get(proof.email) ?? 0) > 1) return { ...base, outcome: "Conflicting rows for this address" };
    if (!person || person.archived) return { ...base, outcome: "No active contact matches" };
    if (person.suppressed) return { ...base, outcome: "Suppressed address" };
    if ((person.withdrawal && person.withdrawal >= effective) || (person.latest && person.latest > effective)) {
      return { ...base, outcome: "Superseded permission" };
    }
    if (person.opted_in) return { ...base, outcome: "Already opted in" };
    const key = createHash("sha256").update(JSON.stringify([person.id,proof.email,proof.permission_date,proof.source,proof.evidence_reference])).digest("hex");
    return { ...base, outcome: "Ready", id: person.id, proof, key };
  });
}

export async function permissionAction(sql: Tx, member: Member, input: Extract<Action,{action:"permission.preview"|"permission.import"}>) {
  requireManager(member);
  const rows = await preview(sql, input.csv);
  const fingerprint = createHash("sha256").update(JSON.stringify([member.id,input.csv,rows])).digest("hex");
  const result = rows.map(({row,email,outcome}) => ({row,email,outcome}));
  if (input.action === "permission.preview") {
    return { rows: result, ready: rows.filter((row) => row.outcome === "Ready").length,
      previewToken: makeToken({ purpose: "permission", fingerprint, issuedAt: Date.now(), expiresAt: Date.now() + 30 * 60_000 }) };
  }
  if (readToken(input.previewToken, "permission").fingerprint !== fingerprint) {
    throw new UserError("Contacts or permissions changed. Review a fresh preview before approving.");
  }
  let imported = 0;
  for (const {id, proof, key} of rows) {
    if (!id || !proof || !key) continue;
    const inserted = await sql`insert into crm.consent_history (contact_id,email,opted_in,source,effective_at,actor_id,evidence_reference,import_key)
      values (${id},${proof.email},true,${proof.source},${new Date(proof.permission_date + "T00:00:00Z")},${member.id},${proof.evidence_reference},${key})
      on conflict (import_key) do nothing returning id`;
    if (!inserted.length) continue;
    // Evidence import changes eligibility without emitting any marketing enrollment event.
    await sql`update crm.contacts set opted_in=true where id=${id} and email=${proof.email}`;
    await logActivity(sql,id,member.id,"consent","Verified marketing permission imported",proof.source);
    imported++;
  }
  return { rows: result, imported };
}
