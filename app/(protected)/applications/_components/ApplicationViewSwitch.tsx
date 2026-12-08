import Link from "next/link";

import { APPLICATIONS_PATH } from "@/lib/applications/paths";

export type ApplicationView = "list" | "board";

export function ApplicationViewSwitch({ currentView }: { currentView: ApplicationView }) {
  return (
    <div role="group" aria-label="Application view" className="inline-flex rounded-[10px] border border-border bg-subtle p-1 text-sm font-semibold">
      {(["list", "board"] as const).map((view) => (
        <Link
          key={view}
          href={`${APPLICATIONS_PATH}?view=${view}`}
          prefetch={false}
          aria-current={currentView === view ? "page" : undefined}
          className={`rounded-[7px] px-3 py-2 capitalize focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azure ${
            currentView === view ? "bg-paper text-ink shadow-sm" : "text-text-2 hover:text-ink"
          }`}
        >
          {view}
        </Link>
      ))}
    </div>
  );
}
