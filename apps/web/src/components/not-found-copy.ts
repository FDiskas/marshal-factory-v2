export const NOT_FOUND_TITLE = "Nothing here";

/** An owner-only area, with the sentence that tells a member why it is closed, written whole for each name's number. */
export type OwnerArea = { label: string; why: string };

const OWNER_AREAS: readonly (OwnerArea & { prefix: string })[] = [
  { prefix: "/settings", label: "Settings", why: "Settings change how the factory works for everyone, so only the owner can open them." },
  { prefix: "/repos", label: "Repositories", why: "Repositories decide where the factory works for everyone, so only the owner can open them." },
  { prefix: "/setup", label: "Setup", why: "Setup changes how the factory works for everyone, so only the owner can open it." },
];

/** The owner-only area a path lies in, named for a member who reached it; null for every other path, Account included. */
export function ownerOnlyArea(pathname: string): OwnerArea | null {
  if (pathname === "/settings/account" || pathname.startsWith("/settings/account/")) return null;
  const area = OWNER_AREAS.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return area ? { label: area.label, why: area.why } : null;
}

/** The band title, which the browser tab repeats. */
export const ownerOnlyTitle = (area: OwnerArea) => `Only the owner can open ${area.label}`;
