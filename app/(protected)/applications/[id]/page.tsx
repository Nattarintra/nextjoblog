import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { APPLICATION_EVENTS, logApplicationEvent } from "@/lib/applications/log";
import { APPLICATION_PAGE_MESSAGES } from "@/lib/applications/messages";
import { APPLICATIONS_PATH } from "@/lib/applications/paths";
import {
  createApplicationDetailReader,
  createConversationNoteReader,
  createProfileTimeZoneReader,
} from "@/lib/applications/repository";
import { getUserTimeZone } from "@/lib/applications/time-zone";
import { todayInTimeZone } from "@/lib/applications/dates";
import { isUuid } from "@/lib/applications/uuid";
import { requireSession } from "@/lib/auth/require-session";
import { describeError } from "@/lib/logging/error-details";
import { createServerSupabaseClient } from "@/lib/supabase/server";

import { ApplicationHero } from "./_components/ApplicationHero";
import { JobDetailsCard } from "./_components/JobDetailsCard";
import { ConversationNotesCard } from "./_components/ConversationNotesCard";
import { RecruiterContactCard } from "./_components/RecruiterContactCard";
import { SessionCheckFailed } from "../../_components/SessionCheckFailed";

export const metadata: Metadata = { title: APPLICATION_PAGE_MESSAGES.detailMetadataTitle };

export default async function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (session.status === "verification_failed") {
    return <SessionCheckFailed loginHref={session.loginHref} />;
  }

  const { id } = await params;
  if (!isUuid(id)) notFound();

  let application;
  let notes;
  let timeZone;
  try {
    const client = await createServerSupabaseClient();
    [application, notes, timeZone] = await Promise.all([
      createApplicationDetailReader(client).get(id),
      createConversationNoteReader(client).list(id),
      getUserTimeZone(createProfileTimeZoneReader(client, session.claims.sub)),
    ]);
  } catch (error) {
    logApplicationEvent(APPLICATION_EVENTS.detailFailed, describeError(error));
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <PageHeader title={APPLICATION_PAGE_MESSAGES.detailTitle} backHref={APPLICATIONS_PATH} />
        <div className="mx-auto w-full max-w-3xl px-4 py-5">
          <Alert tone="danger">{APPLICATION_PAGE_MESSAGES.detailLoadFailed}</Alert>
        </div>
      </main>
    );
  }

  if (!application) notFound();

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={APPLICATION_PAGE_MESSAGES.detailTitle} backHref={APPLICATIONS_PATH} />
      <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-3 px-4 py-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3">
          <ApplicationHero application={application} />
          <JobDetailsCard application={application} />
          <ConversationNotesCard
            applicationId={application.id}
            notes={notes}
            timeZone={timeZone}
            today={todayInTimeZone(new Date(), timeZone)}
          />
        </div>
        <div className="min-w-0">
          <RecruiterContactCard
            applicationId={application.id}
            contact={{ recruiterName: application.recruiter_name, recruiterContact: application.recruiter_contact }}
          />
        </div>
      </div>
    </main>
  );
}
