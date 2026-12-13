import { type SetupStep, type SetupStepId, setupRemaining } from "@factory/core";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { SettingsRow, SettingsRows, SettingsSection } from "@/components/kit/settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireCan } from "../../../../principal";
import { setupSteps } from "../../../../setup-steps";

export const dynamic = "force-dynamic";

const INTEGRATIONS: readonly { id: string; label: string; summary: string; href: string; steps: readonly SetupStepId[] }[] = [
  { id: "github-app", label: "GitHub App", summary: "Reads repositories, pushes branches and opens pull requests.", href: "/setup/github-app", steps: ["github_app", "install_app"] },
  { id: "linear", label: "Linear", summary: "The factory label on an unstarted issue files a job.", href: "/setup/linear", steps: ["linear"] },
  { id: "slack", label: "Slack", summary: "File jobs and answer questions from Slack.", href: "/setup/slack", steps: ["slack"] },
];

type Status = "connected" | "partial" | "none";

const BADGE: Record<Status, { label: string; variant: "success" | "warning" | "outline" }> = {
  connected: { label: "Connected", variant: "success" },
  partial: { label: "Incomplete", variant: "warning" },
  none: { label: "Not connected", variant: "outline" },
};

function progressOf(steps: readonly SetupStep[], ids: readonly SetupStepId[]): { status: Status; open: SetupStep | null } {
  const owned = steps.filter((step) => ids.includes(step.id));
  const open = owned.find((step) => step.state === "todo") ?? null;
  return { status: open === null ? "connected" : owned.some((step) => step.state === "done") ? "partial" : "none", open };
}

export default async function IntegrationsPage() {
  await requireCan("change_settings");
  const steps = await setupSteps();
  const remaining = setupRemaining(steps);
  return (
    <>
      <SettingsSection title="Integrations" description="Where work comes from and where it goes. Each one opens its own setup page.">
        <SettingsRows>
          {INTEGRATIONS.map((integration) => {
            const { status, open } = progressOf(steps, integration.steps);
            return (
              <div key={integration.id} data-integration={integration.id} data-state={status}>
                <SettingsRow
                  label={integration.label}
                  help={
                    <>
                      {integration.summary}
                      {open?.detail ? <span className="mt-0.5 block text-foreground/80">{open.detail.replace(/^Optional\. /, "")}</span> : null}
                    </>
                  }
                >
                  <Badge variant={BADGE[status].variant}>{BADGE[status].label}</Badge>
                  <Button variant="outline" size="sm" render={<Link href={integration.href} aria-label={`Open ${integration.label} setup`} />}>
                    {status === "connected" ? "Manage" : "Set up"}
                  </Button>
                </SettingsRow>
              </div>
            );
          })}
        </SettingsRows>
      </SettingsSection>
      <SettingsSection title="Setup checklist">
        <Link
          href="/setup"
          className="press flex items-center justify-between gap-4 rounded-xl border bg-card px-4 py-3.5 outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex min-w-0 flex-col">
            <span className="font-medium text-sm">Open the setup checklist</span>
            <span className="text-muted-foreground text-xs tabular-nums">{remaining === 0 ? "Every required step is done." : `${remaining} required ${remaining === 1 ? "step is" : "steps are"} left.`}</span>
          </span>
          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      </SettingsSection>
    </>
  );
}
