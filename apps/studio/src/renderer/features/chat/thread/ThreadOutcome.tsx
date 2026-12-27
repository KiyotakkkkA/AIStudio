import { observer } from "mobx-react-lite";
import Button from "../../../ui/atoms/buttons/Button";
import Alert from "../../../ui/molecules/Alert";
import FadeIn from "../../../ui/motion/FadeIn";
import type ChatStore from "../ChatStore";
import { COMPACTION_STOPPED } from "../compactionCopy";

export default observer(function ThreadOutcome({ store }: { readonly store: ChatStore }) {
  return (
    <>
      {store.outcome === "cancelled" && (
        <p
          role="status"
          className="inline-flex rounded-full bg-warn-soft px-3 py-1 text-caption text-warn"
        >
          {store.compactionEnded
            ? COMPACTION_STOPPED
            : "Генерация остановлена. Частичный ответ сохранён."}
        </p>
      )}
      {store.error && (
        <FadeIn>
          <Alert
            title={store.error}
            action={
              store.canRetry ? (
                <Button
                  size="sm"
                  onClick={store.retry}
                  disabled={!store.available || store.loading}
                >
                  Повторить сообщение
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => void store.mount()}
                  disabled={store.generating || store.loading}
                >
                  Перезагрузить чат
                </Button>
              )
            }
          />
        </FadeIn>
      )}
    </>
  );
});
