import { useEffect } from "react";
import { observer } from "mobx-react-lite";
import { mdiClockOutline } from "@mdi/js";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useStore } from "../../stores/useStore";
import Button from "../../ui/atoms/buttons/Button";
import Chip from "../../ui/atoms/Chip";
import SidePanel from "../../ui/molecules/SidePanel";
import { DETAIL_PANEL, FILTER_PANEL } from "./taskPanels";
import PageHeader from "../../ui/organisms/PageHeader";
import EmptyState from "../../ui/molecules/EmptyState";
import TaskDetailRail from "./TaskDetailRail";
import TaskFilterRail, { TaskFilters } from "./TaskFilterRail";
import TaskRow from "./TaskRow";
import Alert from "../../ui/molecules/Alert";
import { TableSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

const GROUP_TITLES = {
  running: "Выполняется",
  queued: "В очереди и по расписанию",
  attention: "Требуют внимания",
  finished: "Завершены",
} as const;

export default observer(function TasksWorkspace() {
  const { tasks: store } = useStore();
  useEffect(() => {
    void store.mount();
    return store.dispose;
  }, [store]);

  const groups = store.groups;
  const sections = (["running", "queued", "attention", "finished"] as const).filter(
    (group) => groups[group].length > 0,
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        icon={mdiClockOutline}
        title="Задачи"
        subtitle="Управление текущими, запланированными и завершёнными задачами"
        actions={
          <>
            <Button
              tone="secondary"
              disabled={store.loading}
              onClick={() => {
                void store.load();
              }}
            >
              Обновить
            </Button>
            <Button
              tone="ghost"
              disabled={store.clearing}
              needConfirm
              modalSetup={{
                title: "Очистить историю завершённых запусков?",
                content:
                  "Завершённые запуски и их шаги будут удалены. Запуски, на которые ссылаются сообщения чата, сохранятся.",
                confirmLabel: "Очистить",
              }}
              onClick={() => {
                void store.clearFinished();
              }}
            >
              Очистить завершённые
            </Button>
          </>
        }
      />

      <TaskFilters store={store} />
      <div className="flex min-h-0 min-w-0 flex-1">
        <SidePanel {...FILTER_PANEL} open={store.filtersOpen} toggle={store.toggleFilters}>
          <TaskFilterRail store={store} />
        </SidePanel>
        <ScrollArea orientation="horizontal" className="min-h-0 min-w-0 flex-1">
          <div className="flex h-full min-w-80 flex-col">
            {store.error === null ? null : (
              <Alert
                bar
                action={
                  <Button
                    size="sm"
                    tone="ghost"
                    onClick={() => {
                      void store.load();
                    }}
                  >
                    Повторить
                  </Button>
                }
              >
                {store.error}
              </Alert>
            )}
            <ScrollArea className="flex min-h-0 flex-1 flex-col">
              {awaitingData(store) ? <TableSkeleton grouped rows={7} /> : null}
              {sections.map((group) => (
                <section key={group}>
                  <div className="flex items-center gap-2.5 border-b border-line px-5 py-2 mb-2">
                    <span className="flex-1 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
                      {GROUP_TITLES[group]}
                    </span>
                    <Chip>{groups[group].length}</Chip>
                  </div>
                  {groups[group].flatMap((parent) =>
                    [parent, ...store.childrenOf(parent.id)].map((run) => (
                      <TaskRow
                        key={run.id}
                        run={run}
                        now={store.now}
                        nested={run.id !== parent.id}
                        selected={store.selectedId === run.id}
                        busy={store.busyId !== null}
                        onSelect={() => void store.select(run.id)}
                        onStop={() => void store.stop(run.id)}
                        onRetry={() => void store.retry(run.id)}
                        onReview={() => void store.select(run.id)}
                      />
                    )),
                  )}
                </section>
              ))}
              {store.loaded && sections.length === 0 ? (
                <div className="flex flex-1 items-center justify-center p-6">
                  <EmptyState
                    icon={mdiClockOutline}
                    title="Активных задач нет"
                    description="Активные запуски отображаются здесь."
                  />
                </div>
              ) : null}
            </ScrollArea>
          </div>
        </ScrollArea>
        <SidePanel
          {...DETAIL_PANEL}
          width="clamp(16rem, 22vw, 21rem)"
          open={store.detailsOpen}
          toggle={store.toggleDetails}
        >
          <TaskDetailRail store={store} />
        </SidePanel>
      </div>
    </div>
  );
});
