import { expect, test } from "vitest";
import { categories, releasesFrom } from "../../src/renderer/features/changelog/releases";

test("release notes sort by numeric version and skip invalid dates and drafts", () => {
  const entry = "# 2026-12-19\n\n## added\n- entry";
  const releases = releasesFrom({
    "1.9.0": entry,
    "1.10.0": entry,
    "2.0.0": entry,
    "1.1": entry,
    "2.0.1": entry.replace("12-19", "02-30"),
    "3.0.0": entry.replace("added", "draft"),
  });
  expect(releases.map((item) => item.version)).toEqual(["2.0.0", "1.10.0", "1.9.0"]);
});

test("the four English tags map to ordered groups and preserve wrapped bullets", () => {
  const [release] = releasesFrom({
    "1.0.0":
      "# 2026-01-01\r\n## fixed\r\n- c\r\n## added\n- a\n  continued\n## removed\n- d\n## changed\n- b",
  });
  expect(release?.groups.map((group) => group.category)).toEqual(categories);
  expect(release?.groups[0]?.items).toEqual([{ kind: null, text: "a continued" }]);
});

test("markers describe each bullet independently of the release category", () => {
  const [release] = releasesFrom({
    "1.5.0":
      "# 2026-12-21\r\n## fixed\r\n- [style] a\r\n  b\r\n* [func] c\n- old [func] text\n- [unknown] d\n- [style]",
  });
  expect(release?.groups[0]?.items).toEqual([
    { kind: "style", text: "a b" },
    { kind: "func", text: "c" },
    { kind: null, text: "old [func] text" },
    { kind: null, text: "[unknown] d" },
    { kind: null, text: "[style]" },
  ]);
});
