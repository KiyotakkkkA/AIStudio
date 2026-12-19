import { mdiClose } from "@mdi/js";
import type { ConversationId, FileAttachmentDto, ImageAttachmentDto } from "@zvs/shared";
import { useStore } from "../../stores/useStore";
import Icon from "../../ui/atoms/Icon";
import { formatIcon } from "./ArtifactTile";
import { ImageAttachmentThumb, type ImageDataLoader } from "./ImageAttachments";
import { REMOVE_FILE } from "./imageCopy";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";

const VISIBLE_ATTACHMENTS = 5;
const IMAGE_SIZE = 64;
const FILE_WIDTH = 192;
const GAP = 8;
const PADDING = 4;
// Image remove buttons extend 6px beyond the thumbnail.
const REMOVABLE_IMAGE_PADDING = 8;

function fileBadge(format: string) {
  switch (format) {
    case "pdf":
      return "bg-red-600 text-white";
    case "docx":
      return "bg-blue-600 text-white";
    case "xlsx":
    case "csv":
    case "tsv":
      return "bg-emerald-700 text-white";
    default:
      return "bg-main-700 text-main-200";
  }
}

function FileCards({
  files,
  owner,
  onRemove,
}: {
  readonly files: readonly FileAttachmentDto[];
  readonly owner: ConversationId;
  readonly onRemove?: (id: string) => void;
}) {
  const { viewer } = useStore();
  return (
    <>
      {files.map((file) => {
        const dot = file.name.lastIndexOf(".");
        const format = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
        return (
          <span
            key={file.id}
            className="flex h-16 shrink-0 items-center rounded-xl border border-line bg-main-850 transition-colors hover:bg-main-750"
            style={{ width: FILE_WIDTH }}
          >
            <button
              type="button"
              className="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 text-left"
              title={file.name}
              onClick={() =>
                void viewer.open(
                  { source: "attachment", conversationId: owner, file },
                  { name: file.name },
                )
              }
            >
              <span
                aria-hidden="true"
                className={`grid size-10 shrink-0 place-items-center rounded-[10px] ${fileBadge(format)}`}
              >
                <Icon path={formatIcon(format === "tsv" ? "csv" : format)} size={20} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[13px] font-medium text-main-50">{file.name}</span>
                {format && (
                  <span aria-hidden="true" className="truncate text-[11px] text-main-400">
                    {format.toUpperCase()}
                  </span>
                )}
              </span>
            </button>
            {onRemove && (
              <button
                type="button"
                className="mr-1.5 shrink-0 rounded-control p-1 text-main-400 hover:bg-main-700 hover:text-main-100"
                aria-label={`${REMOVE_FILE} «${file.name}»`}
                onClick={() => onRemove(file.id)}
              >
                <Icon path={mdiClose} size={13} />
              </button>
            )}
          </span>
        );
      })}
    </>
  );
}

export default function ChatAttachments({
  files,
  images,
  owner,
  load,
  fullWidth = false,
  onOpenImage,
  onRemoveImage,
  onRemoveFile,
}: {
  readonly files: readonly FileAttachmentDto[];
  readonly images: readonly ImageAttachmentDto[];
  readonly owner?: ConversationId;
  readonly load: ImageDataLoader;
  readonly fullWidth?: boolean;
  readonly onOpenImage: (image: ImageAttachmentDto) => void;
  readonly onRemoveImage?: (id: string) => void;
  readonly onRemoveFile?: (id: string) => void;
}) {
  if (files.length === 0 && images.length === 0) return null;
  const padding =
    onRemoveImage !== undefined && images.length > 0 ? REMOVABLE_IMAGE_PADDING : PADDING;
  const visibleImages = Math.min(images.length, VISIBLE_ATTACHMENTS);
  const visibleWidth =
    visibleImages * IMAGE_SIZE +
    (VISIBLE_ATTACHMENTS - visibleImages) * FILE_WIDTH +
    (VISIBLE_ATTACHMENTS - 1) * GAP +
    2 * padding;

  return (
    <ScrollArea
      orientation="horizontal"
      className={`max-w-full overscroll-x-contain ${fullWidth ? "w-full" : "w-fit"}`}
      style={
        !fullWidth && files.length + images.length > VISIBLE_ATTACHMENTS
          ? { maxWidth: `min(100%, ${visibleWidth}px)` }
          : undefined
      }
    >
      <div
        className="flex w-max items-center pt-2 pb-1.5"
        style={{ columnGap: GAP, paddingInline: padding }}
      >
        {images.map((image) => (
          <ImageAttachmentThumb
            key={image.id}
            image={image}
            load={load}
            size={IMAGE_SIZE}
            onOpen={onOpenImage}
            {...(onRemoveImage === undefined ? {} : { onRemove: onRemoveImage })}
          />
        ))}
        {owner !== undefined && files.length > 0 && (
          <FileCards
            files={files}
            owner={owner}
            {...(onRemoveFile === undefined ? {} : { onRemove: onRemoveFile })}
          />
        )}
      </div>
    </ScrollArea>
  );
}
