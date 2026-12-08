import { APPLICATION_STATUSES, type ApplicationStatus, type ApplicationSummary } from "@/lib/applications/types";

export type ApplicationColumn = {
  status: ApplicationStatus;
  applications: ApplicationSummary[];
};

/** Groups summaries into every canonical status column, preserving domain order. */
export function groupApplicationsByStatus(applications: readonly ApplicationSummary[]): ApplicationColumn[] {
  return APPLICATION_STATUSES.map((status) => ({
    status,
    applications: applications.filter((application) => application.status === status),
  }));
}

export const createApplicationColumns = groupApplicationsByStatus;
