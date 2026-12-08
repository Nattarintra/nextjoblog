import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/applications", () => ({
  moveApplicationStatusAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

import { ApplicationBoard } from "@/app/(protected)/applications/_components/ApplicationBoard";
import { ApplicationStatusMenu } from "@/app/(protected)/applications/_components/ApplicationStatusMenu";
import { ApplicationViewSwitch } from "@/app/(protected)/applications/_components/ApplicationViewSwitch";
import { APPLICATION_STATUSES, type ApplicationSummary } from "@/lib/applications/types";

afterEach(cleanup);

function application(overrides: Partial<ApplicationSummary> = {}): ApplicationSummary {
  return {
    id: "a1",
    title: "Frontend Engineer",
    company: "Spotify",
    applied_date: "2026-12-01",
    location: "Remote",
    posting_url: "https://example.com/job",
    status: "applied",
    ...overrides,
  };
}

describe("ApplicationBoard", () => {
  it("renders all canonical columns and preserves card data", () => {
    render(<ApplicationBoard applications={[application()]} />);

    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toHaveLength(APPLICATION_STATUSES.length);
    expect(screen.getByText("Spotify")).toBeTruthy();
    expect(screen.getByText("Frontend Engineer")).toBeTruthy();
    expect(screen.getByText("Remote")).toBeTruthy();
    expect(screen.getByText("Preparing application")).toBeTruthy();
  });

  it("submits the shared status action when a card is dropped into a column", () => {
    const requestSubmit = vi.spyOn(HTMLFormElement.prototype, "requestSubmit");
    render(<ApplicationBoard applications={[application()]} />);

    const targetColumn = screen.getByRole("heading", { name: "Rejected" }).closest("section");
    expect(targetColumn).toBeTruthy();
    fireEvent.drop(targetColumn!, {
      dataTransfer: {
        getData: () => "a1",
        dropEffect: "none",
      },
    });

    expect(requestSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "status", value: "rejected" }));
    requestSubmit.mockRestore();
  });
});

describe("ApplicationViewSwitch", () => {
  it("keeps list as the default destination and links board through the URL", () => {
    render(<ApplicationViewSwitch currentView="list" />);
    expect(screen.getByRole("link", { name: "list" }).getAttribute("href")).toBe("/applications?view=list");
    expect(screen.getByRole("link", { name: "board" }).getAttribute("href")).toBe("/applications?view=board");
    expect(screen.getByRole("link", { name: "list" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("ApplicationStatusMenu", () => {
  it("exposes every target status and disables the current status", async () => {
    render(<ApplicationStatusMenu applicationId="a1" currentStatus="applied" state={undefined} pending={false} />);
    fireEvent.click(screen.getByRole("button", { name: /move application/i }));
    const menu = await waitFor(() => screen.getByRole("menu"));
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(APPLICATION_STATUSES.length);
    expect((within(menu).getByRole("menuitem", { name: /applied \(current\)/i }) as HTMLButtonElement).disabled).toBe(true);
  });
});
