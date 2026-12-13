import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://factory.test/", settings: { device: { prefersReducedMotion: "reduce" } } });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup, render, within } = await import("@testing-library/react");
const { AsciiLoader } = await import("./ascii-loader");
const { COMET_STILL, cometFrame } = await import("./frames");

afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

test("the loader is one polite status named by its label, with the glyphs hidden", () => {
  const status = within(render(<AsciiLoader label="Agent working" />).container).getByRole("status");
  expect(status.textContent).toBe(`${cometFrame(COMET_STILL)}Agent working`);
  expect(status.querySelector("[aria-hidden]")?.textContent).toBe(cometFrame(COMET_STILL));
});

test("under reduced motion the comet holds a still frame", async () => {
  const status = within(render(<AsciiLoader label="Agent working" />).container).getByRole("status");
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(status.querySelector("[aria-hidden]")?.textContent).toBe(cometFrame(COMET_STILL));
});
