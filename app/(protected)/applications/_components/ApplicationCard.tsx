"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { moveApplicationStatusAction } from "@/app/actions/applications";
import { applicationDetailPath } from "@/lib/applications/paths";
import { withStatusTransitionFailureRecovery } from "@/lib/applications/client-submit";
import type { ApplicationStatus, ApplicationSummary, StatusTransitionFormState } from "@/lib/applications/types";

import { ApplicationStatusMenu } from "./ApplicationStatusMenu";

const submitStatusTransition = withStatusTransitionFailureRecovery(moveApplicationStatusAction);

export function ApplicationCard({
  application,
  onStatusChange,
}: {
  application: ApplicationSummary;
  onStatusChange: (applicationId: string, status: ApplicationStatus) => void;
}) {
  const [state, setState] = useState<StatusTransitionFormState>(undefined);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const submittedStatus = useRef<ApplicationStatus | undefined>(undefined);
  const { id, title, company, location, status } = application;

  useEffect(() => {
    if (state?.status !== "success" || !submittedStatus.current) return;
    onStatusChange(id, submittedStatus.current);
    router.refresh();
  }, [id, onStatusChange, router, state?.status]);

  return (
    <form
      data-status-form={id}
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = event.nativeEvent.submitter;
        if (submitter instanceof HTMLButtonElement && submitter.name === "status") {
          submittedStatus.current = submitter.value as ApplicationStatus;
        }
        const formData = new FormData(event.currentTarget);
        if (submitter instanceof HTMLButtonElement && submitter.name) {
          formData.set(submitter.name, submitter.value);
        }
        startTransition(() => {
          void submitStatusTransition(state, formData).then(setState);
        });
      }}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
      }}
      className="block"
    >
      <Card
        as="article"
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", id);
        }}
        className={`p-3 transition-shadow hover:shadow-md ${pending ? "opacity-60" : ""}`}
      >
        <a href={applicationDetailPath(id)} className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure">
          <p className="truncate font-semibold text-ink">{company}</p>
          <p className="mt-1 line-clamp-2 text-sm text-text-2">{title}</p>
          <p className="mt-2 truncate text-xs text-text-3">{location}</p>
        </a>
        <div className="mt-3 flex items-center justify-between gap-2">
          <StatusBadge status={status} />
          <ApplicationStatusMenu applicationId={id} currentStatus={status} state={state} pending={pending} />
        </div>
      </Card>
    </form>
  );
}
