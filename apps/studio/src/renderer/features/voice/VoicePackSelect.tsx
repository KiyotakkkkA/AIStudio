import { observer } from "mobx-react-lite";
import { mdiDownload } from "@mdi/js";
import { Dropdown } from "@kiyotakkkka/zvs-uikit-lib";
import IconDropdownButton from "../../ui/atoms/buttons/IconDropdownButton";
import SelectInput from "../../ui/atoms/SelectInput";
import type VoiceStore from "./VoiceStore";
import VoicePacks from "./VoicePacks";
import { VOICE_PACK, VOICE_DOWNLOADING } from "./voiceCopy";

const INSTALL_PACK = "Установить голосовой пакет";

export default observer(function VoicePackSelect({
  store,
  compact = false,
}: {
  readonly store: VoiceStore;
  readonly compact?: boolean;
}) {
  const packs = store.installedPacks;
  const options = packs.map((pack) => ({ value: pack.ref, label: pack.displayName }));
  const canInstall =
    store.packs?.engineState !== "installed" || packs.length !== store.packs.models.length;
  return (
    <div className="flex items-center gap-2">
      <div className={compact ? "min-w-0 flex-1" : "w-64"}>
        <SelectInput
          label={VOICE_PACK}
          value={store.pack?.ref ?? ""}
          options={
            options.length
              ? options
              : [
                  {
                    value: "",
                    label: store.packPending ? VOICE_DOWNLOADING : "Нет установленных голосов",
                  },
                ]
          }
          disabled={store.packBusy || store.packPending || !options.length}
          onChange={(ref) => void store.selectPack(ref)}
          menuPlacement="top-right"
        />
      </div>
      {canInstall && (
        <Dropdown
          menuWidth={300}
          menuPlacement="top-right"
          onOpenChange={(open) => {
            if (open) void store.loadPacks();
          }}
        >
          <IconDropdownButton path={mdiDownload} label={INSTALL_PACK} />
          <Dropdown.Menu
            role="menu"
            aria-label={INSTALL_PACK}
            rounded="rounded-lg"
            className="rounded-card border-line bg-main-900 p-3 shadow-pop"
          >
            <VoicePacks store={store} />
          </Dropdown.Menu>
        </Dropdown>
      )}
    </div>
  );
});
