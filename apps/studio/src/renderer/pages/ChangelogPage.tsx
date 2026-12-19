import { mdiBullhornOutline } from "@mdi/js";
import { CHANGELOG_TITLE } from "../app/titleBarCopy";
import Changelog from "../features/changelog/Changelog";
import PageShell from "../ui/templates/PageShell";

export default function ChangelogPage() {
  return (
    <PageShell icon={mdiBullhornOutline} title={CHANGELOG_TITLE} bleed>
      <Changelog />
    </PageShell>
  );
}
