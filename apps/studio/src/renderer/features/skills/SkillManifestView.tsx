import {
  mdiAccountOutline,
  mdiCardTextOutline,
  mdiCodeTags,
  mdiFormatTitle,
  mdiPowerPlugOffOutline,
  mdiTagOutline,
} from "@mdi/js";
import { observer } from "mobx-react-lite";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import type { ReactNode } from "react";
import ChatMarkdown from "../chat/ChatMarkdown";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import TextArea from "../../ui/atoms/TextArea";
import TextInput from "../../ui/atoms/TextInput";
import Field from "../../ui/molecules/Field";
import { KEY_HINT, type SkillFormVm } from "./SkillFormVm";
import type SkillStore from "./SkillStore";
import InstructionEditor from "./InstructionEditor";
import { issueLine } from "./skillPresentation";
import Alert from "../../ui/molecules/Alert";

function SkillOverview({ vm }: { readonly vm: SkillFormVm }) {
  const rows = [
    { icon: mdiFormatTitle, label: "Название", value: vm.name, mono: false },
    { icon: mdiCodeTags, label: "Идентификатор", value: vm.key, mono: true },
    { icon: mdiCardTextOutline, label: "Описание", value: vm.description, mono: false },
  ];
  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <dl aria-label="Сведения о навыке" className="m-0 flex flex-col gap-2">
        {rows.map(({ icon, label, value, mono }) => (
          <div
            key={label}
            className="grid grid-cols-[1.75rem_minmax(6.5rem,9rem)_minmax(0,1fr)] items-start gap-2 py-1.5"
          >
            <span
              aria-hidden="true"
              className="flex size-7 items-center justify-center rounded-control bg-main-800 text-main-300"
            >
              <Icon path={icon} size={15} />
            </span>
            <dt className="pt-1 text-[12px] text-main-400">{label}</dt>
            <dd
              className={`m-0 min-w-0 pt-1 text-[13px]/5 wrap-anywhere whitespace-pre-wrap text-main-100 ${mono ? "font-mono" : ""}`}
            >
              {value || "—"}
            </dd>
          </div>
        ))}
      </dl>
      <section className="min-w-0">
        <h2 className="m-0 mb-2 text-[13px] font-semibold text-main-100">Инструкции</h2>
        {vm.instructions.trim().length === 0 ? (
          <p className="m-0 text-[12px] text-main-400">Инструкций нет.</p>
        ) : (
          <ChatMarkdown content={vm.instructions} />
        )}
      </section>
    </div>
  );
}

function SkillManifestView({
  store,
  vm,
  actions,
}: {
  readonly store: SkillStore;
  readonly vm: SkillFormVm;
  readonly actions: ReactNode;
}) {
  const skill = vm.isNew ? null : store.selectedSkill;
  const storedIssues = skill?.status === "invalid" && !vm.dirty ? skill.issues : [];

  return (
    <ScrollArea className="flex min-h-0 flex-1 flex-col gap-3.5 px-4.5 py-4">
      <div className="flex flex-none flex-wrap items-center justify-between gap-2">
        {skill === null || (skill.version === null && skill.author === null) ? null : (
          <div className="flex flex-wrap items-center gap-1.5">
            {skill.version === null ? null : (
              <Chip title="Версия">
                <Icon path={mdiTagOutline} size={12} />
                {skill.version}
              </Chip>
            )}
            {skill.author === null ? null : (
              <Chip title="Автор">
                <Icon path={mdiAccountOutline} size={12} />
                {skill.author}
              </Chip>
            )}
          </div>
        )}
        {actions}
      </div>

      {storedIssues.length > 0 ? (
        <Alert title="Навык нельзя использовать, пока ошибки не исправлены.">
          {storedIssues.map((issue) => (
            <p key={`${issue.field}:${issue.rule}`} className="m-0">
              {issueLine(issue)}
            </p>
          ))}
        </Alert>
      ) : null}

      {skill !== null && !skill.enabled ? (
        <div className="flex flex-none items-center gap-2.5 rounded-control bg-main-800 px-3 py-2.25 text-[12px] text-main-300">
          <Icon path={mdiPowerPlugOffOutline} size={16} />
          Навык отключён настройками приложения.
        </div>
      ) : null}

      {vm.banner === null ? null : <Alert>{vm.banner}</Alert>}

      {!store.editing ? (
        <SkillOverview vm={vm} />
      ) : (
        <>
          <div className="flex-none">
            <Field label="Название" htmlFor="skill-name" required error={vm.errorOf("name")}>
              <TextInput
                id="skill-name"
                value={vm.name}
                placeholder="Отчёт о состоянии провайдеров"
                invalid={vm.errorOf("name") !== undefined}
                onChange={(event) => {
                  vm.setName(event.target.value);
                }}
              />
            </Field>
          </div>

          <div className="flex-none">
            <Field
              label="Идентификатор"
              htmlFor="skill-key"
              required
              help={KEY_HINT}
              error={vm.errorOf("key")}
            >
              <TextInput
                id="skill-key"
                mono
                value={vm.key}
                invalid={vm.errorOf("key") !== undefined}
                onChange={(event) => {
                  vm.setKey(event.target.value);
                }}
              />
            </Field>
          </div>

          <div className="flex-none">
            <Field
              label="Описание"
              labelAction={
                <span className="ml-1.5 font-normal text-main-500">
                  — определяет, когда срабатывает навык
                </span>
              }
              htmlFor="skill-description"
              required
              error={vm.errorOf("description")}
            >
              <TextArea
                id="skill-description"
                value={vm.description}
                placeholder="Что делает навык и в каких запросах он нужен"
                invalid={vm.errorOf("description") !== undefined}
                onChange={(event) => {
                  vm.setDescription(event.target.value);
                }}
              />
            </Field>
          </div>

          <div className="flex min-h-60 flex-1 flex-col">
            <span className="mb-1.5 flex items-center text-[12px] font-medium text-main-300">
              Инструкции
              <span className="ml-1 text-err">*</span>
            </span>
            <InstructionEditor
              value={vm.instructions}
              invalid={vm.errorOf("instructions") !== undefined}
              onChange={vm.setInstructions}
            />
            {vm.errorOf("instructions") === undefined ? null : (
              <p className="mt-1.5 text-[11.5px] leading-snug text-err">
                {vm.errorOf("instructions")}
              </p>
            )}
          </div>
        </>
      )}
    </ScrollArea>
  );
}

export default observer(SkillManifestView);
