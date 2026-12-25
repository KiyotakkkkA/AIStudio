import { useState } from "react";
import Button from "../../../ui/atoms/buttons/Button";
import Alert from "../../../ui/molecules/Alert";
import CodeView from "../../../ui/molecules/CodeView";
import Disclosure from "../../../ui/molecules/Disclosure";
import { FIX_REQUESTED, REQUEST_FIX, WIDGET_FAILED, WIDGET_SOURCE, fixRequest } from "./widgetCopy";

export default function WidgetProblem({
  code,
  error,
  onAnswers,
}: {
  readonly code: string;
  readonly error: string;
  readonly onAnswers?: ((text: string) => Promise<boolean>) | undefined;
}) {
  const [requested, setRequested] = useState(false);
  async function request() {
    if (!onAnswers) return;
    setRequested(true);
    try {
      setRequested(await onAnswers(fixRequest(error)));
    } catch {
      setRequested(false);
    }
  }
  return (
    <div className="min-w-0">
      <Alert
        tone="warning"
        title={WIDGET_FAILED}
        action={
          onAnswers && (
            <Button size="sm" disabled={requested} onClick={() => void request()}>
              {requested ? FIX_REQUESTED : REQUEST_FIX}
            </Button>
          )
        }
      />
      <Disclosure label={WIDGET_SOURCE}>
        <CodeView code={code} language="json" />
      </Disclosure>
    </div>
  );
}
