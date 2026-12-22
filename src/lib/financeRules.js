// Both repositories deploy independently. Keep this module identical in the portal and API.
import { z } from 'zod';

export const requiredText = z.string({ error: 'required' }).trim().min(1, { error: 'required' });
export const validEmail = z.email({ error: 'email' });
export const optionalDate = z.union([z.iso.date(), z.literal('')], { error: 'date' }).nullish();

// Convert digits and separators only in numeric fields. Grouping is checked below.
export function normalizeNumericText(value) {
  return String(value)
    .trim()
    .replace(/^[\u061c\u200e\u200f]+|[\u061c\u200e\u200f]+$/g, '')
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .replaceAll('٬', ',')
    .replaceAll('٫', '.')
    .replace('−', '-');
}

export function numberInput(schema, { empty, grouped = false, localized = grouped } = {}) {
  return z.preprocess((value) => {
    if (value == null || (typeof value === 'string' && !value.trim())) return empty;
    if (typeof value !== 'string') return value;
    const text = localized ? normalizeNumericText(value) : value.trim();
    const normalized =
      grouped && /^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(text) ? text.replaceAll(',', '') : text;
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)
      ? Number(normalized)
      : NaN;
  }, schema);
}
export const isFinancing = (e) => /تمويل|حوالة|تورق/.test(e || '');
// Match full names and standalone abbreviations, including parenthesized aliases.
const BANK_KEYS = [
  ['snb', /\b(?:snb|ncb|saudi national bank|national commercial bank|al ?ahli|ahli)\b|الاهل[يى]/i],
  ['bsf', /\b(?:bsf|franci|fransi)\b|الفرنس[يى]/i],
  ['bilad', /\b(?:al ?bilad|bilad)\b|البلاد/i],
  ['enbd', /\b(?:enbd|emirates nbd)\b|الامارات(?: دبي الوطني)?$/i],
  ['qatar', /\b(?:qnb|qatar (?:national )?bank|qatar)\b|قطر/i],
  ['riyad', /\briyadh?\b|الرياض/i],
];

export function bankKey(value) {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  const normalized = name.normalize('NFKC')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ـ\u064b-\u065f]/g, '')
    .replace(/[.\-]/g, ' ')
    .replace(/\s+/g, ' ');
  const alias = BANK_KEYS.find(([, pattern]) => pattern.test(normalized));
  return alias ? alias[0] : 'x:' + name;
}

export function deptNeeded(t) {
  return !isFinancing(t) && !/اعتماد/.test(t || '');
}

const money = numberInput(z.number({ error: 'number' }), { empty: 0, grouped: true });
export const nonnegativeMoney = numberInput(
  z.number({ error: 'number' }).nonnegative({ error: 'nonnegative' }),
  { empty: 0, grouped: true },
);
export const positiveMoney = numberInput(
  z.number({ error: 'number' }).positive({ error: 'positive' }),
  { grouped: true },
);
export const percentage = numberInput(
  z.number({ error: 'number' }).min(0, { error: 'percentage' }).max(100, { error: 'percentage' }),
  { empty: 0, grouped: true },
);
const dueDate = requiredText.pipe(z.iso.date({ error: 'date' }));
const names = { beneficiary: requiredText, bank: requiredText };

function chronological(start, end) {
  return (row, ctx) => {
    if (row[start] && row[end] && row[end] < row[start]) {
      ctx.addIssue({ code: 'custom', path: [end], message: 'dateOrder' });
    }
  };
}

export const accountForm = z.object({
  bank: requiredText,
  name: requiredText,
  available: money,
  hold: nonnegativeMoney,
  balanceDate: optionalDate,
});
export const liabilityForm = z
  .object({
    ...names,
    amount: positiveMoney,
    issueDate: optionalDate,
    dueDate,
    paidDate: optionalDate,
  })
  .superRefine(chronological('issueDate', 'dueDate'))
  .superRefine(chronological('issueDate', 'paidDate'));
export const invoiceForm = z.object({
  project: requiredText,
  amount: positiveMoney,
  expectedDate: optionalDate,
});

const registerRow = z
  .object({
    ...names,
    amount: positiveMoney,
    marginPct: percentage,
    marginAmount: nonnegativeMoney,
    type: z.string().nullish(),
    dept: z.string().nullish(),
    issueDate: optionalDate,
    expiryDate: optionalDate,
    cancelDate: optionalDate,
  })
  .superRefine(chronological('issueDate', 'expiryDate'))
  .superRefine(chronological('issueDate', 'cancelDate'));
export const guaranteeForm = registerRow.refine(
  (row) => !deptNeeded(row.type) || Boolean(row.dept?.trim()),
  { path: ['dept'], error: 'required' },
);

export const capKey = (name) => bankKey(name).toLowerCase();
export const capsForm = z
  .array(z.object({ name: requiredText, cap: nonnegativeMoney }))
  .superRefine((rows, ctx) => {
    const seen = new Set();
    rows.forEach(({ name }, index) => {
      const key = capKey(name);
      if (seen.has(key))
        ctx.addIssue({ code: 'custom', path: [index, 'name'], message: 'duplicateBank' });
      seen.add(key);
    });
  });

const tenderFields = {
  name: requiredText,
  owner: requiredText,
  value: nonnegativeMoney,
  deadline: optionalDate,
};
export const tenderForm = z.object({ ...tenderFields, bondAmt: nonnegativeMoney });
// The stored bond can also be a no-bond note from a tender workbook.
const tenderRecord = z.object({
  ...tenderFields,
  bondAmt: nonnegativeMoney.optional(),
  bond: z.union([nonnegativeMoney, z.string().regex(/^[^\p{Nd}]*\p{L}[^\p{Nd}]*$/u)], {
    error: 'nonnegative',
  }),
});
export const financeProjectForm = z
  .object({
    name: requiredText,
    totalValue: positiveMoney,
    collectedOpening: nonnegativeMoney,
    startDate: optionalDate,
    endDate: optionalDate,
  })
  .superRefine(chronological('startDate', 'endDate'));
export const followupContactsForm = z.object({
  to: z.array(validEmail, { error: 'email' }),
  cc: z.array(validEmail, { error: 'email' }),
});
export const alertSettingsForm = followupContactsForm.extend({
  to: followupContactsForm.shape.to.min(1, { error: 'required' }),
  lead: numberInput(
    z.int({ error: 'leadDays' }).min(1, { error: 'leadDays' }).max(90, { error: 'leadDays' }),
    { empty: 15, localized: true },
  ),
});

const recipients = (schema) =>
  z
    .string()
    .default('')
    .transform((value) => value.split(/[,;،\s]+/).filter(Boolean))
    .pipe(schema);
const metadata = {
  alerts: z.object({
    to: recipients(alertSettingsForm.shape.to),
    cc: recipients(alertSettingsForm.shape.cc),
    lead: alertSettingsForm.shape.lead,
    auto: z.boolean().optional(),
  }),
  followup: z.object({
    contacts: z
      .record(
        z.string(),
        z.object({
          to: recipients(followupContactsForm.shape.to),
          cc: recipients(followupContactsForm.shape.cc),
        }),
      )
      .optional(),
  }),
  register: z.object({
    caps: z
      .record(z.string(), z.unknown())
      .transform((caps) => Object.entries(caps).map(([name, cap]) => ({ name, cap })))
      .pipe(capsForm)
      .optional(),
  }),
};

const records = {
  accounts: accountForm,
  liabilities: liabilityForm,
  invoices: invoiceForm,
  guarantees: guaranteeForm,
  projects: financeProjectForm,
  tenders: tenderRecord,
  regsnap: registerRow,
  alertlog: z.object({ liabId: requiredText, dueDate: optionalDate }),
};

export function financeSchema(collection, id) {
  const schemas = collection === 'meta' ? metadata : records;
  const key = collection === 'meta' ? id : collection;
  return Object.hasOwn(schemas, key) ? schemas[key] : null;
}

export class FinanceValidationError extends Error {
  constructor(location, issue) {
    const field = [location, ...issue.path].join('.');
    super('Invalid value / قيمة غير صالحة — ' + field);
    this.field = field;
    this.reason = issue.message;
  }
}

// Preserve document IDs, labels and unmodeled fields. Only write back parsed numbers
// for fields the caller provided, since schemas also supply defaults for missing inputs.
export function storedFinanceData(data, parsed) {
  const normalized = { ...data };
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === 'number' && typeof data[key] === 'string' && data[key].trim()) {
      normalized[key] = value;
    }
  }
  if (Array.isArray(parsed.caps)) {
    const names = Object.keys(data.caps);
    normalized.caps = Object.fromEntries(parsed.caps.map(({ cap }, i) => [names[i], cap]));
  }
  return normalized;
}

export function validateFinanceRecord(collection, id, data) {
  const schema = financeSchema(collection, id);
  if (!schema) return data;
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new FinanceValidationError(collection + '/' + id, result.error.issues[0]);
  }
  return storedFinanceData(data, result.data);
}
