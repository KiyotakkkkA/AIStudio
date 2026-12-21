import { InputSmall, type InputSmallProps } from "@kiyotakkkka/zvs-uikit-lib";

export type TextInputProps = Omit<InputSmallProps, "className" | "classNames" | "rounded"> & {
  readonly mono?: boolean;
  readonly invalid?: boolean;
};

export default function TextInput({ mono = false, invalid = false, ...props }: TextInputProps) {
  const input = [
    "h-9 rounded-control bg-main-900 text-[13px] outline-none transition-colors text-main-100 placeholder:text-main-500",
    invalid
      ? "border-err focus:border-err"
      : "border-line hover:border-line-strong focus:border-accent-line",
    mono ? "font-mono text-[12.5px]" : "",
  ].join(" ");

  return (
    <div className="relative flex w-full items-center">
      <InputSmall
        {...props}
        presetSetup={{
          clearLabel: props.preset === "search" ? "Очистить поиск" : "Очистить поле",
          showPasswordLabel: "Показать пароль",
          hidePasswordLabel: "Скрыть пароль",
          ...props.presetSetup,
        }}
        rounded=""
        className="w-full"
        classNames={{ input }}
      />
    </div>
  );
}
