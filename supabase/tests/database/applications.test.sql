begin;

select plan(35);

-- Two users; the profile trigger creates their profiles.
insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@example.com'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@example.com');

select is(
  (select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'applications' and column_name = 'status'),
  '''applied''::application_status',
  'status defaults to applied'
);

-- Act as the owner (RLS applies).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);

insert into public.applications (id, user_id, title, company, applied_date, location, posting_url)
values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        'Engineer', 'Acme', '2026-11-19', 'Stockholm', 'https://example.com/job');

update public.applications
set closing_date = '2026-12-01', work_format = 'remote', contract_type = 'contract',
    discipline = 'frontend', tech_stack = array['React', 'TypeScript'], salary_info = '50000 SEK/month'
where id = '11111111-1111-1111-1111-111111111111';

select is((select closing_date::text from public.applications where id = '11111111-1111-1111-1111-111111111111'), '2026-12-01', 'closing date round-trips');
select is((select work_format::text || '/' || contract_type::text || '/' || discipline::text from public.applications where id = '11111111-1111-1111-1111-111111111111'), 'remote/contract/frontend', 'choice fields round-trip');
select is((select tech_stack::text from public.applications where id = '11111111-1111-1111-1111-111111111111'), '{React,TypeScript}', 'technology tags round-trip as an array');
select is((select salary_info from public.applications where id = '11111111-1111-1111-1111-111111111111'), '50000 SEK/month', 'salary info round-trips');

update public.applications
set recruiter_name = 'Anna Svensson', recruiter_contact = 'anna@example.com'
where id = '11111111-1111-1111-1111-111111111111';
select is((select recruiter_name from public.applications where id = '11111111-1111-1111-1111-111111111111'), 'Anna Svensson', 'owner can save recruiter name');
select is((select recruiter_contact from public.applications where id = '11111111-1111-1111-1111-111111111111'), 'anna@example.com', 'owner can save recruiter contact');

update public.applications
set recruiter_name = 'Anna Svensson', recruiter_contact = null
where id = '11111111-1111-1111-1111-111111111111';
select is((select recruiter_contact from public.applications where id = '11111111-1111-1111-1111-111111111111'), null::text, 'owner can save a name without contact details');

insert into public.applications (id, user_id, title, company, applied_date, location, posting_url)
values ('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Defaults', 'Acme', '2026-11-19', 'Stockholm', 'https://example.com/defaults');
select is((select tech_stack::text from public.applications where id = '33333333-3333-3333-3333-333333333333'), '{}', 'technology tags default to an empty array');

select is(
  (select status::text from public.applications where id = '11111111-1111-1111-1111-111111111111'),
  'applied',
  'inserted application has status applied'
);
select is(
  (select count(*)::integer from public.status_history
    where application_id = '11111111-1111-1111-1111-111111111111'),
  1,
  'insert writes exactly one status_history row'
);
select ok(
  exists (
    select 1
    from public.status_history h
    join public.applications a on a.id = h.application_id
    where a.id = '11111111-1111-1111-1111-111111111111'
      and h.user_id = a.user_id
      and h.status = a.status
      and h.changed_at = a.created_at
  ),
  'history row copies user, status and timestamp'
);

update public.applications
set status = 'recruiter_contacted'
where id = '11111111-1111-1111-1111-111111111111';
select is(
  (select status::text from public.applications where id = '11111111-1111-1111-1111-111111111111'),
  'recruiter_contacted',
  'owner can move an application to a new status'
);
select is(
  (select count(*)::integer from public.status_history
    where application_id = '11111111-1111-1111-1111-111111111111'),
  2,
  'a real status transition adds exactly one history row'
);
select is(
  (select array_agg(status::text order by transition_order)::text from public.status_history
    where application_id = '11111111-1111-1111-1111-111111111111'),
  '{applied,recruiter_contacted}',
  'history is ordered by transition_order'
);
update public.applications
set status = 'recruiter_contacted'
where id = '11111111-1111-1111-1111-111111111111';
select is(
  (select count(*)::integer from public.status_history
    where application_id = '11111111-1111-1111-1111-111111111111'),
  2,
  'a same-status update does not add history'
);
select throws_ok(
  $$insert into public.status_history (application_id, user_id, status)
    values ('11111111-1111-1111-1111-111111111111',
            'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'rejected')$$,
  '42501', null,
  'clients cannot forge status history rows'
);
select throws_ok(
  $$update public.status_history set status = 'rejected'
    where application_id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null,
  'clients cannot update status history rows'
);
select throws_ok(
  $$delete from public.status_history
    where application_id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null,
  'clients cannot delete status history rows'
);

select throws_ok(
  $$insert into public.applications (user_id, title, company, applied_date, location, posting_url)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Sneaky', 'Acme', '2026-11-19', 'Oslo', 'https://example.com')$$,
  '42501',
  'new row violates row-level security policy for table "applications"',
  'cannot insert an application for another user'
);

select throws_ok(
  $$insert into public.applications (id, user_id, title, company, applied_date, location, posting_url)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
            'Duplicate', 'Acme', '2026-11-19', 'Oslo', 'https://example.com')$$,
  '23505',
  null,
  'duplicate primary key is rejected'
);
select is(
  (select count(*)::integer from public.status_history
    where application_id = '11111111-1111-1111-1111-111111111111'),
  2,
  'rejected duplicate adds no second history row'
);

-- Injection-looking text is stored verbatim.
insert into public.applications (id, user_id, title, company, applied_date, location, posting_url)
values ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        $$'; drop table public.applications; --$$, 'Acme', '2026-11-19', 'Stockholm', 'https://example.com/job');
select is(
  (select title from public.applications where id = '22222222-2222-2222-2222-222222222222'),
  $$'; drop table public.applications; --$$,
  'injection string is stored verbatim'
);

-- Another user cannot read the history.
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is((select count(*)::integer from public.applications where id = '11111111-1111-1111-1111-111111111111'), 0, 'another user cannot select optional application data');
update public.applications set salary_info = 'exfiltrated', recruiter_name = 'exfiltrated', recruiter_contact = 'exfiltrated' where id = '11111111-1111-1111-1111-111111111111';
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select is((select salary_info from public.applications where id = '11111111-1111-1111-1111-111111111111'), '50000 SEK/month', 'another user cannot update optional application data');
select is((select recruiter_name from public.applications where id = '11111111-1111-1111-1111-111111111111'), 'Anna Svensson', 'another user cannot update recruiter name');
select is((select recruiter_contact from public.applications where id = '11111111-1111-1111-1111-111111111111'), null::text, 'another user cannot update recruiter contact');

-- Conversation notes are scoped to both the note owner and the application owner.
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
insert into public.conversation_notes (id, application_id, user_id, note, noted_at)
values ('aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111',
        'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Discussed salary', '2026-12-03T10:20:00Z');
select is((select note from public.conversation_notes where id = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'), 'Discussed salary', 'owner can insert a conversation note');
select is((select application_id from public.conversation_notes where id = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'), '11111111-1111-1111-1111-111111111111'::uuid, 'conversation note keeps its application relationship');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
insert into public.applications (id, user_id, title, company, applied_date, location, posting_url)
values ('44444444-4444-4444-8444-444444444444', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Other job', 'Other Co', '2026-11-19', 'Oslo', 'https://other.example/job');
select is((select count(*)::integer from public.conversation_notes where application_id = '11111111-1111-1111-1111-111111111111'), 0, 'another user cannot read the owner conversation note');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select throws_ok(
  $$insert into public.conversation_notes (application_id, user_id, note)
    values ('44444444-4444-4444-8444-444444444444', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'cross-tenant')$$,
  '42501', 'new row violates row-level security policy for table "conversation_notes"', 'owner cannot attach a note to another user''s application'
);
select throws_ok(
  $$insert into public.conversation_notes (application_id, user_id, note)
    values ('11111111-1111-1111-1111-111111111111', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'spoofed owner')$$,
  '42501', 'new row violates row-level security policy for table "conversation_notes"', 'a posted user id cannot spoof another owner'
);
select throws_ok(
  $$update public.conversation_notes set application_id = '44444444-4444-4444-8444-444444444444' where id = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'$$,
  '42501', 'new row violates row-level security policy for table "conversation_notes"', 'owner cannot reassign a note to another application'
);
delete from public.applications where id = '11111111-1111-1111-1111-111111111111';
select is((select count(*)::integer from public.conversation_notes where id = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa'), 0, 'deleting an application cascades its conversation notes');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select is(
  (select count(*)::integer from public.status_history),
  1,
  'second user can read only its own status_history'
);

select * from finish();
rollback;
