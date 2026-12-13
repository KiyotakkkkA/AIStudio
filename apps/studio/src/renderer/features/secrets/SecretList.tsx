import { mdiKeyPlus } from "@mdi/js";
import { observer } from "mobx-react-lite";
import type { SecretId } from "@zvs/shared";
import EmptyState from "../../ui/molecules/EmptyState";
import EntityListPanel from "../../ui/molecules/EntityListPanel";
import { useStore } from "../../stores/useStore";
import SecretListItem from "./SecretListItem";
import { ListSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

interface SecretListProps {
  readonly onSelect: (id: SecretId) => void;
}

function SecretList({ onSelect }: SecretListProps) {
  const { secrets } = useStore();
  const now = Date.now();

  return (
    <EntityListPanel
      heading="Секреты"
      search={{
        value: secrets.query,
        label: "Поиск секретов",
        placeholder: "Поиск секретов…",
        onChange: secrets.setQuery,
      }}
    >
      {awaitingData(secrets) ? <ListSkeleton /> : null}

      {secrets.isEmpty ? (
        <div className="flex flex-1 items-center justify-center rounded-card bg-main-800 px-3">
          <EmptyState
            icon={mdiKeyPlus}
            title="Секретов пока нет"
            description="Добавьте ключ: значение шифруется и остаётся на этом устройстве."
          />
        </div>
      ) : null}

      {!secrets.isEmpty && !secrets.loading && secrets.visible.length === 0 ? (
        <p className="rounded-card bg-main-800 px-3 py-4.5 text-center text-[12px] text-main-400">
          Ничего не найдено по запросу.
        </p>
      ) : null}

      {secrets.visible.map((secret) => (
        <SecretListItem
          key={secret.id}
          secret={secret}
          selected={secrets.selectedId === secret.id}
          now={now}
          onSelect={() => {
            onSelect(secret.id);
          }}
        />
      ))}
    </EntityListPanel>
  );
}

export default observer(SecretList);
