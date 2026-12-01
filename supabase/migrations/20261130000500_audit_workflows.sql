alter table crm.outbox drop constraint outbox_kind_check;
alter table crm.outbox add check (kind in ('journey','broadcast','confirmation','receipt','reply','test','direct'));
alter table crm.outbox
  add column inquiry_id uuid references crm.inquiries,
  add column deal_id uuid references crm.deals,
  add column queued_by uuid references crm.members on delete set null,
  add constraint outbox_direct_context check (kind <> 'direct' or num_nonnulls(inquiry_id,deal_id)=1);

alter table crm.inquiries
  add column visitor_role text check (visitor_role in ('buyer','seller','neighbor','other')),
  add column visitor_has_agent boolean;

create index consent_history_address_dates on crm.consent_history (email,effective_at,recorded_at);
create unique index one_property_entry_per_inquiry on crm.events ((detail->>'inquiryId')) where kind='property.received';
