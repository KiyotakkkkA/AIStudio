import { useEffect, useState } from "react";
import { type IconCommand, loadIcon } from "./loadIcon";

export function useIcon(
  action: IconCommand["action"],
  id: string,
  revision = 1,
): readonly [string | null, () => void] {
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    let disposed = false;
    let url: string | null = null;
    setSource(null);
    if (revision === 0) return;
    void loadIcon({ action, id }, window.zvs.call).then((blob) => {
      if (disposed || blob === null) return;
      url = URL.createObjectURL(blob);
      setSource(url);
    });
    return () => {
      disposed = true;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [action, id, revision]);
  return [source, () => setSource(null)];
}
