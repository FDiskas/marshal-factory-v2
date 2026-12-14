import { INVITE_TOKEN, inviteByToken } from "@factory/db";
import Link from "next/link";
import { StandaloneHeading, StandalonePage } from "@/components/standalone-page";
import { Button } from "@/components/ui/button";
import { db } from "../../../../services";
import { signInWithGitHub } from "../../actions";
import { pageTitle } from "@/lib/page-title";

export const metadata = pageTitle("Join");

export const dynamic = "force-dynamic";

const NOT_VALID = {
  title: "Invite link not valid",
  body: "This invite link was revoked, replaced by a newer link, or already used. Ask the owner for a new link.",
};

const EXPIRED = { title: "Invite expired", body: "This invite link has expired. Ask the owner for a new link." };

function UnusableInvite({ title, body }: { title: string; body: string }) {
  return (
    <StandalonePage>
      <StandaloneHeading title={title}>{body}</StandaloneHeading>
      <Button variant="outline" size="lg" className="press w-full" render={<Link href="/sign-in" />}>
        Back to sign-in
      </Button>
    </StandalonePage>
  );
}

export default async function InviteLanding({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = INVITE_TOKEN.test(token) ? await inviteByToken(db().db, token) : null;
  if (invite === null) return <UnusableInvite {...NOT_VALID} />;
  if (invite.expiresAt <= new Date()) return <UnusableInvite {...EXPIRED} />;
  return (
    <StandalonePage>
      <StandaloneHeading title="Join Marshal Factory">
        You are invited as the GitHub account{" "}
        <strong data-testid="invited-login" className="font-mono font-medium text-foreground">
          {invite.login}
        </strong>
        . Sign in to GitHub as that account to join.
      </StandaloneHeading>
      <form action={signInWithGitHub}>
        <input type="hidden" name="token" value={token} />
        <Button type="submit" size="lg" className="press w-full">
          Sign in with GitHub
        </Button>
      </form>
    </StandalonePage>
  );
}
