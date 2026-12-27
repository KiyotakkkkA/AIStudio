import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useState } from "react";
import Icon from "../../ui/atoms/Icon";
import TextInput from "../../ui/atoms/TextInput";
import { searchServices, WORKSHOP_CATALOG, type ServiceId } from "./workshopServices";

export default function WorkshopPalette({
  active,
  onSelect,
}: {
  readonly active: ServiceId;
  readonly onSelect: (service: ServiceId) => void;
}) {
  const [query, setQuery] = useState("");
  const sections = searchServices(WORKSHOP_CATALOG, query);
  return (
    <nav
      aria-label="Сервисы мастерской"
      className="flex w-60 flex-none flex-col border-r border-line xl:w-72"
    >
      <div className="flex-none px-4 pt-4 pb-2">
        <TextInput
          preset="search"
          aria-label="Поиск сервисов"
          placeholder="Поиск сервисов…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <ScrollArea className="flex min-h-0 flex-1 flex-col gap-5 px-4 pt-3 pb-4">
        {sections.length === 0 && (
          <p role="status" className="py-4 text-center text-caption text-main-400">
            Ничего не найдено
          </p>
        )}
        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`workshop-${section.id}`}>
            <h2
              id={`workshop-${section.id}`}
              className="mb-2 px-2 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase"
            >
              {section.label}
            </h2>
            <ul className="flex flex-col gap-1">
              {section.services.map((service) => (
                <li key={service.id}>
                  <button
                    type="button"
                    aria-current={service.id === active ? "page" : undefined}
                    onClick={() => onSelect(service.id)}
                    className="zvs-press group flex w-full items-center gap-3 rounded-card p-2 text-left transition-colors hover:bg-tile aria-[current=page]:bg-accent-soft"
                  >
                    <span className="flex size-10 flex-none items-center justify-center rounded-control bg-tile text-main-400 transition-colors group-hover:text-main-200 group-aria-[current=page]:bg-main-900 group-aria-[current=page]:text-accent-medium">
                      <Icon path={service.icon} size={22} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui font-semibold text-main-50">
                        {service.label}
                      </span>
                      <span
                        className="mt-0.5 block truncate text-meta text-main-400"
                        title={service.hint}
                      >
                        {service.hint}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </ScrollArea>
    </nav>
  );
}
