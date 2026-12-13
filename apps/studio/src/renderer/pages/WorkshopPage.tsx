import { mdiToolboxOutline } from "@mdi/js";
import PageShell from "../ui/templates/PageShell";
import WorkshopWorkspace from "../features/workshop/WorkshopWorkspace";
export default function WorkshopPage() {
  return (
    <PageShell
      bleed
      icon={mdiToolboxOutline}
      title="Мастерская"
      subtitle="Редактирование и преобразование документов"
    >
      <WorkshopWorkspace />
    </PageShell>
  );
}
