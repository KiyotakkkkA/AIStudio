export function shouldPinToBottom(
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
): boolean {
  return scrollHeight - clientHeight - scrollTop <= 48;
}

export function scrollToMessage(
  viewport: HTMLElement,
  message: HTMLElement,
  behavior: ScrollBehavior,
): boolean {
  const margin = Number.parseFloat(getComputedStyle(message).scrollMarginTop) || 0;
  const offset = message.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
  const top = viewport.scrollTop + offset - viewport.clientTop - margin;
  const destination = Math.max(0, Math.min(top, viewport.scrollHeight - viewport.clientHeight));
  const willScroll = Math.abs(destination - viewport.scrollTop) >= 1;
  // scrollIntoView would also scroll the containers around the chat.
  viewport.scrollTo({ top: destination, behavior });
  return willScroll;
}
