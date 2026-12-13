import { InboxList } from "@/components/inbox/inbox-list";
import { KbdHint } from "@/components/kit/kbd-hint";
import { Page } from "@/components/shell/page";
import { requirePrincipal } from "../../../principal";

export const dynamic = "force-dynamic";

function InboxKeys() {
  return (
    <span className="hidden items-center gap-4 md:flex">
      <KbdHint keys={["J", "K"]} label="move" />
      <KbdHint keys={["Enter"]} label="open job" />
      <KbdHint keys={["Y", "N"]} label="act" />
    </span>
  );
}

export default async function InboxPage() {
  await requirePrincipal();
  return (
    <Page title="Inbox" summary={<InboxKeys />}>
      <InboxList />
    </Page>
  );
}
