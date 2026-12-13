import { type HarnessSpec, isLiveLogin, isLoginProviderId, isOpenLoginState, loginDeadline, loginStateAt, type LoginProviderId, type ProviderId } from "@factory/core";
import type { ConnectionInfo, LoginRow } from "@factory/db";
import type { ReactNode } from "react";
import { SettingsRow, SettingsRows, SettingsSection } from "@/components/kit/settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CredentialForm } from "./credential-form";
import { startLogin } from "../../app/(dashboard)/settings/harnesses/actions";
import { DisconnectButton } from "./disconnect-button";
import { LoginPanel } from "./login-panel";

const SIGN_IN: Record<LoginProviderId, string> = { codex: "Sign in with ChatGPT", cursor: "Sign in with Cursor", grok: "Sign in with Grok" };

const VENDOR: Record<ProviderId, string> = { claude: "Anthropic", codex: "OpenAI", cursor: "Cursor", grok: "xAI" };

const SIGN_IN_NOTE: Partial<Record<LoginProviderId, string>> = { codex: "Device code sign-in must be turned on in ChatGPT under Settings, Security." };

const ENDED_SHOWN_MS = 15 * 60_000;

const METHOD_LABEL = { api_key: "API key", subscription: "Subscription" } as const;

function SignIn({ provider, label, login, now }: { provider: LoginProviderId; label: string; login: LoginRow | null; now: Date }) {
  const note = SIGN_IN_NOTE[provider] ?? null;
  if (login && isLiveLogin(login, now)) {
    return (
      <div className="px-4 py-3.5">
        <LoginPanel login={{ id: login.id, url: login.url, userCode: login.userCode, expiresAt: login.expiresAt?.toISOString() ?? null }} providerLabel={label} note={note} />
      </div>
    );
  }
  const state = login ? loginStateAt(login, now) : null;
  const endedAt = login ? (isOpenLoginState(login.state) ? loginDeadline(login) : login.updatedAt) : null;
  const ended = login && endedAt && (state === "failed" || state === "expired") && now.getTime() - endedAt.getTime() < ENDED_SHOWN_MS ? { state, error: login.error } : null;
  return (
    <SettingsRow
      label="Subscription"
      help={
        <>
          {note}
          {ended ? (
            <span role="status" className="block text-destructive-foreground">
              {ended.state === "expired" ? "The last sign-in expired." : "The last sign-in failed."} {ended.error}
            </span>
          ) : null}
        </>
      }
    >
      <form action={startLogin}>
        <input type="hidden" name="provider" value={provider} />
        <Button type="submit" variant="outline" size="sm">
          {SIGN_IN[provider]}
        </Button>
      </form>
    </SettingsRow>
  );
}

function ConnectionState({ spec, connection }: { spec: HarnessSpec; connection: ConnectionInfo | null }) {
  if (connection) return <Badge variant="success">Connected</Badge>;
  return spec.serverKey ? <Badge variant="secondary">Server key</Badge> : <Badge variant="outline">Not connected</Badge>;
}

function description(spec: HarnessSpec, connection: ConnectionInfo | null): ReactNode {
  if (connection) {
    return (
      <>
        {METHOD_LABEL[connection.method]} · <span className="font-mono text-xs">{connection.hint}</span>
      </>
    );
  }
  if (spec.serverKey) {
    return <span data-server-key>Without a connection, {spec.label} runs on the factory&apos;s server key through the model proxy, which meters every call.</span>;
  }
  return "Not connected";
}

export function ProviderCard({ spec, provider, connection, login, now }: { spec: HarnessSpec; provider: ProviderId; connection: ConnectionInfo | null; login: LoginRow | null; now: Date }) {
  const replacing = connection !== null;
  return (
    <div data-harness={provider} data-connected={connection ? connection.method : "none"}>
      <SettingsSection title={spec.label} description={description(spec, connection)} action={<ConnectionState spec={spec} connection={connection} />}>
        <SettingsRows>
          {spec.signIn === "setup_token" ? <CredentialForm kind="setup_token" provider={provider} label={spec.label} replacing={replacing} /> : null}
          <CredentialForm kind="api_key" provider={provider} label={spec.label} replacing={replacing} />
          {spec.signIn === "device" && isLoginProviderId(provider) ? <SignIn provider={provider} label={spec.label} login={login} now={now} /> : null}
          {connection ? (
            <SettingsRow label="Disconnect" help={`Deletes the stored credential. Jobs on ${spec.label} cannot start until you connect it again.`}>
              <DisconnectButton provider={provider} label={spec.label} />
            </SettingsRow>
          ) : null}
        </SettingsRows>
        {spec.signIn ? (
          <p data-subscription-terms className="text-pretty text-muted-foreground text-xs">
            A subscription is licensed to one person. Check {VENDOR[provider]}&apos;s terms before the team shares one login.
          </p>
        ) : null}
      </SettingsSection>
    </div>
  );
}
