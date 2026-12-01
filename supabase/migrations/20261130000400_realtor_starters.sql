insert into crm.custom_fields (entity,key,label,kind) values
  ('contact','market_area','Target area','text'),
  ('contact','purchase_budget','Budget (USD)','number'),
  ('contact','moving_timing','Moving timeline','text')
on conflict do nothing;

insert into crm.segments (name,filter)
select starter.name,starter.filter::jsonb from (values
  ('All contacts','{"tags":[],"status":null}'),
  ('Buyers','{"tags":["buyer"],"status":null}'),
  ('Sellers','{"tags":["seller"],"status":null}'),
  ('Past clients','{"tags":["past-client"],"status":null}')
) starter(name,filter)
where not exists (select 1 from crm.segments s where lower(s.name)=lower(starter.name));

with templates as (
  insert into crm.templates (name,subject,html) values
    ('Listing inquiry follow-up','A follow-up on {{listing_address}}',
      '<p>Hi {{first_name}},</p><p>Thanks for asking about {{listing_address}}. What questions can I answer, or would you like to talk about a showing?</p>'),
    ('Open-house follow-up','Thanks for visiting {{listing_address}}',
      '<p>Hi {{first_name}},</p><p>Thanks for joining the open house at {{listing_address}} on {{event_date}}. Reply if you would like to talk about the property or your search.</p>'),
    ('Buyer nurture','How is your search going, {{first_name}}?',
      '<p>Hi {{first_name}},</p><p>Are your preferred neighborhoods or timing still the same? I’m happy to update our search when you are ready.</p>'),
    ('Seller nurture','Thinking about next steps for your home?',
      '<p>Hi {{first_name}},</p><p>If your plans have changed or you’d like to discuss preparing your home for sale, reply and we can set up a call.</p>'),
    ('Post-close check-in','How is the new place, {{first_name}}?',
      '<p>Hi {{first_name}},</p><p>I hope you’re settling in. If a question has come up after closing, I’m here to help.</p>'),
    ('Market update','A local market update from {{business_name}}',
      '<p>Hi {{first_name}},</p><p>Want to know what has sold near you recently? Reply with the neighborhood you’re interested in and I’ll share the relevant recent sales.</p>')
  returning id,name
), journeys as (
  insert into crm.journeys (name,draft)
  select t.name,jsonb_build_object('trigger',jsonb_build_object('kind','manual'),'nodes',jsonb_build_array(
    jsonb_build_object('id','start','kind','start','next','email'),
    jsonb_build_object('id','email','kind','email','templateId',t.id,'next','end'),
    jsonb_build_object('id','end','kind','end')))
  from templates t where t.name <> 'Market update'
  returning id
)
insert into crm.broadcasts (name,segment_id,template_id)
select 'Market update',s.id,t.id
from (select id from crm.segments
  where lower(name)='all contacts' and filter='{"tags":[],"status":null}'::jsonb
  order by id limit 1) s
cross join templates t where t.name='Market update';
