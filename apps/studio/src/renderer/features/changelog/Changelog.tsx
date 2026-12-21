import { useEffect, useRef, useState } from "react";
import { ScrollArea, Tooltip } from "@kiyotakkkka/zvs-uikit-lib";
import {
  mdiPlus,
  mdiPencilOutline,
  mdiWrenchOutline,
  mdiMinus,
  mdiPaletteOutline,
  mdiCogOutline,
} from "@mdi/js";
import { APP_VERSION } from "../../app/appEnv";
import { useStore } from "../../stores/useStore";
import Icon from "../../ui/atoms/Icon";
import Button from "../../ui/atoms/buttons/Button";
import { LoadingStatus, PAGE_LOADING, SkeletonLines } from "../../ui/molecules/LoadingSkeleton";
import { releasesFrom, type ChangeKind, type Release } from "./releases";

const markers = {
  style: { label: "Изменение оформления", icon: mdiPaletteOutline, tone: "text-accent-light" },
  func: { label: "Изменение в работе приложения", icon: mdiCogOutline, tone: "text-info" },
} as const;

function ChangeMarker({ kind }: { readonly kind: ChangeKind | null }) {
  if (!kind) return <span aria-hidden="true" className="m-auto size-1 rounded-full bg-main-500" />;
  const { label, icon, tone } = markers[kind];
  return (
    <Tooltip label={label} placement="top-center" className="">
      <span
        role="img"
        aria-label={label}
        tabIndex={0}
        className={`flex size-6 cursor-help items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-accent-line ${tone}`}
      >
        <Icon path={icon} size={16} />
      </span>
    </Tooltip>
  );
}

const styles = {
  added: { label: "Добавлено", icon: mdiPlus, tone: "text-ok bg-ok-soft" },
  changed: { label: "Изменено", icon: mdiPencilOutline, tone: "text-info bg-info-soft" },
  fixed: { label: "Исправлено", icon: mdiWrenchOutline, tone: "text-accent-light bg-accent-soft" },
  removed: { label: "Удалено", icon: mdiMinus, tone: "text-main-300 bg-main-700" },
} as const;

export default function Changelog() {
  const { ipc } = useStore();
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [active, setActive] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    void ipc
      .call("system.changelog", undefined)
      .then((files) => {
        if (disposed) return;
        const entries = releasesFrom(files);
        setReleases(entries);
        setActive(entries[0]?.version ?? "");
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
    };
  }, [ipc, attempt]);

  if (failed)
    return (
      <div
        role="alert"
        className="m-auto flex flex-col items-center gap-3 text-[13px] text-main-300"
      >
        Не удалось загрузить историю изменений.
        <Button
          tone="secondary"
          size="sm"
          onClick={() => {
            setFailed(false);
            setAttempt((value) => value + 1);
          }}
        >
          Повторить
        </Button>
      </div>
    );
  if (!releases)
    return (
      <LoadingStatus label={PAGE_LOADING} className="mx-auto w-full max-w-200 p-6">
        <SkeletonLines count={6} />
      </LoadingStatus>
    );
  if (!releases.length)
    return <p className="m-auto text-[13px] text-main-400">История изменений пока пуста.</p>;

  const jump = (id: string) => {
    const area = viewport.current;
    const target = document.getElementById(id);
    if (!area || !target) return;
    area.scrollTop += target.getBoundingClientRect().top - area.getBoundingClientRect().top - 20;
    setActive(id);
  };
  return (
    <div className="@container flex min-h-0 flex-1 border-t border-line">
      <ScrollArea className="hidden w-55 flex-none border-r border-line px-3 py-4 @min-[760px]:block">
        <nav aria-label="Версии" className="space-y-4">
          {releases.map(({ version, groups }) => (
            <div key={version}>
              <button
                type="button"
                aria-current={active === version ? "location" : undefined}
                onClick={() => jump(version)}
                className="flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 font-mono text-[13px] font-semibold text-main-200 hover:bg-main-800 aria-[current=location]:bg-accent-soft aria-[current=location]:text-accent-light"
              >
                <span
                  className={`size-1.5 rounded-full ${version === APP_VERSION ? "bg-accent-medium" : "bg-main-500"}`}
                />
                {version}
                {version === APP_VERSION && (
                  <span className="ml-auto font-sans text-[11px] font-medium text-main-400">
                    Установлена
                  </span>
                )}
              </button>
              <div className="mt-1 ml-3.25 space-y-0.5 border-l border-line pl-2">
                {groups.map(({ category, items }) => {
                  const id = version + "-" + category;
                  return (
                    <button
                      type="button"
                      key={id}
                      aria-current={active === id ? "location" : undefined}
                      onClick={() => jump(id)}
                      className="flex w-full items-center justify-between rounded-control px-2.5 py-1.5 text-[12.5px] text-main-400 hover:bg-main-800 hover:text-main-100 aria-[current=location]:bg-main-800 aria-[current=location]:text-main-50"
                    >
                      {styles[category].label}
                      <span className="font-mono text-[11px] tabular-nums text-main-500">
                        {items.length.toLocaleString("ru-RU")}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </ScrollArea>
      <ScrollArea
        ref={viewport}
        className="min-w-0 flex-1 px-6 @min-[960px]:px-12"
        onScroll={(event) => {
          const area = event.currentTarget;
          const top = area.getBoundingClientRect().top + 32;
          const targets = area.querySelectorAll<HTMLElement>("[data-release-anchor]");
          let id = targets[0]?.id;
          for (const element of targets) {
            if (element.getBoundingClientRect().top > top) break;
            id = element.id;
          }
          if (id) setActive(id);
        }}
      >
        <div className="mx-auto max-w-190 divide-y divide-line pb-16">
          {releases.map(({ version, date, groups }) => (
            <article key={version} aria-labelledby={version} className="py-6">
              <h2
                id={version}
                data-release-anchor
                className="flex items-center justify-between gap-4 text-[18px] font-semibold tracking-tight text-main-50"
              >
                {date}
                <span className="rounded-control bg-main-800 px-2.5 py-1 font-mono text-[12.5px] font-medium tracking-normal text-main-200">
                  {version}
                </span>
              </h2>
              {groups.map(({ category, items }) => {
                const { tone, icon } = styles[category];
                return (
                  <section key={category} className="mt-6">
                    <h3
                      data-release-anchor
                      id={version + "-" + category}
                      className={`mb-2.5 inline-flex items-center gap-1.5 rounded-control px-2 py-1 text-[12px] font-semibold ${tone}`}
                    >
                      <Icon path={icon} size={14} />
                      {styles[category].label}
                    </h3>
                    <ul className="m-0 list-none space-y-2 p-0 text-[14px]/[1.65] text-main-200">
                      {items.map(({ kind, text }, index) => (
                        <li key={index} className="flex items-start gap-2">
                          <span className="flex size-6 shrink-0">
                            <ChangeMarker kind={kind} />
                          </span>
                          <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </article>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
