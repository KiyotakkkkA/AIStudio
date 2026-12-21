import {
  mdiAccountOutline,
  mdiDatabaseOutline,
  mdiImageOutline,
  mdiLayersOutline,
  mdiPlus,
  mdiRefresh,
  mdiTextBoxOutline,
} from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useEffect } from "react";
import Button from "../ui/atoms/buttons/Button";
import Icon from "../ui/atoms/Icon";
import AccountLoginMenu from "../features/providers/AccountLoginMenu";
import AccountsTab from "../features/providers/AccountsTab";
import ProvidersWorkspace from "../features/providers/ProvidersWorkspace";
import { ACCOUNTS_TAB, PROVIDERS_TABS, TAB_LABELS } from "../features/providers/providerTabs";
import { useStore } from "../stores/useStore";
import PageShell from "../ui/templates/PageShell";
import PageTabs from "../ui/molecules/PageTabs";
import { awaitingData } from "../ui/molecules/LoadingSkeleton";

function ProvidersPage() {
  const { providers, accounts } = useStore();
  const onAccounts = providers.tab === ACCOUNTS_TAB;

  useEffect(() => {
    void accounts.load();
  }, [accounts]);

  return (
    <PageShell
      bleed={!onAccounts}
      icon={mdiLayersOutline}
      title="AI-провайдеры"
      subtitle={
        onAccounts
          ? "Учётные записи для доступа к моделям провайдеров"
          : "Подключение и настройка облачных и локальных моделей"
      }
      actions={
        onAccounts ? (
          <AccountLoginMenu />
        ) : (
          <>
            <Button
              tone="secondary"
              disabled={providers.refreshing}
              onClick={() => {
                void providers.refreshAll();
              }}
            >
              <Icon path={mdiRefresh} size={15} />
              {providers.refreshing ? "Обновляем…" : "Обновить все"}
            </Button>
            <Button tone="primary" onClick={providers.requestCreate}>
              <Icon path={mdiPlus} size={15} />
              Новое подключение
            </Button>
          </>
        )
      }
      toolbar={
        <PageTabs
          label="Раздел провайдеров"
          value={providers.tab}
          onChange={(tab) => providers.requestTab(tab)}
          tabs={PROVIDERS_TABS.map((tab) => {
            const source = tab === ACCOUNTS_TAB ? accounts : providers;
            const label = TAB_LABELS[tab];
            const icon = {
              text: mdiTextBoxOutline,
              embedding: mdiDatabaseOutline,
              image: mdiImageOutline,
              accounts: mdiAccountOutline,
            }[tab];
            const count = tab === ACCOUNTS_TAB ? accounts.accounts.length : providers.counts[tab];
            return { value: tab, label, icon, count: awaitingData(source) ? null : count };
          })}
        />
      }
    >
      {onAccounts ? <AccountsTab /> : <ProvidersWorkspace />}
    </PageShell>
  );
}

export default observer(ProvidersPage);
