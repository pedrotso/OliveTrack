import { z } from 'zod'
import { p5DateTimeSchema, p5IdSchema, p5RevisionSchema } from '../p5.js'
import { ianaTimezoneSchema } from './work.js'

const nullableText = z.string().trim().min(1).nullable()

export const MAX_STORED_FILE_BYTES = 10_000_000

export const ALLOWED_FILE_MEDIA_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const

export const allowedFileMediaTypeSchema = z.enum(ALLOWED_FILE_MEDIA_TYPES)
export type AllowedFileMediaType = z.infer<typeof allowedFileMediaTypeSchema>

export const sha256HexSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/i, 'Content hash must be a valid 64-character SHA-256 hex digest.')

export const documentCategorySchema = z.enum(['contract', 'insurance', 'other'])
export type DocumentCategory = z.infer<typeof documentCategorySchema>

export const documentOriginSchema = z.enum(['uploaded', 'generated'])
export type DocumentOrigin = z.infer<typeof documentOriginSchema>

export const formResponseSchema = z.enum(['accepted', 'refused'])
export type FormResponse = z.infer<typeof formResponseSchema>

export const storedFileUploadMetaSchema = z.object({
  id: p5IdSchema.optional(),
  originalFilename: z.string().trim().min(1).max(255),
  mediaType: allowedFileMediaTypeSchema,
  byteSize: z
    .number()
    .int()
    .positive('File size must be positive.')
    .max(MAX_STORED_FILE_BYTES, `File size must not exceed ${MAX_STORED_FILE_BYTES} bytes (10 MB).`),
  contentHash: sha256HexSchema.optional(),
})

export const documentSchema = z.object({
  id: p5IdSchema,
  workspaceId: p5IdSchema,
  revision: p5RevisionSchema,
  createdAt: p5DateTimeSchema,
  updatedAt: p5DateTimeSchema,
  workerId: p5IdSchema,
  title: z.string().trim().min(1),
  documentCategory: documentCategorySchema,
  formType: nullableText,
})

export const documentCreateSchema = z.object({
  id: p5IdSchema.optional(),
  workerId: p5IdSchema,
  title: z.string().trim().min(1),
  documentCategory: documentCategorySchema,
  formType: nullableText.optional().default(null),
})

export const documentVersionSchema = z
  .object({
    id: p5IdSchema,
    workspaceId: p5IdSchema,
    revision: p5RevisionSchema,
    createdAt: p5DateTimeSchema,
    updatedAt: p5DateTimeSchema,
    documentId: p5IdSchema,
    workerId: p5IdSchema,
    versionNumber: z.number().int().positive(),
    sourceFileId: p5IdSchema,
    originKind: documentOriginSchema,
    templateId: p5IdSchema.nullable(),
    templateRevision: z.number().int().positive().nullable(),
    inputSnapshot: z.record(z.string(), z.unknown()).nullable(),
    isWithdrawn: z.boolean(),
  })
  .superRefine((version, ctx) => {
    if (version.originKind === 'generated') {
      if (version.templateId === null || version.templateRevision === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['templateId'],
          message: 'Generated document versions require templateId and templateRevision.',
        })
      }
    }
  })

export const documentVersionReplaceSchema = z
  .object({
    baseRevision: p5RevisionSchema.nullable().default(null),
    sourceFileId: p5IdSchema,
    originKind: documentOriginSchema,
    templateId: p5IdSchema.nullable().optional().default(null),
    templateRevision: z.number().int().positive().nullable().optional().default(null),
    inputSnapshot: z.record(z.string(), z.unknown()).nullable().optional().default(null),
  })
  .superRefine((input, ctx) => {
    if (input.originKind === 'generated') {
      if (input.templateId === null || input.templateRevision === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['templateId'],
          message: 'Generated document versions require templateId and templateRevision.',
        })
      }
    }
  })

export const documentTemplateSchema = z.object({
  id: p5IdSchema,
  workspaceId: p5IdSchema,
  revision: p5RevisionSchema,
  createdAt: p5DateTimeSchema,
  updatedAt: p5DateTimeSchema,
  name: z.string().trim().min(1),
  documentCategory: documentCategorySchema,
  templateFileId: p5IdSchema,
  fieldSchema: z.record(z.string(), z.unknown()),
})

export const workerSignatureSchema = z.object({
  id: p5IdSchema,
  workspaceId: p5IdSchema,
  revision: p5RevisionSchema,
  createdAt: p5DateTimeSchema,
  updatedAt: p5DateTimeSchema,
  workerId: p5IdSchema,
  versionId: p5IdSchema,
  initiatedByUserId: p5IdSchema,
  signatureFileId: p5IdSchema,
  clientSignedAt: p5DateTimeSchema,
  captureTimezone: ianaTimezoneSchema,
  serverAcceptedAt: p5DateTimeSchema,
  formResponse: formResponseSchema.nullable(),
})

export const workerSignatureCreateSchema = z.object({
  id: p5IdSchema.optional(),
  workerId: p5IdSchema,
  versionId: p5IdSchema,
  signatureFileId: p5IdSchema,
  clientSignedAt: p5DateTimeSchema,
  captureTimezone: ianaTimezoneSchema,
  formResponse: formResponseSchema.nullable().optional().default(null),
})

export const documentRenditionSchema = z.object({
  id: p5IdSchema,
  workspaceId: p5IdSchema,
  revision: p5RevisionSchema,
  createdAt: p5DateTimeSchema,
  updatedAt: p5DateTimeSchema,
  versionId: p5IdSchema,
  workerId: p5IdSchema,
  storedFileId: p5IdSchema,
  generatedAt: p5DateTimeSchema,
})

const sourceAttachmentTargetRefine = (
  att: { ticketId: string | null; analysisId: string | null; valuationId: string | null },
  ctx: z.RefinementCtx,
) => {
  const count =
    (att.ticketId !== null ? 1 : 0) +
    (att.analysisId !== null ? 1 : 0) +
    (att.valuationId !== null ? 1 : 0)
  if (count !== 1) {
    ctx.addIssue({
      code: 'custom',
      path: ['ticketId'],
      message: 'A source attachment must link to exactly one target (ticketId, analysisId, or valuationId).',
    })
  }
}

export const sourceAttachmentSchema = z
  .object({
    id: p5IdSchema,
    workspaceId: p5IdSchema,
    revision: p5RevisionSchema,
    createdAt: p5DateTimeSchema,
    updatedAt: p5DateTimeSchema,
    storedFileId: p5IdSchema,
    ticketId: p5IdSchema.nullable(),
    analysisId: p5IdSchema.nullable(),
    valuationId: p5IdSchema.nullable(),
  })
  .superRefine(sourceAttachmentTargetRefine)

export const sourceAttachmentCreateSchema = z
  .object({
    id: p5IdSchema.optional(),
    storedFileId: p5IdSchema,
    ticketId: p5IdSchema.nullable().optional().default(null),
    analysisId: p5IdSchema.nullable().optional().default(null),
    valuationId: p5IdSchema.nullable().optional().default(null),
  })
  .superRefine(sourceAttachmentTargetRefine)

export type StoredFileUploadMeta = z.infer<typeof storedFileUploadMetaSchema>
export type DocumentRecord = z.infer<typeof documentSchema>
export type DocumentCreate = z.infer<typeof documentCreateSchema>
export type DocumentVersionRecord = z.infer<typeof documentVersionSchema>
export type DocumentVersionReplace = z.infer<typeof documentVersionReplaceSchema>
export type DocumentTemplateRecord = z.infer<typeof documentTemplateSchema>
export type WorkerSignatureRecord = z.infer<typeof workerSignatureSchema>
export type WorkerSignatureCreate = z.infer<typeof workerSignatureCreateSchema>
export type DocumentRenditionRecord = z.infer<typeof documentRenditionSchema>
export type SourceAttachmentRecord = z.infer<typeof sourceAttachmentSchema>
export type SourceAttachmentCreate = z.infer<typeof sourceAttachmentCreateSchema>
