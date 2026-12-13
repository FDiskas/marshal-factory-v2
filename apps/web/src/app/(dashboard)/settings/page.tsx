import { listConnections, loadSettings } from "@factory/db";
import { SettingsForm } from "@/components/settings/settings-form";
import { requireCan } from "../../../principal";
import { db } from "../../../services";

export const dynamic = "force-dynamic";

export default async function GeneralSettingsPage() {
  await requireCan("change_settings");
  const [settings, connections] = await Promise.all([loadSettings(db().db), listConnections(db().db)]);
  return <SettingsForm settings={settings} connected={Object.fromEntries(connections.map((row) => [row.provider, row.method]))} />;
}
