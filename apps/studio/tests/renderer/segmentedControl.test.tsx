import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import {
  THEME_OPTIONS,
  THEME_LABEL,
} from "../../src/renderer/features/preferences/preferencesPresentation";
import PageTabs from "../../src/renderer/ui/molecules/PageTabs";

test("page tabs skip disabled segments and wrap keyboard navigation", () => {
  const change = vi.fn();
  render(
    <PageTabs
      label={THEME_LABEL}
      tabs={THEME_OPTIONS.map((option) => ({ ...option, disabled: option.value === "dark" }))}
      value="light"
      onChange={change}
    />,
  );
  const selected = screen.getByRole("radio", { checked: true });
  for (const key of ["ArrowRight", "ArrowLeft", "End"]) {
    fireEvent.keyDown(selected, { key });
    expect(change).toHaveBeenLastCalledWith("system");
    expect(document.activeElement).toBe(
      screen.getByRole("radio", { name: THEME_OPTIONS[2]!.label }),
    );
  }
});
