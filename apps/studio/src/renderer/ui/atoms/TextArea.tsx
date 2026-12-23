import { InputBig, type InputBigProps } from "@kiyotakkkka/zvs-uikit-lib";

export type TextAreaProps = Omit<
  InputBigProps,
  "className" | "classNames" | "label" | "description" | "error" | "showCount"
> & {
  readonly invalid?: boolean;
  readonly noBorder?: boolean;
};

export default function TextArea({
  invalid = false,
  noBorder = false,
  minRows,
  maxRows,
  ...props
}: TextAreaProps) {
  const grows = minRows !== undefined;
  const textarea = [
    grows ? "" : "h-16 min-h-16",
    "resize-none rounded-control bg-main-900 px-3 py-2.5 outline-none transition-colors",
    "text-(length:--text-ui) leading-normal text-main-100 placeholder:text-main-500 focus:ring-0",
    noBorder
      ? "border-0 bg-transparent shadow-none focus:border-0"
      : invalid
        ? "border-err focus:border-err"
        : "border-line hover:border-line-strong focus:border-accent-line",
  ].join(" ");
  const sizing = grows
    ? { autoResize: true, minRows, rows: minRows, ...(maxRows === undefined ? {} : { maxRows }) }
    : { rows: 2 };

  return <InputBig {...props} {...sizing} className="w-full" classNames={{ textarea }} />;
}
