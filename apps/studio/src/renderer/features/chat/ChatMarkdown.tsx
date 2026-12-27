import {
  Children,
  Fragment,
  createContext,
  isValidElement,
  memo,
  useContext,
  useLayoutEffect,
  useRef,
  useMemo,
  type ComponentProps,
  type ReactNode,
} from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { ScrollArea } from "@kiyotakkkka/zvs-uikit-lib";
import CodeView from "../../ui/molecules/CodeView";
import { useFx } from "../../ui/motion/fx";
import type { ChatCitationDto, WebSourceDto } from "@zvs/shared";
import { citationNumber, linkCitations, linkWebSources, webSourceNumber } from "./citationMarkers";
import { webSourceDetail } from "./webSources";
import { isFenceOpen } from "./codeFence";
import { markdownSegments } from "./markdownSegments";
import Skeleton from "../../ui/atoms/Skeleton";
import { LoadingStatus, PAGE_LOADING } from "../../ui/molecules/LoadingSkeleton";
import ChatWidget from "./widgets/ChatWidget";
import WidgetProblem from "./widgets/WidgetProblem";
import { readWidget } from "./widgets/spec";

interface MarkdownSource {
  readonly onAnswers?: ((text: string) => Promise<boolean>) | undefined;
  readonly reply?: string | undefined;
  readonly allowWidgets: boolean;
  readonly streaming: boolean;
  readonly citations: readonly ChatCitationDto[];
  readonly webSources: readonly WebSourceDto[];
  readonly onOpenWeb?: (source: WebSourceDto) => void;
  readonly onCite?: (citation: ChatCitationDto) => void;
}

const SourceContext = createContext<MarkdownSource>({
  allowWidgets: false,
  streaming: false,
  citations: [],
  webSources: [],
});

const SegmentContext = createContext("");

const MARKER_CHIP =
  "mx-0.5 inline-flex h-4.5 min-w-4.5 -translate-y-px items-center justify-center rounded-full bg-accent-soft px-1 align-middle font-mono text-meta font-semibold text-accent-medium no-underline tabular-nums";

const CLOSED_WIDGET = /^(`{3,})zvs-ui[^\n]*\n[\s\S]*\n[ \t]*\1`*[ \t]*$/u;

function WidgetBlock({ code, closed }: { readonly code: string; readonly closed: boolean }) {
  const { streaming, onAnswers, reply } = useContext(SourceContext);
  const result = useMemo(
    () => (closed ? readWidget(code) : { error: "the zvs-ui block is not closed" }),
    [code, closed],
  );
  const send = streaming ? undefined : onAnswers;
  return result.spec ? (
    <ChatWidget spec={result.spec} onAnswers={send} reply={reply} />
  ) : (
    <WidgetProblem code={code} error={result.error} onAnswers={send} />
  );
}

function CodeBlock({ children, node }: ComponentProps<"pre"> & ExtraProps) {
  const source = useContext(SourceContext);
  const text = useContext(SegmentContext);
  const child = Children.toArray(children)[0];
  if (!isValidElement<{ children?: ReactNode; className?: string }>(child))
    return <pre>{children}</pre>;
  const code = String(child.props.children ?? "").replace(/\n$/, "");
  const language = /language-([\w+-]+)/.exec(child.props.className ?? "")?.[1] ?? "text";
  const open =
    source.streaming && isFenceOpen(text, node?.position?.start.offset, node?.position?.end.offset);
  if (source.allowWidgets && child.props.className === "language-zvs-ui") {
    if (open)
      return (
        <LoadingStatus
          label={PAGE_LOADING}
          className="grid gap-4 rounded-xl border border-line p-4"
        >
          <Skeleton rounded="sm" className="h-4 w-1/2" />
          <Skeleton rounded="lg" tone="subtle" className="h-10" />
          <Skeleton rounded="lg" tone="subtle" className="h-16" />
        </LoadingStatus>
      );
    const block = text.slice(node?.position?.start.offset, node?.position?.end.offset);
    return <WidgetBlock key={code} code={code} closed={CLOSED_WIDGET.test(block)} />;
  }
  return <CodeView code={code} language={language} streaming={open} />;
}

function Link({ children, href }: ComponentProps<"a"> & ExtraProps) {
  const { citations, webSources, onCite, onOpenWeb } = useContext(SourceContext);
  const webNumber = webSourceNumber(href);
  const webSource = webNumber === null ? undefined : webSources[webNumber - 1];
  if (webNumber !== null && webSource !== undefined)
    return (
      <button
        type="button"
        title={`${webSource.title}\n${webSourceDetail(webSource)}`}
        aria-label={`Источник ${String(webNumber)}: ${webSource.title}`}
        className={`${MARKER_CHIP} hover:bg-accent-dark hover:text-on-accent`}
        onClick={() => onOpenWeb?.(webSource)}
      >
        {webNumber}
      </button>
    );
  const number = citationNumber(href);
  const citation = number === null ? undefined : citations[number - 1];
  if (number !== null && citation !== undefined)
    return (
      <button
        type="button"
        title={citation.sourcePath}
        aria-label={`Источник ${String(number)}: ${citation.sourcePath}`}
        className={`${MARKER_CHIP} hover:bg-accent-dark hover:text-on-accent`}
        onClick={() => onCite?.(citation)}
      >
        {number}
      </button>
    );
  return <span className="text-accent-medium">{children}</span>;
}

function Picture({ alt }: ComponentProps<"img"> & ExtraProps) {
  return <span>{alt}</span>;
}

function MathSpan({
  children,
  className,
  style,
  title,
  "aria-hidden": ariaHidden,
}: ComponentProps<"span">) {
  if (className === "katex-display") {
    return (
      <ScrollArea
        orientation="horizontal"
        className={className}
        style={style}
        aria-hidden={ariaHidden}
      >
        {children}
      </ScrollArea>
    );
  }
  const invalid = className?.split(" ").includes("katex-error") === true;
  return (
    <span
      className={className}
      style={style}
      aria-hidden={ariaHidden}
      title={invalid ? "Не удалось отобразить формулу." : title}
    >
      {children}
    </span>
  );
}

const COMPONENTS: Components = { pre: CodeBlock, a: Link, img: Picture, span: MathSpan };

type MarkdownPlugins = NonNullable<ComponentProps<typeof ReactMarkdown>["remarkPlugins"]>;

const REMARK_PLUGINS: MarkdownPlugins = [remarkGfm, remarkMath];
const REHYPE_PLUGINS: MarkdownPlugins = [[rehypeKatex, { trust: false, strict: "ignore" }]];

const MarkdownSegment = memo(function MarkdownSegment({ text }: { readonly text: string }) {
  return (
    <SegmentContext.Provider value={text}>
      <ReactMarkdown
        skipHtml
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={COMPONENTS}
      >
        {text}
      </ReactMarkdown>
    </SegmentContext.Provider>
  );
});

const NO_CITATIONS: readonly ChatCitationDto[] = [];
const NO_WEB_SOURCES: readonly WebSourceDto[] = [];

export default function ChatMarkdown({
  onAnswers,
  reply,
  allowWidgets = false,
  content,
  streaming = false,
  citations = NO_CITATIONS,
  webSources = NO_WEB_SOURCES,
  onCite,
  onOpenWeb,
}: {
  readonly content: string;
  readonly onAnswers?: ((text: string) => Promise<boolean>) | undefined;
  readonly reply?: string | undefined;
  readonly allowWidgets?: boolean;
  readonly streaming?: boolean;
  readonly citations?: readonly ChatCitationDto[];
  readonly webSources?: readonly WebSourceDto[];
  readonly onCite?: (citation: ChatCitationDto) => void;
  readonly onOpenWeb?: (source: WebSourceDto) => void;
}) {
  const segments = useMemo(() => {
    const text = linkCitations(linkWebSources(content, webSources.length), citations.length);
    return streaming ? markdownSegments(text) : [text];
  }, [content, webSources.length, citations.length, streaming]);
  const block = useRef<HTMLDivElement>(null);
  const { motion } = useFx();
  useLayoutEffect(() => {
    const inner = block.current;
    const outer = inner?.parentElement;
    if (
      !inner ||
      !outer ||
      !streaming ||
      motion !== "full" ||
      typeof ResizeObserver === "undefined"
    )
      return;
    const sync = () => {
      outer.style.height = inner.offsetHeight + "px";
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(inner);
    return () => {
      observer.disconnect();
      outer.style.removeProperty("height");
    };
  }, [streaming, motion]);
  const source = useMemo(
    () => ({
      streaming,
      citations,
      webSources,
      onCite,
      onOpenWeb,
      allowWidgets,
      onAnswers,
      reply,
    }),
    [streaming, citations, webSources, onCite, onOpenWeb, allowWidgets, onAnswers, reply],
  );
  return (
    <div
      className={
        streaming && motion === "full"
          ? "min-w-0 overflow-clip transition-[height] duration-150 ease-out"
          : "min-w-0"
      }
    >
      <div
        ref={block}
        className={`zvs-chat-markdown ${streaming ? "*:animate-zvs-rise " : ""}min-w-0 space-y-3 text-message leading-relaxed wrap-break-word text-main-100 [&_a]:text-accent-medium [&_a]:underline [&_a]:decoration-accent-line [&_a]:underline-offset-2 [&_h1]:text-page [&_h1]:font-semibold [&_h1]:tracking-[-0.02em] [&_h2]:text-section [&_h2]:font-semibold [&_h2]:tracking-[-0.01em] [&_h3]:font-semibold [&_hr]:border-line [&_li]:my-1 [&_li]:marker:text-main-500 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_blockquote]:border-l-2 [&_blockquote]:border-accent-dark [&_blockquote]:pl-3.5 [&_blockquote]:text-main-300 [&_table]:w-full [&_table]:border-collapse [&_th]:border-b [&_th]:border-line [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:bg-main-850 [&_th]:text-caption [&_th]:font-semibold [&_th]:text-main-300 [&_td]:border-b [&_td]:border-line [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_td]:text-ui [&_tr:last-child_td]:border-b-0`}
      >
        <SourceContext.Provider value={source}>
          {segments.map((segment, index) => (
            <Fragment key={index}>
              {index > 0 ? "\n" : null}
              <MarkdownSegment text={segment} />
            </Fragment>
          ))}
        </SourceContext.Provider>
      </div>
    </div>
  );
}
