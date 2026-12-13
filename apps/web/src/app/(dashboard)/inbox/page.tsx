import { InboxCursor, InboxKeys } from "@/components/inbox/inbox-keys";
import { InboxList } from "@/components/inbox/inbox-list";
import { Page } from "@/components/shell/page";
import { requirePrincipal } from "../../../principal";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  await requirePrincipal();
  return (
    <InboxCursor>
      <Page title="Inbox" summary={<InboxKeys />}>
        <InboxList />
      </Page>
    </InboxCursor>
  );
}
