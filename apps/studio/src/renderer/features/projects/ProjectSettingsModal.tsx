import { observer } from "mobx-react-lite";
import { useEffect, useState } from "react";
import { InputCheckBox, Modal, ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiBrain,
  mdiClose,
  mdiDeleteOutline,
  mdiFileDocumentOutline,
  mdiFileOutline,
  mdiFolderOutline,
  mdiFolderSwapOutline,
  mdiPlus,
  mdiTuneVariant,
} from "@mdi/js";
import {
  PROJECT_DESCRIPTION_MAX,
  PROJECT_INSTRUCTIONS_MAX,
  PROJECT_NAME_MAX,
  type ProjectId,
} from "@zvs/shared";
import Chip from "../../ui/atoms/Chip";
import Button from "../../ui/atoms/buttons/Button";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Icon from "../../ui/atoms/Icon";
import TextArea from "../../ui/atoms/TextArea";
import TextInput from "../../ui/atoms/TextInput";
import Alert from "../../ui/molecules/Alert";
import EmptyPane from "../../ui/molecules/EmptyPane";
import Field from "../../ui/molecules/Field";
import ListRowSkeleton from "../../ui/molecules/ListRowSkeleton";
import { LoadingStatus } from "../../ui/molecules/LoadingSkeleton";
import PageTabs from "../../ui/molecules/PageTabs";
import { useStore } from "../../stores/useStore";
import { formatBytes } from "../downloads/downloadPresentation";
import FolderWarning from "../chat/FolderWarning";
import { FOLDER_RECONNECT, RESTORE_FOLDER_ACCESS } from "../chat/workingFolderCopy";
import { ProjectFacts } from "../memory/MemoryFacts";
import {
  CANCEL,
  CLOSE,
  CREATE,
  DESCRIPTION_LABEL,
  FILES_ADD,
  FILES_EMPTY,
  FILES_EMPTY_HINT,
  FILES_LOADING,
  FILES_REMOVE,
  FOLDER_CHANGE,
  FOLDER_CHOOSE,
  FOLDER_HELP,
  FOLDER_LABEL,
  FOLDER_REMOVE,
  INSTRUCTIONS_HELP,
  INSTRUCTIONS_LABEL,
  NAME_LABEL,
  NEW_PROJECT,
  PROJECT_SETTINGS,
  PROJECT_TABS_LABEL,
  SAVE,
  STORES_HELP,
  STORES_LABEL,
  TAB_FILES,
  TAB_GENERAL,
  TAB_MEMORY,
} from "./projectCopy";

type Tab = "general" | "files" | "memory";

const General = observer(function General() {
  const { projects, chat } = useStore();
  const { draft } = projects;
  const folderAccess = draft.folderChanged ? null : (projects.editing?.folderAccess ?? null);
  return (
    <div className="flex flex-col gap-4">
      <Field label={NAME_LABEL} htmlFor="project-name" required>
        <TextInput
          id="project-name"
          value={draft.name}
          maxLength={PROJECT_NAME_MAX}
          onChange={(event) => projects.change({ name: event.target.value })}
        />
      </Field>
      <Field label={DESCRIPTION_LABEL} htmlFor="project-description">
        <TextArea
          id="project-description"
          value={draft.description}
          maxLength={PROJECT_DESCRIPTION_MAX}
          minRows={2}
          maxRows={4}
          onChange={(event) => projects.change({ description: event.target.value })}
        />
      </Field>
      <Field label={INSTRUCTIONS_LABEL} htmlFor="project-instructions" help={INSTRUCTIONS_HELP}>
        <TextArea
          id="project-instructions"
          value={draft.instructions}
          maxLength={PROJECT_INSTRUCTIONS_MAX}
          minRows={5}
          maxRows={12}
          onChange={(event) => projects.change({ instructions: event.target.value })}
        />
      </Field>
      <Field
        label={FOLDER_LABEL}
        help={folderAccess === "unreachable" ? FOLDER_RECONNECT : FOLDER_HELP}
      >
        {draft.folder === null ? (
          <Button disabled={projects.saving} onClick={() => void projects.pickFolder()}>
            {FOLDER_CHOOSE}
          </Button>
        ) : (
          <div className="flex min-w-0 items-center gap-2 rounded-control bg-main-850 py-1 pr-1 pl-3">
            <Icon path={mdiFolderOutline} size={15} className="flex-none text-main-400" />
            <span
              className="min-w-0 flex-1 truncate font-mono text-[12px] text-main-200"
              title={draft.folder}
            >
              {draft.folder}
            </span>
            {folderAccess === "unreachable" ? <FolderWarning /> : null}
            {folderAccess === "missing" ? (
              <Chip onClick={projects.saving ? undefined : () => void projects.grantFolder()}>
                {RESTORE_FOLDER_ACCESS}
              </Chip>
            ) : null}
            <IconButton
              label={FOLDER_CHANGE}
              path={mdiFolderSwapOutline}
              disabled={projects.saving}
              onClick={() => void projects.pickFolder()}
            />
            <IconButton
              label={FOLDER_REMOVE}
              path={mdiClose}
              disabled={projects.saving}
              onClick={() => projects.change({ folder: null, folderChanged: true })}
            />
          </div>
        )}
      </Field>
      {chat.stores.length === 0 ? null : (
        <Field label={STORES_LABEL} help={STORES_HELP}>
          <div className="flex flex-col gap-1.5">
            {chat.stores.map((store) => (
              <label
                key={store.id}
                className="flex cursor-pointer items-center gap-3 rounded-control bg-main-850 px-3 py-2 hover:bg-main-800"
              >
                <InputCheckBox
                  aria-label={store.name}
                  checked={draft.attachedStoreIds.includes(store.id)}
                  onChange={() => projects.toggleStore(store.id)}
                />
                <span className="min-w-0 truncate text-ui text-main-100">{store.name}</span>
              </label>
            ))}
          </div>
        </Field>
      )}
    </div>
  );
});

const Files = observer(function Files() {
  const { projects } = useStore();
  if (!projects.filesLoaded)
    return projects.formError === null ? (
      <LoadingStatus label={FILES_LOADING} className="flex flex-col gap-2.5">
        <ListRowSkeleton />
        <ListRowSkeleton />
      </LoadingStatus>
    ) : null;
  const add = (
    <Button disabled={projects.saving} onClick={() => void projects.addFiles()}>
      <Icon path={mdiPlus} size={15} />
      {FILES_ADD}
    </Button>
  );
  if (projects.files.length === 0)
    return (
      <EmptyPane
        icon={mdiFileDocumentOutline}
        title={FILES_EMPTY}
        description={FILES_EMPTY_HINT}
        action={add}
      />
    );
  return (
    <div className="flex flex-col items-start gap-3">
      {add}
      <ul className="m-0 w-full list-none divide-y divide-line overflow-hidden rounded-card border border-line p-0">
        {projects.files.map((file) => (
          <li key={file.name} className="flex items-center gap-2.5 py-1.5 pr-1.5 pl-3.5">
            <Icon path={mdiFileOutline} size={15} className="flex-none text-main-400" />
            <span className="min-w-0 flex-1 truncate text-ui text-main-100" title={file.name}>
              {file.name}
            </span>
            <span className="flex-none text-[11.5px] text-main-500">{formatBytes(file.size)}</span>
            <IconButton
              label={FILES_REMOVE}
              path={mdiDeleteOutline}
              disabled={projects.saving}
              onClick={() => void projects.removeFile(file.name)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
});

const Content = observer(function Content({ id }: { readonly id: ProjectId | null }) {
  const { projects, memory } = useStore();
  const [tab, setTab] = useState<Tab>("general");
  useEffect(() => {
    if (id !== null) void memory.load();
  }, [memory, id]);
  const title = id === null ? NEW_PROJECT : PROJECT_SETTINGS;
  return (
    <>
      <div className="flex flex-col gap-3 px-5 pt-5 pb-3">
        <h2 className="text-section font-semibold tracking-[-0.01em] text-main-50">{title}</h2>
        {id === null ? null : (
          <PageTabs
            label={PROJECT_TABS_LABEL}
            value={tab}
            onChange={setTab}
            compact
            tabs={[
              { value: "general", label: TAB_GENERAL, icon: mdiTuneVariant },
              {
                value: "files",
                label: TAB_FILES,
                icon: mdiFileOutline,
                count: projects.filesLoaded ? projects.files.length : null,
              },
              {
                value: "memory",
                label: TAB_MEMORY,
                icon: mdiBrain,
                count: memory.loaded ? memory.projectFacts(id).length : null,
              },
            ]}
          />
        )}
      </div>
      <ScrollArea className="max-h-[60vh] min-h-0 px-5 pb-5">
        {projects.formError === null ? null : <Alert className="mb-3">{projects.formError}</Alert>}
        {tab === "general" || id === null ? (
          <General />
        ) : tab === "files" ? (
          <Files />
        ) : (
          <ProjectFacts projectId={id} />
        )}
      </ScrollArea>
      <div className="flex justify-end gap-2 bg-main-850 px-5 py-3">
        <Button tone="secondary" onClick={projects.close}>
          {id === null || projects.dirty ? CANCEL : CLOSE}
        </Button>
        <Button tone="primary" disabled={!projects.canSave} onClick={() => void projects.save()}>
          {id === null ? CREATE : SAVE}
        </Button>
      </div>
    </>
  );
});

export default observer(function ProjectSettingsModal() {
  const { projects } = useStore();
  const target = projects.target;
  return (
    <Modal
      open={target !== null}
      onClose={projects.close}
      label={target === "new" ? NEW_PROJECT : PROJECT_SETTINGS}
      className="w-150 max-w-[92vw] overflow-hidden rounded-card border border-line bg-main-900 p-0 shadow-pop"
    >
      {target === null ? null : <Content key={target} id={target === "new" ? null : target} />}
    </Modal>
  );
});
