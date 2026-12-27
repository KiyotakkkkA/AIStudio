import { observer } from "mobx-react-lite";
import type { ComponentType } from "react";
import { useStore } from "../../stores/useStore";
import PdfEditor from "./pdf-editor/PdfEditor";
import WorkshopPalette from "./WorkshopPalette";
import type { ServiceId } from "./workshopServices";

const EDITORS: Record<ServiceId, ComponentType> = { pdf: PdfEditor };

function WorkshopWorkspace() {
  const { workshop } = useStore();
  const Content = EDITORS[workshop.service];
  return (
    <div className="flex min-h-0 flex-1">
      {!(workshop.service === "pdf" && workshop.page) && (
        <WorkshopPalette active={workshop.service} onSelect={workshop.selectService} />
      )}
      <Content />
    </div>
  );
}

export default observer(WorkshopWorkspace);
