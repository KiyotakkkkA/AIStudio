import { z } from "zod";
import { ConversationId, MemoryId, ProjectId } from "./primitives/branded.js";

export const MEMORY_CONTENT_MAX = 500;
export const MEMORY_ACCOUNT_MAX = 100;
export const MEMORY_PROJECT_MAX = 100;
export const MEMORY_CONVERSATION_MAX = 50;

const MemoryContent = z
  .string()
  .refine((value) => value.trim().length > 0)
  .refine((value) => value.trim().length <= MEMORY_CONTENT_MAX);

export const MemoryScope = z.enum(["account", "project", "conversation"]);
export type MemoryScope = z.infer<typeof MemoryScope>;

export const MemorySource = z.enum(["user", "model"]);
export type MemorySource = z.infer<typeof MemorySource>;

export const MemoryChatDto = z.object({ id: ConversationId, title: z.string() });
export type MemoryChatDto = z.infer<typeof MemoryChatDto>;

export const MemoryProjectDto = z.object({ id: ProjectId, name: z.string() });
export type MemoryProjectDto = z.infer<typeof MemoryProjectDto>;

export const MemoryDto = z
  .object({
    id: MemoryId,
    scope: MemoryScope,
    conversation: MemoryChatDto.nullable(),
    project: MemoryProjectDto.nullable(),
    content: MemoryContent,
    source: MemorySource,
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
  })
  .refine((memory) => (memory.scope === "conversation") === (memory.conversation !== null), {
    path: ["conversation"],
  })
  .refine((memory) => (memory.scope === "project") === (memory.project !== null), {
    path: ["project"],
  });
export type MemoryDto = z.infer<typeof MemoryDto>;

const MemoryTarget = {
  scope: MemoryScope,
  conversationId: ConversationId.optional(),
  projectId: ProjectId.optional(),
};

const scoped = (input: {
  scope: MemoryScope;
  conversationId?: ConversationId | undefined;
  projectId?: ProjectId | undefined;
}) =>
  (input.scope === "conversation") === (input.conversationId !== undefined) &&
  (input.scope === "project") === (input.projectId !== undefined);

export const CreateMemoryInput = z
  .object({ ...MemoryTarget, content: MemoryContent })
  .refine(scoped, { path: ["scope"] });
export type CreateMemoryInput = z.infer<typeof CreateMemoryInput>;

export const UpdateMemoryInput = z.object({ id: MemoryId, content: MemoryContent });
export type UpdateMemoryInput = z.infer<typeof UpdateMemoryInput>;

export const MemoryRef = z.object({ id: MemoryId });
export type MemoryRef = z.infer<typeof MemoryRef>;

export const ClearMemoryInput = z.object(MemoryTarget).refine(scoped, { path: ["scope"] });
export type ClearMemoryInput = z.infer<typeof ClearMemoryInput>;

export const MoveMemoryInput = z
  .object({ id: MemoryId, ...MemoryTarget })
  .refine(scoped, { path: ["scope"] });
export type MoveMemoryInput = z.infer<typeof MoveMemoryInput>;
