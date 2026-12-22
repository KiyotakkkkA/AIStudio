import { mdiShieldOutline } from "@mdi/js";
import { observer } from "mobx-react-lite";
import { useEffect } from "react";
import { useStore } from "../../stores/useStore";
import Alert from "../../ui/molecules/Alert";
import EmptyState from "../../ui/molecules/EmptyState";
import { awaitingData } from "../../ui/molecules/LoadingSkeleton";
import { PaneSkeleton } from "../../ui/organisms/PageSkeletons";
import SettingsSubPage from "../preferences/SettingsSubPage";
import FolderGrantDetail from "./FolderGrantDetail";
import FolderGrantList from "./FolderGrantList";
import {
  FOLDER_PERMISSIONS_HINT,
  FOLDER_PERMISSIONS_TITLE,
  NOTHING_SELECTED_DESCRIPTION,
  NOTHING_SELECTED_TITLE,
} from "./permissionsPresentation";

export default observer(function FolderPermissions({ onBack }: { readonly onBack: () => void }) {
  const { permissions } = useStore();
  useEffect(() => {
    void permissions.load();
  }, [permissions]);
  const selected = permissions.selected;
  return (
    <SettingsSubPage
      title={FOLDER_PERMISSIONS_TITLE}
      hint={FOLDER_PERMISSIONS_HINT}
      onBack={onBack}
    >
      {permissions.error === null ? null : (
        <Alert onDismiss={permissions.dismissError}>{permissions.error}</Alert>
      )}
      <div className="flex min-h-0 flex-col gap-2 lg:flex-row">
        <FolderGrantList />
        <div className="flex min-w-0 flex-1">
          {selected === null && awaitingData(permissions) ? (
            <PaneSkeleton />
          ) : selected === null ? (
            <div className="flex min-w-0 flex-1 items-center justify-center p-4.5">
              <EmptyState
                icon={mdiShieldOutline}
                title={NOTHING_SELECTED_TITLE}
                description={NOTHING_SELECTED_DESCRIPTION}
              />
            </div>
          ) : (
            <FolderGrantDetail
              grant={selected}
              now={permissions.now}
              revoking={permissions.revoking}
              onRevoke={() => void permissions.revoke(selected.id)}
            />
          )}
        </div>
      </div>
    </SettingsSubPage>
  );
});
