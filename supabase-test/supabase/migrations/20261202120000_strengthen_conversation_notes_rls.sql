drop policy if exists "conversation_notes_owner" on public.conversation_notes;

create policy "conversation_notes_owner" on public.conversation_notes
  for all
  using (
    auth.uid() = conversation_notes.user_id
    and exists (
      select 1
      from public.applications
      where applications.id = conversation_notes.application_id
        and applications.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = conversation_notes.user_id
    and exists (
      select 1
      from public.applications
      where applications.id = conversation_notes.application_id
        and applications.user_id = auth.uid()
    )
  );
