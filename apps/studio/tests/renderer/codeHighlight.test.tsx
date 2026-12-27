import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { HIGHLIGHT_LIMIT, cachedLines, highlight } from "../../src/renderer/ui/code/highlighter.ts";
import CodeView, { lineCount } from "../../src/renderer/ui/molecules/CodeView";

const PYTHON = '# note\ndef run(count):\n    return print("text", 42)';

function colorOf(lines: Awaited<ReturnType<typeof highlight>>, text: string): string | undefined {
  return lines?.flat().find((token) => token.content.includes(text))?.color;
}

test("tokens take their colours from the palette variables", async () => {
  const lines = await highlight(PYTHON, "py");
  expect(lines).toHaveLength(3);
  expect(colorOf(lines, "note")).toBe("var(--zvs-syntax-comment)");
  expect(colorOf(lines, "return")).toBe("var(--zvs-syntax-keyword)");
  expect(colorOf(lines, "run")).toBe("var(--zvs-syntax-function)");
  expect(colorOf(lines, "text")).toBe("var(--zvs-syntax-string)");
  expect(colorOf(lines, "42")).toBe("var(--zvs-syntax-constant)");
  expect(cachedLines(PYTHON, "py")).toBe(lines);
});

test("an unknown language and an oversized file stay plain", async () => {
  expect(await highlight("a", "no-such-language")).toBeNull();
  expect(await highlight("a", "constructor")).toBeNull();
  expect(await highlight("a".repeat(HIGHLIGHT_LIMIT + 1), "python")).toBeNull();
});

test("a code block numbers its lines without changing the text", async () => {
  const { container } = render(<CodeView code={PYTHON} language="python" />);
  expect(container.querySelectorAll(".zvs-code-line")).toHaveLength(3);
  expect(container.querySelector("pre")?.textContent).toBe(PYTHON);
  await waitFor(() =>
    expect(container.querySelector<HTMLElement>(".zvs-code-line span")?.style.color).toBe(
      "var(--zvs-syntax-comment)",
    ),
  );
  expect(container.querySelector("pre")?.textContent).toBe(PYTHON);
});

test("the fullscreen preview shows the line count and closes from its named button", () => {
  render(<CodeView code={PYTHON} language="python" />);
  fireEvent.click(screen.getByRole("button", { name: "Развернуть код" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog.textContent).toContain(lineCount(PYTHON));
  fireEvent.click(screen.getByRole("button", { name: "Закрыть просмотр" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});
