import type { ReactNode } from "react";
import { SettingsNav } from "@/components/settings/settings-nav";
import { Page } from "@/components/shell/page";
import { requirePrincipal } from "../../../principal";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const me = await requirePrincipal();
  return (
    <Page title="Settings" width="5xl">
      <div className="flex flex-col gap-6 md:flex-row md:gap-10">
        <SettingsNav role={me.role} />
        <div className="flex min-w-0 max-w-3xl flex-1 flex-col gap-10">{children}</div>
      </div>
    </Page>
  );
}
