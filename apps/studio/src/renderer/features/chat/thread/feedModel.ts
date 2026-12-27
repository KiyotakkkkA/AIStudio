import type { MessageDto } from "@zvs/shared";

export function answerReplies(
  messages: readonly Pick<MessageDto, "id" | "role" | "content">[],
): Map<string, string> {
  const replies = new Map<string, string>();
  let answer: string | null = null;
  for (const message of messages) {
    if (message.role === "assistant") answer = message.id;
    else if (message.role === "user" && answer !== null) {
      replies.set(answer, message.content);
      answer = null;
    }
  }
  return replies;
}
