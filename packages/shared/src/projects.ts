import { z } from "zod";
import { FolderPath, WorkingFolderAccess } from "./folders.js";
import { ConversationId, ProjectId, VectorStoreId } from "./primitives/branded.js";

export const PROJECT_NAME_MAX = 100;
export const PROJECT_DESCRIPTION_MAX = 500;
export const PROJECT_INSTRUCTIONS_MAX = 16_000;
export const PROJECT_FILES_MAX = 200;
export const PROJECT_FILE_NAME_MAX = 200;

const FORBIDDEN = /[<>"|?*:/\\\p{Cc}]/u;

export function isProjectFileName(name: string): boolean {
  return (
    name.trim().length > 0 &&
    name.length <= PROJECT_FILE_NAME_MAX &&
    !/^[. ]/.test(name) &&
    !/[. ]$/.test(name) &&
    !FORBIDDEN.test(name)
  );
}

const ProjectName = z
  .string()
  .refine((value) => value.trim().length > 0)
  .refine((value) => value.trim().length <= PROJECT_NAME_MAX);
const ProjectDescription = z.string().max(PROJECT_DESCRIPTION_MAX);
const ProjectInstructions = z.string().max(PROJECT_INSTRUCTIONS_MAX);
const ProjectStores = z.array(VectorStoreId).max(64);
export const ProjectFileName = z.string().refine(isProjectFileName);

export const ProjectDto = z
  .object({
    id: ProjectId,
    name: ProjectName,
    description: ProjectDescription,
    instructions: ProjectInstructions,
    folder: FolderPath.nullable(),
    folderAccess: WorkingFolderAccess.nullable(),
    attachedStoreIds: ProjectStores,
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
  })
  .refine((project) => (project.folder === null) === (project.folderAccess === null), {
    path: ["folderAccess"],
  });
export type ProjectDto = z.infer<typeof ProjectDto>;

export const ProjectRef = z.object({ id: ProjectId });
export type ProjectRef = z.infer<typeof ProjectRef>;

export const CreateProjectInput = z.object({
  name: ProjectName,
  description: ProjectDescription.optional(),
  instructions: ProjectInstructions.optional(),
  folder: FolderPath.optional(),
  attachedStoreIds: ProjectStores.optional(),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInput>;

export const UpdateProjectInput = z.object({
  id: ProjectId,
  name: ProjectName.optional(),
  description: ProjectDescription.optional(),
  instructions: ProjectInstructions.optional(),
  folder: FolderPath.nullable().optional(),
  attachedStoreIds: ProjectStores.optional(),
});
export type UpdateProjectInput = z.infer<typeof UpdateProjectInput>;

export const MoveConversationInput = z.object({
  conversationId: ConversationId,
  projectId: ProjectId.nullable(),
});
export type MoveConversationInput = z.infer<typeof MoveConversationInput>;

export const ProjectFileDto = z.object({
  name: ProjectFileName,
  size: z.number().int().nonnegative(),
  modifiedAt: z.number().int(),
});
export type ProjectFileDto = z.infer<typeof ProjectFileDto>;

export const ProjectFileRef = z.object({ id: ProjectId, name: ProjectFileName });
export type ProjectFileRef = z.infer<typeof ProjectFileRef>;
