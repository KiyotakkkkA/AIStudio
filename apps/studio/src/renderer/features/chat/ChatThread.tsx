import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HolidayContext, HolidayWeather } from "../../ui/holiday/HolidayScene";
import { HolidayLandscape } from "../../ui/holiday/HolidayLandscape";
import { observer } from "mobx-react-lite";
import { AnimatePresence, motion } from "motion/react";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import type { ImageAttachmentDto } from "@zvs/shared";
import { useStore } from "../../stores/useStore";
import AssistantAvatar from "../../ui/atoms/AssistantAvatar";
import Button from "../../ui/atoms/buttons/Button";
import Skeleton from "../../ui/atoms/Skeleton";
import { LoadingStatus, SkeletonLines } from "../../ui/molecules/LoadingSkeleton";
import { useFx, useTransition } from "../../ui/motion/fx";
import type { ExecPolicyBinding } from "../execPolicy/ExecPolicyMenu";
import type { VoiceBinding } from "../voice/VoiceMenu";
import VoiceSphere from "../voice/VoiceSphere";
import ChatFlow from "./ChatFlow";
import type ChatStore from "./ChatStore";
import { ImageLightbox } from "./ImageAttachments";
import { currentPin, pinPreview } from "./pinnedMessages";
import PinnedNavigator from "./PinnedNavigator";
import { scrollToMessage, shouldPinToBottom } from "./scroll";
import ChatStatsView from "./stats/ChatStatsView";
import LiveAnswer from "./thread/LiveAnswer";
import MessageFeed from "./thread/MessageFeed";
import PendingMessage from "./thread/PendingMessage";
import ThreadFooter from "./thread/ThreadFooter";
import ThreadHeader from "./thread/ThreadHeader";
import ThreadOutcome from "./thread/ThreadOutcome";
import useQuoteNavigation from "./useQuoteNavigation";

const ThreadScrollArea = motion.create(ScrollArea);

export default observer(function ChatThread({
  store,
  policy,
  voice,
}: {
  readonly store: ChatStore;
  readonly policy?: ExecPolicyBinding;
  readonly voice?: VoiceBinding;
}) {
  const { ui } = useStore();
  const holiday = useContext(HolidayContext);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const activeId = store.active?.id;
  const messageCount = store.active?.messages.length ?? 0;
  const openQuote = useQuoteNavigation(store, viewport, pinned);
  const [jump, setJump] = useState(false);
  const [pinAt, setPinAt] = useState<string | null>(null);
  const pinJump = useRef<{ scrolling: boolean } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImageAttachmentDto | null>(null);
  const statsOpen = store.stats.open;
  const session = voice?.session;
  const talking = session?.active === true;
  useEffect(() => {
    if (statsOpen) session?.close();
  }, [session, statsOpen]);
  const empty = !store.loading && messageCount === 0 && !store.generating;
  const { motion: level } = useFx();
  const pop = useTransition("reveal");
  const updateBottomFollowing = (element: HTMLDivElement) => {
    pinned.current =
      !pinJump.current &&
      shouldPinToBottom(element.scrollTop, element.clientHeight, element.scrollHeight);
    setJump(!pinned.current);
  };
  const scrollLatest = () => {
    const element = viewport.current;
    if (element) element.scrollTop = element.scrollHeight;
  };
  useLayoutEffect(() => {
    const top = activeId ? store.readingPositions.get(activeId) : undefined;
    pinned.current = top === undefined;
    setJump(!pinned.current);
    setPreview(null);
    if (top !== undefined && viewport.current) viewport.current.scrollTop = top;
    else scrollLatest();
    return () => {
      pinJump.current = null;
    };
  }, [store, activeId, store.revealed, store.opening]);
  useLayoutEffect(() => {
    if (pinned.current) scrollLatest();
  }, [messageCount, store.generating, talking]);
  const pinIds = store.pinnedMessages.map((message) => message.id).join(",");
  const trackPin = () => {
    const element = viewport.current;
    if (!element || pinJump.current) return;
    const top = element.getBoundingClientRect().top;
    const tops = pinIds.split(",").flatMap((id) => {
      const target = element.querySelector(`[data-message-id="${id}"]`);
      return target ? [{ id, top: target.getBoundingClientRect().top - top }] : [];
    });
    setPinAt(currentPin(tops, element.clientHeight / 3));
  };
  useLayoutEffect(trackPin, [pinIds, store.active?.id]);
  const resumePinTracking = () => {
    pinJump.current = null;
    if (viewport.current) updateBottomFollowing(viewport.current);
    trackPin();
  };
  const jumpToPin = async (id: string) => {
    const request = { scrolling: false };
    pinJump.current = request;
    setPinAt(id);
    pinned.current = false;
    const revealed = await store.revealMessage(id);
    if (pinJump.current !== request) return;
    if (!revealed) {
      resumePinTracking();
      return;
    }
    requestAnimationFrame(() => {
      if (pinJump.current !== request) return;
      const element = viewport.current;
      const target = element?.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
      if (!element || !target) {
        resumePinTracking();
        return;
      }
      request.scrolling = scrollToMessage(element, target, level === "full" ? "smooth" : "auto");
      if (!request.scrolling) {
        pinJump.current = null;
        updateBottomFollowing(element);
      }
    });
  };
  const loadOlder = async () => {
    const element = viewport.current;
    if (!element) return;
    const height = element.scrollHeight;
    pinned.current = false;
    if (await store.loadOlder()) {
      requestAnimationFrame(() => {
        if (viewport.current === element) element.scrollTop += element.scrollHeight - height;
      });
    }
  };
  useLayoutEffect(() => {
    if (statsOpen || focusId === null) return;
    const target = viewport.current?.querySelector(`[data-message-id="${focusId}"]`);
    pinned.current = false;
    target?.scrollIntoView({ block: "start" });
    setFocusId(null);
  }, [statsOpen, focusId]);
  const artifactTarget = store.artifactTarget;
  useEffect(() => {
    const element = viewport.current;
    if (!artifactTarget || !element) return;
    const message = Array.from(element.querySelectorAll<HTMLElement>("[data-message-id]")).find(
      (node) => node.dataset.messageId === artifactTarget.messageId,
    );
    const tile =
      Array.from(message?.querySelectorAll<HTMLElement>("[data-artifact-id]") ?? []).find(
        (node) => node.dataset.artifactId === artifactTarget.artifactId,
      ) ?? message;
    if (!tile) return;
    pinned.current = false;
    tile.scrollIntoView({ block: "center", behavior: level === "full" ? "smooth" : "auto" });
    if (level !== "none" && typeof tile.animate === "function")
      tile.animate([{ backgroundColor: "var(--color-accent-soft)", offset: 0 }], {
        duration: 1600,
        easing: "ease-out",
      });
    if (window.matchMedia?.("(max-width: 1100px)").matches) store.closePanel("context");
  }, [artifactTarget, level, store]);
  useEffect(() => {
    if (!content.current || typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(() => {
      if (pinned.current) scrollLatest();
    });
    resize.observe(content.current);
    return () => resize.disconnect();
  }, []);
  return (
    <section
      aria-label="Лента чата"
      className="@container/thread flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <ThreadHeader store={store} />
      {statsOpen ? (
        <ChatStatsView
          store={store}
          onOpenMessage={(id) => {
            store.stats.close();
            setFocusId(id);
          }}
        />
      ) : null}
      <div
        className={`relative min-h-0 flex-1 flex-col ${statsOpen ? "hidden" : "flex"}`}
      >
        {empty && talking && session && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-2/3 max-h-72">
              <VoiceSphere session={session} />
            </div>
          </div>
        )}
        {empty && !statsOpen && !talking && !holiday && (
          <ChatFlow viewport={viewport} palette={ui.palette} />
        )}
        {!statsOpen && !talking && holiday && <HolidayWeather empty={empty} />}
        <ThreadScrollArea
          ref={viewport}
          layoutScroll
          showScrollbar={false}
          onScroll={(event) => {
            updateBottomFollowing(event.currentTarget);
            if (activeId && !store.loading && event.currentTarget.clientHeight > 0) {
              if (pinned.current) store.readingPositions.delete(activeId);
              else store.readingPositions.set(activeId, event.currentTarget.scrollTop);
            }
            trackPin();
          }}
          onScrollEnd={(event) => {
            if (!pinJump.current?.scrolling) return;
            // Keep the selected pin until the reader scrolls again.
            pinJump.current = null;
            updateBottomFollowing(event.currentTarget);
          }}
          className="min-h-0 flex-1 px-6 pt-7 [overflow-anchor:none]"
        >
          <div ref={content} className="mx-auto w-full max-w-4xl space-y-7 pb-6">
            {store.active?.older !== undefined && !store.opening && (
              <div className="flex justify-center">
                <Button disabled={store.loadingOlder} onClick={() => void loadOlder()}>
                  {store.loadingOlder ? "Загрузка…" : "Загрузить предыдущие сообщения"}
                </Button>
              </div>
            )}
            {store.opening && (
              <LoadingStatus label="Загрузка диалога…" className="space-y-7">
                <div className="flex justify-end">
                  <Skeleton rounded="xl" className="h-10 w-[46%]" />
                </div>
                <div className="flex gap-3">
                  <Skeleton rounded="full" className="size-7 flex-none" />
                  <SkeletonLines count={4} className="flex-1 pt-1" />
                </div>
                <div className="flex justify-end">
                  <Skeleton rounded="xl" className="h-10 w-[32%]" />
                </div>
              </LoadingStatus>
            )}
            {empty && !talking && (
              <div className="flex flex-col items-center py-20 text-center">
                <div className="relative mb-4">
                  <HolidayLandscape placement="greeting" />
                  <AssistantAvatar
                    size={56}
                    className="zvs-greeting fx-full:drop-shadow-[0_8px_20px_rgb(180_80_20/0.3)]"
                  />
                </div>
                <h2 className="mb-1.5 text-page font-semibold tracking-[-0.02em] text-main-50">
                  Начните диалог
                </h2>
                <p className="max-w-100 text-ui leading-relaxed text-main-400">
                  Выберите модель и подключите векторные хранилища для поиска по документам.
                </p>
              </div>
            )}
            <MessageFeed store={store} onOpenQuote={openQuote} onOpenImage={setPreview} />
            <PendingMessage store={store} onOpenQuote={openQuote} onOpenImage={setPreview} />
            <LiveAnswer store={store} {...(policy === undefined ? {} : { policy })} />
            <ThreadOutcome store={store} />
          </div>
        </ThreadScrollArea>
        {store.pinsShown && (
          <PinnedNavigator
            items={store.pinnedMessages.map((message) => ({
              id: message.id,
              label: message.content.trim()
                ? pinPreview(message.content)
                : (message.images?.[0]?.name ?? pinPreview(message.content)),
            }))}
            current={pinAt}
            onSelect={(id) => void jumpToPin(id)}
          />
        )}
        <ImageLightbox image={preview} load={store.loadImage} close={() => setPreview(null)} />
      </div>
      <AnimatePresence>
        {jump && !statsOpen && (
          <motion.div
            initial={{ opacity: 0, y: level === "full" ? 10 : 0 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: level === "full" ? 10 : 0 }}
            transition={pop}
            className="pointer-events-none relative z-10 -mt-12 flex justify-center pb-2"
          >
            <span className="pointer-events-auto rounded-control shadow-pop">
              <Button
                onClick={() => {
                  pinned.current = true;
                  setJump(false);
                  scrollLatest();
                }}
              >
                К последнему сообщению ↓
              </Button>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      <ThreadFooter
        store={store}
        onOpenQuote={openQuote}
        {...(policy === undefined ? {} : { policy })}
        {...(voice === undefined ? {} : { voice })}
      />
    </section>
  );
});
