"use client";

import { useActionState, useLayoutEffect, useRef } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorSummary } from "@/components/ui/ErrorSummary";
import { FormField } from "@/components/ui/FormField";
import { TextInput } from "@/components/ui/TextInput";
import { fieldId } from "@/components/ui/field-ids";
import { RECRUITER_MESSAGES } from "@/lib/applications/messages";
import type { RecruiterContactFormState, RecruiterContactInput } from "@/lib/applications/types";

import { useBodyScrollLock } from "../../../_components/useBodyScrollLock";

const HEADING_ID = "recruiter-contact-heading";
const DESCRIPTION_ID = "recruiter-contact-description";

export type RecruiterContactSubmit = (
  previousState: RecruiterContactFormState,
  formData: FormData,
) => Promise<RecruiterContactFormState>;

type RecruiterContactEditorProps = {
  applicationId: string;
  initialValues: RecruiterContactInput;
  onClose: () => void;
  onSaved: (state: Extract<RecruiterContactFormState, { status: "success" }>) => void;
  submit: RecruiterContactSubmit;
};

function readValues(formData: FormData): RecruiterContactInput {
  const read = (field: keyof RecruiterContactInput) => {
    const value = formData.get(field);
    return typeof value === "string" ? value : "";
  };
  return { recruiter_name: read("recruiter_name"), recruiter_contact: read("recruiter_contact") };
}

function errorItems(errors: NonNullable<Extract<RecruiterContactFormState, { status: "invalid" }>["errors"]>) {
  return (["recruiter_name", "recruiter_contact"] as const).flatMap((field) => {
    const message = errors[field];
    return message ? [{ fieldId: fieldId(field), message }] : [];
  });
}

export function RecruiterContactEditor({ applicationId, initialValues, onClose, onSaved, submit }: RecruiterContactEditorProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const firstInvalidRef = useRef<string | null>(null);
  const [state, formAction, pending] = useActionState<RecruiterContactFormState, FormData>(
    async (previousState, formData) => {
      try {
        return await submit(previousState, formData);
      } catch {
        return { status: "error", values: readValues(formData) };
      }
    },
    undefined,
  );
  useBodyScrollLock(true);

  const values = state && state.status !== "success" ? state.values : initialValues;
  const errors = state?.status === "invalid" ? state.errors : {};
  const hasSaveError = state?.status === "error";

  useLayoutEffect(() => {
    if (state?.status !== "invalid") return;
    const first = errorItems(state.errors)[0];
    if (first && firstInvalidRef.current !== first.fieldId) {
      firstInvalidRef.current = first.fieldId;
      document.getElementById(first.fieldId)?.focus();
    }
  }, [state]);

  useLayoutEffect(() => {
    if (state?.status === "success") onSaved(state);
  }, [onSaved, state]);

  return (
    <Dialog
      labelledBy={HEADING_ID}
      describedBy={DESCRIPTION_ID}
      busy={pending}
      firstFocusableRef={closeRef}
      lastFocusableRef={saveRef}
      initialFocusRef={closeRef}
      onEscape={onClose}
      onBackdropClick={onClose}
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 id={HEADING_ID} className="text-[19px] font-semibold text-ink">{RECRUITER_MESSAGES.editRecruiter}</h2>
          <p id={DESCRIPTION_ID} className="mt-1 text-sm text-text-2">{RECRUITER_MESSAGES.editorDescription}</p>
        </div>
        <Button variant="ghost" size="sm" aria-label={RECRUITER_MESSAGES.closeEditor} onClick={onClose}>×</Button>
      </div>
      <form action={formAction} noValidate>
        <input type="hidden" name="application_id" value={applicationId} />
        {errorItems(errors).length > 0 && <ErrorSummary heading={RECRUITER_MESSAGES.errorSummaryHeading} items={errorItems(errors)} />}
        {hasSaveError && (
          <Alert tone="danger" className="mb-4" action={<Button type="submit" size="sm" variant="secondary" pending={pending}>{RECRUITER_MESSAGES.retry}</Button>}>
            {RECRUITER_MESSAGES.saveFailed}
          </Alert>
        )}
        <FormField name="recruiter_name" label={RECRUITER_MESSAGES.nameLabel} required error={errors.recruiter_name}>
          <TextInput autoComplete="name" defaultValue={values.recruiter_name} />
        </FormField>
        <FormField name="recruiter_contact" label={RECRUITER_MESSAGES.contactLabel} help={RECRUITER_MESSAGES.contactHelp} error={errors.recruiter_contact}>
          <TextInput autoComplete="email" defaultValue={values.recruiter_contact} />
        </FormField>
        <div className="flex flex-col-reverse gap-2.5 md:flex-row md:justify-end">
          <Button ref={closeRef} type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button ref={saveRef} type="submit" pending={pending}>{RECRUITER_MESSAGES.save}</Button>
        </div>
      </form>
    </Dialog>
  );
}
