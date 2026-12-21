import { observer } from "mobx-react-lite";
import type PluginStore from "./PluginStore";
import SegmentedControl from "../../ui/atoms/SegmentedControl";
import PluginMark from "./PluginMark";

const SIGN_IN_TYPE_HEADING = "Способ подключения";

function SignInTypeChoice({ store }: { readonly store: PluginStore }) {
  const kind = store.kind;
  if (kind === null || store.signInTypes.length < 2) return null;
  return (
    <section className="flex flex-none flex-col gap-2.5">
      <h2 className="text-[10.5px] font-semibold tracking-[0.12em] text-main-500 uppercase">
        {SIGN_IN_TYPE_HEADING}
      </h2>
      <SegmentedControl
        label={SIGN_IN_TYPE_HEADING}
        value={store.draftType}
        options={store.signInTypes.map((type) => ({
          value: type.id,
          label: type.label,
          icon: <PluginMark kind={kind} mark={type.mark} size="xs" />,
        }))}
        onChange={(id) => store.chooseType(id)}
      />
    </section>
  );
}

export default observer(SignInTypeChoice);
