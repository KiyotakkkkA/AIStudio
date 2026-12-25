import { useState } from "react";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiArrowDown, mdiArrowUp } from "@mdi/js";
import Icon from "../../../ui/atoms/Icon";
import { constant, interpolate, numeric, type Expr, type Scope } from "./formula";
import { exprText } from "./scope";
import type { BlockOf } from "./spec";

const EMPTY = constant("");

export default function DataTable({
  block,
  scope,
}: {
  readonly block: BlockOf<"table">;
  readonly scope: Scope;
}) {
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const at = (row: readonly Expr[], column: number) => row[column] ?? EMPTY;
  const right = block.columns.map(
    (column, index) =>
      (column.align ??
        (block.rows.every((row) => {
          const cell = at(row, index);
          return cell === EMPTY || (cell.op !== "template" && numeric(cell, scope) !== null);
        })
          ? "right"
          : "left")) === "right",
  );
  const rows = sort
    ? [...block.rows].sort((first, second) => {
        const a = at(first, sort.column);
        const b = at(second, sort.column);
        const x = numeric(a, scope);
        const y = numeric(b, scope);
        const order =
          x !== null && y !== null
            ? x - y
            : exprText(a, scope).localeCompare(exprText(b, scope), "ru-RU", { numeric: true });
        return sort.descending ? -order : order;
      })
    : block.rows;
  const cells = (row: readonly Expr[]) =>
    block.columns.map((_, index) => (
      <td key={index} className={right[index] ? "text-right tabular-nums" : ""}>
        {exprText(at(row, index), scope)}
      </td>
    ));
  return (
    <ScrollArea orientation="horizontal">
      <table>
        <thead>
          <tr>
            {block.columns.map((column, index) => {
              const active = sort?.column === index;
              return (
                <th
                  key={index}
                  scope="col"
                  aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort(
                        active && sort.descending ? null : { column: index, descending: active },
                      )
                    }
                    className={`flex w-full cursor-pointer items-center gap-1 hover:text-main-50 ${right[index] ? "justify-end text-right" : "text-left"}`}
                  >
                    {interpolate(column.label, scope)}
                    {active && (
                      <Icon path={sort.descending ? mdiArrowDown : mdiArrowUp} size={12} />
                    )}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>{cells(row)}</tr>
          ))}
        </tbody>
        {block.total && (
          <tfoot className="font-semibold">
            <tr className="border-t border-line-strong">{cells(block.total)}</tr>
          </tfoot>
        )}
      </table>
    </ScrollArea>
  );
}
