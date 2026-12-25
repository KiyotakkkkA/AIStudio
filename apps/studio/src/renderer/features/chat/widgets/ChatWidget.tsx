import { useState } from "react";
import { Card } from "@kiyotakkkka/zvs-uikit-lib";
import Button from "../../../ui/atoms/buttons/Button";
import BlockList from "./BlockList";
import FieldList from "./FieldList";
import type { Value } from "./formula";
import Questionnaire from "./Questionnaire";
import { resolve } from "./scope";
import type { Panel, Widget } from "./spec";
import { RESET_PANEL } from "./widgetCopy";

function InteractivePanel({ spec }: { readonly spec: Panel }) {
  const [edits, setEdits] = useState(() => new Map<string, Value>());
  const scope = resolve(spec, edits);
  return (
    <div className="grid min-w-0 gap-4">
      {(spec.title !== undefined || edits.size > 0) && (
        <div className="flex min-h-7 items-center justify-between gap-3">
          <div className="min-w-0 text-section font-semibold">{spec.title}</div>
          {edits.size > 0 && (
            <Button size="sm" tone="ghost" onClick={() => setEdits(new Map())}>
              {RESET_PANEL}
            </Button>
          )}
        </div>
      )}
      <FieldList
        fields={spec.fields}
        scope={scope}
        edits={edits}
        onChange={(id, value) => setEdits((previous) => new Map(previous).set(id, value))}
      />
      <BlockList blocks={spec.blocks} scope={scope} />
    </div>
  );
}

export default function ChatWidget({
  spec,
  onAnswers,
  reply,
}: {
  readonly spec: Widget;
  readonly onAnswers?: ((text: string) => Promise<boolean>) | undefined;
  readonly reply?: string | undefined;
}) {
  return (
    <Card className="min-w-0 rounded-card border border-line bg-tile p-4 wrap-anywhere">
      {spec.type === "form" ? (
        <Questionnaire spec={spec} send={onAnswers} reply={reply} />
      ) : (
        <InteractivePanel spec={spec} />
      )}
    </Card>
  );
}
