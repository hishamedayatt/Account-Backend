import { financeSchema, storedFinanceData } from './financeRules';
import { z } from 'zod';
import { VALID_ROLES } from './auth/rbac';

const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);
const safeText = z.string().refine(value => !value.includes('\0'), 'Contains an unsupported character.');
const requiredText = z.string().trim().min(1).pipe(safeText);
export const documentId = safeText.refine(value => Boolean(value.trim()) && !unsafeKeys.has(value), 'Enter a valid ID.');
export const userRouteId = z.string().regex(/^[a-zA-Z0-9_-]+$/, 'Enter a valid user ID.');
export const financeCollections = ['accounts', 'liabilities', 'guarantees', 'invoices', 'projects', 'tenders', 'regsnap', 'alertlog', 'meta'];

function isSafeJson(value) {
  const pending = [value];
  while (pending.length) {
    const item = pending.pop();
    if (item !== null && typeof item === 'object') {
      for (const [key, child] of Object.entries(item)) {
        if (unsafeKeys.has(key) || key.includes('\0')) return false;
        pending.push(child);
      }
    } else if (
      (typeof item === 'string' && item.includes('\0')) ||
      (typeof item === 'number' && !Number.isFinite(item))
    ) {
      return false;
    }
  }
  return true;
}

export const documentData = z.custom(
  value => value !== null && typeof value === 'object' && !Array.isArray(value) && isSafeJson(value),
  'Expected a JSON object with supported field names and values.',
);

export const loginBody = z.object({
  username: requiredText,
  password: z.string().min(1),
});

const role = z.string().trim().toLowerCase().pipe(z.enum([...VALID_ROLES]));
const procurementAccess = z.enum(['all', 'selected', 'none']);
const newPassword = z.string().min(1).refine(value => Buffer.byteLength(value) <= 72, 'Password must be at most 72 bytes.');
export const changePasswordBody = z.strictObject({
  currentPassword: newPassword,
  newPassword: newPassword.refine(value => [...value].length >= 12 && value.trim().length > 0, 'Choose at least 12 characters.'),
  confirmPassword: z.string(),
}).refine(data => data.newPassword === data.confirmPassword, 'Passwords do not match.')
  .refine(data => data.currentPassword !== data.newPassword, 'Choose a different password.');

const userFields = z.strictObject({
  name: requiredText,
  department: requiredText,
  role,
  active: z.boolean(),
  password: newPassword,
  procurementProjectIds: z.array(documentId).optional(),
  procurementAccess: procurementAccess.optional(),
});

export const createUserBody = userFields.extend({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: role.default('viewer'),
  active: z.boolean().default(true),
});

export const updateUserBody = userFields.partial()
  .refine(value => Object.keys(value).length > 0, 'Supply at least one field to update.');

const financeDocument = z.object({
  collection: z.enum(financeCollections),
  docId: documentId,
  expectedUpdatedAt: z.iso.datetime().nullish(),
});

export const financeChangeBody = z.discriminatedUnion('action', [
  financeDocument.extend({ action: z.literal('set'), data: documentData }),
  financeDocument.extend({ action: z.literal('delete') }),
]).transform((change, ctx) => {
  if (change.action !== 'set') return change;
  const schema = financeSchema(change.collection, change.docId);
  if (!schema) return change;
  const result = schema.safeParse(change.data);
  if (!result.success) {
    for (const issue of result.error.issues) {
      ctx.addIssue({ code: 'custom', path: ['data', ...issue.path], message: issue.message });
    }
    return z.NEVER;
  }
  return { ...change, data: storedFinanceData(change.data, result.data) };
});

const recordId = z.union([documentId, z.number()]);
const optionalText = safeText.nullish();
const optionalReference = z.union([safeText, z.number()]).nullish();

function procurementRows(fields) {
  return z.array(documentData.pipe(z.looseObject({ id: recordId, ...fields })))
    .refine(rows => new Set(rows.map(row => String(row.id))).size === rows.length, 'Record IDs must be unique.');
}

const rateValue = z.union([z.number(), safeText]).refine(value => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0;
}, 'Exchange rates must be positive numbers.');

export const procurementRevision = z.int().min(0).max(Number.MAX_SAFE_INTEGER - 1);

export const procurementSnapshotBody = z.object({
  projects: procurementRows({
    name: safeText, code: optionalText, pmEmail: optionalText, lastReportSent: optionalText,
  }),
  orders: procurementRows({
    projectId: optionalReference, poNumber: optionalReference, supplierName: optionalText, manualStatus: optionalText,
  }),
  shipments: procurementRows({
    projectId: optionalReference, poId: optionalText, poNumber: optionalText, shipmentNo: optionalText, siteStatus: optionalText,
  }),
  rates: z.record(documentId, rateValue).nullish(),
});

export function validationError(result) {
  const issue = result.error.issues[0];
  const field = issue.path.map(String).join('.');
  return field ? `Invalid ${field}. ${issue.message}` : issue.message;
}
