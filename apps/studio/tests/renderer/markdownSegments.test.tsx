import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import ChatMarkdown from "../../src/renderer/features/chat/ChatMarkdown";
import { markdownSegments } from "../../src/renderer/features/chat/markdownSegments.ts";

const SAMPLES: Record<string, string> = {
  prose: "# Title\n\nFirst **bold** line\ncontinued\n\nSecond\n===\n\n---\n\nThird",
  "loose list": "Intro\n\n1. one\n\n2. two\n\n   more of two\n\n3. three\n\nAfter",
  "list then other marker": "- a\n\n- b\n\n* c\n\nEnd",
  "fence with blank lines":
    "Text\n\n```ts\nconst a = 1;\n\nconst b = 2;\n\n# not a title\n```\n\nEnd",
  "fence inside a list": "1. step\n\n   ```sh\n   run\n\n   again\n   ```\n\n2. next\n\nEnd",
  "fence cut off by the end of its list": "- ```\n  code\n\nplain\n\n```\n\ninside\n\n```\n\nEnd",
  "longer fence": "````md\n```\n\ninner\n\n```\n````\n\nEnd",
  "display math": "Before\n\n$$\na = b\n\nc = d\n$$\n\nAfter $x$",
  quote: "> one\n>\n> two\n\n> three\n\nEnd",
  "quoted fence": "> ```\n> code\n\ntext\n\n```\n\ncode\n\n```",
  table: "| a | b |\n| --- | --- |\n| 1 | 2 |\n\nText\n\n| c |\n| - |\n| 3 |",
  "indented code": "Text\n\n    code\n\n    more\n\nEnd",
  "link definition": "See [docs][d].\n\nMore\n\n[d]: https://example.com",
  footnote: "Claim[^1].\n\nMore\n\n[^1]: Source",
  "raw html": "A\n\n<!-- hidden\n\nstill hidden -->\n\nB",
  "windows line endings": "A\r\n\r\n- b\r\n\r\n- c\r\n\r\nD",
};

test("segments always join back into the source text", () => {
  for (const text of Object.values(SAMPLES))
    for (let end = 0; end <= text.length; end += 1)
      expect(markdownSegments(text.slice(0, end)).join("")).toBe(text.slice(0, end));
});

test("finished blocks keep their segment while the text grows", () => {
  const before = markdownSegments("One\n\nTwo\n\nThr");
  const after = markdownSegments("One\n\nTwo\n\nThree and more");
  expect(before).toHaveLength(3);
  expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
});

test.each(Object.entries(SAMPLES))(
  "a streamed answer has the markup of the finished one at every step: %s",
  (_, text) => {
    for (let end = 1; end <= text.length; end += 1) {
      const part = text.slice(0, end);
      const streamed = render(<ChatMarkdown content={part} streaming />);
      const finished = render(<ChatMarkdown content={part} />);
      const markup = (view: typeof streamed) =>
        view.container.querySelector(".zvs-chat-markdown")?.innerHTML.replace(/\s+/g, " ");
      expect(markup(streamed)).toBe(markup(finished));
      streamed.unmount();
      finished.unmount();
    }
  },
);
