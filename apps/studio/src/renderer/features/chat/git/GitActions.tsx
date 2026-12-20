import { useState, type ReactNode } from "react";
import { Dropdown, InputCheckBox, Modal, ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiSourceBranch,
  mdiSourceCommit,
  mdiTune,
  mdiArrowUp,
  mdiCloudUploadOutline,
  mdiChevronDown,
  mdiPlus,
  mdiCheck,
  mdiMagnify,
  mdiClose,
  mdiArrowLeft,
} from "@mdi/js";
import { isIpcError } from "@zvs/ipc";
import {
  AppErrorCode,
  type ConversationId,
  type GitChangesDto,
  type GitActionInput,
} from "@zvs/shared";
import Icon from "../../../ui/atoms/Icon";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import { ActionMenu, ActionMenuItem } from "../../../ui/molecules/ActionMenu";
import { plural } from "../../connections/connectionPresentation";
import type ChatStore from "../ChatStore";

type Mode = "commit" | "push" | "branches" | "create";
type Action = GitActionInput["action"];
const labels = {
  commit: "Создать коммит",
  commitPush: "Создать коммит и отправить",
  push: "Отправить коммиты",
  branches: "Переключить ветку",
  create: "Создать ветку",
  switch: "Переключить ветку",
};
const icons = { commit: mdiSourceCommit, push: mdiArrowUp, branches: mdiSourceBranch };
const row =
  "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-control px-2.5 text-left text-[13px] text-main-100 hover:bg-main-800 focus-visible:bg-main-800 disabled:cursor-default disabled:opacity-40";
const input =
  "w-full rounded-control border border-line bg-window-section px-3 py-2 text-[13px] text-main-100 outline-none focus:border-accent-line";
const count = (n: number) => plural(n, "файл", "файла", "файлов");

function Command({
  icon,
  children,
  disabled,
  onClick,
  primary = false,
}: {
  icon: string;
  children: ReactNode;
  disabled: boolean;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      className={row + (primary ? " bg-main-800 hover:bg-main-700" : "")}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon path={icon} size={16} className="text-main-300" />
      {children}
    </button>
  );
}

export default function GitActions({
  data,
  store,
  id,
  reload,
  notify,
}: {
  data: GitChangesDto;
  store: ChatStore;
  id: ConversationId;
  reload: () => void;
  notify: (message: string) => void;
}) {
  const [mode, show] = useState<Mode | null>(null);
  const [returnToCommit, back] = useState(false);
  const [query, search] = useState("");
  const [message, write] = useState("");
  const [include, setInclude] = useState(!data.staged.length);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const destination = data.remote ? data.remote + "/" + data.remoteBranch : "";
  const files = include ? data.local.length : data.staged.length;
  const canCommit = files > 0 && !busy;
  const canPush = !!destination && !busy;
  const name = query.trim();
  const branches = data.branches.filter((branch) =>
    branch.toLowerCase().includes(name.toLowerCase()),
  );
  const totals = data.local.reduce(
    (sum, file) => ({ added: sum.added + file.added, removed: sum.removed + file.removed }),
    { added: 0, removed: 0 },
  );
  function open(next: Mode, fromCommit = false) {
    back(fromCommit);
    show(next);
    search("");
    setError("");
  }
  function close() {
    if (busy) return;
    show(null);
    if (error) reload();
  }
  async function run(action: Action, target = destination) {
    if (busy || !data.root) return;
    setBusy(action);
    setError("");
    try {
      await store.gitAction({
        id,
        action,
        root: data.root,
        branch: data.branch,
        head: data.head,
        target,
        message,
        includeUnstaged: include,
      });
      const switched = action === "create" || action === "switch";
      show(switched && returnToCommit ? "commit" : null);
      if (!switched) write("");
      notify(
        switched
          ? "Текущая ветка — " + target
          : action === "commit"
            ? "Коммит создан"
            : action === "commitPush"
              ? "Коммит создан и отправлен"
              : "Коммиты отправлены",
      );
      reload();
    } catch (reason) {
      setError(
        isIpcError(reason) && reason.code === AppErrorCode.CONFLICT
          ? reason.message
          : "Не удалось выполнить операцию Git. Обновите список изменений.",
      );
    } finally {
      setBusy(null);
    }
  }
  if (!data.root)
    return (
      <span
        className="truncate px-2 text-[11px] text-main-400"
        title="Для операций Git выберите корневую папку репозитория"
      >
        Только просмотр
      </span>
    );
  return (
    <>
      <Dropdown menuWidth={212} menuPlacement="bottom-right">
        <Dropdown.Trigger
          rounded=""
          icon={false}
          className="zvs-press inline-flex h-7! w-auto flex-none items-center justify-center gap-1 rounded-control border-transparent! bg-accent-dark! px-2 py-0! text-[12.5px] font-medium whitespace-nowrap text-on-accent! shadow-[0_1px_2px_rgb(40_25_10/0.12)] select-none enabled:hover:bg-accent-medium! aria-expanded:bg-accent-medium!"
        >
          <span className="flex items-center justify-center gap-1 leading-none">
            <Icon path={mdiTune} size={13} />
            Действия
            <Icon path={mdiChevronDown} size={13} />
          </span>
        </Dropdown.Trigger>
        <ActionMenu label="Операции Git">
          {(["commit", "push", "branches"] as const).map((key) => (
            <ActionMenuItem key={key} icon={icons[key]} onClick={() => open(key)}>
              {labels[key]}
            </ActionMenuItem>
          ))}
        </ActionMenu>
      </Dropdown>
      {mode && (
        <Modal
          open
          onClose={close}
          label={labels[mode]}
          className="w-[424px] max-w-[92vw] overflow-hidden rounded-card border border-line bg-main-900 p-0 shadow-pop"
        >
          <ScrollArea className="max-h-[85vh]">
            <div className="flex flex-col gap-1 p-2 text-[13px] text-main-100">
              <div className="flex items-center gap-1">
                {mode === "commit" ? (
                  <button
                    className={row + " min-w-0 flex-1"}
                    disabled={!!busy}
                    onClick={() => open("branches", true)}
                  >
                    <Icon path={mdiSourceBranch} size={16} />
                    <span className="truncate">{data.branch}</span>
                    <Icon path={mdiChevronDown} size={15} />
                  </button>
                ) : (
                  <>
                    {(mode === "create" || returnToCommit) && (
                      <IconButton
                        label="Назад"
                        path={mdiArrowLeft}
                        disabled={!!busy}
                        onClick={() =>
                          open(mode === "create" ? "branches" : "commit", returnToCommit)
                        }
                      />
                    )}
                    <h2 className="flex-1 px-2 py-2 font-medium">{labels[mode]}</h2>
                  </>
                )}
                <IconButton label="Закрыть" path={mdiClose} disabled={!!busy} onClick={close} />
              </div>
              {mode === "branches" && (
                <>
                  <label className="mx-1 mb-1 flex items-center gap-2 rounded-control bg-main-800 px-2.5 text-main-400">
                    <Icon path={mdiMagnify} size={16} />
                    <input
                      autoFocus
                      type="search"
                      className="min-w-0 flex-1 bg-transparent py-2 text-main-100 outline-none"
                      placeholder="Поиск ветки"
                      aria-label="Поиск ветки"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <ScrollArea className="max-h-64">
                    {branches.map((branch) => (
                      <Command
                        key={branch}
                        icon={mdiSourceBranch}
                        disabled={!!busy}
                        onClick={() =>
                          branch === data.branch
                            ? show(returnToCommit ? "commit" : null)
                            : void run("switch", branch)
                        }
                      >
                        <span className="min-w-0 flex-1 truncate" title={branch}>
                          {branch}
                          {branch === data.branch && data.local.length > 0 && (
                            <span className="block text-[11px] text-main-400">
                              Без коммита · {count(data.local.length)}
                            </span>
                          )}
                        </span>
                        {branch === data.branch && <Icon path={mdiCheck} size={16} />}
                      </Command>
                    ))}
                    {!branches.length && <p className="p-3 text-main-400">Ветки не найдены</p>}
                  </ScrollArea>
                  <div className="border-t border-line pt-1">
                    <Command
                      icon={mdiPlus}
                      disabled={!!busy}
                      onClick={() => {
                        show("create");
                        setError("");
                      }}
                    >
                      Создать ветку и переключиться
                    </Command>
                  </div>
                </>
              )}
              {mode === "create" && (
                <form
                  className="space-y-2 px-1 pb-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (name) void run("create", name);
                  }}
                >
                  <p className="truncate px-1 text-[12px] text-main-400">От ветки {data.branch}</p>
                  <input
                    autoFocus
                    required
                    maxLength={1024}
                    className={input}
                    value={query}
                    placeholder="Имя новой ветки"
                    aria-label="Имя новой ветки"
                    onChange={(e) => search(e.target.value)}
                  />
                  <button
                    type="submit"
                    className={row + " bg-main-800"}
                    disabled={!!busy || !name || data.branches.includes(name)}
                  >
                    <Icon path={mdiPlus} size={16} />
                    Создать и переключиться
                  </button>
                </form>
              )}
              {mode === "commit" && (
                <>
                  <textarea
                    autoFocus
                    aria-label="Сообщение коммита"
                    maxLength={4096}
                    rows={3}
                    placeholder="Сообщение коммита. Пустое поле — создать автоматически"
                    value={message}
                    onChange={(e) => write(e.target.value)}
                    disabled={!!busy}
                    className="resize-none rounded-control bg-transparent px-2.5 py-2 leading-5 outline-none focus:bg-window-section"
                    onKeyDown={(e) => {
                      if (e.ctrlKey && e.key === "Enter" && canCommit) {
                        e.preventDefault();
                        void run("commit");
                      }
                    }}
                  />
                  <div className="flex px-2.5 py-1 text-[12px]">
                    <InputCheckBox checked={include} disabled={!!busy} onChange={setInclude}>
                      Включить неподготовленные и новые файлы
                    </InputCheckBox>
                  </div>
                  <div className="flex items-center gap-2 border-b border-line px-2.5 pb-2 text-[12px] text-main-400">
                    <span className="flex-1">В коммите · {count(files)}</span>
                    {include && (
                      <>
                        <span className="font-mono text-ok">
                          +{totals.added.toLocaleString("ru-RU")}
                        </span>
                        <span className="font-mono text-err">
                          −{totals.removed.toLocaleString("ru-RU")}
                        </span>
                      </>
                    )}
                  </div>
                  <Command
                    icon={mdiSourceCommit}
                    disabled={!canCommit}
                    onClick={() => void run("commit")}
                    primary
                  >
                    {labels.commit}
                    <kbd className="ml-auto rounded-md bg-main-700 px-1.5 font-sans text-[11px] text-main-300">
                      Ctrl + ↵
                    </kbd>
                  </Command>
                  <Command
                    icon={mdiCloudUploadOutline}
                    disabled={!canCommit || !canPush}
                    onClick={() => void run("commitPush")}
                  >
                    {labels.commitPush}
                  </Command>
                </>
              )}
              {(mode === "push" || mode === "commit") && (
                <>
                  {mode === "push" && (
                    <p className="px-2.5 py-1 text-[12px] text-main-400">
                      Локальные изменения без коммита останутся в рабочей папке.
                    </p>
                  )}
                  <Command
                    icon={mdiArrowUp}
                    disabled={!canPush || !data.head}
                    onClick={() => void run("push")}
                    primary={mode === "push"}
                  >
                    {labels.push}
                  </Command>
                  <p className="truncate px-2.5 pb-1 text-[12px] text-main-400" title={destination}>
                    {destination
                      ? data.branch + " → " + destination
                      : "Удалённый репозиторий не настроен"}
                  </p>
                </>
              )}
              {busy && (
                <p role="status" className="px-2 py-1 text-main-400">
                  Выполнение операции Git…
                </p>
              )}
              {error && (
                <p role="alert" className="rounded-control bg-err-soft p-2 text-[12px] text-err">
                  {error}
                </p>
              )}
            </div>
          </ScrollArea>
        </Modal>
      )}
    </>
  );
}
