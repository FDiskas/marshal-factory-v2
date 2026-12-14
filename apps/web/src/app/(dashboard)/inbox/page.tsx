import { InboxCursor, InboxKeys } from "@/components/inbox/inbox-keys";
import { InboxList } from "@/components/inbox/inbox-list";
import { InboxTitle } from "@/components/shell/inbox-title";
import { Page } from "@/components/shell/page";
import { requirePrincipal } from "../../../principal";
import { pageTitle } from "@/lib/page-title";

export const metadata = pageTitle("Inbox");

export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ item?: string | string[] }> }) {
  await requirePrincipal();
  const { item } = await searchParams;
  return (
    <InboxCursor>
      <Page title="Inbox" summary={<InboxKeys />}>
        <InboxTitle />
        <InboxList initialItem={(Array.isArray(item) ? item[0] : item) ?? null} />
      </Page>
    </InboxCursor>
  );
}
