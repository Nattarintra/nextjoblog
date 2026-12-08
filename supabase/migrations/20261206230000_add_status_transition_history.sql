-- Keep status history order stable for equal timestamps and across all write paths.
create sequence public.status_history_transition_order_seq;

alter table public.status_history
  add column transition_order bigint;

with ordered_history as (
  select
    id,
    nextval('public.status_history_transition_order_seq') as transition_order
  from public.status_history
  order by application_id, changed_at, id
)
update public.status_history history
set transition_order = ordered_history.transition_order
from ordered_history
where history.id = ordered_history.id;

alter table public.status_history
  alter column transition_order set default nextval('public.status_history_transition_order_seq'),
  alter column transition_order set not null;

select setval(
  'public.status_history_transition_order_seq',
  coalesce((select max(transition_order) from public.status_history), 1),
  exists (select 1 from public.status_history)
);

create index status_history_application_transition_order_idx
  on public.status_history(application_id, transition_order);

create function public.record_status_transition()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if old.status is distinct from new.status then
    insert into public.status_history (application_id, user_id, status, changed_at)
    values (new.id, new.user_id, new.status, now());
  end if;
  return new;
end;
$$;

revoke execute on function public.record_status_transition() from public, anon, authenticated;

create trigger on_application_status_updated
  after update of status on public.applications
  for each row execute procedure public.record_status_transition();

drop policy "status_history_owner" on public.status_history;
create policy "status_history_owner_select" on public.status_history
  for select using (auth.uid() = user_id);

revoke insert, update, delete on public.status_history from anon, authenticated;
