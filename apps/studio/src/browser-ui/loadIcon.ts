import { type BrowserCommand, SiteIconDto } from "@zvs/shared";

export type IconCommand = Extract<BrowserCommand, { action: "bookmarkIcon" | "tabIcon" }>;

export async function loadIcon(
  command: IconCommand,
  call: (channel: string, payload: unknown) => Promise<unknown>,
): Promise<Blob | null> {
  try {
    const result = await call("browser.command", command);
    const parsed = SiteIconDto.safeParse(result);
    if (!parsed.success) return null;
    const bytes = Uint8Array.from(atob(parsed.data.data), (char) => char.charCodeAt(0));
    return new Blob([bytes], { type: parsed.data.mime });
  } catch {
    return null;
  }
}
