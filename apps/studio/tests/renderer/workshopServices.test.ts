import { expect, test, vi } from "vitest";
import { ROUTES } from "../../src/renderer/app/routes.ts";
import { findStudioResults } from "../../src/renderer/app/studioSearchModel.ts";
import { workshopSearchEntries } from "../../src/renderer/app/studioSearchSources.ts";
import WorkshopStore from "../../src/renderer/features/workshop/WorkshopStore.ts";
import {
  searchServices,
  WORKSHOP_CATALOG,
  type ServiceId,
  type WorkshopCatalog,
  type WorkshopService,
} from "../../src/renderer/features/workshop/workshopServices.ts";

const service = (id: string, keywords: string[] = []): WorkshopService => ({
  id: id as ServiceId,
  label: id,
  hint: "",
  keywords,
  icon: "",
});
const catalog: WorkshopCatalog = [
  { id: "documents", label: "Документы", services: [service("PDF", ["подпись"]), service("DOCX")] },
  { id: "images", label: "Изображения", services: [service("PNG", ["обрезка"])] },
];
const found = (query: string) =>
  searchServices(catalog, query).map((s) => [s.id, s.services.map((item) => item.id)]);

test("an empty query keeps every section and service in order", () => {
  expect(found("  ")).toEqual([
    ["documents", ["PDF", "DOCX"]],
    ["images", ["PNG"]],
  ]);
});

test("search spans sections and matches names, keywords and section labels", () => {
  expect(found("png")).toEqual([["images", ["PNG"]]]);
  expect(found("ПОДПИСЬ")).toEqual([["documents", ["PDF"]]]);
  expect(found("документы")).toEqual([["documents", ["PDF", "DOCX"]]]);
});

test("every word must match and unmatched sections are dropped", () => {
  expect(found("документы подпись")).toEqual([["documents", ["PDF"]]]);
  expect(found("png подпись")).toEqual([]);
});

test("the PDF editor is found by its tasks in the palette and in the application search", () => {
  const workshop = new WorkshopStore();
  const entries = workshopSearchEntries(workshop);
  for (const query of [
    "подпись",
    "объединить",
    "сжать pdf",
    "удалить страницу",
    "ОБЪЁДИНИТЬ",
    "merge",
  ]) {
    expect(searchServices(WORKSHOP_CATALOG, query)[0]?.services[0]?.id, query).toBe("pdf");
    expect(
      findStudioResults(query, entries).map(({ key }) => key),
      query,
    ).toContain("service:pdf");
  }
});

test("every catalog service has an application search entry that selects it", () => {
  const workshop = new WorkshopStore();
  const select = vi.fn();
  const entries = workshopSearchEntries({ selectService: select } as unknown as WorkshopStore);
  const ids = WORKSHOP_CATALOG.flatMap(({ services }) => services.map(({ id }) => id));
  expect(entries.map(({ key }) => key)).toEqual(ids.map((id) => `service:${id}`));
  for (const { target } of entries) {
    expect(target).toMatchObject({ type: "entity", path: ROUTES.workshop });
    if (target.type === "entity") target.select();
  }
  expect(select.mock.calls.flat()).toEqual(ids);
  workshop.selectService("pdf");
  expect(workshop.service).toBe("pdf");
});
