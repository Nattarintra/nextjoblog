"use client";

import { useActionState, useState } from "react";

import { saveConversationNoteAction } from "@/app/actions/applications";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormField, useFormFieldControl } from "@/components/ui/FormField";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { controlClassName } from "@/components/ui/control-styles";
import { DatePicker } from "@/components/ui/DatePicker";
import { CONVERSATION_NOTE_MESSAGES } from "@/lib/applications/messages";
import { formatConversationNoteDateTime } from "@/lib/applications/conversation-notes";
import type { ConversationNote, ConversationNoteFormState } from "@/lib/applications/types";

type Submit = (previousState: ConversationNoteFormState, formData: FormData) => Promise<ConversationNoteFormState>;

type Props = {
  applicationId: string;
  notes: ConversationNote[];
  timeZone: string;
  today: string;
  submit?: Submit;
};

function Textarea({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { id, name, required, invalid, describedBy } = useFormFieldControl();
  return <textarea id={id} name={name} value={value} onChange={(event) => onChange(event.target.value)} required={required} aria-invalid={invalid} aria-describedby={describedBy} rows={4} placeholder={CONVERSATION_NOTE_MESSAGES.placeholder} className={`${controlClassName(invalid)} resize-y`} />;
}

function submittedValues(formData: FormData) {
  const read = (field: "note" | "noted_at_date") => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return { note: read("note"), noted_at_date: read("noted_at_date") };
}

function ConversationNoteForm({ applicationId, today, formAction, state, pending }: { applicationId: string; today: string; formAction: (formData: FormData) => void; state: ConversationNoteFormState; pending: boolean }) {
  const formValues = state && state.status !== "success" ? state.values : { note: "", noted_at_date: state?.status === "success" ? state.today : today };
  const [note, setNote] = useState(formValues.note);
  const [date, setDate] = useState(formValues.noted_at_date);
  const errors = state?.status === "invalid" ? state.errors : {};
  const saveFailed = state?.status === "error";
  const canSubmit = note.trim().length > 0 && !pending;
  return (
    <form action={formAction} noValidate>
      <input type="hidden" name="application_id" value={applicationId} />
      <p aria-live="polite" className="sr-only">{state?.status === "success" ? CONVERSATION_NOTE_MESSAGES.changesSaved : ""}</p>
      {saveFailed && (
        <Alert tone="danger" className="mb-4" action={<Button type="submit" size="sm" variant="secondary" pending={pending}>{CONVERSATION_NOTE_MESSAGES.retry}</Button>}>
          {CONVERSATION_NOTE_MESSAGES.saveFailed}
        </Alert>
      )}
      <FormField name="note" label={CONVERSATION_NOTE_MESSAGES.addLabel} error={errors.note}>
        <Textarea value={note} onChange={(value) => setNote(value)} />
      </FormField>
      <FormField name="noted_at_date" label={CONVERSATION_NOTE_MESSAGES.dateLabel} error={errors.noted_at_date}>
        <DatePicker today={today} value={date || formValues.noted_at_date} maxDate={today} onChange={setDate} />
      </FormField>
      <Button type="submit" disabled={!canSubmit} pending={pending}>{CONVERSATION_NOTE_MESSAGES.save}</Button>
    </form>
  );
}

export function ConversationNotesCard({ applicationId, notes, timeZone, today, submit = saveConversationNoteAction }: Props) {
  const [successResetCount, setSuccessResetCount] = useState(0);
  const [state, formAction, pending] = useActionState<ConversationNoteFormState, FormData>(
    async (_previousState, formData) => {
      try {
        const result = await submit(_previousState, formData);
        if (result?.status === "success") setSuccessResetCount((count) => count + 1);
        return result;
      } catch {
        return { status: "error", values: submittedValues(formData) };
      }
    },
    undefined,
  );

  const formKey = state?.status === "success" ? `success-${successResetCount}` : state ? JSON.stringify(state) : "initial";

  return (
    <section aria-labelledby="conversation-notes-heading">
      <SectionLabel><span id="conversation-notes-heading">{CONVERSATION_NOTE_MESSAGES.sectionLabel}</span></SectionLabel>
      <Card className="p-4">
        <div key={formKey}>
          <ConversationNoteForm applicationId={applicationId} today={today} formAction={formAction} state={state} pending={pending} />
        </div>
        <ol className="mt-5 divide-y divide-border" aria-label={CONVERSATION_NOTE_MESSAGES.sectionLabel}>
          {notes.map((item) => (
            <li key={item.id} className="py-3 first:pt-0 last:pb-0">
              <time dateTime={item.notedAt} className="text-xs font-semibold text-text-3">{formatConversationNoteDateTime(item.notedAt, timeZone)}</time>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink">{item.note}</p>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
