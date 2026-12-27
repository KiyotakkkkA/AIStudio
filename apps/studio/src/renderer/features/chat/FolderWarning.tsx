import ToolStatusIndicator from "../tools/ToolStatusIndicator";
import { FOLDER_UNREACHABLE } from "./workingFolderCopy";

export default function FolderWarning() {
  return (
    <ToolStatusIndicator problem={{ tone: "warn", title: FOLDER_UNREACHABLE, detail: null }} />
  );
}
