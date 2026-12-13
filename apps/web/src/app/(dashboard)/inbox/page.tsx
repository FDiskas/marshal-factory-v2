import { InboxList } from "@/components/inbox/inbox-list";
import { requirePrincipal } from "../../../principal";
import { Page } from "@/components/shell/page";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  await requirePrincipal();
  return (
    <Page title="Inbox">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">The jobs that need a person, most urgent first.</p>
      </header>
      <InboxList />
    </Page>
  );
}
