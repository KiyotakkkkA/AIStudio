import { useState } from "react";
import { mdiContentSaveOutline } from "@mdi/js";
import Icon from "../../../ui/atoms/Icon";
import ConfirmModal from "../../../ui/molecules/ConfirmModal";
import { observer } from "mobx-react-lite";
import { useStore } from "../../../stores/useStore";
import Button from "../../../ui/atoms/buttons/Button";
import SelectInput from "../../../ui/atoms/SelectInput";
import TextInput from "../../../ui/atoms/TextInput";
import { base64, exportPages, formats, maxBytes } from "./pdfExport";
import { invalidRange } from "../WorkshopStore";

function PdfSave() {
  const { workshop: w, ipc } = useStore();
  const [open, setOpen] = useState(false);
  async function save() {
    const { format, bytes } = await exportPages(w.selection, w.format);
    if (bytes && !bytes.length) return "На выбранных страницах нет текста.";
    if (!bytes || bytes.length > maxBytes)
      return "Результат превышает 48 МБ. Выберите меньше страниц.";
    const result = await ipc.call("documents.export", { format, data: base64(bytes) });
    return result.path ? "Файл сохранён — " + result.path : "";
  }
  return (
    <>
      <Button tone="primary" disabled={w.busy || !!w.replacement} onClick={() => setOpen(true)}>
        <Icon path={mdiContentSaveOutline} size={16} />
        Сохранить как…
      </Button>
      <ConfirmModal
        open={open}
        title="Сохранить как"
        confirmLabel="Сохранить"
        tone="primary"
        disabled={!w.selection.length || w.busy}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          void w.perform(save, "Не удалось сохранить файл. Проверьте расширение и доступ к папке.");
        }}
        content={
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                Страницы
                <TextInput
                  disabled={w.busy}
                  aria-label="Страницы для сохранения"
                  placeholder="Все страницы или 1–3, 5"
                  invalid={!w.selection.length}
                  value={w.range}
                  onChange={(e) => w.configure({ range: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1">
                Формат
                <SelectInput
                  disabled={w.busy}
                  label="Формат"
                  options={formats}
                  value={w.format}
                  onChange={(format) => w.configure({ format })}
                  menuPlacement="top-left"
                />
              </div>
            </div>
            {!w.selection.length ? <p className="text-err">{invalidRange}</p> : null}
            <p className="text-xs text-main-400">
              {w.format === "compress"
                ? "Страницы станут изображениями. Поиск и выделение текста будут недоступны."
                : w.format === "txt"
                  ? "Экспорт текста без изображений и распознавания сканов."
                  : w.format === "png" || w.format === "jpg"
                    ? "Несколько изображений сохраняются в архиве ZIP."
                    : "Страницы с заменой текста сохраняются как изображения. Цифровые подписи и поля форм могут стать недействительными."}
            </p>
          </div>
        }
      />
    </>
  );
}
export default observer(PdfSave);
