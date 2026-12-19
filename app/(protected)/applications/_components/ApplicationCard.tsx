"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { moveApplicationStatusAction } from "@/app/actions/applications";
import { applicationDetailPath } from "@/lib/applications/paths";
import { withStatusTransitionFailureRecovery } from "@/lib/applications/client-submit";
import type { ApplicationStatus, ApplicationSummary } from "@/lib/applications/types";

import { ApplicationStatusMenu } from "./ApplicationStatusMenu";

const submitStatusTransition = withStatusTransitionFailureRecovery(moveApplicationStatusAction);

export function ApplicationCard({
  application,
  onStatusChange,
}: {
  application: ApplicationSummary;
  onStatusChange: (applicationId: string, status: ApplicationStatus) => void;
}) {
  const [state, formAction, pending] = useActionState(submitStatusTransition, undefined);
  const router = useRouter();
  const submittedStatus = useRef<ApplicationStatus | undefined>(undefined);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const { id, title, company, location, status } = application;

  useEffect(() => {
    if (state?.status !== "success" || !submittedStatus.current) return;
    onStatusChange(id, submittedStatus.current);
    router.refresh();
  }, [id, onStatusChange, router, state?.status]);

  return (
    <form
      action={formAction}
      data-status-form={id}
      onSubmit={(event) => {
        setStatusMenuOpen(false);
        const submitter = event.nativeEvent.submitter;
        if (submitter instanceof HTMLButtonElement && submitter.name === "status") {
          submittedStatus.current = submitter.value as ApplicationStatus;
        }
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
          <ApplicationStatusMenu
            applicationId={id}
            currentStatus={status}
            state={state}
            pending={pending}
            open={statusMenuOpen}
            onOpenChange={setStatusMenuOpen}
          />
        </div>
      </Card>
    </form>
  );
}
