export function shouldPasteAttachments({ types }: Pick<DataTransfer, "types">): boolean {
  // Explorer can expose no DOM formats for copied files; the native clipboard can still read them.
  return types.includes("Files") || types.length === 0;
}
