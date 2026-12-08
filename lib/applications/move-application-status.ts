import { isUuid } from "@/lib/applications/uuid";
import type { StatusTransitionFormState, StatusTransitionInput } from "@/lib/applications/types";
import { moveApplicationStatus, type StatusTransitionDependencies } from "@/lib/applications/status-transition";

export { moveApplicationStatus } from "@/lib/applications/status-transition";

export function moveApplicationStatusFromForm(
  dependencies: StatusTransitionDependencies,
  input: StatusTransitionInput & { userId: string },
): Promise<StatusTransitionFormState> {
  return moveApplicationStatus(dependencies, input);
}

export function hasValidApplicationId(input: string): boolean {
  return isUuid(input);
}
