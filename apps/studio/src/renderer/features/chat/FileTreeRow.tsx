import { mdiChevronRight, mdiFolderOutline } from "@mdi/js";
import Icon from "../../ui/atoms/Icon";
import FileIcon from "../../viewer/FileIcon";

export const treeViewport = "min-h-0 flex-1 px-1.5 pb-2";

export function treeRow(selected = false) {
  return `relative flex h-8 w-full cursor-pointer list-none items-center gap-1.5 rounded-control px-2 text-left text-[12.5px] select-none [&::-webkit-details-marker]:hidden ${
    selected ? "bg-main-700 text-main-50" : "text-main-200 hover:bg-main-800"
  }`;
}

// Explorer uses a flat list, so draw the same guides as Git's nested branches.
export function TreeGuides({ depth }: { depth: number }) {
  if (!depth) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-2.5 -translate-x-full"
      style={{
        width: depth * 16,
        background:
          "repeating-linear-gradient(to right, var(--color-line) 0 1px, transparent 1px 16px)",
      }}
    />
  );
}

export function TreeLabel({ name, folder = false }: { name: string; folder?: boolean }) {
  return (
    <>
      {folder ? (
        <>
          <span className="shrink-0 text-main-400 transition-transform [[aria-expanded=true]>&]:rotate-90 [details[open]>summary>&]:rotate-90">
            <Icon path={mdiChevronRight} size={13} />
          </span>
          <Icon path={mdiFolderOutline} size={15} className="shrink-0" />
        </>
      ) : (
        <FileIcon name={name} />
      )}
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </>
  );
}
