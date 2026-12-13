import { z } from "zod";
import { ConversationId, ProviderId } from "./primitives/branded.js";
import { IMAGES_MAX, ImageAttachments } from "./images.js";

export const FileAttachmentDto = z.object({
  id: z.uuid(),
  name: z
    .string()
    .min(1)
    .max(255)
    .refine(
      (name) =>
        name !== "." &&
        name !== ".." &&
        !/[\\/:]/u.test(name) &&
        !/[. ]$/u.test(name) &&
        ![...name].some((character) => {
          const code = character.charCodeAt(0);
          return code < 32 || (code >= 127 && code <= 159);
        }),
    ),
});
export type FileAttachmentDto = z.infer<typeof FileAttachmentDto>;
export const ChatAttachmentInput = z
  .object({
    id: ConversationId,
    providerId: ProviderId,
    imageCount: z.number().int().min(0).max(IMAGES_MAX),
    paths: z
      .array(
        z
          .string()
          .min(1)
          .max(32767)
          .refine((path) => !path.includes("\0")),
      )
      .default([]),
    source: z.literal("clipboard").optional(),
  })
  .refine(({ source, paths }) => source !== "clipboard" || paths.length === 0);
export const ChatAttachmentsDto = z.object({
  images: ImageAttachments,
  files: z.array(FileAttachmentDto),
  imageIssue: z.enum(["unsupportedProvider", "limit"]).optional(),
});
