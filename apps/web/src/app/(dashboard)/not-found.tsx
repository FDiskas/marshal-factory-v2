"use client";

import { usePathname } from "next/navigation";
import { useMe } from "@/components/me";
import { NOT_FOUND_TITLE, notFoundParent, ownerOnlyArea } from "@/components/not-found-copy";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { documentTitle } from "@/lib/page-title";

/**
 * Inside the dashboard layout, so the sidebar, header band and footer stay. A member who follows a link into an owner's
 * page learns why it is closed; anyone else gets the plain answer. The status stays 404 either way.
 */
export default function DashboardNotFound() {
  const me = useMe();
  const pathname = usePathname();
  const area = me.role === "member" ? ownerOnlyArea(pathname) : null;
  return (
    <Page title={area ? `Only the owner can open ${area}` : NOT_FOUND_TITLE} parent={notFoundParent(pathname) ?? undefined} width="2xl" center>
      <title>{documentTitle(NOT_FOUND_TITLE)}</title>
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="text-pretty text-muted-foreground text-sm">
          {area ? `${area} change how the factory works for everyone, so only the owner can open them. Your own sign-in lives under Account.` : "This page does not exist, or your role cannot open it."}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {area ? (
            <Button className="press" render={<a href="/settings/account" />}>
              Open Account
            </Button>
          ) : null}
          {/* A plain link, as on the root 404: next/link would add a link runtime chunk to every dashboard page. */}
          <Button variant={area ? "outline" : "default"} className="press" render={<a href="/" />}>
            Back to Home
          </Button>
        </div>
      </div>
    </Page>
  );
}
