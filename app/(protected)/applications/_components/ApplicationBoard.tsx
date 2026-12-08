"use client";

import { groupApplicationsByStatus } from "@/lib/applications/kanban";
import type { ApplicationSummary } from "@/lib/applications/types";

import { ApplicationColumn } from "./ApplicationColumn";

export function ApplicationBoard({ applications }: { applications: readonly ApplicationSummary[] }) {
  const columns = groupApplicationsByStatus(applications);

  return (
    <div aria-label="Applications board" role="region" tabIndex={0} className="-mx-1 overflow-x-auto overscroll-x-contain pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure">
      <div className="flex min-w-max gap-3" data-testid="application-board">
        {columns.map((column) => <ApplicationColumn key={column.status} column={column} />)}
      </div>
    </div>
  );
}
