import { loadSettings, listConnections } from "@factory/db";
import { SettingsForm } from "@/components/settings/settings-form";
import { requireCan } from "../../../principal";
import { db } from "../../../services";
import { Page } from "@/components/shell/page";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireCan("change_settings");
  const [settings, connections] = await Promise.all([loadSettings(db().db), listConnections(db().db)]);
  return (
    <Page title="Settings">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">Defaults for every job in this factory. A job filed from an issue runs on the default harness and model; the New job form starts on them.</p>
      </header>
      <SettingsForm settings={settings} connected={Object.fromEntries(connections.map((row) => [row.provider, row.method]))} />
    </Page>
  );
}
