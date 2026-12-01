import type { Member } from "./auth";
import { emailMode, UserError } from "./config";
import { plainMail } from "./content";
import { contactById } from "./crm";
import type { Tx } from "./db";
import type { Action } from "./domain";
import { enqueue } from "./outbox";

export async function queueContactEmail(sql: Tx, member: Member, input: Extract<Action,{action:"contact.email"}>, now: Date) {
  const {id,recipient,subject,body,context,intentId} = input;
  const inquiryId = context.kind === "inquiry" ? context.id : undefined;
  const dealId = context.kind === "deal" ? context.id : undefined;
  const [prior] = await sql<{id:string; kind:string; queued_by:string|null; contact_id:string; recipient:string; subject:string;
    body:string; inquiry_id:string|null; deal_id:string|null}[]>`
    select id,kind,queued_by,contact_id,recipient,payload->>'subject' as subject,payload->>'text' as body,inquiry_id,deal_id
    from crm.outbox where intent_key=${intentId}`;
  if (prior) {
    if (prior.kind !== "direct" || prior.queued_by !== member.id || prior.contact_id !== id
      || prior.recipient !== recipient || prior.subject !== subject || prior.body !== body
      || prior.inquiry_id !== (inquiryId ?? null) || prior.deal_id !== (dealId ?? null)) {
      throw new UserError("This email request already exists with different details. Reopen the composer to start a new email.",409);
    }
    return {id:prior.id};
  }
  if (emailMode() === "disabled") throw new UserError("Configure email delivery before sending.");
  const contact = await contactById(sql,id);
  if (contact.status === "archived" || contact.email !== recipient) {
    throw new UserError("The contact or email address changed. Reopen the contact before sending.");
  }
  if ((await sql`select 1 from crm.suppression where email=${recipient}`).length) {
    throw new UserError("This address is suppressed and cannot receive email.");
  }
  const related = inquiryId
    ? await sql`select 1 from crm.inquiries where id=${inquiryId} and contact_id=${id} and state in ('new','working')`
    : await sql`select 1 from crm.deals d join crm.stages s on s.id=d.stage_id
        where d.id=${dealId ?? null} and d.contact_id=${id} and s.outcome='open'`;
  if (!related.length) throw new UserError("Choose an open inquiry or active deal for this contact.");
  const messageId = await enqueue(sql,{kind:"direct",contactId:id,mail:plainMail(recipient,subject,body),
    now,intentKey:intentId,inquiryId,dealId,queuedBy:member.id});
  if (!messageId) throw new UserError("Could not queue this email. Reopen the composer and try again.",409);
  return {id:messageId};
}
