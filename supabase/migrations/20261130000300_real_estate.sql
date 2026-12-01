alter table crm.stages add column pipeline text not null default 'buyer' check (pipeline in ('buyer','seller'));
drop index crm.unique_stage_name;
create unique index unique_stage_name on crm.stages (pipeline, lower(name));

update crm.stages set name = 'Offer' where name = 'Proposal'
  and not exists (select 1 from crm.stages where pipeline='buyer' and lower(name)='offer');
insert into crm.stages (pipeline,name,position,outcome,probability) values
  ('buyer','Touring',25,'open',50), ('buyer','Under contract',35,'open',85),
  ('seller','New inquiry',10,'open',10), ('seller','Consultation',20,'open',30),
  ('seller','Preparing',30,'open',45), ('seller','Listed',40,'open',60),
  ('seller','Under contract',50,'open',85), ('seller','Won',60,'won',100), ('seller','Lost',70,'lost',0)
  on conflict do nothing;

create table crm.listings (
  id uuid primary key default gen_random_uuid(),
  slug uuid not null unique default gen_random_uuid(),
  title text not null,
  address text not null,
  owner_id uuid references crm.members on delete set null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);

create table crm.open_houses (
  id uuid primary key default gen_random_uuid(),
  slug uuid not null unique default gen_random_uuid(),
  listing_id uuid not null references crm.listings,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  published boolean not null default false
);

alter table crm.inquiries
  add column listing_id uuid references crm.listings,
  add column open_house_id uuid references crm.open_houses,
  add column preferred_at timestamptz,
  add column confirmed_at timestamptz,
  add column showing_status text check (showing_status in ('requested','confirmed','completed','cancelled')),
  add column receipt_queued boolean not null default false;

create index inquiries_listing_contact on crm.inquiries (listing_id,contact_id);
create index inquiries_open_house_contact on crm.inquiries (open_house_id,contact_id);
alter table crm.deals add column listing_id uuid references crm.listings;
alter table crm.enrollments add column deal_id uuid references crm.deals;
alter table crm.broadcasts
  add column listing_id uuid references crm.listings,
  add column open_house_id uuid references crm.open_houses,
  add column send_by timestamptz,
  add constraint one_property_audience check (listing_id is null or open_house_id is null);

alter table crm.consent_history
  add column evidence_reference text,
  add column import_key text unique;
alter table crm.outbox drop constraint outbox_kind_check;
alter table crm.outbox add check (kind in ('journey','broadcast','confirmation','receipt','reply','test'));
alter table crm.outbox drop constraint outbox_state_check;
alter table crm.outbox add check (state in ('queued','sending','accepted','delivered','bounced','complained','suppressed','failed','cancelled','review','simulated','missed'));

create table crm.email_slots (
  day date not null,
  message_id uuid not null references crm.outbox,
  attempted_at timestamptz,
  primary key (day,message_id)
);

create index email_unattempted on crm.email_slots (message_id) where attempted_at is null;
create index marketing_slots_message on crm.marketing_slots (message_id);
create index received_provider_events on crm.provider_events (happened_at,provider_id) where kind='email.received';

create table crm.email_quota (
  day date primary key,
  used integer not null check (used >= 0),
  observed_at timestamptz not null
);

create table crm.email_worker_state (
  singleton boolean primary key default true check (singleton),
  retry_after timestamptz
);

grant select, insert, update, delete on crm.listings, crm.open_houses, crm.email_slots, crm.email_quota, crm.email_worker_state to sales_crm_access;
