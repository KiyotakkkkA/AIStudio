import {
  mdiFileDocumentPlusOutline,
  mdiFilePdfBox,
  mdiFilePlusOutline,
  mdiFileSwapOutline,
  mdiFormatText,
  mdiSwapVertical,
} from "@mdi/js";
import Button from "../../../ui/atoms/buttons/Button";
import Icon from "../../../ui/atoms/Icon";

const CAPABILITIES = [
  { icon: mdiFormatText, title: "Текст и подпись", hint: "Правка, пометки, рисунок пером" },
  { icon: mdiSwapVertical, title: "Страницы", hint: "Порядок, поворот, удаление" },
  { icon: mdiFileDocumentPlusOutline, title: "Объединение", hint: "Несколько файлов в одном" },
  { icon: mdiFileSwapOutline, title: "Преобразование", hint: "Сжатие, изображения, текст" },
] as const;

const SHEET =
  "absolute inset-x-8 inset-y-0 rounded-control border border-line-strong transition-transform duration-300";

export default function PdfEmptyState({
  busy,
  onOpen,
}: {
  readonly busy: boolean;
  readonly onOpen: () => void;
}) {
  return (
    <div className="group mx-auto flex w-full max-w-140 flex-1 flex-col items-center justify-center py-6 text-center">
      <div aria-hidden="true" className="relative mb-7 h-32 w-40 flex-none">
        <span
          className={`${SHEET} -translate-x-5 -rotate-8 bg-tile anim-on:group-hover:-translate-x-7 anim-on:group-hover:-rotate-12`}
        />
        <span
          className={`${SHEET} translate-x-5 rotate-8 bg-accent-soft anim-on:group-hover:translate-x-7 anim-on:group-hover:rotate-12`}
        />
        <span className={`${SHEET} flex flex-col gap-2 bg-main-900 p-3`}>
          <Icon path={mdiFilePdfBox} size={30} className="mb-1 text-accent-medium" />
          <span className="h-1.5 w-full rounded-full bg-main-700" />
          <span className="h-1.5 w-4/5 rounded-full bg-main-700" />
          <span className="h-1.5 w-full rounded-full bg-accent-line" />
          <span className="h-1.5 w-3/5 rounded-full bg-main-700" />
        </span>
      </div>
      <h2 className="text-page font-semibold tracking-[-0.02em] text-main-50">Редактор PDF</h2>
      <p className="mt-1.5 mb-5 text-ui text-main-400">
        Откройте один или несколько файлов, до 48 МБ в сумме
      </p>
      <Button tone="primary" onClick={onOpen} disabled={busy}>
        <Icon path={mdiFilePlusOutline} size={16} />
        Открыть PDF
      </Button>
      <ul className="mt-9 grid w-full grid-cols-2 gap-x-8 gap-y-5 border-t border-line pt-7 text-left">
        {CAPABILITIES.map((item) => (
          <li key={item.title} className="flex min-w-0 items-start gap-3">
            <Icon path={item.icon} size={20} className="mt-0.5 flex-none text-accent-medium" />
            <span className="min-w-0">
              <span className="block text-ui font-medium text-main-100">{item.title}</span>
              <span className="mt-0.5 block text-caption text-main-400">{item.hint}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
