import { NOT_FOUND_MARK } from "@/components/ascii/art";
import { StandaloneHeading, StandalonePage } from "@/components/standalone-page";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <StandalonePage mark={NOT_FOUND_MARK}>
      <StandaloneHeading title="Nothing here">This page does not exist, or your role cannot open it.</StandaloneHeading>
      {/* A next/link here makes Turbopack copy the link runtime into a second chunk on every dashboard page. */}
      <Button variant="outline" size="lg" className="press w-full" render={<a href="/" />}>
        Back to Home
      </Button>
    </StandalonePage>
  );
}
