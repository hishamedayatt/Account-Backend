import { validateFinanceRecord } from '@/lib/financeRules';
import { documentData, documentId, financeCollections } from '@/lib/requestValidation';

export const MAX_FINANCE_IMPORT_BYTES = 10 * 1024 * 1024;

const collections = new Set(financeCollections);
const artifactNames = new Map([
  ['bankAccounts', 'accounts'], ['registerSnapshot', 'regsnap'], ['settings', 'meta'], ['alertLog', 'alertlog'],
]);
const envelopeFields = new Set(['exportedAt', 'source', 'artifactSlug', 'dataMode', 'manifest']);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function validateFields(record, location) {
  if (!documentData.safeParse(record).success) throw new Error(`Unsupported field or value in ${location}.`);
}

export function parseFinanceImport(text) {
  let file;
  try { file = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('The file does not contain valid JSON.'); }
  if (!isObject(file)) throw new Error('Expected a JSON object containing Finance collections.');
  const source = Object.hasOwn(file, 'collections') ? file.collections : file;
  if (!isObject(source)) throw new Error('Expected an object under collections.');

  const rows = [];
  const counts = [];
  const seenCollections = new Set();
  for (const [key, records] of Object.entries(source)) {
    if (source === file && envelopeFields.has(key)) continue;
    const collection = artifactNames.get(key) ?? key;
    if (!collections.has(collection)) throw new Error(`Unrecognized Finance collection: ${collection}.`);
    if (seenCollections.has(collection)) throw new Error(`Collection appears twice: ${collection}.`);
    seenCollections.add(collection);
    if (!Array.isArray(records) && !isObject(records)) throw new Error(`Invalid collection: ${collection}.`);
    const ids = new Set();
    function append(id, data) {
      if (!documentId.safeParse(id).success) throw new Error(`A record in ${collection} needs a valid string ID.`);
      if (!isObject(data)) throw new Error(`Expected an object for ${collection}/${id}.`);
      if (ids.has(id)) throw new Error(`Repeated ID in the file: ${collection}/${id}.`);
      validateFields(data, `${collection}/${id}`);
      const normalized = validateFinanceRecord(collection, id, data);
      ids.add(id);
      rows.push({ collection, docId: id, data: normalized });
    }
    if (Array.isArray(records)) {
      for (const record of records) {
        if (!isObject(record)) throw new Error(`Invalid record in ${collection}.`);
        const { id, ...fields } = record;
        append(id, Object.keys(fields).length === 1 && Object.hasOwn(fields, 'data') ? fields.data : fields);
      }
    } else {
      for (const [id, data] of Object.entries(records)) append(id, data);
    }
    counts.push({ collection, count: ids.size });
  }
  if (!rows.length) throw new Error('The file contains no Finance records.');
  const manifest = file.manifest;
  if (manifest?.totalDocuments !== undefined && manifest.totalDocuments !== rows.length) {
    throw new Error('The record total differs from the export manifest.');
  }
  const totals = new Map(counts.map(({ collection, count }) => [collection, count]));
  for (const [key, count] of Object.entries(manifest?.counts ?? {})) {
    if ((totals.get(artifactNames.get(key) ?? key) ?? 0) !== count) throw new Error(`Manifest count mismatch: ${key}.`);
  }
  const warnings = [];
  if (manifest?.complete === false) warnings.push('The exporter marked this backup as incomplete.');
  for (const field of ['relationshipIssues', 'duplicateGuaranteeNumbers', 'failedCollections', 'sensitiveFieldsRemoved']) {
    for (const issue of Array.isArray(manifest?.[field]) ? manifest[field] : []) {
      warnings.push(`${field}: ${typeof issue === 'string' ? issue : JSON.stringify(issue)}`);
    }
  }
  return { rows, counts, warnings };
}
