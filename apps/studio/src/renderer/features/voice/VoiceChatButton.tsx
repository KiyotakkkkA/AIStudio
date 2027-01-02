import { observer } from "mobx-react-lite";
import { mdiWaveform } from "@mdi/js";
import { Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import Button from "../../ui/atoms/buttons/Button";
import IconButton from "../../ui/atoms/buttons/IconButton";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import { InfoRow, type VoiceBinding } from "./VoiceMenu";
import VoicePackSelect from "./VoicePackSelect";
import {
  VOICE_CHAT,
  VOICE_DEVICE_ROW,
  VOICE_DEVICE_MISSING,
  VOICE_MODEL_ROW,
  VOICE_MODEL_MISSING,
  VOICE_PACK,
  VOICE_SETUP,
  VOICE_INSTALL,
  VOICE_DOWNLOADING,
  VOICE_CHOOSE,
} from "./voiceCopy";

export default observer(function VoiceChatButton({
  binding,
  disabled,
}: {
  readonly binding: VoiceBinding;
  readonly disabled: boolean;
}) {
  const { store, session, setup } = binding;
  const blocked = disabled || store.phase !== "idle";
  if (store.chatReady)
    return (
      <IconButton
        size="md"
        tone="primary"
        label={VOICE_CHAT}
        path={mdiWaveform}
        disabled={blocked}
        onClick={() => void session.start()}
      />
    );
  const model = store.selectedModel ?? store.installedModels[0] ?? store.recommended;
  const choose = model?.state === "installed" && store.engineState === "installed";
  return (
    <Dropdown
      menuWidth={300}
      menuPlacement="top-right"
      onOpenChange={(open) => {
        if (open) {
          void store.refresh();
          void store.loadModels();
          void store.loadPacks();
        }
      }}
    >
      <IconDropdownButton
        label={VOICE_CHAT}
        path={mdiWaveform}
        disabled={blocked}
        iconSize={16}
        rounded=""
        className="rounded-control"
        toneClassName="zvs-press bg-accent-dark text-on-accent shadow-[0_1px_2px_rgb(40_25_10/0.12)] enabled:hover:bg-accent-medium aria-expanded:bg-accent-medium"
      />
      <Dropdown.Menu
        role="menu"
        aria-label={VOICE_CHAT}
        rounded="rounded-lg"
        className="max-h-[75vh] overflow-y-auto rounded-card border-line bg-main-900 px-3 py-0 shadow-pop"
      >
        <div className="divide-y divide-line">
          <div className="flex items-center justify-between gap-2 py-2">
            <InfoRow
              label={VOICE_DEVICE_ROW.label}
              value={store.deviceReady ? store.selectedLabel : VOICE_DEVICE_MISSING}
            />
            <Dropdown.Render>
              {({ close }) => (
                <Button
                  size="sm"
                  tone="secondary"
                  onClick={() => {
                    close();
                    setup();
                  }}
                >
                  {VOICE_SETUP}
                </Button>
              )}
            </Dropdown.Render>
          </div>
          <div className="space-y-1 py-2">
            <div className="flex items-center justify-between gap-2">
              <InfoRow
                label={VOICE_MODEL_ROW.label}
                value={model?.displayName ?? VOICE_MODEL_MISSING}
              />
              {!store.speechReady && model && (
                <Button
                  size="sm"
                  tone="secondary"
                  disabled={store.modelBusy || store.installPending}
                  onClick={() =>
                    void (choose ? store.selectModel(model.ref) : store.installModel(model.ref))
                  }
                >
                  {store.installPending ? VOICE_DOWNLOADING : choose ? VOICE_CHOOSE : VOICE_INSTALL}
                </Button>
              )}
            </div>
            {store.modelError && (
              <p role="status" className="m-0 text-caption text-danger-medium">
                {store.modelError}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1 py-2">
            <span className="text-[12px] text-main-500">{VOICE_PACK}</span>
            <VoicePackSelect store={store} compact />
            {store.packError && (
              <span role="status" className="text-caption text-danger-medium">
                {store.packError}
              </span>
            )}
          </div>
        </div>
      </Dropdown.Menu>
    </Dropdown>
  );
});
