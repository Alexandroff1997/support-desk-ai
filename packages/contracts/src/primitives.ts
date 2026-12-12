import { z } from 'zod';

export const uuidSchema = z.uuid();
export const utcDateTimeSchema = z.iso.datetime();

export const userRoleSchema = z.enum(['customer', 'agent']);

export const messageMaxLength = 4000;
export const messageTextSchema = z.string().min(1).max(messageMaxLength);
export const positiveIntSchema = z.int().min(1).max(2_147_483_647);

export const limitInputSchema = z
  .union([
    z.number().int().min(1).max(100),
    z
      .string()
      .regex(/^(?:[1-9]\d?|100)$/)
      .transform(Number),
  ])
  .default(20);
