import { mdiBookOpenOutline, mdiUpdate } from "@mdi/js";
import { observer } from "mobx-react-lite";
import EntityListPanel from "../../ui/molecules/EntityListPanel";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import StatusDot from "../../ui/atoms/StatusDot";
import EmptyState from "../../ui/molecules/EmptyState";
import ListRow from "../../ui/molecules/ListRow";
import type SkillStore from "./SkillStore";
import { skillLine, skillTone, SOURCE_LABELS, updateLabel } from "./skillPresentation";
import { ListSkeleton } from "../../ui/organisms/PageSkeletons";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";

function SkillList({ store }: { readonly store: SkillStore }) {
  const draft = store.form?.isNew === true ? store.form : null;

  return (
    <EntityListPanel
      heading="Навыки"
      search={{
        value: store.query,
        label: "Поиск навыков",
        placeholder: "Поиск навыков…",
        onChange: store.setQuery,
      }}
    >
      {awaitingData(store) ? <ListSkeleton /> : null}

      {store.isEmpty && draft === null ? (
        <div className="flex flex-1 items-center justify-center rounded-card bg-main-800 px-3">
          <EmptyState
            icon={mdiBookOpenOutline}
            title="Навыков нет"
            description="Создайте навык или импортируйте папку с файлом SKILL.md."
          />
        </div>
      ) : null}

      {store.visibleSkills.map((skill) => {
        const invalid = skill.status === "invalid";
        return (
          <div key={skill.id}>
            <ListRow
              selected={store.selectedId === skill.id && draft === null}
              onClick={() => {
                store.requestSelect(skill.id);
              }}
            >
              <span className="flex min-w-0 items-center gap-2">
                <StatusDot tone={skillTone(skill)} />
                <span
                  title={skill.key}
                  className="flex-1 text-sm font-semibold text-main-50 [overflow-wrap:anywhere]"
                >
                  {skill.name}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5 text-xs text-main-400">
                <span className={invalid ? "text-err" : ""}>{skillLine(skill)}</span>
                {skill.update === null ? null : (
                  <Chip tone="accent" title={updateLabel(skill.update)}>
                    <Icon path={mdiUpdate} size={11} />
                    {skill.update.version}
                  </Chip>
                )}
                <span className="ml-auto text-[11px]">{SOURCE_LABELS[skill.source]}</span>
              </span>
            </ListRow>
          </div>
        );
      })}

      {draft === null ? null : (
        <ListRow selected>
          <span className="flex min-w-0 items-center gap-2">
            <StatusDot tone="idle" />
            <span className="flex-1 truncate text-[15px] font-semibold text-main-50">
              {draft.name.trim().length > 0 ? draft.name : "Создать навык"}
            </span>
          </span>
          <span className="truncate text-xs text-main-400">Не сохранён</span>
        </ListRow>
      )}
    </EntityListPanel>
  );
}

export default observer(SkillList);
