import { observer } from "mobx-react-lite";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { Outlet } from "react-router-dom";
import { useAppNavigation } from "../hooks/useAppNavigation";
import { useStore } from "../stores/useStore";
import NavRail from "../ui/organisms/NavRail";
import { RAIL_IDENTITY, visibleNavGroups } from "./navigation";
import type { NavItemModel } from "../ui/organisms/NavRailTypes";
import AppShell from "../ui/templates/AppShell";
import { ConversationId, HostEvent, NAVIGATION_STEP_DOMAIN } from "@zvs/shared";
import { ROUTES } from "./routes";
import { FxContext } from "../ui/motion/fx";
import StudioTitleBar from "./StudioTitleBar";
import { HolidayProvider } from "../ui/holiday/HolidayScene";
import ToastProvider from "../ui/molecules/ToastProvider";

function AppFrame() {
  const { ui, chat, appSettings, browserSettings, profile } = useStore();
  const navigation = useAppNavigation();
  const restoredOnce = useRef(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let url: string | undefined;
    void profile.loadAvatar().then((svg) => {
      if (disposed || svg === null) return;
      url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      setAvatarUrl(url);
    });
    return () => {
      disposed = true;
      if (url !== undefined) URL.revokeObjectURL(url);
    };
  }, [profile]);

  const follow = useCallback(
    (path: unknown, conversationId?: unknown) => {
      if (path === ROUTES.browser && browserSettings.enabled) navigation.go(path);
      if (path === ROUTES.settings) ui.openPreferences("browser");
      if (path === ROUTES.providers) navigation.go(path);
      if (path === ROUTES.downloads) navigation.go(path);
      if (path === ROUTES.chat) {
        navigation.go(path);
        const conversation = ConversationId.safeParse(conversationId);
        if (conversation.success) void chat.open(conversation.data);
      }
    },
    [navigation, ui, chat, browserSettings],
  );

  useEffect(
    () =>
      window.zvs.subscribe((payload) => {
        const parsed = HostEvent.safeParse(payload);
        if (!parsed.success || parsed.data.type !== "step") return;
        const { domain, path, conversationId } = parsed.data.step;
        if (domain === NAVIGATION_STEP_DOMAIN) follow(path, conversationId);
      }),
    [follow],
  );

  useEffect(() => {
    if (!ui.restored || restoredOnce.current) return;
    restoredOnce.current = true;
    navigation.replace(ui.activeRoute);
    void appSettings.load();
    void browserSettings.load();
    void appSettings.takePendingTarget().then((target) => {
      if (target?.kind === "conversation") follow(ROUTES.chat, target.conversationId);
      if (target?.kind === "downloads") follow(ROUTES.downloads);
    });
  }, [ui.restored, ui.activeRoute, navigation, appSettings, browserSettings, follow]);

  const fx = useMemo(() => ({ motion: ui.motion, effects: ui.effects }), [ui.motion, ui.effects]);

  useEffect(() => {
    if (!restoredOnce.current) return;
    ui.setActiveRoute(navigation.pathname);
  }, [ui, navigation.pathname]);

  const isActive = useCallback(
    (item: NavItemModel) => item.path !== undefined && navigation.isActive(item.path),
    [navigation],
  );

  const select = useCallback(
    (item: NavItemModel) => {
      if (item.path !== undefined) navigation.go(item.path);
    },
    [navigation],
  );

  const handledPreferenceRequest = useRef(0);
  const preferenceRequest = ui.preferenceRequest;
  useEffect(() => {
    if (preferenceRequest <= handledPreferenceRequest.current) return;
    handledPreferenceRequest.current = preferenceRequest;
    navigation.go(ROUTES.settings);
  }, [preferenceRequest, navigation]);

  return (
    <FxContext value={fx}>
      <MotionConfig reducedMotion={ui.motion === "none" ? "always" : "never"}>
        <ToastProvider>
          <HolidayProvider setting={ui.holiday}>
            <AppShell
              header={
                <StudioTitleBar railCollapsed={ui.railCollapsed} onToggleRail={ui.toggleRail} />
              }
              rail={
                <NavRail
                  groups={visibleNavGroups(browserSettings.enabled)}
                  identity={RAIL_IDENTITY}
                  avatarUrl={avatarUrl}
                  onOpenProfile={() => navigation.go(ROUTES.profile)}
                  collapsed={ui.railCollapsed}
                  theme={ui.theme}
                  themePicker={ui.railThemePicker}
                  isActive={isActive}
                  onSelect={select}
                  onThemeChange={ui.setTheme}
                />
              }
            >
              <Outlet context={avatarUrl} />
            </AppShell>
          </HolidayProvider>
        </ToastProvider>
      </MotionConfig>
    </FxContext>
  );
}

export default observer(AppFrame);
