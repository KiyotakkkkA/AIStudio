import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import {
  THEME_OPTIONS,
  THEME_LABEL,
} from "../../src/renderer/features/preferences/preferencesPresentation";
import PageTabs from "../../src/renderer/ui/molecules/PageTabs";
import SegmentedControl from "../../src/renderer/ui/atoms/SegmentedControl";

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

test("the selected segment stays in place when an unchanged control moves", async () => {
  const measure = vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(
      () => new DOMRect(0, document.querySelector('[aria-label="after"]') ? 200 : 0, 80, 24),
    );
  const control = (label: string) => (
    <SegmentedControl label={label} value="light" options={THEME_OPTIONS} onChange={vi.fn()} />
  );
  const { container, rerender } = render(control("before"));
  const pill = container.querySelector<HTMLElement>('[aria-checked="true"] > [aria-hidden]')!;
  await act(() => new Promise((done) => setTimeout(done, 50)));
  rerender(control("after"));
  await act(() => new Promise((done) => setTimeout(done, 50)));
  expect(["", "none"]).toContain(pill.style.transform);
  measure.mockRestore();
});
