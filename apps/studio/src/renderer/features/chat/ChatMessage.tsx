import { useId, useState, type ReactNode } from "react";
import type {
  ChatCitationDto,
  ChatRoundDto,
  ChatSourceDto,
  ChatToolCallDto,
  DocumentSelectionDto,
  MessageId,
  NoteSourceDto,
  VectorStoreDto,
  VectorStoreId,
  WebSourceDto,
} from "@zvs/shared";
import { ScrollArea, SlidedPanel, Tabs } from "@kiyotakkkka/zvs-uikit-lib";
import { mdiClose, mdiFileEyeOutline, mdiNoteTextOutline, mdiTextBoxOutline } from "@mdi/js";
import IconButton from "../../ui/atoms/buttons/IconButton";
import Icon from "../../ui/atoms/Icon";
import ChatMarkdown from "./ChatMarkdown";
import RecapBlock from "./RecapBlock";
import { RECAP_HIDE, RECAP_SHOW } from "./compactionCopy";
import AnswerQuote from "./AnswerQuote";
import AnswerFlow from "./AnswerFlow";
import ChatSources from "./ChatSources";
import WebSourceCard from "./WebSourceCard";
import { WEB_SOURCES_TAB } from "./webSources";
import {
  OPEN_CITATION,
  OPEN_SELECTION,
  answerCitations,
  SELECTIONS_TAB,
  citationLocation,
  citationSources,
  documentSelections,
  selectionLocation,
  type DocumentQuote,
  selectionSources,
} from "./citations";
import { excerptPreview } from "./selectionCopy";
import { noteSourceList, vectorCitations, webSourceList } from "./sources";
import { NOTE_SOURCE, NOTES_PANEL, OPEN_NOTE } from "./notes/notesCopy";
import { useStore } from "../../stores/useStore";
import MessageActions, { type MessageBranchAction } from "../../ui/molecules/MessageActions";
import AssistantAvatar from "../../ui/atoms/AssistantAvatar";
import GenerationStatus from "../../ui/molecules/GenerationStatus";

const SELECTIONS_KEY = "selections";
const WEB_KEY = "web";
const NOTES_KEY = "notes";
const SELECTION_EXCERPT = 600;

const TAB_LABELS_MAPPING = new Map<string, string>([
  [SELECTIONS_KEY, SELECTIONS_TAB],
  [WEB_KEY, WEB_SOURCES_TAB],
  [NOTES_KEY, NOTES_PANEL],
]);

const resolveTabLabel = (key: string, defaultFn: (key: string) => string) => {
  return TAB_LABELS_MAPPING.get(key) ?? defaultFn(key);
};

function citationPlace(citation: ChatCitationDto): string {
  return [
    `Фрагмент ${String(citation.chunkIndex + 1)}`,
    ...(citation.page === null ? [] : [`стр. ${String(citation.page)}`]),
    ...(citation.section === "" ? [] : [citation.section]),
  ].join(" · ");
}

export default function ChatMessage({
  onAnswers,
  messageId,
  content,
  recap,
  reasoning = "",
  rounds = [],
  sources: answerSources = [],
  selections: attached = [],
  stores,
  partial = false,
  generating = false,
  status = "Обработка запроса",
  since = null,
  usage,
  durationMs = 0,
  completedAt,
  toolCalls = [],
  renderToolItems,
  artifacts,
  onEdit,
  onRefresh,
  onDelete,
  pinned = false,
  onPin,
  branch,
}: {
  readonly messageId?: MessageId;
  readonly onAnswers?: ((text: string) => Promise<boolean>) | undefined;
  readonly content: string;
  readonly recap?: string;
  readonly reasoning?: string;
  readonly rounds?: readonly ChatRoundDto[];
  readonly sources?: readonly ChatSourceDto[];
  readonly selections?: readonly DocumentSelectionDto[];
  readonly stores: readonly VectorStoreDto[];
  readonly partial?: boolean;
  readonly generating?: boolean;
  readonly status?: string;
  readonly since?: number | null;
  readonly usage?: string;
  readonly durationMs?: number;
  readonly completedAt?: number;
  readonly toolCalls?: readonly ChatToolCallDto[];
  readonly renderToolItems: (calls: readonly ChatToolCallDto[]) => ReactNode;
  readonly artifacts?: ReactNode;
  readonly onEdit?: () => void;
  readonly onRefresh?: () => void;
  readonly onDelete?: () => void;
  readonly pinned?: boolean;
  readonly onPin?: () => void;
  readonly branch?: MessageBranchAction;
}) {
  const { viewer, chat } = useStore();
  const selections = documentSelections(attached);
  const citations = answerCitations(vectorCitations(answerSources), toolCalls);
  const webSources = webSourceList(answerSources);
  const noteSources = noteSourceList(answerSources);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const recapId = useId();
  const storeName = (storeId: VectorStoreId) =>
    stores.find((store) => store.id === storeId)?.name ?? "Хранилище";
  const view = (citation: ChatCitationDto) => {
    setSourcesOpen(false);
    void viewer.openCitation(citation, citationLocation(citation, storeName(citation.storeId)));
  };
  const viewSelection = (selection: DocumentQuote) => {
    setSourcesOpen(false);
    void viewer.openSelection(selection, selectionLocation(selection));
  };
  const openWeb = (source: WebSourceDto) => {
    setSourcesOpen(false);
    void chat.openSite(source.url);
  };
  const openNote = (source: NoteSourceDto) => {
    setSourcesOpen(false);
    chat.openNote(source.id);
  };
  const citationStoreIds = [...new Set(citations.map((citation) => citation.storeId))];
  const tabs: string[] = [
    ...(selections.length > 0 ? [SELECTIONS_KEY] : []),
    ...citationStoreIds,
    ...(webSources.length > 0 ? [WEB_KEY] : []),
    ...(noteSources.length > 0 ? [NOTES_KEY] : []),
  ];
  const [activeTab, setActiveTab] = useState<string>(tabs[0] ?? "");
  const selectedTab = tabs.find((tab) => tab === activeTab) ?? tabs[0] ?? "";
  const selectedCitations = citations.filter((citation) => citation.storeId === selectedTab);
  const markdown = (text: string, streaming: boolean) => (
    <ChatMarkdown
      allowWidgets
      onAnswers={onAnswers}
      content={text}
      streaming={streaming}
      citations={citations}
      webSources={webSources}
      onCite={view}
      onOpenWeb={openWeb}
    />
  );
  const sources = citationSources(citations, storeName);
  const units = (
    <AnswerFlow
      content={content}
      reasoning={reasoning}
      rounds={rounds}
      toolCalls={toolCalls}
      generating={generating}
      durationMs={durationMs}
      renderToolItems={renderToolItems}
      renderText={(text, last) =>
        messageId === undefined || generating ? (
          markdown(text, last)
        ) : (
          <AnswerQuote messageId={messageId}>{markdown(text, false)}</AnswerQuote>
        )
      }
    />
  );

  return (
    <article aria-label="Ответ ассистента" className="group flex min-w-0 gap-3">
      <AssistantAvatar size={28} live={generating} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="space-y-3">
          {units}
          {generating && <GenerationStatus label={status} since={since} />}
          <ChatSources
            sources={sources}
            selections={selectionSources(selections)}
            web={webSources}
            notes={noteSources}
            fragments={
              citations.length + selections.length + webSources.length + noteSources.length
            }
            onOpen={() => setSourcesOpen(true)}
            onView={view}
            onViewSelection={viewSelection}
            onOpenWeb={openWeb}
            onOpenNote={openNote}
          />
          {artifacts}
          {partial && !generating && (
            <p className="text-[12px] text-warn">Частичный ответ · генерация не завершена</p>
          )}
          {usage && <p className="pt-2 font-mono text-[11px] text-main-500">{usage}</p>}
        </div>
        <div
          className={`mt-2 flex flex-wrap items-center gap-x-3 transition-opacity ${recap !== undefined && recapOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}
        >
          <MessageActions
            content={content}
            onEdit={onEdit}
            onRefresh={onRefresh}
            onDelete={onDelete}
            pinned={pinned}
            onPin={onPin}
            branch={branch}
          >
            {recap !== undefined && (
              <IconButton
                label={recapOpen ? RECAP_HIDE : RECAP_SHOW}
                tooltip="top-right"
                path={mdiTextBoxOutline}
                aria-expanded={recapOpen}
                aria-pressed={recapOpen}
                aria-controls={recapOpen ? recapId : undefined}
                {...(recapOpen
                  ? {
                      toneClassName: "text-accent-medium hover:bg-main-700 hover:text-accent-light",
                    }
                  : {})}
                onClick={() => setRecapOpen((open) => !open)}
              />
            )}
          </MessageActions>
          {!generating && completedAt !== undefined ? (
            <time
              dateTime={new Date(completedAt).toISOString()}
              title={new Date(completedAt).toLocaleString("ru-RU")}
              className="text-[11px] text-main-500"
            >
              {new Date(completedAt).toLocaleString("ru-RU", {
                weekday: "long",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </time>
          ) : null}
        </div>
        {recap !== undefined && recapOpen && <RecapBlock id={recapId} recap={recap} />}
      </div>
      <SlidedPanel
        open={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        label="Источники ответа"
        panelPlacement="right"
        className="w-136 max-w-[92vw] bg-main-800 shadow-pop"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4.5">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <SlidedPanel.Title className="text-[16px] font-semibold tracking-[-0.01em] text-main-50">
                Источники ответа
              </SlidedPanel.Title>
              <SlidedPanel.Subtitle className="mt-0.5 text-[12px] text-main-500">
                Внешние данные, использованные при подготовке ответа
              </SlidedPanel.Subtitle>
            </div>
          </div>
          <IconButton
            path={mdiClose}
            label="Закрыть панель"
            onClick={() => setSourcesOpen(false)}
          />
        </header>
        <SlidedPanel.Content className="flex min-h-0 flex-1 flex-col gap-4 px-6 py-2.5">
          <Tabs
            value={selectedTab}
            onChange={setActiveTab}
            options={tabs.map((id) => ({
              value: id,
              label: resolveTabLabel(
                id,
                () => stores.find((store) => store.id === id)?.name ?? "Хранилище",
              ),
            }))}
            label="Группы источников"
            classNames={{
              list: "flex-wrap",
              tab: "text-[12px]",
              activeTab: "text-[12px] text-accent-medium",
            }}
          />
          <ScrollArea className="min-h-0 flex-1" showScrollbar>
            <div className="space-y-2 pr-1">
              {selectedTab === SELECTIONS_KEY
                ? selections.map((selection) => (
                    <article
                      key={`${selection.documentId}:${String(selection.page)}:${String(selection.start)}`}
                      className="rounded-card border border-line bg-main-900 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="min-w-0 truncate text-[13px] font-semibold text-main-100">
                          {selection.name}
                        </h3>
                        <IconButton
                          label={OPEN_SELECTION}
                          tooltip="bottom-left"
                          path={mdiFileEyeOutline}
                          iconSize={16}
                          onClick={() => viewSelection(selection)}
                        />
                      </div>
                      <p className="mt-1.5 text-[12px] text-main-500">
                        {selectionLocation(selection)}
                      </p>
                      <p className="mt-2 line-clamp-4 border-l-2 border-accent-line pl-2.5 text-[12.5px]/relaxed text-main-300">
                        {excerptPreview(selection.text, SELECTION_EXCERPT)}
                      </p>
                    </article>
                  ))
                : null}
              {selectedTab === NOTES_KEY
                ? noteSources.map((source) => (
                    <article
                      key={`${source.id}:${source.hash}`}
                      className="rounded-card border border-line bg-main-900 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-main-100">
                          <span className="flex-none text-main-400">
                            <Icon path={mdiNoteTextOutline} size={15} />
                          </span>
                          <span className="truncate">{source.title}</span>
                        </h3>
                        <IconButton
                          label={OPEN_NOTE}
                          tooltip="top-right"
                          path={mdiFileEyeOutline}
                          iconSize={16}
                          onClick={() => openNote(source)}
                        />
                      </div>
                      <p className="mt-1.5 truncate text-[12px] text-main-500">
                        {NOTE_SOURCE} · {source.path}
                      </p>
                    </article>
                  ))
                : null}
              {selectedTab === WEB_KEY
                ? webSources.map((source, index) => (
                    <WebSourceCard
                      key={`${String(index)}:${source.url}`}
                      source={source}
                      number={index + 1}
                      onOpen={openWeb}
                    />
                  ))
                : null}
              {selectedCitations.map((citation) => (
                <article
                  key={`${citation.documentId}:${citation.chunkIndex}`}
                  className="rounded-card border border-line bg-main-900 p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-main-100">
                      <span className="shrink-0 rounded-full bg-main-800 px-1.75 py-0.5 font-mono text-[11px] text-main-400 tabular-nums">
                        [{citations.indexOf(citation) + 1}]
                      </span>
                      <span className="truncate">{citation.sourcePath}</span>
                    </h3>
                    <span className="flex shrink-0 items-center gap-1">
                      <IconButton
                        label={OPEN_CITATION}
                        tooltip="bottom-left"
                        path={mdiFileEyeOutline}
                        iconSize={16}
                        onClick={() => view(citation)}
                      />
                      {citation.related === null ? (
                        <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-medium tabular-nums">
                          {(citation.score * 100).toFixed(0)}%
                        </span>
                      ) : (
                        <span
                          title="Документ добавлен по связи с найденным источником, он не ранжировался"
                          className="shrink-0 rounded-full border border-dashed border-line-strong px-2 py-0.5 text-[11px] text-main-400"
                        >
                          связь «{citation.related}»
                        </span>
                      )}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-main-500">{citationPlace(citation)}</p>
                </article>
              ))}
            </div>
          </ScrollArea>
        </SlidedPanel.Content>
      </SlidedPanel>
    </article>
  );
}
