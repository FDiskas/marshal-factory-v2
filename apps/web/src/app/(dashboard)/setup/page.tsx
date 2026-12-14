import { type SetupStep, setupRemaining } from "@factory/core";
import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { SettingsSection } from "@/components/kit/settings";
import { Page } from "@/components/shell/page";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { requireCan } from "../../../principal";
import { setupSteps } from "../../../setup-steps";
import { pageTitle } from "@/lib/page-title";

export const metadata = pageTitle("Setup");

export const dynamic = "force-dynamic";

function StepMark({ step, index }: { step: SetupStep; index: number }) {
  if (step.state === "done") {
    return (
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success/12 text-success-foreground">
        <CheckIcon aria-hidden className="size-3" />
      </span>
    );
  }
  return <span className="flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] text-muted-foreground tabular-nums">{index + 1}</span>;
}

function StepList({ steps, offset = 0 }: { steps: readonly SetupStep[]; offset?: number }) {
  return (
    <ol className="divide-y overflow-hidden rounded-xl border bg-card">
      {steps.map((step, index) => (
        <li key={step.id} data-step={step.id} data-state={step.state} data-optional={step.optional || undefined} className="flex items-start gap-3 px-4 py-3.5 text-sm">
          <StepMark step={step} index={offset + index} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {step.href ? (
              <Link href={step.href} className={cn("-my-0.5 inline-flex min-h-6 w-fit items-center font-medium underline-offset-4 hover:underline", step.state === "done" && "text-muted-foreground")}>
                {step.title}
              </Link>
            ) : (
              <span className={cn("font-medium", step.state === "done" && "text-muted-foreground")}>{step.title}</span>
            )}
            {step.detail ? <span className="text-pretty text-muted-foreground text-xs">{step.detail}</span> : null}
          </div>
          {step.state === "done" ? <Badge variant="success">Done</Badge> : step.optional ? <Badge variant="secondary">Optional</Badge> : <Badge variant="outline">To do</Badge>}
        </li>
      ))}
    </ol>
  );
}

export default async function SetupPage() {
  await requireCan("change_settings");
  const steps = await setupSteps();
  const remaining = setupRemaining(steps);
  const required = steps.filter((step) => !step.optional);
  const optional = steps.filter((step) => step.optional);
  const done = required.length - remaining;
  return (
    <Page title="Setup">
      <header className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-pretty text-muted-foreground text-sm" data-setup-remaining={remaining}>
            {remaining === 0 ? "Every step is done. The factory is ready for work." : `Follow the steps in order. ${remaining} ${remaining === 1 ? "step is" : "steps are"} left.`}
          </p>
          <span className="shrink-0 font-semibold text-sm tabular-nums tracking-tight">
            {done} of {required.length}
          </span>
        </div>
        <div aria-hidden className="h-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-(--ease-out)" style={{ width: `${Math.round((done / required.length) * 100)}%` }} />
        </div>
      </header>
      <SettingsSection title="Required">
        <StepList steps={required} />
      </SettingsSection>
      <SettingsSection title="Optional" description="Sources beyond GitHub. They never count toward the steps left.">
        <StepList steps={optional} offset={required.length} />
      </SettingsSection>
    </Page>
  );
}
