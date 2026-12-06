import { z } from "zod";
import { SecretId } from "../primitives/branded.js";
import { Timestamp } from "../primitives/time.js";

export const ROTATION_STATUSES = ["ok", "due-soon", "overdue"] as const;
export const RotationStatus = z.enum(ROTATION_STATUSES);
export type RotationStatus = z.infer<typeof RotationStatus>;

export const SecretName = z.string().min(1).max(128);
export type SecretName = z.infer<typeof SecretName>;

export const SecretSummaryDto = z.object({
  id: SecretId,
  name: SecretName,
  hint: z.string().nullable().describe("Masked tail of the stored value; never the value."),
  tags: z.array(z.string().min(1)),
  usageCount: z.number().int().nonnegative(),
  rotationStatus: RotationStatus,
  rotatesAt: Timestamp.nullable(),
  updatedAt: Timestamp,
});
export type SecretSummaryDto = z.infer<typeof SecretSummaryDto>;

export const SecretDto = SecretSummaryDto.extend({
  note: z.string().nullable(),
});
export type SecretDto = z.infer<typeof SecretDto>;
