import { GitHubMark } from "@/components/brand/github-mark";
import { RenderCredit } from "@/components/brand/render-credit";
import { StandaloneHeading, StandalonePage } from "@/components/standalone-page";
import { Button } from "@/components/ui/button";
import { returnPath } from "@/lib/return-path";
import { signInWithGitHub } from "./actions";
import { PasskeySignIn } from "./passkey-sign-in";
import { pageTitle } from "@/lib/page-title";

export const metadata = pageTitle("Sign in");

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = returnPath((await searchParams).next);
  return (
    <StandalonePage>
      <StandaloneHeading title="Sign in to Marshal Factory">Coding agents run each of your team&apos;s jobs in a cloud sandbox and hand back a PR.</StandaloneHeading>
      <div className="flex flex-col gap-2">
        <form action={signInWithGitHub}>
          {next && <input type="hidden" name="next" value={next} />}
          <Button type="submit" size="lg" className="press w-full">
            <GitHubMark />
            Sign in with GitHub
          </Button>
        </form>
        <PasskeySignIn next={next} />
      </div>
      <p className="text-xs text-faint-foreground">Only the owner and invited members can sign in.</p>
      <RenderCredit className="self-start text-xs text-faint-foreground">Powered by Render</RenderCredit>
    </StandalonePage>
  );
}
