import { observer } from "mobx-react-lite";
import type { DocumentSelectionDto, ImageAttachmentDto } from "@zvs/shared";
import ChatAttachments from "../ChatAttachments";
import type ChatStore from "../ChatStore";
import SelectionQuotes from "../SelectionQuotes";
import { USER_MESSAGE_CLASS } from "./userMessageClass";

export default observer(function PendingMessage({
  store,
  onOpenQuote,
  onOpenImage,
}: {
  readonly store: ChatStore;
  readonly onOpenQuote: (selection: DocumentSelectionDto) => void;
  readonly onOpenImage: (image: ImageAttachmentDto) => void;
}) {
  if (
    !store.pendingUserText &&
    store.pendingUserImages.length === 0 &&
    store.pendingUserFiles.length === 0
  )
    return null;
  return (
    <div className="flex w-full animate-zvs-rise flex-col items-end">
      <SelectionQuotes onOpen={onOpenQuote} selections={store.pendingUserSelections} />
      <div className="flex min-w-0 max-w-[78%] flex-col items-end">
        <ChatAttachments
          images={store.pendingUserImages}
          files={store.pendingUserFiles}
          owner={store.active?.id}
          load={store.loadImage}
          onOpenImage={onOpenImage}
        />
        {store.pendingUserText && <div className={USER_MESSAGE_CLASS}>{store.pendingUserText}</div>}
      </div>
    </div>
  );
});
