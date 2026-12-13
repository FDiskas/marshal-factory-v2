import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, test } from "bun:test";

GlobalRegistrator.register({ url: "http://factory.test/", settings: { device: { prefersReducedMotion: "reduce" } } });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup, render } = await import("@testing-library/react");
const { AsciiLoader } = await import("./ascii-loader");
const { COMET_STILL, cometFrame } = await import("./frames");

afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

test("the loader shows its label with the glyphs hidden, and leaves the live region to its caller", () => {
  const { container } = render(<AsciiLoader label="Agent working" />);
  expect(container.textContent).toBe(`${cometFrame(COMET_STILL)}Agent working`);
  expect(container.querySelector("[aria-hidden]")?.textContent).toBe(cometFrame(COMET_STILL));
  expect(container.querySelector("[role=status]")).toBeNull();
});

test("under reduced motion the comet holds a still frame", async () => {
  const { container } = render(<AsciiLoader label="Agent working" />);
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(container.querySelector("[aria-hidden]")?.textContent).toBe(cometFrame(COMET_STILL));
});
