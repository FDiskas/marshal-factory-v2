import { describe, expect, test } from "bun:test";
import { sentenceOf } from "./activity";
import { commandOf, textParts, unfenced } from "./agent-text";

describe("agent text", () => {
  test("code spans and fenced blocks become code, and the rest stays text", () => {
    expect(textParts("Created `hello.txt` in `/workspace/demo`.")).toEqual([
      { kind: "text", text: "Created " },
      { kind: "code", text: "hello.txt" },
      { kind: "text", text: " in " },
      { kind: "code", text: "/workspace/demo" },
      { kind: "text", text: "." },
    ]);
    expect(textParts("Ran it:\n```console\n?? hello.txt\n```\nDone.")).toEqual([
      { kind: "text", text: "Ran it:\n" },
      { kind: "fence", text: "?? hello.txt" },
      { kind: "text", text: "\nDone." },
    ]);
    expect(textParts("<b>not markup</b>")).toEqual([{ kind: "text", text: "<b>not markup</b>" }]);
  });

  test("``` inside a sentence stays text, and only a fence on its own line opens a block", () => {
    const prose = "Wrap the output in ``` fences, then add the test.\nAll done.";
    expect(textParts(prose)).toEqual([{ kind: "text", text: prose }]);
    expect(textParts("Plan:\n```\n```\nNext.")).toEqual([
      { kind: "text", text: "Plan:\n" },
      { kind: "fence", text: "" },
      { kind: "text", text: "\nNext." },
    ]);
    expect(textParts("Still writing:\n```ts\nconst a = 1;")).toEqual([
      { kind: "text", text: "Still writing:\n" },
      { kind: "fence", text: "const a = 1;" },
    ]);
  });

  test("an indented fence, as in a list item, opens a block and drops its indent", () => {
    expect(textParts("1. Run:\n   ```sh\n   bun test\n     --watch\n   ```\n2. Done.")).toEqual([
      { kind: "text", text: "1. Run:\n" },
      { kind: "fence", text: "bun test\n  --watch" },
      { kind: "text", text: "\n2. Done." },
    ]);
  });

  test("a ``` line indented deeper than the opener is content, not the close", () => {
    expect(textParts("```md\nExample:\n  ```\n  nested\n  ```\n```\nAfter.")).toEqual([
      { kind: "fence", text: "Example:\n  ```\n  nested\n  ```" },
      { kind: "text", text: "\nAfter." },
    ]);
  });

  test("a shell tool's JSON input reads as its command, and a printed fence drops its fence lines", () => {
    expect(commandOf('{"command":"cd /workspace/demo && git status --short"}')).toBe("cd /workspace/demo && git status --short");
    expect(commandOf("ls -la")).toBe("ls -la");
    expect(commandOf('{"path":"a.txt"}')).toBe('{"path":"a.txt"}');
    expect(unfenced("```console\n?? hello.txt\n```")).toBe("?? hello.txt");
  });

  test("a factory detail reads as a sentence with a short commit hash", () => {
    expect(sentenceOf(`the base ${"db119efca6335842228fa7eb4020ad97f0f5d5d4"} exists only in the sandbox`)).toBe("The base db119ef exists only in the sandbox.");
    expect(sentenceOf("Already a sentence.")).toBe("Already a sentence.");
  });
});
