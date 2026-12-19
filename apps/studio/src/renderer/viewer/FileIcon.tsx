import { mdiFileImageOutline, mdiFileOutline, mdiFilePowerpointOutline } from "@mdi/js";
import Icon from "../ui/atoms/Icon";
import { extensionOf } from "./viewerModel";

const word = { tone: "text-info", mark: "M4.5 7.5 6.2 12 8 8.5 9.8 12 11.5 7.5" };
const sheet = { tone: "text-ok", mark: "M4.5 7h7v5h-7zM4.5 9.5h7M7.5 7v5" };
const formats = new Map([
  ["doc", word],
  ["docx", word],
  ["xls", sheet],
  ["xlsx", sheet],
  ["csv", sheet],
  ["tsv", sheet],
  [
    "pdf",
    { tone: "text-err", mark: "M4.5 12c1.8 1 5.3-8 3.1-7.5S10 12 11.5 10c1.3-1.8-8.5.3-7 2Z" },
  ],
  [
    "md",
    { tone: "text-accent-light", mark: "M4 12V7.5L6 10l2-2.5V12M11 7.5V12m-1.5-1.5L11 12l1.5-1.5" },
  ],
  ["txt", { tone: "text-main-300", mark: "M5 7h6M5 9.5h6M5 12h4" }],
]);
const images = new Set(["png", "jpg", "jpeg", "jfif", "gif", "webp", "bmp"]);

export default function FileIcon({
  name,
  size = 16,
}: {
  readonly name: string;
  readonly size?: number;
}) {
  const extension = extensionOf(name);
  const format = formats.get(extension);
  if (!format) {
    const path = images.has(extension)
      ? mdiFileImageOutline
      : extension === "pptx"
        ? mdiFilePowerpointOutline
        : mdiFileOutline;
    return <Icon path={path} size={size} className="flex-none" />;
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={`flex-none ${format.tone}`}
      stroke="currentColor"
      strokeWidth="1.15"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
    >
      <path
        d="M3.5 1H10l4 4v8.5A1.5 1.5 0 0 1 12.5 15h-9A1.5 1.5 0 0 1 2 13.5v-11A1.5 1.5 0 0 1 3.5 1Z"
        fill="currentColor"
        fillOpacity=".12"
      />
      <path d="M10 1v3a1 1 0 0 0 1 1h3" fill="currentColor" fillOpacity=".28" />
      <path d={format.mark} />
    </svg>
  );
}
