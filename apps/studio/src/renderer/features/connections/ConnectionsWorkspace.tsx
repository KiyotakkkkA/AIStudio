import { mdiHeartPulse, mdiPlus, mdiPowerPlugOutline, mdiViewGridPlusOutline } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useEffect } from "react";
import Button from "../../ui/atoms/buttons/Button";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Icon from "../../ui/atoms/Icon";
import ConfirmDialog from "../../ui/molecules/ConfirmDialog";
import EmptyState from "../../ui/molecules/EmptyState";
import PageHeader from "../../ui/organisms/PageHeader";
import { useStore } from "../../stores/useStore";
import ExposedToolsCard from "./ExposedToolsCard";
import HealthRail from "./HealthRail";
import RegistryDialog from "./RegistryDialog";
import ServerList from "./ServerList";
import ServerSetupCard from "./ServerSetupCard";
import ConnectionControlActions from "./ConnectionControlActions";
import Alert from "../../ui/molecules/Alert";
import { PaneSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

function ConnectionsWorkspace() {
  const { connections: store } = useStore();
  const form = store.form;

  useEffect(() => {
    store.mount();
    return store.dispose;
  }, [store]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader
        icon={mdiPowerPlugOutline}
        title="Коннекторы"
        subtitle="Подключение внешних инструментов через MCP-серверы"
        actions={
          <>
            <Button tone="secondary" onClick={store.openRegistry}>
              <Icon path={mdiViewGridPlusOutline} size={15} />
              Каталог
            </Button>
            <Button
              tone="primary"
              onClick={() => {
                store.requestCreate(null);
              }}
            >
              <Icon path={mdiPlus} size={15} />
              Добавить сервер
            </Button>
          </>
        }
      />

      {store.error === null ? null : (
        <Alert className="mx-6 mt-3" onDismiss={store.dismissError}>
          {store.error}
        </Alert>
      )}

      <div className="@container/connections relative flex min-h-0 flex-1 overflow-hidden pr-5">
        <ServerList store={store} />

        {form === null && awaitingData(store) ? (
          <PaneSkeleton />
        ) : form === null ? (
          <div className="flex min-w-0 flex-1 items-center justify-center p-4.5">
            <EmptyState
              icon={mdiPowerPlugOutline}
              title={store.isEmpty ? "MCP-серверов пока нет" : "Сервер не выбран"}
              description={
                store.isEmpty
                  ? "Добавьте сервер вручную или выберите готовый в каталоге."
                  : "Выберите сервер слева или добавьте новый."
              }
              action={
                store.isEmpty ? (
                  <Button tone="primary" onClick={store.openRegistry}>
                    <Icon path={mdiViewGridPlusOutline} size={15} />
                    Открыть каталог
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <ScrollArea className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 px-5 py-4 lg:px-6">
              <ServerSetupCard store={store} vm={form} />
              <ExposedToolsCard store={store} />
            </ScrollArea>
            <div className="flex-none px-5 pt-2 pb-4 lg:px-6">
              <ConnectionControlActions store={store} />
            </div>
          </div>
        )}

        <HealthRail store={store} />
        {!store.healthOpen && (
          <div className="absolute top-4 right-0 z-10 flex rounded-l-card bg-main-900 p-1.5 shadow-[0_2px_10px_rgb(0_0_0/0.14)] anim-on:animate-[palette-fade_150ms_ease-out_150ms_both]">
            <IconButton
              label="Показать состояние и журнал сервера"
              tooltip="left-center"
              path={mdiHeartPulse}
              tone="primary"
              iconSize={16}
              aria-expanded={false}
              aria-controls="server-health"
              onClick={store.toggleHealth}
            />
          </div>
        )}
      </div>

      <RegistryDialog store={store} />

      <ConfirmDialog
        open={store.pending !== null}
        title="Есть несохранённые изменения"
        confirmLabel="Не сохранять"
        confirmTone="danger"
        cancelLabel="Остаться"
        onConfirm={store.confirmPending}
        onCancel={store.cancelPending}
      >
        Изменения в настройке сервера не сохранены. Если продолжить, они будут потеряны.
      </ConfirmDialog>
    </div>
  );
}

export default observer(ConnectionsWorkspace);
