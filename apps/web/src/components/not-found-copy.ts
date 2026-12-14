export const NOT_FOUND_TITLE = "Nothing here";

const OWNER_AREAS: readonly { prefix: string; label: string }[] = [
  { prefix: "/settings", label: "Settings" },
  { prefix: "/repos", label: "Repositories" },
  { prefix: "/setup", label: "Setup" },
];

/** The owner-only area a path lies in, named for a member who reached it; null for every other path, Account included. */
export function ownerOnlyArea(pathname: string): string | null {
  if (pathname === "/settings/account" || pathname.startsWith("/settings/account/")) return null;
  return OWNER_AREAS.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.label ?? null;
}
