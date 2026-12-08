"use client";

import { STATUS_DISPLAY } from "@/lib/applications/status";
import type { ApplicationColumn as ApplicationColumnModel } from "@/lib/applications/kanban";
import type { ApplicationStatus } from "@/lib/applications/types";

import { ApplicationCard } from "./ApplicationCard";

export function ApplicationColumn({
  column,
  onStatusChange,
}: {
  column: ApplicationColumnModel;
  onStatusChange: (applicationId: string, status: ApplicationStatus) => void;
}) {
  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const applicationId = event.dataTransfer.getData("text/plain");
    if (!applicationId) return;
    const form = Array.from(document.querySelectorAll<HTMLFormElement>("[data-status-form]"))
      .find((candidate) => candidate.dataset.statusForm === applicationId);
    const target = form?.querySelector<HTMLButtonElement>(`button[name="status"][value="${column.status}"]`);
    if (target && form) form.requestSubmit(target);
  }

  return (
    <section
      aria-labelledby={`application-column-${column.status}`}
      onDragOver={(event) => event.preventDefault()}
      onDrop={handleDrop}
      className="flex min-h-64 w-[min(78vw,18rem)] flex-none flex-col rounded-[14px] border border-border bg-subtle p-2.5 sm:w-72"
    >
      <div className="flex items-center justify-between gap-2 px-1.5 pb-2">
        <h2 id={`application-column-${column.status}`} className="text-sm font-semibold text-ink">{STATUS_DISPLAY[column.status].label}</h2>
        <span aria-label={`${column.applications.length} applications`} className="rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-text-2">
          {column.applications.length}
        </span>
      </div>
      <div className="flex min-h-40 flex-1 flex-col gap-2" aria-live="polite">
        {column.applications.map((application) => (
          <ApplicationCard key={application.id} application={application} onStatusChange={onStatusChange} />
        ))}
        {column.applications.length === 0 && <p className="px-1.5 py-5 text-center text-xs text-text-3">No applications</p>}
      </div>
    </section>
  );
}
