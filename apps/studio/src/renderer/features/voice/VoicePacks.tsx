import { observer } from "mobx-react-lite";
import Button from "../../ui/atoms/buttons/Button";
import type VoiceStore from "./VoiceStore";
import {
  VOICE_CHOOSE,
  VOICE_INSTALL,
  VOICE_DOWNLOADING,
  VOICE_PACK,
  VOICE_PACK_REQUIRED,
} from "./voiceCopy";

export default observer(function VoicePacks({ store }: { readonly store: VoiceStore }) {
  const list = store.packs;
  const installed = list?.engineState === "installed";
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-[13px] font-medium text-main-100">{VOICE_PACK}</span>
      {!installed && <span className="text-[12px] text-main-400">{VOICE_PACK_REQUIRED}</span>}
      {list?.models.map((model) => {
        const selected = installed && store.pack?.ref === model.ref;
        const pending =
          model.state === "queued" ||
          model.state === "downloading" ||
          (store.packPending && model.ref === list.selectedRef);
        return (
          <div key={model.ref} className="flex items-center justify-between gap-2">
            <span className="text-[13px] text-main-200">{model.displayName}</span>
            {pending ? (
              <span role="status" className="text-[12px] text-main-400">
                {VOICE_DOWNLOADING}
              </span>
            ) : selected ? (
              <span className="text-[12px] text-accent-medium">Выбран</span>
            ) : (
              <Button
                size="sm"
                tone="secondary"
                disabled={store.packBusy || store.packPending}
                onClick={() =>
                  void (installed && model.state === "installed"
                    ? store.selectPack(model.ref)
                    : store.installPack(model.ref))
                }
              >
                {installed && model.state === "installed" ? VOICE_CHOOSE : VOICE_INSTALL}
              </Button>
            )}
          </div>
        );
      })}
      {store.packError && (
        <span role="status" className="text-caption text-danger-medium">
          {store.packError}
        </span>
      )}
    </div>
  );
});
