import TextInput from "../../ui/atoms/TextInput";

interface RunSearchProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
}

export default function RunSearch({ value, onChange }: RunSearchProps) {
  return (
    <div className="w-64 max-w-full">
      <TextInput
        maxLength={200}
        preset="search"
        aria-label="Поиск по запускам и шагам"
        placeholder="Поиск по названию, id и шагам…"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
