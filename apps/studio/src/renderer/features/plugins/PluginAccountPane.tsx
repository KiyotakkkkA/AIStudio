import {
  mdiAlertCircleOutline,
  mdiCheck,
  mdiCheckCircleOutline,
  mdiDeleteOutline,
  mdiDotsHorizontal,
  mdiInboxArrowDownOutline,
  mdiSendOutline,
  mdiFlashOutline,
  mdiLogin,
  mdiToyBrickOutline,
} from "@mdi/js";
import { observer } from "mobx-react-lite";
import { Dropdown, ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import { useState } from "react";
import type { FieldDescriptor, IntegrationTestResultDto } from "@zvs/shared";
import Button from "../../ui/atoms/buttons/Button";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import Chip from "../../ui/atoms/Chip";
import Icon from "../../ui/atoms/Icon";
import StatusDot from "../../ui/atoms/StatusDot";
import { STATUS_TONE_TEXT } from "../../ui/atoms/statusTone";
import TextInput from "../../ui/atoms/TextInput";
import Toggle from "../../ui/atoms/Toggle";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "../../ui/molecules/ActionMenu";
import Alert from "../../ui/molecules/Alert";
import ConfirmDialog from "../../ui/molecules/ConfirmDialog";
import EmptyState from "../../ui/molecules/EmptyState";
import Field from "../../ui/molecules/Field";
import PageTabs from "../../ui/molecules/PageTabs";
import { formatLatency } from "../connections/connectionPresentation";
import PluginField from "./PluginField";
import RepositoryPicker from "./RepositoryPicker";
import { configKey, type PluginFormVm, type SecretOption } from "./PluginFormVm";
import PluginMark from "./PluginMark";
import { PLUGIN_LABELS, SIGNED_IN } from "./pluginPresentation";
import type PluginStore from "./PluginStore";
import SignInPanel from "./SignInPanel";
import SignInTypeChoice from "./SignInTypeChoice";
import { isSignedIn } from "./signInTypes";

const ACCOUNT_HEADING = "Аккаунт";
const ACCOUNT_NAME = "Название";
const ENABLED_LABEL = "Включён";
const SIGN_IN = "Войти";
const SIGN_IN_AGAIN = "Войти снова";
const NOT_SIGNED_IN = "Вход не выполнен";
const TEST_CONNECTION = "Проверить подключение";
const TESTING = "Проверка…";
const SAVE = "Сохранить";
const SAVING = "Сохранение…";
const CONNECT = "Подключить";
const CANCEL = "Отменить";
const REMOVE_ACCOUNT = "Удалить аккаунт";
const ACCOUNT_ACTIONS = "Действия с аккаунтом";
const NEW_ACCOUNT = "Новый";
const CHOOSE_TYPE_TITLE = "Выберите способ подключения";
const CHOOSE_TYPE_HINT = "Поля формы зависят от выбранного способа.";

const MAIL_CONNECTION_HEADING = "Подключение";
const MAIL_TABS = [
  { value: "imap", icon: mdiInboxArrowDownOutline, label: "IMAP" },
  { value: "smtp", icon: mdiSendOutline, label: "SMTP" },
] as const;

type MailTab = (typeof MAIL_TABS)[number]["value"];

function MailServerFields({
  fields,
  tab,
  setTab,
  vm,
  secrets,
}: {
  readonly fields: readonly FieldDescriptor[];
  readonly tab: MailTab;
  readonly setTab: (tab: MailTab) => void;
  readonly vm: PluginFormVm;
  readonly secrets: readonly SecretOption[];
}) {
  return (
    <fieldset className="min-w-0 border-t border-line pt-2">
      <legend className="pr-2.5 text-[12px] font-semibold text-main-300">
        {MAIL_CONNECTION_HEADING}
      </legend>
      <PageTabs
        label={MAIL_CONNECTION_HEADING}
        tabs={MAIL_TABS}
        value={tab}
        onChange={setTab}
        compact
      />
      <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2.5 @lg:grid-cols-2">
        {fields
          .filter((field) => field.key.startsWith(tab))
          .map((field) => (
            <div
              key={field.key}
              className={
                field.key === `${tab}Host` || field.kind === "boolean" ? "col-span-full" : "min-w-0"
              }
            >
              <PluginField
                field={
                  field.kind === "boolean"
                    ? field
                    : { ...field, label: field.label.replace(/ (IMAP|SMTP)$/, "") }
                }
                vm={vm}
                secrets={secrets}
                compact
              />
            </div>
          ))}
      </div>
    </fieldset>
  );
}

function TestResult({ result }: { readonly result: IntegrationTestResultDto }) {
  return (
    <div className="flex flex-col gap-1.5">
      {result.checks.map((check) => (
        <div key={check.label} className="flex min-w-0 items-start gap-2 text-[12px]">
          <Icon
            path={check.ok ? mdiCheck : mdiAlertCircleOutline}
            size={14}
            className={`mt-px flex-none ${check.ok ? "text-ok" : "text-err"}`}
          />
          <span className="flex-none font-medium text-main-100">{check.label}</span>
          {check.detail === null ? null : (
            <span className={`min-w-0 ${check.ok ? "text-main-400" : "text-err"}`}>
              {check.detail}
            </span>
          )}
        </div>
      ))}
      {result.error === null ? null : (
        <div className="flex min-w-0 items-start gap-2 text-[12px] text-err">
          <Icon path={mdiAlertCircleOutline} size={14} className="mt-px flex-none" />
          <span className="min-w-0">{result.error}</span>
        </div>
      )}
      <span className="font-mono text-[11px] text-main-500">{formatLatency(result.latencyMs)}</span>
    </div>
  );
}

const SignInBlock = observer(function SignInBlock({
  store,
  vm,
}: {
  readonly store: PluginStore;
  readonly vm: PluginFormVm;
}) {
  const account = store.selectedAccount;
  const signedIn = account !== null && isSignedIn(account.config);
  const expired = account !== null && store.stateOf(account) === "needsSignIn";
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3.5">
      <div className="flex items-center gap-2.5">
        {signedIn && !expired ? (
          <span className="flex flex-1 items-center gap-1.75 text-[12.5px] text-ok">
            <Icon path={mdiCheckCircleOutline} size={15} />
            {SIGNED_IN}
          </span>
        ) : (
          <span className="flex-1 text-[12.5px] text-main-400">
            {vm.isNew ? vm.type.label : NOT_SIGNED_IN}
          </span>
        )}
        <Button
          tone={signedIn && !expired ? "secondary" : "primary"}
          disabled={store.signingIn || store.saving}
          onClick={() => {
            void store.startSignIn();
          }}
        >
          <Icon path={mdiLogin} size={15} />
          {signedIn ? SIGN_IN_AGAIN : SIGN_IN}
        </Button>
      </div>
      <SignInPanel store={store} />
    </div>
  );
});

const AccountForm = observer(function AccountForm({
  store,
  vm,
}: {
  readonly store: PluginStore;
  readonly vm: PluginFormVm;
}) {
  const account = store.selectedAccount;
  const kind = vm.type.kind;
  const state = account === null ? null : store.stateOf(account);
  const tone = account === null ? null : store.stateTone(account);
  const reason =
    account !== null && (state === "failed" || state === "retrying") ? account.statusDetail : null;
  const test = store.selectedTest;
  const [confirming, setConfirming] = useState(false);
  const [mailTab, setMailTab] = useState<MailTab>("imap");
  const showCancel = vm.isNew ? store.accountsOf(kind).length > 0 : true;
  const showSave = !(vm.isNew && vm.type.browser);
  const manualMail = vm.type.id === "imap";
  const fields = vm.visibleFields;
  const accountFields = manualMail
    ? fields.filter((field) => !MAIL_TABS.some(({ value }) => field.key.startsWith(value)))
    : fields;

  async function saveAccount(): Promise<void> {
    const id = await store.save();
    if (!manualMail || id !== null) return;
    const hasErrors = (tab: MailTab) =>
      vm.visibleFields.some(
        (field) => field.key.startsWith(tab) && vm.errorOf(configKey(field.key)) !== undefined,
      );
    const otherTab = mailTab === "imap" ? "smtp" : "imap";
    if (!hasErrors(mailTab) && hasErrors(otherTab)) setMailTab(otherTab);
  }

  return (
    <>
      <section className="@container flex flex-none flex-col gap-3.5">
        <div className="flex items-center gap-2.5">
          <PluginMark kind={kind} mark={vm.type.mark} size="sm" />
          {vm.type.chip === null ? null : <Chip>{vm.type.chip}</Chip>}
          {account === null || state === null || tone === null ? (
            <Chip tone="accent">{NEW_ACCOUNT}</Chip>
          ) : (
            <Chip>
              <StatusDot tone={tone} />
              <span className={STATUS_TONE_TEXT[tone]}>{store.stateLabel(account)}</span>
            </Chip>
          )}
          <span className="flex-1" />
          {account === null ? null : (
            <Toggle
              checked={account.enabled}
              label={ENABLED_LABEL}
              disabled={store.toggling || store.signingIn}
              onChange={(checked) => {
                void store.setEnabled(checked);
              }}
            />
          )}
        </div>

        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
            {ACCOUNT_HEADING}
          </h2>
          {showCancel ? (
            vm.isNew ? (
              <Button tone="secondary" onClick={store.cancelAdding}>
                {CANCEL}
              </Button>
            ) : (
              <Button
                tone="secondary"
                disabled={!vm.dirty || store.saving}
                onClick={store.resetForm}
              >
                {CANCEL}
              </Button>
            )
          ) : null}
          {showSave ? (
            <Button
              tone="primary"
              disabled={store.saving || (!vm.isNew && !vm.dirty)}
              onClick={() => {
                void saveAccount();
              }}
            >
              {store.saving ? SAVING : vm.isNew ? CONNECT : SAVE}
            </Button>
          ) : null}
          {account === null ? null : (
            <Dropdown menuWidth={220} menuPlacement="bottom-right">
              <IconDropdownButton
                label={ACCOUNT_ACTIONS}
                tooltip="bottom-right"
                path={mdiDotsHorizontal}
              />
              <ActionMenu label={ACCOUNT_ACTIONS}>
                <ActionMenuItem
                  icon={mdiFlashOutline}
                  disabled={store.testing || store.saving || store.signingIn || vm.dirty}
                  onClick={() => {
                    void store.test();
                  }}
                >
                  {store.testing ? TESTING : TEST_CONNECTION}
                </ActionMenuItem>
                <ActionMenuSeparator />
                <ActionMenuItem
                  icon={mdiDeleteOutline}
                  danger
                  disabled={store.removing}
                  onClick={() => setConfirming(true)}
                >
                  {REMOVE_ACCOUNT}
                </ActionMenuItem>
              </ActionMenu>
            </Dropdown>
          )}
        </div>

        {reason === null ? null : <Alert tone="error">{reason}</Alert>}

        <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
          <div className={manualMail ? undefined : "sm:col-span-2"}>
            <Field
              label={ACCOUNT_NAME}
              htmlFor="plugin-account-name"
              required
              error={vm.errorOf("name")}
            >
              <TextInput
                id="plugin-account-name"
                value={vm.name}
                placeholder={PLUGIN_LABELS[kind]}
                invalid={vm.errorOf("name") !== undefined}
                onChange={(event) => {
                  vm.setName(event.target.value);
                }}
              />
            </Field>
          </div>
          {accountFields.map((field) =>
            field.key === "repositories" &&
            (vm.type.kind === "github" || vm.type.kind === "gitlab") ? null : (
              <PluginField key={field.key} field={field} vm={vm} secrets={store.secretChoices} />
            ),
          )}
        </div>

        {manualMail ? (
          <MailServerFields
            fields={fields}
            tab={mailTab}
            setTab={setMailTab}
            vm={vm}
            secrets={store.secretChoices}
          />
        ) : null}
        {vm.type.browser ? <SignInBlock store={store} vm={vm} /> : null}
        {vm.type.kind === "github" || vm.type.kind === "gitlab" ? (
          <RepositoryPicker store={store} vm={vm} />
        ) : null}
      </section>

      {account === null || (test === null && !store.testing) ? null : (
        <section className="flex flex-none flex-col gap-2.5">
          <h2 className="text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
            {TEST_CONNECTION}
          </h2>
          {store.testing || test === null ? (
            <span className="text-[12px] text-main-400">{TESTING}</span>
          ) : (
            <TestResult result={test} />
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirming && account !== null}
        title="Удалить аккаунт?"
        confirmLabel="Удалить"
        confirmTone="danger"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void store.remove();
        }}
      >
        Аккаунт «{account?.name}» будет отключён и удалён. Его инструменты пропадут из реестра.
      </ConfirmDialog>
    </>
  );
});

function PluginAccountPane({ store }: { readonly store: PluginStore }) {
  const form = store.form;
  return (
    <ScrollArea className="flex min-w-0 flex-1 flex-col gap-3.5 px-4.5 py-4">
      {store.error === null ? null : <Alert onDismiss={store.dismissError}>{store.error}</Alert>}
      {form === null || form.isNew ? <SignInTypeChoice store={store} /> : null}
      {form === null ? (
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={mdiToyBrickOutline}
            title={CHOOSE_TYPE_TITLE}
            description={CHOOSE_TYPE_HINT}
          />
        </div>
      ) : (
        <AccountForm key={form.accountId ?? form.type.id} store={store} vm={form} />
      )}
    </ScrollArea>
  );
}

export default observer(PluginAccountPane);
