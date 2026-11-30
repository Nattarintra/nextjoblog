"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/icons";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { Toast } from "@/components/ui/Toast";
import { saveRecruiterContactAction } from "@/app/actions/applications";
import { RECRUITER_MESSAGES } from "@/lib/applications/messages";
import { RECRUITER_TOAST_DISMISS_MS } from "@/lib/applications/limits";
import type { RecruiterContact, RecruiterContactInput } from "@/lib/applications/types";

import { RecruiterContactEditor, type RecruiterContactSubmit } from "./RecruiterContactEditor";
import { recruiterInitials } from "./recruiter-contact-view";

type RecruiterContactCardProps = {
  applicationId: string;
  contact: RecruiterContact;
  submit?: RecruiterContactSubmit;
};

export function RecruiterContactCard({ applicationId, contact: initialContact, submit = saveRecruiterContactAction }: RecruiterContactCardProps) {
  const [contact, setContact] = useState(initialContact);
  const [open, setOpen] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const onSaved = useCallback((state: { status: "success"; contact: RecruiterContact }) => {
    setContact(state.contact);
    setOpen(false);
    setShowToast(true);
  }, []);
  useEffect(() => {
    if (!showToast) return;
    const timeout = window.setTimeout(() => setShowToast(false), RECRUITER_TOAST_DISMISS_MS);
    return () => window.clearTimeout(timeout);
  }, [showToast]);
  const values: RecruiterContactInput = {
    recruiter_name: contact.recruiterName ?? "",
    recruiter_contact: contact.recruiterContact ?? "",
  };
  const hasName = Boolean(contact.recruiterName);
  const hasContact = Boolean(contact.recruiterContact);
  const hasRecruiter = hasName || hasContact;

  return (
    <>
      <section>
        <SectionLabel>{RECRUITER_MESSAGES.sectionLabel ?? "Recruiter"}</SectionLabel>
        <Card className="p-4">
          {hasRecruiter ? (
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-on-dark" aria-hidden="true">{recruiterInitials(contact.recruiterName ?? "")}</div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-ink">{contact.recruiterName ?? RECRUITER_MESSAGES.noRecruiterName}</div>
                <div className="truncate text-sm text-text-2">{contact.recruiterContact ?? RECRUITER_MESSAGES.noContactDetails}</div>
              </div>
              <Button ref={triggerRef} variant="ghost" size="sm" aria-label={RECRUITER_MESSAGES.editRecruiter} onClick={() => setOpen(true)}>
                <Icon name="edit" size={15} />
                <span className="sr-only">{RECRUITER_MESSAGES.editRecruiter}</span>
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm text-text-2">{RECRUITER_MESSAGES.noRecruiter}</div>
              <Button ref={triggerRef} variant="secondary" size="sm" aria-label={RECRUITER_MESSAGES.addRecruiter} onClick={() => setOpen(true)}>
                <Icon name="plus" size={15} />
                {RECRUITER_MESSAGES.addRecruiter}
              </Button>
            </div>
          )}
        </Card>
      </section>
      {open && <RecruiterContactEditor applicationId={applicationId} initialValues={values} onClose={() => setOpen(false)} onSaved={onSaved} submit={submit} />}
      {showToast && <Toast title={RECRUITER_MESSAGES.changesSaved} body={RECRUITER_MESSAGES.changesSavedDetail} dismissLabel={RECRUITER_MESSAGES.dismissChangesSaved} onDismiss={() => setShowToast(false)} />}
    </>
  );
}
