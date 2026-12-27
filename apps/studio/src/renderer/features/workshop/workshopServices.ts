import { mdiFilePdfBox } from "@mdi/js";

export type ServiceId = "pdf";

export interface WorkshopService {
  readonly id: ServiceId;
  readonly label: string;
  readonly hint: string;
  readonly keywords: readonly string[];
  readonly icon: string;
}

export interface WorkshopSection {
  readonly id: string;
  readonly label: string;
  readonly services: readonly [WorkshopService, ...WorkshopService[]];
}

export type WorkshopCatalog = readonly [WorkshopSection, ...WorkshopSection[]];

export const WORKSHOP_CATALOG: WorkshopCatalog = [
  {
    id: "documents",
    label: "Документы",
    services: [
      {
        id: "pdf",
        label: "Редактор PDF",
        hint: "Правка, подпись, объединение",
        keywords: [
          "пдф",
          "файл",
          "редактировать",
          "редактирование",
          "изменить текст",
          "добавить текст",
          "заменить",
          "подписать",
          "рисунок",
          "рисовать",
          "перо",
          "маркер",
          "выделить",
          "выделение",
          "пометки",
          "закрасить",
          "заливка",
          "страница",
          "страницу",
          "страницы",
          "порядок",
          "переместить",
          "повернуть",
          "поворот",
          "дублировать",
          "удалить",
          "удаление",
          "объединить",
          "склеить",
          "соединить",
          "разделить",
          "разделение",
          "разбить",
          "извлечь",
          "извлечение",
          "сжать",
          "сжатие",
          "уменьшить размер",
          "преобразовать",
          "преобразование",
          "конвертировать",
          "конвертация",
          "изображения",
          "картинки",
          "печать",
          "распечатать",
          "png",
          "jpg",
          "jpeg",
          "txt",
          "zip",
          "edit",
          "sign",
          "highlight",
          "merge",
          "split",
          "compress",
          "convert",
          "rotate",
          "print",
        ],
        icon: mdiFilePdfBox,
      },
    ],
  },
];

export function serviceTerms(section: WorkshopSection, service: WorkshopService) {
  return [section.label, service.hint, ...service.keywords];
}

function normalize(value: string) {
  return value.toLocaleLowerCase("ru-RU").replaceAll("ё", "е");
}

export function searchServices(catalog: WorkshopCatalog, query: string) {
  const words = normalize(query.trim()).split(/\s+/);
  return catalog
    .map((section) => ({
      id: section.id,
      label: section.label,
      services: section.services.filter((service) => {
        const text = normalize([service.label, ...serviceTerms(section, service)].join(" "));
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((section) => section.services.length > 0);
}
