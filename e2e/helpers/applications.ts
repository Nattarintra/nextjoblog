import { expect, type Page } from "@playwright/test";

import { FIELD_LABELS } from "@/lib/applications/messages";
import { NEW_APPLICATION_PATH } from "@/lib/applications/paths";
import { STATUS_DISPLAY } from "@/lib/applications/status";
import type { ApplicationStatus } from "@/lib/applications/types";
import type { ApplicationFormValues, FieldName, RequiredFieldName } from "@/lib/applications/types";

export type ApplicationInput = Record<Exclude<RequiredFieldName, "applied_date">, string>;
export type OptionalApplicationInput = Pick<ApplicationFormValues, "closing_date" | "salary_info" | "work_format" | "contract_type" | "discipline" | "tech_stack">;

export function buildApplicationInput(label: string): ApplicationInput {
  const unique = `${label}-${Date.now()}`;
  return {
    title: `Engineer ${unique}`,
    company: `Acme ${unique}`,
    location: "Bangkok",
    posting_url: `https://example.com/jobs/${unique}`,
  };
}

/** Labels render with a required marker, so match on the label prefix. */
export function fieldInput(page: Page, field: FieldName) {
  return page.getByLabel(new RegExp(`^${FIELD_LABELS[field]}`));
}

export async function openNewApplicationForm(page: Page) {
  await page.goto(NEW_APPLICATION_PATH);
  await expect(fieldInput(page, "title")).toBeVisible();
}

export async function fillApplicationForm(page: Page, input: ApplicationInput) {
  for (const [field, value] of Object.entries(input)) {
    await fieldInput(page, field as RequiredFieldName).fill(value);
  }
}

export async function moveApplicationThroughBoard(
  page: Page,
  title: string,
  targetStatus: ApplicationStatus,
) {
  const card = page.locator("article").filter({ has: page.getByText(title, { exact: true }) });
  await card.getByRole("button", { name: /move application/i }).click();
  await page.getByRole("menuitem", { name: STATUS_DISPLAY[targetStatus].label, exact: true }).click();
  const targetColumn = page.locator("section").filter({
    has: page.getByRole("heading", { name: STATUS_DISPLAY[targetStatus].label, exact: true }),
  });
  await expect(targetColumn
    .getByRole("article")
    .filter({ has: page.getByText(title, { exact: true }) }))
    .toBeVisible();
}
