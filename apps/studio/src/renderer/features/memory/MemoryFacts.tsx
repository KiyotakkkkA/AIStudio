import { observer } from "mobx-react-lite";
import { useEffect, useState, type ReactNode } from "react";
import { Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiAccountOutline,
  mdiBrain,
  mdiBriefcaseOutline,
  mdiCreationOutline,
  mdiDeleteOutline,
  mdiFolderMoveOutline,
  mdiForumOutline,
  mdiMessageOutline,
  mdiPencilOutline,
} from "@mdi/js";
import { MEMORY_CONTENT_MAX, type MemoryDto, type ProjectId } from "@zvs/shared";
import Button from "../../ui/atoms/buttons/Button";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import SegmentedControl from "../../ui/atoms/SegmentedControl";
import SelectInput from "../../ui/atoms/SelectInput";
import { ActionMenu, ActionMenuItem, MENU_WIDTH } from "../../ui/molecules/ActionMenu";
import ConfirmModal from "../../ui/molecules/ConfirmModal";
import EmptyPane from "../../ui/molecules/EmptyPane";
import TextComposer from "../../ui/molecules/TextComposer";
import { ACCOUNT_OWNER, type MemoryOwner } from "./MemoryStore";
import { useStore } from "../../stores/useStore";
import {
  ACCOUNT_EMPTY,
  ACCOUNT_EMPTY_TITLE,
  ACCOUNT_HINT,
  ACCOUNT_PLACEHOLDER,
  ACCOUNT_TAB,
  ADD,
  CANCEL,
  CLEAR,
  CLEAR_ACCOUNT_TITLE,
  CLEAR_CONSEQUENCE,
  CLEAR_DIALOG_TITLE,
  CLEAR_PROJECT_TITLE,
  DIALOG_EMPTY,
  DIALOG_EMPTY_TITLE,
  DIALOG_HINT,
  DIALOG_PICKER,
  DIALOG_PLACEHOLDER,
  DIALOG_TAB,
  EDIT,
  LOADING,
  MOVE,
  MOVE_TO_ACCOUNT,
  NO_DIALOGS,
  NO_PROJECTS,
  PROJECT_EMPTY,
  PROJECT_EMPTY_TITLE,
  PROJECT_FACTS_HINT,
  PROJECT_FACTS_TITLE,
  PROJECT_HINT,
  PROJECT_PICKER,
  PROJECT_PLACEHOLDER,
  PROJECT_TAB,
  REMOVE,
  REMOVE_TITLE,
  SAVE,
  SCOPE_TABS_LABEL,
  SOURCE_MODEL,
  SOURCE_USER,
  factsLabel,
  memoryDate,
} from "./memoryCopy";
import Alert from "../../ui/molecules/Alert";
import ListRowSkeleton from "../../ui/molecules/ListRowSkeleton";
import { LoadingStatus } from "../../ui/molecules/LoadingSkeleton";

type Scope = "account" | "project" | "dialog";

const HINTS: Readonly<Record<Scope, string>> = {
  account: ACCOUNT_HINT,
  project: PROJECT_HINT,
  dialog: DIALOG_HINT,
};

const MemoryRow = observer(function MemoryRow({ memory }: { readonly memory: MemoryDto }) {
  const { memory: store } = useStore();
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const byModel = memory.source === "model";
  const targets: readonly { label: string; owner: MemoryOwner }[] = [
    ...(memory.scope === "account" ? [] : [{ label: MOVE_TO_ACCOUNT, owner: ACCOUNT_OWNER }]),
    ...store.projects
      .filter((project) => project.id !== memory.project?.id)
      .map((project) => ({
        label: project.name,
        owner: { scope: "project" as const, projectId: project.id },
      })),
  ];
  if (editing !== null)
    return (
      <li className="p-3">
        <TextComposer
          label={EDIT}
          placeholder={ACCOUNT_PLACEHOLDER}
          value={editing}
          max={MEMORY_CONTENT_MAX}
          autoFocus
          submitLabel={SAVE}
          canSubmit={editing.trim().length > 0 && editing.trim() !== memory.content}
          disabled={store.saving}
          cancelLabel={CANCEL}
          onCancel={() => setEditing(null)}
          onChange={setEditing}
          onSubmit={() => {
            void store.edit(memory.id, editing).then((saved) => {
              if (saved) setEditing(null);
            });
          }}
        />
      </li>
    );
  return (
    <li className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-main-850">
      <span
        className={`mt-0.5 flex size-7 flex-none items-center justify-center rounded-control ${
          byModel ? "bg-accent-soft text-accent-medium" : "bg-main-700 text-main-300"
        }`}
      >
        <Icon path={byModel ? mdiCreationOutline : mdiAccountOutline} size={15} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[13px] leading-normal wrap-break-word text-main-100">
          {memory.content}
        </span>
        <span className="flex items-center gap-2">
          <Chip tone={byModel ? "accent" : "neutral"}>{byModel ? SOURCE_MODEL : SOURCE_USER}</Chip>
          <span className="text-[11.5px] text-main-500">{memoryDate(memory)}</span>
        </span>
      </div>
      <div className="flex flex-none items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <IconButton
          path={mdiPencilOutline}
          label={EDIT}
          disabled={store.saving}
          onClick={() => setEditing(memory.content)}
        />
        {targets.length === 0 ? null : (
          <Dropdown menuWidth={MENU_WIDTH} menuPlacement="bottom-right">
            <IconDropdownButton label={MOVE} path={mdiFolderMoveOutline} disabled={store.saving} />
            <ActionMenu label={MOVE}>
              {targets.map((target) => (
                <ActionMenuItem
                  key={target.owner.scope === "project" ? target.owner.projectId : "account"}
                  icon={target.owner.scope === "account" ? mdiAccountOutline : mdiBriefcaseOutline}
                  onClick={() => void store.move(memory.id, target.owner)}
                >
                  {target.label}
                </ActionMenuItem>
              ))}
            </ActionMenu>
          </Dropdown>
        )}
        <IconButton
          path={mdiDeleteOutline}
          label={REMOVE}
          disabled={store.saving}
          onClick={() => setRemoving(true)}
        />
      </div>
      <ConfirmModal
        open={removing}
        title={REMOVE_TITLE}
        content={memory.content}
        confirmLabel={REMOVE}
        disabled={store.saving}
        onCancel={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          void store.remove(memory.id);
        }}
      />
    </li>
  );
});

function MemoryList({ memories }: { readonly memories: readonly MemoryDto[] }) {
  return (
    <ul className="m-0 list-none divide-y divide-line p-0">
      {memories.map((memory) => (
        <MemoryRow key={memory.id} memory={memory} />
      ))}
    </ul>
  );
}

const ClearButton = observer(function ClearButton({
  title,
  owner,
}: {
  readonly title: string;
  readonly owner: MemoryOwner;
}) {
  const { memory } = useStore();
  return (
    <Button
      tone="ghost"
      disabled={memory.saving}
      needConfirm
      modalSetup={{ title, content: CLEAR_CONSEQUENCE, confirmLabel: CLEAR }}
      onClick={() => void memory.clear(owner)}
    >
      {CLEAR}
    </Button>
  );
});

const Composer = observer(function Composer({
  placeholder,
  owner,
  leading,
}: {
  readonly placeholder: string;
  readonly owner: MemoryOwner | null;
  readonly leading?: ReactNode;
}) {
  const { memory } = useStore();
  const [content, setContent] = useState("");
  return (
    <TextComposer
      label={placeholder}
      placeholder={placeholder}
      value={content}
      max={MEMORY_CONTENT_MAX}
      submitLabel={ADD}
      canSubmit={content.trim().length > 0 && owner !== null}
      disabled={memory.saving}
      onChange={setContent}
      onSubmit={() => {
        if (owner === null) return;
        void memory.add(content, owner).then((saved) => {
          if (saved) setContent("");
        });
      }}
      leading={leading}
    />
  );
});

interface OwnerOption {
  readonly value: string;
  readonly label: string;
  readonly owner: MemoryOwner;
}

function OwnedComposer({
  options,
  picker,
  placeholder,
  empty,
}: {
  readonly options: readonly OwnerOption[];
  readonly picker: string;
  readonly placeholder: string;
  readonly empty: string;
}) {
  const [target, setTarget] = useState("");
  if (options.length === 0)
    return (
      <p className="m-0 rounded-card bg-main-850 px-4 py-3 text-[12px] text-main-500">{empty}</p>
    );
  return (
    <Composer
      placeholder={placeholder}
      owner={options.find((option) => option.value === target)?.owner ?? null}
      leading={
        <div className="w-60 min-w-0">
          <SelectInput
            label={picker}
            placeholder={picker}
            value={target}
            options={options.map(({ value, label }) => ({ value, label }))}
            onChange={setTarget}
          />
        </div>
      }
    />
  );
}

function FactCard({ memories }: { readonly memories: readonly MemoryDto[] }) {
  return (
    <div className="overflow-hidden rounded-card border border-line">
      <MemoryList memories={memories} />
    </div>
  );
}

function FactGroup({
  icon,
  title,
  clearTitle,
  owner,
  memories,
}: {
  readonly icon: string;
  readonly title: string;
  readonly clearTitle: string;
  readonly owner: MemoryOwner;
  readonly memories: readonly MemoryDto[];
}) {
  return (
    <section className="overflow-hidden rounded-card border border-line">
      <header className="flex items-center gap-2.5 border-b border-line bg-main-850 py-1.5 pr-1.5 pl-4">
        <Icon path={icon} size={15} className="flex-none text-main-400" />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-main-100">
          {title}
        </span>
        <Chip>{factsLabel(memories.length)}</Chip>
        <ClearButton title={clearTitle} owner={owner} />
      </header>
      <MemoryList memories={memories} />
    </section>
  );
}

const AccountFacts = observer(function AccountFacts() {
  const { memory } = useStore();
  return memory.account.length === 0 ? (
    <EmptyPane icon={mdiBrain} title={ACCOUNT_EMPTY_TITLE} description={ACCOUNT_EMPTY} />
  ) : (
    <FactCard memories={memory.account} />
  );
});

const GroupedProjectFacts = observer(function GroupedProjectFacts() {
  const { memory } = useStore();
  if (memory.projectGroups.length === 0)
    return (
      <EmptyPane
        icon={mdiBriefcaseOutline}
        title={PROJECT_EMPTY_TITLE}
        description={PROJECT_EMPTY}
      />
    );
  return (
    <div className="flex flex-col gap-3">
      {memory.projectGroups.map((group) => (
        <FactGroup
          key={group.project.id}
          icon={mdiBriefcaseOutline}
          title={group.project.name}
          clearTitle={CLEAR_PROJECT_TITLE}
          owner={{ scope: "project", projectId: group.project.id }}
          memories={group.memories}
        />
      ))}
    </div>
  );
});

const DialogFacts = observer(function DialogFacts() {
  const { memory } = useStore();
  if (memory.dialogs.length === 0)
    return (
      <EmptyPane icon={mdiForumOutline} title={DIALOG_EMPTY_TITLE} description={DIALOG_EMPTY} />
    );
  return (
    <div className="flex flex-col gap-3">
      {memory.dialogs.map((group) => (
        <FactGroup
          key={group.conversation.id}
          icon={mdiForumOutline}
          title={group.conversation.title}
          clearTitle={CLEAR_DIALOG_TITLE}
          owner={{ scope: "conversation", conversationId: group.conversation.id }}
          memories={group.memories}
        />
      ))}
    </div>
  );
});

export const ProjectFacts = observer(function ProjectFacts({
  projectId,
}: {
  readonly projectId: ProjectId;
}) {
  const { memory } = useStore();
  const memories = memory.projectFacts(projectId);
  const owner: MemoryOwner = { scope: "project", projectId };
  return (
    <div className="flex flex-col gap-3">
      {memory.error === null ? null : <Alert>{memory.error}</Alert>}
      <Composer placeholder={PROJECT_PLACEHOLDER} owner={owner} />
      {memories.length === 0 ? (
        <EmptyPane icon={mdiBrain} title={PROJECT_FACTS_TITLE} description={PROJECT_FACTS_HINT} />
      ) : (
        <FactCard memories={memories} />
      )}
    </div>
  );
});

function MemoryFacts() {
  const { memory } = useStore();
  const [scope, setScope] = useState<Scope>("account");
  useEffect(() => {
    void memory.load();
  }, [memory]);
  if (!memory.loaded && memory.loading)
    return (
      <LoadingStatus label={LOADING} className="flex flex-col gap-2.5 py-6">
        <ListRowSkeleton />
        <ListRowSkeleton />
        <ListRowSkeleton />
      </LoadingStatus>
    );
  const dialogCount = memory.dialogs.reduce((sum, group) => sum + group.memories.length, 0);
  const projectCount = memory.projectGroups.reduce((sum, group) => sum + group.memories.length, 0);
  const options = [
    {
      value: "account" as const,
      icon: mdiAccountOutline,
      label: `${ACCOUNT_TAB} · ${memory.account.length.toLocaleString("ru-RU")}`,
    },
    {
      value: "project" as const,
      icon: mdiBriefcaseOutline,
      label: `${PROJECT_TAB} · ${projectCount.toLocaleString("ru-RU")}`,
    },
    {
      value: "dialog" as const,
      icon: mdiMessageOutline,
      label: `${DIALOG_TAB} · ${dialogCount.toLocaleString("ru-RU")}`,
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          label={SCOPE_TABS_LABEL}
          value={scope}
          options={options}
          onChange={setScope}
        />
        <span className="flex-1" />
        {scope === "account" && memory.account.length > 0 ? (
          <ClearButton title={CLEAR_ACCOUNT_TITLE} owner={ACCOUNT_OWNER} />
        ) : null}
      </div>
      {memory.error === null ? null : <Alert>{memory.error}</Alert>}
      <p className="m-0 text-[12px] text-main-500">{HINTS[scope]}</p>
      {scope === "account" ? (
        <>
          <Composer placeholder={ACCOUNT_PLACEHOLDER} owner={ACCOUNT_OWNER} />
          <AccountFacts />
        </>
      ) : scope === "project" ? (
        <>
          <OwnedComposer
            key="project"
            picker={PROJECT_PICKER}
            placeholder={PROJECT_PLACEHOLDER}
            empty={NO_PROJECTS}
            options={memory.projects.map((project) => ({
              value: project.id,
              label: project.name,
              owner: { scope: "project", projectId: project.id },
            }))}
          />
          <GroupedProjectFacts />
        </>
      ) : (
        <>
          <OwnedComposer
            key="dialog"
            picker={DIALOG_PICKER}
            placeholder={DIALOG_PLACEHOLDER}
            empty={NO_DIALOGS}
            options={memory.conversations.map((conversation) => ({
              value: conversation.id,
              label: conversation.title,
              owner: { scope: "conversation", conversationId: conversation.id },
            }))}
          />
          <DialogFacts />
        </>
      )}
    </div>
  );
}

export default observer(MemoryFacts);
