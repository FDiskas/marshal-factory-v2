import { z } from "zod";
import { REQUIRED_APP_CONFIG } from "./config";
import { type Fetch, gitHubCall } from "./http";

export const MANIFEST_FORM_URL = "https://github.com/settings/apps/new";
export const SETUP_PATH = "/setup/github-app";
export const CALLBACK_PATH = `${SETUP_PATH}/callback`;
export const WEBHOOK_PATH = "/api/github/webhook";

export const webhookUrl = (publicUrl: string) => new URL(WEBHOOK_PATH, publicUrl).toString();

/** What the operator does first on an App created without a webhook: no API creates the hook. */
export const noHookStep = (slug: string, publicUrl: string) =>
  `The App has no webhook yet. In the App's settings (https://github.com/settings/apps/${encodeURIComponent(slug)}) set the Webhook URL to ${webhookUrl(publicUrl)}, tick Active, save, then press Reset webhook on the GitHub App setup page.`;

const PRIVATE_IPV4 = [/^127\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^169\.254\./, /^0\./];
const PRIVATE_IPV6 = [/^\[::1?\]$/, /^\[f[cd]/i, /^\[fe80:/i];
const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];

/** GitHub refuses a manifest whose webhook URL it cannot reach over the public Internet, so such a host gets no hook. */
export function reachableFromGitHub(baseUrl: string): boolean {
  const host = new URL(baseUrl).hostname.toLowerCase();
  if (host.startsWith("[")) return !PRIVATE_IPV6.some((range) => range.test(host));
  if (!host.includes(".")) return false;
  if (LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) return false;
  return !PRIVATE_IPV4.some((range) => range.test(host));
}

/**
 * Without a public URL the App is created with no webhook and so with no events, since GitHub subscribes an App to
 * events only through an active hook. The setup page's webhook card then says what that costs.
 */
export function appManifest(baseUrl: string, suffix: string) {
  const origin = new URL(baseUrl).origin;
  const webhook = reachableFromGitHub(origin) ? { default_events: REQUIRED_APP_CONFIG.events, hook_attributes: { url: `${origin}${WEBHOOK_PATH}`, active: true } } : {};
  return {
    name: `Marshal Factory ${suffix}`,
    url: origin,
    redirect_url: `${origin}${CALLBACK_PATH}`,
    setup_url: `${origin}${SETUP_PATH}`,
    setup_on_update: true,
    public: false,
    default_permissions: REQUIRED_APP_CONFIG.permissions,
    ...webhook,
  } as const;
}

export const AppRegistration = z.object({
  id: z.number().int().positive(),
  slug: z.string().min(1),
  html_url: z.url(),
  owner: z.object({ login: z.string().min(1) }),
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
  webhook_secret: z.string().nullable(),
  pem: z.string().includes("PRIVATE KEY"),
});
export type AppRegistration = z.infer<typeof AppRegistration>;

export const convertManifest = (code: string, fetchFn: Fetch = fetch): Promise<AppRegistration> =>
  gitHubCall(fetchFn, { method: "POST", path: `/app-manifests/${encodeURIComponent(code)}/conversions` }, AppRegistration);

export const installUrl = (slug: string) => `https://github.com/apps/${encodeURIComponent(slug)}/installations/new`;

