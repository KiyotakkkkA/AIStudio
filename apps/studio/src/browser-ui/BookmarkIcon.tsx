import { useIcon } from "./useIcon";

export default function BookmarkIcon({
  id,
  label,
}: {
  readonly id: string;
  readonly label: string;
}) {
  const [source, clear] = useIcon("bookmarkIcon", id);

  return (
    <span className="bookmark-icon" aria-hidden="true">
      {source === null ? (
        label.charAt(0).toLocaleUpperCase("ru-RU")
      ) : (
        <img src={source} alt="" width={24} height={24} onError={clear} />
      )}
    </span>
  );
}
