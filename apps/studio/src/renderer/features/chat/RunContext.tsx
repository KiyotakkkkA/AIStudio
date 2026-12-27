import { useEffect, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiChevronDown, mdiMessageArrowRightOutline, mdiOpenInNew } from "@mdi/js";
import type { ProjectId } from "@zvs/shared";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import IconButton from "../../ui/atoms/buttons/IconButton";
import { useStore } from "../../stores/useStore";
import { formatBytes } from "../downloads/downloadPresentation";
import { FILES_EMPTY, FILES_OPEN, PROJECT_FILES } from "../projects/projectCopy";
import type ChatStore from "./ChatStore";
import SidePanelFrame from "./SidePanelFrame";
import GoalPlan from "./GoalPlan";
import { CONTEXT_PANEL } from "./explorer/explorerCopy";
import {
  ARTIFACTS_SECTION,
  NO_DIALOG_ARTIFACTS,
  SHOW_IN_CHAT,
  artifactSubtitle,
} from "./artifacts";

function ContextSection({
  id,
  title,
  count,
  empty,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly count: number;
  readonly empty: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="-mx-1.5 flex cursor-pointer items-center gap-2 rounded-control px-1.5 py-1 text-left text-main-500 hover:bg-main-700 hover:text-main-300"
      >
        <span className="min-w-0 flex-1 text-[10.5px] font-semibold tracking-[0.12em] uppercase">
          {title}
        </span>
        <Chip>{count.toLocaleString("ru-RU")}</Chip>
        <Icon
          path={mdiChevronDown}
          size={15}
          className={`flex-none transition-transform ${open ? "" : "-rotate-90"}`}
        />
      </button>
      {open ? (
        count === 0 ? (
          <p
            id={id}
            className="m-0 rounded-control bg-main-900 px-3 py-2 text-xs/snug text-main-500"
          >
            {empty}
          </p>
        ) : (
          <ul id={id} aria-label={title} className="m-0 flex list-none flex-col gap-1 p-0">
            {children}
          </ul>
        )
      ) : null}
    </section>
  );
}

function ContextRow({
  name,
  detail,
  action,
}: {
  readonly name: string;
  readonly detail: string;
  readonly action: ReactNode;
}) {
  return (
    <li className="flex items-center gap-2 rounded-control bg-main-900 py-1.5 pr-1 pl-3">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[12.5px] font-medium text-main-100" title={name}>
          {name}
        </span>
        <span className="truncate text-[11px] text-main-500">{detail}</span>
      </span>
      {action}
    </li>
  );
}

const ProjectFiles = observer(function ProjectFiles({ id }: { readonly id: ProjectId }) {
  const { projects, viewer } = useStore();
  useEffect(() => {
    void projects.loadAttached(id);
  }, [projects, id]);
  const files = projects.filesOf(id);
  return (
    <ContextSection
      id="context-project-files"
      title={PROJECT_FILES}
      count={files.length}
      empty={FILES_EMPTY}
    >
      {files.map((file) => (
        <ContextRow
          key={file.name}
          name={file.name}
          detail={formatBytes(file.size)}
          action={
            <IconButton
              aria-label={`${FILES_OPEN}: ${file.name}`}
              label={FILES_OPEN}
              tooltip="bottom-right"
              path={mdiOpenInNew}
              iconSize={16}
              onClick={() =>
                void viewer.open(
                  { source: "projectFile", projectId: id, name: file.name },
                  { name: file.name },
                )
              }
            />
          }
        />
      ))}
    </ContextSection>
  );
});

const DialogArtifacts = observer(function DialogArtifacts({
  store,
}: {
  readonly store: ChatStore;
}) {
  const artifacts = store.dialogArtifacts;
  return (
    <ContextSection
      id="context-artifacts"
      title={ARTIFACTS_SECTION}
      count={artifacts.length}
      empty={NO_DIALOG_ARTIFACTS}
    >
      {artifacts.map(({ messageId, artifact }) => (
        <ContextRow
          key={artifact.id}
          name={artifact.name}
          detail={artifactSubtitle(artifact)}
          action={
            <IconButton
              aria-label={`${SHOW_IN_CHAT}: ${artifact.name}`}
              label={SHOW_IN_CHAT}
              tooltip="bottom-right"
              path={mdiMessageArrowRightOutline}
              iconSize={16}
              onClick={() => store.showArtifact(messageId, artifact.id)}
            />
          }
        />
      ))}
    </ContextSection>
  );
});

export default observer(function RunContext({ store }: { readonly store: ChatStore }) {
  return (
    <SidePanelFrame title={CONTEXT_PANEL}>
      <ScrollArea className="flex min-h-0 flex-1 flex-col gap-3 px-4 pt-1 pb-4.5">
        <GoalPlan store={store} />
        {store.projectId === null ? null : <ProjectFiles id={store.projectId} />}
        <DialogArtifacts store={store} />
      </ScrollArea>
    </SidePanelFrame>
  );
});
