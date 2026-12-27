import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import RowMenu from "../../src/renderer/ui/molecules/RowMenu.tsx";

const run = vi.fn();
const select = vi.fn();
const move = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
});

function show() {
  render(
    <div onClick={select}>
      {["Первый", "Второй"].map((name) => (
        <RowMenu
          key={name}
          label={`Меню ${name}`}
          tooltip="Действия"
          buttonLabel={`Кнопка ${name}`}
          className="row"
          entries={[
            { key: "open", icon: "M0 0", label: "Открыть", run },
            {
              key: "move",
              icon: "M0 0",
              label: "Переместить",
              items: [{ key: "target", icon: "M0 0", label: "Цель", run: move }],
            },
            { key: "line", separator: true },
            { key: "remove", icon: "M0 0", label: "Удалить", danger: true, run },
          ]}
        >
          <span>{name}</span>
        </RowMenu>
      ))}
    </div>,
  );
}

const menus = () => screen.queryAllByRole("menu").map((menu) => menu.getAttribute("aria-label"));
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name: `Кнопка ${name}` }));

async function rightClick(name: string) {
  fireEvent.contextMenu(screen.getByText(name));
  await waitFor(() => expect(contextMenu(name)).not.toBeUndefined());
}

function contextMenu(name: string) {
  return screen
    .queryAllByRole("menu", { name: `Меню ${name}` })
    .find((menu) => !menu.hasAttribute("popover"));
}

test("a right click replaces an open dropdown, in the same row and in another one", async () => {
  show();
  press("Первый");
  expect(menus()).toEqual(["Меню Первый"]);
  await rightClick("Первый");
  expect(menus()).toEqual(["Меню Первый"]);
  fireEvent.pointerDown(document.body);
  expect(menus()).toEqual([]);
  press("Первый");
  await rightClick("Второй");
  expect(menus()).toEqual(["Меню Второй"]);
});

test("opening the dropdown from the keyboard closes the context menu", async () => {
  show();
  await rightClick("Первый");
  press("Первый");
  expect(menus()).toEqual(["Меню Первый"]);
  expect(contextMenu("Первый")).toBeUndefined();
});

test("both menus run the same entries without selecting the row", async () => {
  show();
  press("Первый");
  fireEvent.click(screen.getByRole("menuitem", { name: "Удалить" }));
  await rightClick("Первый");
  fireEvent.click(screen.getByRole("menuitem", { name: "Удалить" }));
  expect(run).toHaveBeenCalledTimes(2);
  await rightClick("Первый");
  fireEvent.click(screen.getByRole("menuitem", { name: /Переместить/u }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Цель" }));
  expect(move).toHaveBeenCalledOnce();
  expect(select).not.toHaveBeenCalled();
});
