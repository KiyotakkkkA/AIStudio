import type { ArtifactId } from "@zvs/shared";
import { ROUTES } from "../../../app/routes";
import { useAppNavigation } from "../../../hooks/useAppNavigation";
import { useStore } from "../../../stores/useStore";
import { openPdfArtifact } from "./pdfOpen";

export default function useOpenPdfArtifact() {
  const { workshop, ipc } = useStore();
  const { go } = useAppNavigation();
  return (artifactId: ArtifactId) => {
    if (workshop.busy) return;
    workshop.selectService("pdf");
    go(ROUTES.workshop);
    void openPdfArtifact(workshop, ipc, artifactId);
  };
}
