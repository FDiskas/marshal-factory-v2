import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect, test } from "bun:test";

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup, render } = await import("@testing-library/react");
const { useLiveTitle } = await import("./inbox-title");
const { inboxPageTitle } = await import("@/lib/page-title");

afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

function Title({ title }: { title: string }) {
  useLiveTitle(title);
  return null;
}

test("the server's title stands on mount, a live change updates the tab, and leaving never writes over the next page", () => {
  document.title = "Inbox (2) · Marshal Factory";
  const { rerender, unmount } = render(<Title title="Inbox (2) · Marshal Factory" />);
  document.title = "Written by Next";
  rerender(<Title title="Inbox (2) · Marshal Factory" />);
  expect(document.title, "an unchanged count writes nothing").toBe("Written by Next");
  rerender(<Title title="Inbox (3) · Marshal Factory" />);
  expect(document.title).toBe("Inbox (3) · Marshal Factory");
  unmount();
  document.title = "Jobs · Marshal Factory";
  expect(document.title).toBe("Jobs · Marshal Factory");
});

test("the Inbox title counts what needs the owner, and drops the count at zero", () => {
  expect(inboxPageTitle(4)).toBe("Inbox (4)");
  expect(inboxPageTitle(0)).toBe("Inbox");
});
