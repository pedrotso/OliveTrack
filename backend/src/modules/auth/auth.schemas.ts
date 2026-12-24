import { z } from "zod";
import { isValidIanaTimezone, normaliseEmail } from "./auth.crypto";
import {
  DEFAULT_MANAGER_OPERATIONS,
  OPERATION_CODES,
  validatePropertyOperationSet,
} from "./auth.permissions";

export const normalisedEmailSchema = z
  .email()
  .max(254)
  .transform(normaliseEmail);

export const passwordSchema = z.string().min(10).max(128);

export const businessTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(isValidIanaTimezone, {
    message: "Must be a valid IANA timezone identifier (e.g. 'Europe/Madrid').",
  });

export const operationCodeSchema = z.enum(OPERATION_CODES);

export const registerOwnerSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(160),
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .max(254)
    .transform(normaliseEmail)
    .pipe(z.email("Must be a valid email address.")),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128),
  workspaceName: z.string().trim().min(1, "Workspace name is required.").max(160),
  businessTimezone: z
    .string()
    .trim()
    .min(1, "Business timezone is required.")
    .max(64)
    .refine(isValidIanaTimezone, "Must be a valid IANA timezone identifier."),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, "Invalid verification token.").max(256),
  password: z.string().min(1).max(128),
  deviceLabel: z.string().trim().min(1).max(120).optional(),
});

export const resendVerificationSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required.")
    .max(254)
    .transform(normaliseEmail)
    .pipe(z.email("Must be a valid email address.")),
});

export const loginSchema = z.object({
  email: normalisedEmailSchema,
  password: z.string().min(1).max(128),
  deviceLabel: z.string().trim().min(1).max(120).optional(),
});

export const passwordResetRequestSchema = z.object({
  email: normalisedEmailSchema,
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().trim().min(16).max(512),
  newPassword: passwordSchema,
});

export const updatePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

export const propertyGrantEntrySchema = z
  .object({
    propertyId: z.uuid(),
    operationCodes: z
      .array(operationCodeSchema)
      .min(1)
      .default([...DEFAULT_MANAGER_OPERATIONS]),
  })
  .superRefine((entry, ctx) => {
    const check = validatePropertyOperationSet(entry.operationCodes);
    if (!check.ok) {
      ctx.addIssue({
        code: "custom",
        path: ["operationCodes"],
        message: check.reason,
      });
    }
  });

export const initialGrantsSchema = z
  .object({
    propertyGrants: z.array(propertyGrantEntrySchema).min(1),
    workerIds: z.array(z.uuid()).default([]),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.propertyGrants.forEach((g, idx) => {
      if (seen.has(g.propertyId)) {
        ctx.addIssue({
          code: "custom",
          path: ["propertyGrants", idx, "propertyId"],
          message: "Duplicate propertyId in initialGrants.",
        });
      }
      seen.add(g.propertyId);
    });
  });

export const createInvitationSchema = z.object({
  recipientEmail: normalisedEmailSchema,
  initialGrants: initialGrantsSchema,
});

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(16).max(512),
  /** Required only if the recipient email does not yet have an app_user account. */
  name: z.string().trim().min(1).max(200).optional(),
  password: passwordSchema.optional(),
  deviceLabel: z.string().trim().min(1).max(120).optional(),
});

export const updatePropertyGrantsSchema = z.object({
  operationCodes: z.array(operationCodeSchema).min(1),
});