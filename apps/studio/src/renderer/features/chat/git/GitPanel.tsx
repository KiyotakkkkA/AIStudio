import { useEffect, useState, useMemo } from "react";
import {
  mdiArrowLeft,
  mdiFileDocumentOutline,
  mdiFolderOutline,
  mdiMagnify,
  mdiRefresh,
  mdiSourceBranch,
} from "@mdi/js";
import type { ConversationId, GitChangesDto } from "@zvs/shared";
import Icon from "../../../ui/atoms/Icon";
import SegmentedControl from "../../../ui/atoms/SegmentedControl";
import IconButton from "../../../ui/atoms/buttons/IconButton";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { TreeLabel, treeRow, treeViewport } from "../FileTreeRow";
import { plural } from "../../connections/connectionPresentation";
import GitActions from "./GitActions";
import SidePanelFrame from "../SidePanelFrame";
import type ChatStore from "../ChatStore";
import { folderName } from "../workingFolderCopy";
import { diffRows, fileTree, type GitFile, type Tree, type Line } from "./gitModel";

type Owner = { store: ChatStore; id: ConversationId };
const fmt = (n: number) => n.toLocaleString("ru-RU");
function Counts({ added, removed }: Pick<GitFile, "added" | "removed">) {
  return (
    <span className="inline-flex shrink-0 gap-1.5 font-mono text-[11px] tabular-nums">
      <span className="text-ok">+{fmt(added)}</span>
      <span className="text-err">−{fmt(removed)}</span>
    </span>
  );
}

function Branches({
  node,
  selected,
  choose,
}: {
  node: Tree;
  selected: string;
  choose: (path: string) => void;
}) {
  return (
    <>
      {[...node.folders].map(([name, child]) => {
        let label = name,
          folder = child;
        while (folder.folders.size === 1 && !folder.files.length) {
          const entry = folder.folders.entries().next().value;
          if (!entry) break;
          label += "/" + entry[0];
          folder = entry[1];
        }
        return (
          <details key={label} open>
            <summary title={label} className={treeRow()}>
              <TreeLabel name={label} folder />
            </summary>
            <div className="ml-2.5 border-l border-line pl-[5px]">
              <Branches node={folder} selected={selected} choose={choose} />
            </div>
          </details>
        );
      })}
      {node.files.map((file) => (
        <button
          key={file.path}
          title={file.path}
          aria-pressed={selected === file.path}
          onClick={() => choose(file.path)}
          className={treeRow(selected === file.path)}
        >
          <TreeLabel name={folderName(file.path)} />
          {file.patch === null ? (
            <span className="text-[11px] text-ok">Новый</span>
          ) : (
            <Counts {...file} />
          )}
        </button>
      ))}
    </>
  );
}

function Cell({
  line,
  side,
  context,
}: {
  line: Line | undefined;
  side: "left" | "right";
  context: boolean;
}) {
  const minus = side === "left";
  if (!line) return <div className="hidden bg-main-800/40 @min-[510px]/diff:block" />;
  return (
    <div
      className={`flex min-w-0 ${context ? (minus ? "hidden @min-[510px]/diff:flex" : "") : minus ? "bg-err-soft" : "bg-ok-soft"}`}
    >
      <span className="w-11 shrink-0 border-r border-line pr-2 text-right text-main-500 select-none">
        {fmt(line.number)}
      </span>
      <span className={`w-5 shrink-0 text-center select-none ${minus ? "text-err" : "text-ok"}`}>
        {context ? "" : minus ? "−" : "+"}
      </span>
      <span className="pr-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{line.text}</span>
    </div>
  );
}

function Patch({ patch }: { patch: string }) {
  const rows = useMemo(() => diffRows(patch), [patch]);
  const [limit, setLimit] = useState(1500);
  if (!rows.length)
    return (
      <p className="p-5 text-main-400">
        {patch.includes("Binary files") ? "Двоичный файл" : "Нет текстовых изменений"}
      </p>
    );
  return (
    <ScrollArea
      orientation="both"
      className="@container/diff min-h-0 flex-1 py-2 font-mono text-[11.5px] leading-5 text-main-200"
    >
      {rows.slice(0, limit).map((row, i) =>
        row.gap ? (
          <div
            key={i}
            className="my-1 bg-main-800 py-0.5 text-center font-sans text-[11px] text-main-400"
          >
            {plural(row.gap, "строка", "строки", "строк")} без изменений
          </div>
        ) : (
          <div key={i} className="grid @min-[510px]/diff:grid-cols-2">
            <Cell line={row.left} side="left" context={!!row.context} />
            <Cell line={row.right} side="right" context={!!row.context} />
          </div>
        ),
      )}
      {rows.length > limit && (
        <button
          className="w-full cursor-pointer bg-main-800 p-2 font-sans"
          onClick={() => setLimit(limit + 1500)}
        >
          Показать ещё
        </button>
      )}
    </ScrollArea>
  );
}

function NewFile({ store, id, path }: Owner & { path: string }) {
  const [result, setResult] = useState<string>();
  useEffect(() => {
    let alive = true;
    void store.gitPreview(id, path).then(
      (file) => {
        if (!alive) return;
        const lines = file.text?.replace(/\n$/, "").split("\n");
        setResult(
          file.text === null
            ? "binary"
            : file.truncated
              ? "large"
              : file.text && lines
                ? "@@ -0,0 +1 @@\n" + lines.map((line) => "+" + line).join("\n")
                : "",
        );
      },
      () => {
        if (alive) setResult("error");
      },
    );
    return () => {
      alive = false;
    };
  }, [store, id, path]);
  if (result === undefined || result === "large" || result === "error")
    return (
      <p className="p-4 text-main-400">
        {result === "large"
          ? "Файл слишком велик для просмотра"
          : result === "error"
            ? "Не удалось открыть файл"
            : "Загрузка…"}
      </p>
    );
  return <Patch patch={result === "binary" ? "Binary files" : result} />;
}

function Review({ data, store, id }: Owner & { data: GitChangesDto }) {
  const [mode, setMode] = useState<"local" | "committed">(
    data.local.length || !data.committed.length ? "local" : "committed",
  );
  const [query, search] = useState("");
  const [path, choose] = useState("");
  const files = data[mode];
  const filtered = useMemo(
    () => files.filter((f) => f.path.toLowerCase().includes(query.trim().toLowerCase())),
    [files, query],
  );
  const tree = useMemo(() => fileTree(filtered), [filtered]);
  const file = filtered.find((f) => f.path === path) ?? filtered[0];
  const totals = files.reduce(
    (sum, f) => ({ added: sum.added + f.added, removed: sum.removed + f.removed }),
    { added: 0, removed: 0 },
  );
  return (
    <div className="@container/git flex min-h-0 flex-1 flex-col text-[12px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-2 py-1.5">
        <SegmentedControl<"local" | "committed">
          label="Источник изменений"
          value={mode}
          options={[
            {
              value: "local",
              icon: mdiFolderOutline,
              label: `Локальные ${fmt(data.local.length)}`,
            },
            {
              value: "committed",
              icon: mdiSourceBranch,
              label: `Ветка ${fmt(data.committed.length)}`,
            },
          ]}
          onChange={(key) => {
            setMode(key);
            choose("");
            search("");
          }}
        />
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-main-300">
          <Icon path={mdiSourceBranch} size={15} />
          <span className="truncate" title={data.branch}>
            {data.branch}
          </span>
          {mode === "committed" && data.upstream && (
            <span className="truncate text-main-500" title={data.upstream}>
              → {data.upstream}
            </span>
          )}
        </div>
        <Counts {...totals} />
      </div>
      {!files.length ? (
        <div className="m-auto p-4 text-center text-main-400">
          {mode === "local"
            ? "В рабочей папке нет изменений"
            : data.upstream
              ? "В ветке нет новых изменений"
              : "Для текущей ветки не задана отслеживаемая ветка"}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div
            className={`min-h-0 w-full flex-col @min-[590px]/git:flex @min-[590px]/git:w-[32%] @min-[590px]/git:max-w-72 @min-[590px]/git:border-r @min-[590px]/git:border-line ${path ? "hidden" : "flex"}`}
          >
            <label className="mx-2 my-2 flex h-7 shrink-0 items-center gap-1.5 rounded-control border border-line bg-window-section px-2 text-main-400 focus-within:border-accent-line">
              <Icon path={mdiMagnify} size={15} />
              <input
                type="search"
                aria-label="Поиск по пути"
                placeholder="Поиск по пути"
                className="min-w-0 flex-1 bg-transparent text-main-200 outline-none"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  choose("");
                }}
              />
            </label>
            <ScrollArea className={treeViewport}>
              {file ? (
                <Branches node={tree} choose={choose} selected={file.path} />
              ) : (
                <p className="p-3 text-main-400">Файлы не найдены</p>
              )}
            </ScrollArea>
          </div>
          {file && (
            <div
              key={file.path + mode}
              className={`min-w-0 flex-1 flex-col bg-window-section @min-[590px]/git:flex ${path ? "flex" : "hidden"}`}
            >
              <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-2">
                <IconButton
                  className="@min-[590px]/git:hidden"
                  label="К дереву файлов"
                  path={mdiArrowLeft}
                  onClick={() => choose("")}
                />
                <Icon path={mdiFileDocumentOutline} size={15} />
                <span
                  dir="rtl"
                  className="flex-1 truncate text-left text-main-200"
                  title={file.path}
                >
                  <bdi>{file.path}</bdi>
                </span>
                {file.patch !== null && <Counts {...file} />}
              </div>
              {file.patch === null ? (
                <NewFile store={store} id={id} path={file.path} />
              ) : (
                <Patch patch={file.patch} />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function GitPanel({
  store,
  id,
  folder,
}: {
  store: ChatStore;
  id: ConversationId | null;
  folder: string | null;
}) {
  const [notice, notify] = useState("");
  const [revision, refresh] = useState(0);
  const [data, setData] = useState<GitChangesDto | null | "error">();
  useEffect(() => {
    if (!id || !folder) return;
    let alive = true;
    void store.gitChanges(id).then(
      (value) => {
        if (alive) setData(value);
      },
      () => {
        if (alive) setData("error");
      },
    );
    return () => {
      alive = false;
    };
  }, [store, id, folder, revision]);
  return (
    <SidePanelFrame
      title="Изменения Git"
      actions={
        <>
          {id && data && data !== "error" && (
            <GitActions
              data={data}
              store={store}
              id={id}
              reload={() => refresh((value) => value + 1)}
              notify={notify}
            />
          )}
          <IconButton
            tooltip="bottom-right"
            label="Обновить содержимое"
            path={mdiRefresh}
            disabled={!folder || data === undefined}
            onClick={() => {
              notify("");
              setData(undefined);
              refresh(revision + 1);
            }}
          />
        </>
      }
    >
      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 bg-ok-soft px-3 py-1 text-[12px] text-ok"
        >
          <span className="min-w-0 flex-1 truncate">{notice}</span>
          <button
            aria-label="Скрыть уведомление"
            className="cursor-pointer px-1"
            onClick={() => notify("")}
          >
            ×
          </button>
        </div>
      )}
      {id && folder && data && data !== "error" ? (
        <Review store={store} id={id} data={data} />
      ) : (
        <div
          role="status"
          className="m-auto flex max-w-72 flex-col items-center gap-3 p-4 text-center text-[13px] text-main-400"
        >
          <Icon path={mdiSourceBranch} size={26} />
          {!id || !folder
            ? "Выберите рабочую папку диалога"
            : data === undefined
              ? "Загрузка изменений…"
              : data === null
                ? "В рабочей папке нет репозитория Git"
                : "Не удалось загрузить изменения. Проверьте доступ к папке и установку Git."}
        </div>
      )}
    </SidePanelFrame>
  );
}
