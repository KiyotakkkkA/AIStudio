import { mdiClose, mdiFileOutline } from "@mdi/js";
import type { ConversationId, FileAttachmentDto } from "@zvs/shared";
import { useStore } from "../../stores/useStore";
import Icon from "../../ui/atoms/Icon";
import { REMOVE_FILE } from "./imageCopy";

export default function FileAttachments({
  files,
  owner,
  onRemove,
}: {
  readonly files: readonly FileAttachmentDto[];
  readonly owner?: ConversationId;
  readonly onRemove?: (id: string) => void;
}) {
  const { viewer } = useStore();
  if (files.length === 0 || owner === undefined) return null;
  return (
    <div
      className={`mb-1.5 flex w-full flex-wrap gap-1.5 ${onRemove ? "max-h-28 overflow-y-auto" : "justify-end"}`}
    >
      {files.map((file) => (
        <span
          key={file.id}
          className="inline-flex min-w-0 max-w-full items-center rounded-control border border-line bg-main-850 text-main-100"
        >
          <button
            type="button"
            className="flex min-w-0 items-center gap-1.5 rounded-control px-2 py-1.5 text-xs hover:bg-main-750"
            title={file.name}
            onClick={() =>
              void viewer.open(
                { source: "attachment", conversationId: owner, file },
                { name: file.name },
              )
            }
          >
            <Icon path={mdiFileOutline} size={16} className="shrink-0 text-main-400" />
            <span className="truncate">{file.name}</span>
          </button>
          {onRemove && (
            <button
              type="button"
              className="shrink-0 rounded-control p-1.5 text-main-400 hover:text-main-100"
              aria-label={`${REMOVE_FILE} «${file.name}»`}
              onClick={() => onRemove(file.id)}
            >
              <Icon path={mdiClose} size={13} />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
