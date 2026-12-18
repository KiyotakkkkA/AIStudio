import { mdiFileDocumentMultipleOutline, mdiFilePdfBox } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { useStore } from "../../stores/useStore";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Icon from "../../ui/atoms/Icon";
import TextInput from "../../ui/atoms/TextInput";
import PdfEditor from "./pdf-editor/PdfEditor";

const sections = [
  {
    id: "documents",
    label: "Документы",
    icon: mdiFileDocumentMultipleOutline,
    tools: [{ id: "pdf", label: "PDF", icon: mdiFilePdfBox, component: PdfEditor }],
  },
] as const;

function WorkshopWorkspace() {
  const { workshop } = useStore();
  const [tool, selectTool] = useState(sections[0].tools[0]);
  const [query, setQuery] = useState("");
  const section = sections.find((item) => item.tools.some((entry) => entry.id === tool.id))!;
  const search = query.trim().toLowerCase();
  const tools = section.tools.filter((item) =>
    [section.label, item.label].some((label) => label.toLowerCase().includes(search)),
  );
  const Content = tool.component;
  return (
    <div className="flex min-h-0 flex-1">
      {!workshop.page && (
        <nav aria-label="Мастерская" className="flex w-48 flex-none flex-col pl-5 xl:w-72">
          <div className="flex flex-none flex-col gap-2.5 pt-2 pb-3">
            <h2 className="px-1 text-sm font-semibold tracking-tight text-main-200">
              Список сервисов
            </h2>
            <TextInput
              preset="search"
              aria-label="Поиск сервисов"
              placeholder="Поиск сервисов…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="flex min-h-0 flex-1 border-r border-line">
            <div className="flex flex-col gap-2 border-r border-line py-3 pr-2">
              {sections.map((item) => (
                <IconButton
                  key={item.id}
                  path={item.icon}
                  label={item.label}
                  tooltip="right-center"
                  iconSize={23}
                  aria-pressed={item === section}
                  onClick={() => selectTool(item.tools[0])}
                  className="zvs-press size-10!"
                  toneClassName="text-main-400 hover:bg-tile aria-pressed:bg-accent-soft aria-pressed:text-accent-medium"
                />
              ))}
            </div>
            <div className="min-w-0 flex-1 px-3 py-3">
              <h3 className="flex h-10 items-center justify-center text-[13px] font-semibold text-main-100">
                {section.label}
              </h3>
              {tools.length === 0 && (
                <p role="status" className="mt-2 text-center text-xs text-main-400">
                  Ничего не найдено
                </p>
              )}
              <div className="mt-2 grid grid-cols-1 gap-2 xl:grid-cols-2">
                {tools.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={item === tool ? "page" : undefined}
                    onClick={() => selectTool(item)}
                    className="zvs-press flex h-20 flex-col items-center justify-center gap-1.5 rounded-control bg-tile text-[13px] font-medium text-main-100 hover:bg-main-700 aria-[current=page]:bg-accent-soft"
                  >
                    <Icon path={item.icon} size={28} className="text-accent-medium" />
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </nav>
      )}
      <Content />
    </div>
  );
}

export default observer(WorkshopWorkspace);
