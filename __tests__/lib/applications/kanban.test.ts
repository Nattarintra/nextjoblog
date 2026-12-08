import { describe, expect, it } from "vitest";

import { groupApplicationsByStatus } from "@/lib/applications/kanban";
import { APPLICATION_STATUSES, type ApplicationSummary } from "@/lib/applications/types";

function application(id: string, status: ApplicationSummary["status"]): ApplicationSummary {
  return {
    id,
    title: `Role ${id}`,
    company: `Company ${id}`,
    applied_date: "2026-12-01",
    location: "Remote",
    posting_url: "https://example.com/job",
    status,
  };
}

describe("groupApplicationsByStatus", () => {
  it("returns every canonical status in domain order, including empty columns", () => {
    const columns = groupApplicationsByStatus([
      application("rejected-1", "rejected"),
      application("applied-1", "applied"),
      application("applied-2", "applied"),
    ]);

    expect(columns.map(({ status }) => status)).toEqual([...APPLICATION_STATUSES]);
    expect(columns.find(({ status }) => status === "applied")?.applications.map(({ id }) => id)).toEqual(["applied-1", "applied-2"]);
    expect(columns.find(({ status }) => status === "interested")?.applications).toEqual([]);
  });
});
