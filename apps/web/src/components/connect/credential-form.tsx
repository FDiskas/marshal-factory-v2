"use client";

import type { ProviderId } from "@factory/core";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/form-error";
import { SettingsRow, settingsHelpId } from "@/components/kit/settings";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { saveApiKey, saveSetupToken } from "../../app/(dashboard)/settings/harnesses/actions";

const FORMS = {
  api_key: { action: saveApiKey, field: "apiKey", slug: "api-key", label: "API key", replacing: "Replace with an API key", placeholder: (label: string) => `${label} API key`, help: "Sealed when saved and never shown again." },
  setup_token: {
    action: saveSetupToken,
    field: "token",
    slug: "setup-token",
    label: "Subscription token",
    replacing: "Replace with a subscription token",
    placeholder: () => "sk-ant-oat01-…",
    help: "Run claude setup-token on your own machine and paste the token it prints.",
  },
} as const;

export function CredentialForm({ kind, provider, label, replacing }: { kind: keyof typeof FORMS; provider: ProviderId; label: string; replacing: boolean }) {
  const form = FORMS[kind];
  const [state, action, pending] = useActionState(form.action, { error: null });
  const id = `${provider}-${form.slug}`;
  return (
    <SettingsRow label={replacing ? form.replacing : form.label} htmlFor={id} help={form.help} wide>
      <form action={action} data-credential-form={kind} className="flex w-full flex-col gap-1.5">
        <input type="hidden" name="provider" value={provider} />
        <div className="flex gap-2">
          <Input
            id={id}
            aria-describedby={settingsHelpId(id)}
            name={form.field}
            type="password"
            required
            autoComplete="off"
            spellCheck={false}
            aria-invalid={state.error ? true : undefined}
            placeholder={form.placeholder(label)}
            className="font-mono placeholder:font-sans"
          />
          <Button type="submit" disabled={pending} className="shrink-0">
            {pending ? <Spinner /> : null}
            Save
          </Button>
        </div>
        {state.error ? <FormError className="text-xs">{state.error}</FormError> : null}
      </form>
    </SettingsRow>
  );
}
