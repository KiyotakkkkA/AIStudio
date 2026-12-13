import { mdiFilePdfBox } from "@mdi/js";
import { useState } from "react";
import Icon from "../../ui/atoms/Icon";
import ActivePill from "../../ui/motion/ActivePill";
import { observer } from "mobx-react-lite";
import { useStore } from "../../stores/useStore";
import PdfEditor from "./pdf-editor/PdfEditor";

const sections = [{ id: "pdf", label: "PDF", icon: mdiFilePdfBox, component: PdfEditor }];
function WorkshopWorkspace() {
  const [section, select] = useState(sections[0]!);
  const { workshop } = useStore();
  const Content = section.component;
  return (
    <div className="flex min-h-0 flex-1">
      {!workshop.page && (
        <nav
          aria-label="Мастерская"
          className="flex w-40 flex-none flex-col gap-0.5 px-4 py-3 xl:w-60"
        >
          <span className="px-2.5 pb-1.5 text-[12px] text-main-500">Документы</span>
          {sections.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={item === section ? "page" : undefined}
              onClick={() => select(item)}
              className="relative flex h-10 flex-none items-center gap-2.5 rounded-control px-2.5 text-left text-[13px] font-medium text-main-50"
            >
              {item === section ? (
                <ActivePill
                  layoutId="workshop-section"
                  className="rounded-control bg-accent-soft"
                />
              ) : null}
              <Icon path={item.icon} size={16} className="relative flex-none" />
              <span className="relative">{item.label}</span>
            </button>
          ))}
        </nav>
      )}
      <Content />
    </div>
  );
}

export default observer(WorkshopWorkspace);
