"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { STATUS_DISPLAY } from "@/lib/applications/status";
import { APPLICATION_STATUSES, type ApplicationStatus, type StatusTransitionFormState } from "@/lib/applications/types";
import { STATUS_TRANSITION_MESSAGES } from "@/lib/applications/messages";

type ApplicationStatusMenuProps = {
  applicationId: string;
  currentStatus: ApplicationStatus;
  state: StatusTransitionFormState;
  pending: boolean;
};

export function ApplicationStatusMenu({ applicationId, currentStatus, state, pending }: ApplicationStatusMenuProps) {
  const [open, setOpen] = useState(false);
  const attemptedStatus = state?.status === "error" ? state.values.targetStatus : "";

  return (
    <div className="relative" data-status-menu>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={"Move application: " + STATUS_DISPLAY[currentStatus].label}
        onClick={() => setOpen((value) => !value)}
        disabled={pending}
      >
        Move
      </Button>
      {open && (
        <div role="menu" aria-label="Choose target status" className="absolute right-0 z-10 mt-1 min-w-52 rounded-[10px] border border-border bg-paper p-1 shadow-lg">
          {APPLICATION_STATUSES.map((status) => (
            <button
              key={status}
              type="submit"
              name="status"
              value={status}
              role="menuitem"
              disabled={status === currentStatus || pending}
              aria-current={status === currentStatus ? "true" : undefined}
              aria-label={status === currentStatus ? STATUS_DISPLAY[status].label + " (current)" : STATUS_DISPLAY[status].label}
              onClick={() => setOpen(false)}
              className="flex min-h-11 w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-subtle focus-visible:outline-2 focus-visible:outline-azure disabled:cursor-not-allowed disabled:opacity-50"
            >
              {STATUS_DISPLAY[status].label}
              {status === currentStatus && <span className="text-xs text-text-3">Current</span>}
            </button>
          ))}
        </div>
      )}
      <input type="hidden" name="application_id" value={applicationId} />
      <input type="hidden" name="expected_status" value={currentStatus} />
      {APPLICATION_STATUSES.map((status) => (
        <button key={`drag-${status}`} type="submit" name="status" value={status} hidden aria-hidden="true" tabIndex={-1} />
      ))}
      {state?.status === "error" && (
        <Alert
          tone="danger"
          className="mt-2 text-xs"
          action={
            attemptedStatus ? (
              <button type="submit" name="status" value={attemptedStatus} className="font-semibold underline focus-visible:outline-2 focus-visible:outline-azure">
                {STATUS_TRANSITION_MESSAGES.retry}
              </button>
            ) : undefined
          }
        >
          {STATUS_TRANSITION_MESSAGES.saveFailed}
        </Alert>
      )}
      {state?.status === "invalid" && <Alert tone="danger" className="mt-2 text-xs">{STATUS_TRANSITION_MESSAGES.saveFailed}</Alert>}
      {state?.status === "success" && <p role="status" className="mt-2 text-xs text-success-text">{STATUS_TRANSITION_MESSAGES.changesSaved}</p>}
    </div>
  );
}
