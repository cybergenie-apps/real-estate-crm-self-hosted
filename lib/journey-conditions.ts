import type { Tx } from "./db";
import type { Condition, Contact } from "./domain";

export async function conditionMatches(sql: Tx, contact: Pick<Contact,"id"|"tags">, condition: Condition, dealId?: string | null) {
  if (condition.kind === "tag") return contact.tags.includes(condition.value);
  return (await sql`select 1 from crm.deals where contact_id = ${contact.id} and stage_id = ${condition.value}
    and (${dealId ?? null}::uuid is null or id=${dealId ?? null}::uuid) limit 1`).length > 0;
}
