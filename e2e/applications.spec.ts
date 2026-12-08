import { expect, test, type Page } from "@playwright/test";

import {
  APPLICATION_MESSAGES,
  APPLICATION_PAGE_MESSAGES,
  CONVERSATION_NOTE_MESSAGES,
  RECRUITER_MESSAGES,
} from "@/lib/applications/messages";
import { DEFAULT_TIME_ZONE } from "@/lib/applications/limits";
import { APPLICATIONS_PATH } from "@/lib/applications/paths";
import { NAV_MESSAGES } from "@/lib/navigation/messages";

import {
  buildApplicationInput,
  fieldInput,
  fillApplicationForm,
  moveApplicationThroughBoard,
  openNewApplicationForm,
} from "./helpers/applications";
import { DESKTOP_VIEWPORT, logInInNewContext, signUpNewUser } from "./helpers/auth-session";
import { expectNoAxeViolations, expectResponsiveScreen } from "./helpers/axe";
import {
  createConfirmedE2EUser,
  deleteE2EUser,
  seedApplicationsForE2EUser,
  supabaseAdmin,
} from "./helpers/supabase-admin";

const APPLIED_STATUS_LABEL = "Applied";
const BOARD_PATH = `${APPLICATIONS_PATH}?view=board`;
const LOGGED_OUT_LOGIN_URL = /\/login\?loggedOut=1$/;
const INJECTION_TITLE = `'; DROP TABLE applications; -- <script>alert(1)</script>`;

test.describe.configure({ mode: "default" });

async function saveApplication(page: Page) {
  await page.getByRole("button", { name: APPLICATION_MESSAGES.save, exact: true }).click();
}

async function choosePill(page: Page, label: string) {
  await page.getByRole("radio", { name: label, exact: true }).locator("xpath=..").click();
}

async function chooseCalendarDay(page: Page, field: RegExp, day: RegExp) {
  await page.getByRole("button", { name: field }).click();
  await page.getByRole("dialog").getByRole("button", { name: day }).click();
}

function ordinalDay(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return `${day}th`;
  return `${day}${day % 10 === 1 ? "st" : day % 10 === 2 ? "nd" : day % 10 === 3 ? "rd" : "th"}`;
}

function calendarDateLabel(date: Date): RegExp {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DEFAULT_TIME_ZONE,
    month: "long",
    day: "numeric",
    year: "numeric",
  }).formatToParts(date);
  const month = parts.find(({ type }) => type === "month")?.value;
  const day = Number(parts.find(({ type }) => type === "day")?.value);
  const year = parts.find(({ type }) => type === "year")?.value;
  return new RegExp(`${month} ${ordinalDay(day)}, ${year}`);
}

async function chooseConversationDate(page: Page, date: Date) {
  await page.getByRole("button", { name: /note date/i }).click();
  const dialog = page.getByRole("dialog");
  const label = calendarDateLabel(date);
  for (let month = 0; month < 2; month += 1) {
    const day = dialog.getByRole("button", { name: label });
    if (await day.count()) {
      await day.click();
      return;
    }
    await dialog.getByRole("button", { name: /previous month/i }).click();
  }
  throw new Error(`Could not find conversation date ${label}`);
}

async function fillOptionalDetails(page: Page) {
  await chooseCalendarDay(page, /applied date/i, /25th/);
  await chooseCalendarDay(page, /closing date/i, /20th/);
  await fieldInput(page, "salary_info").fill("50000 SEK/month");
  await choosePill(page, "Remote");
  await choosePill(page, "Fixed-term");
  await choosePill(page, "Frontend");
  const technologies = fieldInput(page, "tech_stack");
  await technologies.fill("React");
  await technologies.press("Enter");
  await technologies.fill("TypeScript");
  await technologies.press("Enter");
}

test("logs an application, redirects to detail, and shows optional details", async ({ browser }, testInfo) => {
  const { context, page } = await signUpNewUser(browser, "apps-add", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("add");

  await openNewApplicationForm(page);
  await fillApplicationForm(page, input);
  await fillOptionalDetails(page);
  await saveApplication(page);

  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: input.title })).toBeVisible();
  await expect(page.getByText("50000 SEK/month")).toBeVisible();
  await expect(page.getByText("Fixed-term")).toBeVisible();
  await expect(page.getByText("React")).toBeVisible();
  await expect(page.getByText("TypeScript")).toBeVisible();
  await expectNoAxeViolations(page);
  await expectResponsiveScreen(page, testInfo, "application-detail");
  const detailUrl = page.url();
  await page.goto(APPLICATIONS_PATH);
  await expectResponsiveScreen(page, testInfo, "applications-list");
  const row = page.getByRole("listitem").filter({ hasText: input.title });
  await expect(row).toContainText(input.company);
  await expect(row).toContainText(APPLIED_STATUS_LABEL);
  await row.getByRole("link", { name: input.title, exact: true }).click();
  await expect(page).toHaveURL(detailUrl);
  await context.close();
});

test("another user never sees the application", async ({ browser }) => {
  let ownerUser: Awaited<ReturnType<typeof createConfirmedE2EUser>> | undefined;
  let otherUser: Awaited<ReturnType<typeof createConfirmedE2EUser>> | undefined;
  let owner: Awaited<ReturnType<typeof logInInNewContext>> | undefined;
  let other: Awaited<ReturnType<typeof logInInNewContext>> | undefined;

  try {
    ownerUser = await createConfirmedE2EUser("apps-owner");
    owner = await logInInNewContext(browser, ownerUser.email, DESKTOP_VIEWPORT);
    const input = buildApplicationInput("isolation");
    await openNewApplicationForm(owner.page);
    await fillApplicationForm(owner.page, input);
    await saveApplication(owner.page);
    await expect(owner.page).toHaveURL(/\/applications\/[0-9a-f-]+$/);
    const detailUrl = owner.page.url();

    otherUser = await createConfirmedE2EUser("apps-other");
    other = await logInInNewContext(browser, otherUser.email, DESKTOP_VIEWPORT);
    await other.page.goto(APPLICATIONS_PATH);
    await expect(other.page.getByText(APPLICATION_PAGE_MESSAGES.emptyTitle)).toBeVisible();
    await expect(other.page.getByText(input.title)).toHaveCount(0);
    await expectNoAxeViolations(other.page);
    await other.page.goto(detailUrl);
    await expect(other.page.getByRole("heading", { name: APPLICATION_PAGE_MESSAGES.notFoundTitle })).toBeVisible();
    await expectNoAxeViolations(other.page);
  } finally {
    await owner?.context.close();
    await other?.context.close();
    if (ownerUser) await deleteE2EUser(ownerUser.id);
    if (otherUser) await deleteE2EUser(otherUser.id);
  }
});

test("moves applications through the board and preserves ordered history", async ({ browser }) => {
  let ownerUser: Awaited<ReturnType<typeof createConfirmedE2EUser>> | undefined;
  let otherUser: Awaited<ReturnType<typeof createConfirmedE2EUser>> | undefined;
  let owner: Awaited<ReturnType<typeof logInInNewContext>> | undefined;
  let other: Awaited<ReturnType<typeof logInInNewContext>> | undefined;

  try {
    ownerUser = await createConfirmedE2EUser("apps-board-owner");
    owner = await logInInNewContext(browser, ownerUser.email, DESKTOP_VIEWPORT);
    const input = buildApplicationInput("board");
    await openNewApplicationForm(owner.page);
    await fillApplicationForm(owner.page, input);
    await saveApplication(owner.page);
    const applicationId = owner.page.url().split("/").pop()!;

    await owner.page.goto(BOARD_PATH);
    await expect(owner.page.getByRole("region", { name: "Applications board" })).toBeVisible();
    await expectNoAxeViolations(owner.page);

    await moveApplicationThroughBoard(owner.page, input.title, "rejected");
    await moveApplicationThroughBoard(owner.page, input.title, "interview_scheduled");
    await expectNoAxeViolations(owner.page);

    const { data: history, error: historyError } = await supabaseAdmin
      .from("status_history")
      .select("status, transition_order")
      .eq("application_id", applicationId)
      .order("transition_order", { ascending: true });
    expect(historyError).toBeNull();
    expect(history?.map(({ status }) => status)).toEqual(["applied", "rejected", "interview_scheduled"]);
    expect(history?.map(({ transition_order }) => transition_order)).toEqual(
      [...(history ?? [])].sort((left, right) => left.transition_order - right.transition_order).map(({ transition_order }) => transition_order),
    );

    otherUser = await createConfirmedE2EUser("apps-board-other");
    other = await logInInNewContext(browser, otherUser.email, DESKTOP_VIEWPORT);
    await other.page.goto(BOARD_PATH);
    await expect(other.page.getByText(input.title, { exact: true })).toHaveCount(0);
    await expectNoAxeViolations(other.page);
  } finally {
    await owner?.context.close();
    await other?.context.close();
    if (ownerUser) await deleteE2EUser(ownerUser.id);
    if (otherUser) await deleteE2EUser(otherUser.id);
  }
});

test("recovers a failed board move on a narrow viewport", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-board-retry", { width: 375, height: 800 });
  const input = buildApplicationInput("board-retry");

  try {
    await openNewApplicationForm(page);
    await fillApplicationForm(page, input);
    await saveApplication(page);
    await page.goto(BOARD_PATH);

    const board = page.getByRole("region", { name: "Applications board" });
    await expect(board).toBeVisible();
    await expect(board).toHaveCSS("overflow-x", "auto");

    const isServerAction = (request: { method(): string; headers(): Record<string, string> }) =>
      request.method() === "POST" && "next-action" in request.headers();
    await page.route("**/*", (route) => (isServerAction(route.request()) ? route.abort("connectionfailed") : route.continue()));
    const card = page.locator("article").filter({ has: page.getByText(input.title, { exact: true }) });
    await card.getByRole("button", { name: /move application/i }).click();
    await page.getByRole("menuitem", { name: "Rejected", exact: true }).click();
    await expect(card.getByText("Couldn't update the application status. Try again.")).toBeVisible();
    await expect(card).toBeVisible();

    await page.unroute("**/*");
    await card.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Rejected", exact: true })
      .locator("xpath=../..")
      .getByRole("article")
      .filter({ has: page.getByText(input.title, { exact: true }) }))
      .toBeVisible();
    await expectNoAxeViolations(page);
  } finally {
    await context.close();
  }
});

test("foreign and deleted detail URLs share the application not-found state", async ({ browser }) => {
  let ownerUser: Awaited<ReturnType<typeof createConfirmedE2EUser>> | undefined;
  let otherUser: Awaited<ReturnType<typeof createConfirmedE2EUser>> | undefined;
  let owner: Awaited<ReturnType<typeof logInInNewContext>> | undefined;
  let other: Awaited<ReturnType<typeof logInInNewContext>> | undefined;

  try {
    ownerUser = await createConfirmedE2EUser("apps-deleted-owner");
    owner = await logInInNewContext(browser, ownerUser.email, DESKTOP_VIEWPORT);
    const input = buildApplicationInput("deleted");
    await openNewApplicationForm(owner.page);
    await fillApplicationForm(owner.page, input);
    await saveApplication(owner.page);
    await expect(owner.page).toHaveURL(/\/applications\/[0-9a-f-]+$/);
    const detailUrl = owner.page.url();
    const applicationId = detailUrl.split("/").pop()!;

    otherUser = await createConfirmedE2EUser("apps-deleted-other");
    other = await logInInNewContext(browser, otherUser.email, DESKTOP_VIEWPORT);
    await other.page.goto(detailUrl);
    await expect(other.page.getByRole("heading", { name: APPLICATION_PAGE_MESSAGES.notFoundTitle })).toBeVisible();
    await expectNoAxeViolations(other.page);

    const { error } = await supabaseAdmin.from("applications").delete().eq("id", applicationId);
    expect(error).toBeNull();
    await owner.page.goto(detailUrl);
    await expect(owner.page.getByRole("heading", { name: APPLICATION_PAGE_MESSAGES.notFoundTitle })).toBeVisible();
    await expectNoAxeViolations(owner.page);
  } finally {
    await owner?.context.close();
    await other?.context.close();
    if (ownerUser) await deleteE2EUser(ownerUser.id);
    if (otherUser) await deleteE2EUser(otherUser.id);
  }
});

test("renders 500 applications within the CI route budget", async ({ browser }) => {
  const user = await createConfirmedE2EUser("apps-500");
  const session = await logInInNewContext(browser, user.email);
  const foreignUser = await createConfirmedE2EUser("apps-500-foreign");
  const foreignSession = await logInInNewContext(browser, foreignUser.email);
  try {
    const detailId = await seedApplicationsForE2EUser(user.id, 500);
    await foreignSession.page.goto(`/applications/${detailId}`);
    await expect(
      foreignSession.page.getByRole("heading", { name: APPLICATION_PAGE_MESSAGES.notFoundTitle }),
    ).toBeVisible();
    await expectNoAxeViolations(foreignSession.page);

    // Compile the route before timing it. The budget excludes Next.js startup,
    // so the measured navigation must represent the warmed application route.
    await session.page.goto(APPLICATIONS_PATH);
    await expect(session.page.getByRole("list", { name: APPLICATION_PAGE_MESSAGES.listAriaLabel })).toBeVisible();

    const startedAt = performance.now();
    await session.page.goto(APPLICATIONS_PATH);
    const list = session.page.getByRole("list", { name: APPLICATION_PAGE_MESSAGES.listAriaLabel });
    await expect(list).toBeVisible();
    await expect(list.getByRole("listitem").nth(499)).toBeVisible();
    const duration = performance.now() - startedAt;

    await expect(list.getByRole("listitem")).toHaveCount(500);
    await expect(session.page.getByText(APPLICATION_PAGE_MESSAGES.listCapped(500))).toBeVisible();
    await expectNoAxeViolations(session.page);
    console.log(`500-row applications route duration: ${duration.toFixed(0)}ms`);
    expect(duration).toBeLessThanOrEqual(2500);
  } finally {
    await session.context.close();
    await foreignSession.context.close();
    await deleteE2EUser(user.id);
    await deleteE2EUser(foreignUser.id);
  }
});

test("stores an injection-style title literally", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-injection", DESKTOP_VIEWPORT);
  const input = { ...buildApplicationInput("injection"), title: INJECTION_TITLE };

  await openNewApplicationForm(page);
  await fillApplicationForm(page, input);
  await saveApplication(page);

  await expect(page.getByText(INJECTION_TITLE, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(INJECTION_TITLE, { exact: true })).toBeVisible();
  await context.close();
});

test("saves, replaces, clears, and reloads recruiter contact details", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-recruiter", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("recruiter");

  try {
    await openNewApplicationForm(page);
    await fillApplicationForm(page, input);
    await saveApplication(page);
    await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);

    await expect(page.getByText("No recruiter saved")).toBeVisible();
    await page.getByRole("button", { name: "Add recruiter" }).click();
    await page.getByRole("textbox", { name: "Recruiter name" }).fill("Anna Svensson");
    await page.getByRole("textbox", { name: "Contact details" }).fill("anna@example.com");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Anna Svensson")).toBeVisible();
    await expect(page.getByText("anna@example.com")).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Changes saved");
    await expectNoAxeViolations(page);

    await page.getByRole("button", { name: "Edit recruiter" }).click();
    await page.getByRole("textbox", { name: "Contact details" }).fill("+46 70 123 45 67");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("+46 70 123 45 67")).toBeVisible();
    await page.reload();
    await expect(page.getByText("+46 70 123 45 67")).toBeVisible();

    await page.getByRole("button", { name: "Edit recruiter" }).click();
    await page.getByRole("textbox", { name: "Contact details" }).fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("No contact details saved")).toBeVisible();

    await page.getByRole("button", { name: "Edit recruiter" }).click();
    await page.getByRole("textbox", { name: "Recruiter name" }).fill("");
    await page.getByRole("textbox", { name: "Contact details" }).fill("phone only");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Recruiter name" })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Name is required").first()).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole("textbox", { name: "Recruiter name" }).fill("Anna Svensson");
    await page.getByRole("textbox", { name: "Contact details" }).fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Anna Svensson")).toBeVisible();
    await page.getByRole("button", { name: "Edit recruiter" }).click();
    await page.getByRole("textbox", { name: "Recruiter name" }).fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("No recruiter saved")).toBeVisible();
    await expectNoAxeViolations(page);
  } finally {
    await context.close();
  }
});

test("saves current and backdated conversation notes newest first without mutating the application", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-notes", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("notes");

  try {
    await openNewApplicationForm(page);
    await fillApplicationForm(page, input);
    await saveApplication(page);
    await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);
    const applicationId = page.url().split("/").pop()!;

    const { data: before, error: beforeError } = await supabaseAdmin
      .from("applications")
      .select("status, updated_at")
      .eq("id", applicationId)
      .single();
    expect(beforeError).toBeNull();

    const noteList = page.getByRole("list", { name: CONVERSATION_NOTE_MESSAGES.sectionLabel });
    const note = page.getByRole("textbox", { name: CONVERSATION_NOTE_MESSAGES.addLabel });
    const add = page.getByRole("button", { name: CONVERSATION_NOTE_MESSAGES.save, exact: true });
    expect(add).toBeDisabled();

    await note.fill("Discussed salary range");
    await add.click();
    await expect(noteList.getByText("Discussed salary range", { exact: true })).toBeVisible();

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await chooseConversationDate(page, yesterday);
    await note.fill("Agreed on interview timeline");
    await add.click();
    await expect(noteList.getByText("Agreed on interview timeline", { exact: true })).toBeVisible();

    await note.fill("Sent follow-up materials");
    await add.click();
    await expect(noteList.getByText("Sent follow-up materials", { exact: true })).toBeVisible();
    await page.reload();

    const rows = page.getByRole("list", { name: CONVERSATION_NOTE_MESSAGES.sectionLabel }).getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Sent follow-up materials");
    await expect(rows.nth(1)).toContainText("Discussed salary range");
    await expect(rows.nth(2)).toContainText("Agreed on interview timeline");

    const { data: notes, error: notesError } = await supabaseAdmin
      .from("conversation_notes")
      .select("note, noted_at")
      .eq("application_id", applicationId)
      .order("noted_at", { ascending: false });
    expect(notesError).toBeNull();
    expect(notes).toHaveLength(3);
    expect(notes?.[0].note).toBe("Sent follow-up materials");
    expect(notes?.[2].note).toBe("Agreed on interview timeline");

    const { data: after, error: afterError } = await supabaseAdmin
      .from("applications")
      .select("status, updated_at")
      .eq("id", applicationId)
      .single();
    expect(afterError).toBeNull();
    expect(after).toEqual(before);
    await expectNoAxeViolations(page);
  } finally {
    await context.close();
  }
});

test("retains conversation note values and succeeds on Retry after a failed save", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-notes-retry", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("notes-retry");
  const noteText = "Retry this conversation note";

  try {
    await openNewApplicationForm(page);
    await fillApplicationForm(page, input);
    await saveApplication(page);
    await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);

    const note = page.getByRole("textbox", { name: CONVERSATION_NOTE_MESSAGES.addLabel });
    await note.fill(noteText);
    const isServerAction = (request: { method(): string; headers(): Record<string, string> }) =>
      request.method() === "POST" && "next-action" in request.headers();
    await page.route("**/*", (route) => (isServerAction(route.request()) ? route.abort("connectionfailed") : route.continue()));

    await page.getByRole("button", { name: CONVERSATION_NOTE_MESSAGES.save, exact: true }).click();
    await expect(page.getByText(CONVERSATION_NOTE_MESSAGES.saveFailed)).toBeVisible();
    await expect(note).toHaveValue(noteText);

    await page.unroute("**/*");
    await page.getByRole("button", { name: CONVERSATION_NOTE_MESSAGES.retry, exact: true }).click();
    await expect(page.getByText(noteText, { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
  } finally {
    await context.close();
  }
});

test("retries a failed recruiter save without losing entered values", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-recruiter-retry", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("recruiter-retry");

  try {
    await openNewApplicationForm(page);
    await fillApplicationForm(page, input);
    await saveApplication(page);
    await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);

    await page.getByRole("button", { name: RECRUITER_MESSAGES.addRecruiter }).click();
    const name = "Anna Svensson";
    const contact = "anna@example.com";
    await page.getByRole("textbox", { name: RECRUITER_MESSAGES.nameLabel }).fill(name);
    await page.getByRole("textbox", { name: RECRUITER_MESSAGES.contactLabel }).fill(contact);

    const isServerAction = (request: { method(): string; headers(): Record<string, string> }) =>
      request.method() === "POST" && "next-action" in request.headers();
    await page.route("**/*", (route) => (isServerAction(route.request()) ? route.abort("connectionfailed") : route.continue()));

    await page.getByRole("button", { name: RECRUITER_MESSAGES.save, exact: true }).click();
    await expect(page.getByText(RECRUITER_MESSAGES.saveFailed)).toBeVisible();
    await expect(page.getByRole("textbox", { name: RECRUITER_MESSAGES.nameLabel })).toHaveValue(name);
    await expect(page.getByRole("textbox", { name: RECRUITER_MESSAGES.contactLabel })).toHaveValue(contact);

    await page.unroute("**/*");
    await page.getByRole("button", { name: RECRUITER_MESSAGES.retry, exact: true }).click();
    await expect(page.getByText(name)).toBeVisible();
    await expect(page.getByText(contact)).toBeVisible();
    await expectNoAxeViolations(page);
  } finally {
    await context.close();
  }
});

test("keeps recruiter placement responsive", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-recruiter-responsive", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("recruiter-responsive");

  try {
    await openNewApplicationForm(page);
    await fillApplicationForm(page, input);
    await saveApplication(page);
    await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);

    const recruiterSection = page.getByRole("heading", { name: RECRUITER_MESSAGES.sectionLabel, exact: true }).locator("xpath=../..");
    const jobDetailsSection = page.getByRole("heading", { name: APPLICATION_PAGE_MESSAGES.jobDetailsSection, exact: true }).locator("xpath=../..");

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileRecruiter = await recruiterSection.boundingBox();
    const mobileJobDetails = await jobDetailsSection.boundingBox();
    expect(mobileRecruiter).not.toBeNull();
    expect(mobileJobDetails).not.toBeNull();
    expect(mobileRecruiter!.y).toBeGreaterThan(mobileJobDetails!.y);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await page.setViewportSize(DESKTOP_VIEWPORT);
    const desktopRecruiter = await recruiterSection.boundingBox();
    const desktopJobDetails = await jobDetailsSection.boundingBox();
    expect(desktopRecruiter).not.toBeNull();
    expect(desktopJobDetails).not.toBeNull();
    expect(desktopRecruiter!.x).toBeGreaterThan(desktopJobDetails!.x + desktopJobDetails!.width * 0.9);
    await expectNoAxeViolations(page);
  } finally {
    await context.close();
  }
});

test("supports keyboard dialog dismissal and focus restoration", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-recruiter-keyboard", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("recruiter-keyboard");

  try {
    await openNewApplicationForm(page);
    await fillApplicationForm(page, input);
    await saveApplication(page);
    await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);

    const trigger = page.getByRole("button", { name: RECRUITER_MESSAGES.addRecruiter });
    await trigger.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("button", { name: APPLICATION_PAGE_MESSAGES.cancel, exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
  } finally {
    await context.close();
  }
});

test("keeps the input and succeeds on Retry after a failed save", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-retry", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("retry");
  await openNewApplicationForm(page);
  await fillApplicationForm(page, input);

  // Server Actions are POSTs carrying the Next-Action header; abort them to simulate a dropped connection.
  const isServerAction = (request: { method(): string; headers(): Record<string, string> }) =>
    request.method() === "POST" && "next-action" in request.headers();
  await page.route("**/*", (route) => (isServerAction(route.request()) ? route.abort("connectionfailed") : route.continue()));

  await saveApplication(page);
  await expect(page.getByText(APPLICATION_PAGE_MESSAGES.saveFailedTitle)).toBeVisible();
  await expect(fieldInput(page, "title")).toHaveValue(input.title);

  await page.unroute("**/*");
  await page.getByRole("button", { name: APPLICATION_MESSAGES.retry, exact: true }).click();

  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: input.title })).toBeVisible();
  await context.close();
});

test("closing-date warning is live and does not block saving", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-closing-warning", DESKTOP_VIEWPORT);
  const input = buildApplicationInput("closing-warning");
  await openNewApplicationForm(page);
  await fillApplicationForm(page, input);
  await chooseCalendarDay(page, /applied date/i, /25th/);
  await chooseCalendarDay(page, /closing date/i, /20th/);
  await expect(page.getByText(APPLICATION_PAGE_MESSAGES.closingBeforeApplied)).toBeVisible();
  await saveApplication(page);
  await expect(page).toHaveURL(/\/applications\/[0-9a-f-]+$/);
  await context.close();
});

test("form in its error state has no axe violations", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-axe", DESKTOP_VIEWPORT);
  await openNewApplicationForm(page);
  await fieldInput(page, "posting_url").fill("linkedin job");
  await saveApplication(page);
  await expect(page.getByRole("alert").first()).toBeVisible();

  await expectNoAxeViolations(page);
  await context.close();
});

for (const [name, viewport] of [
  ["1280px", DESKTOP_VIEWPORT],
  ["375px", { width: 375, height: 800 }],
] as const) {
  test(`exposes exactly one visible navigation landmark at ${name}`, async ({ browser }) => {
    const { context, page } = await signUpNewUser(browser, `apps-nav-${viewport.width}`, viewport);
    await page.goto(APPLICATIONS_PATH);
    // Below the desktop breakpoint the side nav is hidden and the drawer's landmark only exists while it is open.
    if (viewport.width < DESKTOP_VIEWPORT.width) {
      await page.getByRole("button", { name: NAV_MESSAGES.openMenuLabel }).click();
    }
    await expect(page.getByRole("navigation")).toHaveCount(1);
    await context.close();
  });
}

test("logs out from the desktop account row", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-logout-side", DESKTOP_VIEWPORT);
  await page.getByRole("button", { name: NAV_MESSAGES.accountLabel }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Log Out" }).click();
  await expect(page).toHaveURL(LOGGED_OUT_LOGIN_URL);
  await context.close();
});

test("logs out from the mobile account sheet", async ({ browser }) => {
  const { context, page } = await signUpNewUser(browser, "apps-logout-sheet");
  await page.getByRole("button", { name: NAV_MESSAGES.accountLabel }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Log Out" }).click();
  await expect(page).toHaveURL(LOGGED_OUT_LOGIN_URL);
  await context.close();
});
