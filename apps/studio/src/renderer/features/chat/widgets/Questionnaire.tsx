import { useState } from "react";
import { mdiCheckCircleOutline } from "@mdi/js";
import Icon from "../../../ui/atoms/Icon";
import Button from "../../../ui/atoms/buttons/Button";
import BlockList from "./BlockList";
import FieldList from "./FieldList";
import type { Value } from "./formula";
import { formatAnswers, isReplyTo, resolve, unanswered } from "./scope";
import type { AnswerForm } from "./spec";
import {
  ANSWERS_SENT,
  SENDING_ANSWERS,
  SEND_ANSWERS,
  SEND_FAILED,
  remainingAnswers,
} from "./widgetCopy";

export default function Questionnaire({
  spec,
  send,
  reply,
}: {
  readonly spec: AnswerForm;
  readonly send: ((text: string) => Promise<boolean>) | undefined;
  readonly reply: string | undefined;
}) {
  const [edits, setEdits] = useState(() => new Map<string, Value>());
  const [status, setStatus] = useState<"ready" | "sending" | "sent" | "failed">("ready");

  if (reply !== undefined && isReplyTo(spec, reply))
    return (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="font-semibold">{spec.title}</span>
        <span className="inline-flex items-center gap-1.5 text-caption text-main-300">
          <Icon path={mdiCheckCircleOutline} size={15} className="text-ok" />
          {ANSWERS_SENT}
        </span>
      </div>
    );

  const locked = status === "sending" || status === "sent";
  const scope = resolve(spec, edits);
  const message = formatAnswers(spec, scope);
  const missing = unanswered(spec, scope).length;

  async function submit() {
    if (!send || message === null || locked) return;
    setStatus("sending");
    try {
      setStatus((await send(message)) ? "sent" : "failed");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="grid min-w-0 gap-5">
      <div className="text-section font-semibold">{spec.title}</div>
      <FieldList
        questions
        fields={spec.fields}
        scope={scope}
        edits={edits}
        disabled={locked}
        onChange={(id, value) => {
          setEdits((previous) => new Map(previous).set(id, value));
          setStatus("ready");
        }}
      />
      <BlockList blocks={spec.blocks} scope={scope} />
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3">
        <Button
          tone="primary"
          disabled={message === null || !send || locked}
          onClick={() => void submit()}
        >
          {status === "sent" ? ANSWERS_SENT : status === "sending" ? SENDING_ANSWERS : SEND_ANSWERS}
        </Button>
        {status === "failed" ? (
          <span role="alert" className="text-caption text-err">
            {SEND_FAILED}
          </span>
        ) : (
          missing > 0 && (
            <span className="text-caption text-main-400">{remainingAnswers(missing)}</span>
          )
        )}
      </div>
    </div>
  );
}
