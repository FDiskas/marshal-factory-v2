import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { LiveStatus } from "./live-status";
import { NavButton } from "./nav-button";

const WIDTH = { "3xl": "max-w-3xl", "5xl": "max-w-5xl", "6xl": "max-w-6xl", full: "" } as const;

/** `title` becomes the page's h1. `crumb` names a page whose content renders its own h1, such as a job's title. */
type Heading = { title: string; crumb?: never } | { crumb: string; title?: never };

type PageProps = Heading & {
  parent?: { href: string; label: string };
  actions?: ReactNode;
  summary?: ReactNode;
  width?: keyof typeof WIDTH;
  children: ReactNode;
};

/** One dashboard page: a header band with the breadcrumb and actions, the scrolling content, and a footer band with the live status and key hints. */
export function Page({ title, crumb, parent, actions, summary, width = "3xl", children }: PageProps) {
  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b px-2 md:px-4">
        <NavButton />
        <div className="flex min-w-0 flex-1 items-center gap-1.5 ps-1 text-sm md:ps-0">
          {parent ? (
            <>
              <Link href={parent.href} className="shrink-0 text-muted-foreground transition-colors hover:text-foreground">
                {parent.label}
              </Link>
              <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground/60" />
            </>
          ) : null}
          {title === undefined ? <span className="min-w-0 truncate font-medium">{crumb}</span> : <h1 className="min-w-0 truncate font-medium">{title}</h1>}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <main className={cn("mx-auto flex w-full flex-col gap-6 px-4 py-8", WIDTH[width])}>{children}</main>
      </div>
      <footer className="flex h-10 shrink-0 items-center gap-3 border-t px-4 text-xs text-muted-foreground">
        {summary ? <span className="min-w-0 truncate tabular-nums">{summary}</span> : null}
        <span className="ms-auto flex items-center gap-4">
          <LiveStatus />
          <span className="hidden items-center gap-1 md:flex">
            <Kbd>[</Kbd>
            sidebar
          </span>
        </span>
      </footer>
    </>
  );
}
