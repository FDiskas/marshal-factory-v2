import { ActorId } from "@factory/core";
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ActorNamesProvider } from "@/components/activity/actor-names";
import { ComputeRateProvider } from "@/components/compute-rate";
import { MeProvider } from "@/components/me";
import { boardCard } from "@/components/palette/test-cards";
import { BoardCard } from "./board-card";

const render = (card: ReturnType<typeof boardCard>) =>
  renderToStaticMarkup(
    <ComputeRateProvider usdPerHour={0.158}>
      <MeProvider me={{ actor: ActorId.parse("user:me"), role: "owner" }}>
        <ActorNamesProvider names={{}}>
          <BoardCard card={card} now={Date.now()} movedAt={undefined} />
        </ActorNamesProvider>
      </MeProvider>
    </ComputeRateProvider>,
  );

describe("the board card", () => {
  test("shows the agent with its model, or Default for the harness default", () => {
    const card = boardCard({ n: 1, title: "Rename MAX_ITEMS", stage: "implementing", minutesAgo: 3 });
    expect(render({ ...card, harness: "codex", model: "gpt-6.2-sol" })).toContain("Codex · GPT-6.2 Sol");
    expect(render(card)).toContain("Claude Code · Default");
  });
});
