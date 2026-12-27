export const HIDE_CONVERSATIONS = "Скрыть список диалогов";
export const SHOW_CONVERSATIONS = "Показать список диалогов";
export const CONVERSATION_MENU = "Действия диалога";
export const CONVERSATION_ACTIONS = "Действия";
export const RENAME_CONVERSATION = "Изменить название";
export const REMOVE_CONVERSATION = "Удалить";
export const REMOVE_CONVERSATION_TITLE = "Удалить диалог?";

export function conversationActionsLabel(title: string): string {
  return `Действия для ${title}`;
}

export function removeConversationBody(title: string): string {
  return `Диалог «${title}» будет удалён без возможности восстановления.`;
}
