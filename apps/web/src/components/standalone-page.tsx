import type { ReactNode } from "react";
import { WORDMARK } from "./ascii/art";
import { AsciiArt } from "./ascii/ascii-art";
import { Logo } from "./brand/logo";

export function StandalonePage({ mark = WORDMARK, children }: { mark?: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-16">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-5">
          <Logo className="text-foreground/80" />
          <AsciiArt art={mark} className="text-[10px] text-foreground opacity-80" />
        </div>
        {children}
      </div>
    </main>
  );
}

export function StandaloneHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-lg font-semibold tracking-tight text-balance">{title}</h1>
      {children ? <p className="text-sm text-pretty break-words text-muted-foreground">{children}</p> : null}
    </div>
  );
}
