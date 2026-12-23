import { useEffect } from "react";
import { observer } from "mobx-react-lite";
import { mdiPause, mdiRefresh, mdiTrayArrowDown } from "@mdi/js";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import type { CatalogueItemDto } from "@zvs/shared";
import { useStore } from "../../stores/useStore";
import Button from "../../ui/atoms/buttons/Button";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import PageHeader from "../../ui/organisms/PageHeader";
import TextInput from "../../ui/atoms/TextInput";
import EmptyState from "../../ui/molecules/EmptyState";
import CatalogueRow from "./CatalogueRow";
import DownloadDetailRail from "./DownloadDetailRail";
import DownloadFailureRow from "./DownloadFailureRow";
import DownloadFilterRail from "./DownloadFilterRail";
import FilterPanel from "../../ui/molecules/FilterPanel";
import SidePanel, { DETAIL_PANEL_WIDTH } from "../../ui/molecules/SidePanel";
import DownloadProgressRow from "./DownloadProgressRow";
import DownloadQueueRow from "./DownloadQueueRow";
import { formatRate, SECTION_LABELS } from "./downloadPresentation";
import Alert from "../../ui/molecules/Alert";
import { TableSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

const CatalogueEntry = observer(function CatalogueEntry({
  item,
  busy,
}: {
  readonly item: CatalogueItemDto;
  readonly busy: boolean;
}) {
  const { downloads: store } = useStore();
  return (
    <CatalogueRow
      item={item}
      selected={store.selectedRef === item.ref}
      busy={busy}
      removable={store.isRemovable(item)}
      onSelect={() => store.select(item.ref)}
      onDownload={() => void store.install(item)}
      onRemove={() => void store.uninstall(item)}
    />
  );
});

export default observer(function DownloadsWorkspace() {
  const { downloads: store } = useStore();
  useEffect(() => {
    void store.mount();
    return store.dispose;
  }, [store]);

  const busy = store.busy;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        icon={mdiTrayArrowDown}
        title="Загрузки"
        subtitle="Установка моделей, движков и компонентов для работы"
        actions={
          <>
            <Button
              tone="ghost"
              disabled={busy || store.runningCount === 0}
              onClick={() => {
                void store.pauseAll();
              }}
            >
              <Icon path={mdiPause} size={14} />
              Приостановить всё
            </Button>
            <Button
              tone="secondary"
              disabled={store.refreshing}
              onClick={() => {
                void store.refresh();
              }}
            >
              <Icon path={mdiRefresh} size={14} />
              Обновить каталог
            </Button>
          </>
        }
      />

      <div className="mosaic-filters">
        <div className="w-64 max-w-full">
          <TextInput
            preset="search"
            aria-label="Поиск по каталогу"
            placeholder="Поиск по каталогу…"
            value={store.query}
            onChange={(event) => store.setQuery(event.currentTarget.value)}
          />
        </div>
      </div>
      <div className="flex min-h-0 min-w-0 flex-1">
        <FilterPanel open={store.filtersOpen} toggle={store.toggleFilters}>
          <DownloadFilterRail store={store} />
        </FilterPanel>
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

            <ScrollArea className="flex min-h-0 flex-1 flex-col px-3">
              {store.active.length > 0 || store.queued.length > 0 ? (
                <div className="mb-2 flex items-center gap-2.5 py-2">
                  <span className="flex-1 text-sm font-semibold text-main-100">Выполняется</span>
                  <Chip>
                    <span className="font-mono">↓ {formatRate(store.totalRate)}</span>
                  </Chip>
                  <Chip>
                    {store.runningCount.toLocaleString("ru-RU")} из{" "}
                    {store.concurrency.toLocaleString("ru-RU")} слотов
                  </Chip>
                </div>
              ) : null}
              {store.active.map((download) => (
                <DownloadProgressRow
                  key={download.id}
                  download={download}
                  rate={store.rateOf(download)}
                  etaMs={store.etaOf(download)}
                  selected={store.isSelected(download)}
                  busy={busy}
                  onSelect={() => store.selectDownload(download)}
                  onPause={() => void store.pause(download.id)}
                  onResume={() => void store.resume(download.id)}
                  onCancel={() => void store.cancel(download.id)}
                />
              ))}

              {store.queued.map((download, index) => (
                <DownloadQueueRow
                  key={download.id}
                  download={download}
                  position={index + 1}
                  selected={store.isSelected(download)}
                  busy={busy}
                  onSelect={() => store.selectDownload(download)}
                  onRaise={() => void store.nudge(download.id, 1)}
                  onLower={() => void store.nudge(download.id, -1)}
                  onCancel={() => void store.cancel(download.id)}
                />
              ))}

              {store.failed.length === 0 ? null : (
                <>
                  <div className="flex items-center gap-2.5 border-y border-line bg-window-section px-5 py-2">
                    <span className="flex-1 text-[10.5px] font-semibold tracking-[0.12em] text-err uppercase">
                      Не удалось
                    </span>
                    <Chip>{store.failed.length}</Chip>
                  </div>
                  {store.failed.map((download) => (
                    <DownloadFailureRow
                      key={download.id}
                      download={download}
                      selected={store.isSelected(download)}
                      busy={busy}
                      onSelect={() => store.selectDownload(download)}
                      onRetry={() => void store.resume(download.id)}
                      onDismiss={() => void store.remove(download.id)}
                    />
                  ))}
                </>
              )}

              {store.catalogueError !== null ? (
                <div className="flex flex-1 items-center justify-center p-6">
                  <EmptyState
                    icon={mdiTrayArrowDown}
                    title="Каталог недоступен"
                    description={store.catalogueError}
                    action={
                      <Button
                        tone="secondary"
                        disabled={store.refreshing}
                        onClick={() => {
                          void store.refresh();
                        }}
                      >
                        Повторить
                      </Button>
                    }
                  />
                </div>
              ) : awaitingData(store) ? (
                <TableSkeleton grouped rows={9} />
              ) : store.loaded && store.visible.length === 0 ? (
                <div className="flex flex-1 items-center justify-center p-6">
                  <EmptyState
                    icon={mdiTrayArrowDown}
                    title="Ничего не найдено"
                    description="Ничего не найдено. Сбросьте фильтры или обновите каталог."
                  />
                </div>
              ) : store.kind === "all" ? (
                store.sections.map(({ section, items }) => (
                  <section key={section} aria-label={SECTION_LABELS[section]}>
                    <div className="flex items-center gap-2 pt-3.5 pb-2">
                      <span className="text-sm font-semibold text-main-200">
                        {SECTION_LABELS[section]}
                      </span>
                      <Chip>{items.length.toLocaleString("ru-RU")}</Chip>
                    </div>
                    <div className="mosaic-catalogue">
                      {items.map((item) => (
                        <CatalogueEntry key={item.ref} item={item} busy={busy} />
                      ))}
                    </div>
                  </section>
                ))
              ) : (
                <div className="mosaic-catalogue">
                  {store.visible.map((item) => (
                    <CatalogueEntry key={item.ref} item={item} busy={busy} />
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        </ScrollArea>
        <SidePanel
          side="right"
          title="Детали загрузки"
          hideLabel="Скрыть детали загрузки"
          showLabel="Показать детали загрузки"
          icon={mdiTrayArrowDown}
          width={DETAIL_PANEL_WIDTH}
          open={store.detailsOpen}
          toggle={store.toggleDetails}
        >
          <DownloadDetailRail store={store} />
        </SidePanel>
      </div>
    </div>
  );
});
