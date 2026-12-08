export const MAX_PROCUREMENT_IMPORT_BYTES = 10 * 1024 * 1024;

const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function validId(id) {
  return typeof id === 'string' && id.trim() !== '' && !unsafeKeys.has(id) && !id.includes('\0');
}

function validateFields(record, location) {
  const pending = [record];
  while (pending.length) {
    const value = pending.pop();
    if (value !== null && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (unsafeKeys.has(key) || key.includes('\0')) throw new Error(`Unsupported field in ${location}.`);
        pending.push(child);
      }
    } else if (
      (typeof value === 'string' && value.includes('\0')) ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw new Error(`Unsupported value in ${location}.`);
    }
  }
}

function parseCollection(records, name, requiredField) {
  if (records === undefined) return [];
  if (!Array.isArray(records)) throw new Error(`Expected an array for ${name}.`);
  const seen = new Set();
  const list = [];
  for (const record of records) {
    if (!isObject(record)) throw new Error(`Invalid record in ${name}.`);
    const id = record.id;
    if (!validId(id)) throw new Error(`A record in ${name} needs a valid string ID.`);
    if (seen.has(id)) throw new Error(`Repeated ID in the file: ${name}/${id}.`);
    if (requiredField && (typeof record[requiredField] !== 'string' || !record[requiredField].trim())) {
      throw new Error(`Record ${name}/${id} is missing ${requiredField}.`);
    }
    validateFields(record, `${name}/${id}`);
    seen.add(id);
    list.push(record);
  }
  return list;
}

export function parseProcurementImport(text) {
  let file;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('The file does not contain valid JSON.');
  }
  if (!isObject(file)) throw new Error('Expected a JSON object containing Procurement data.');

  const projects = parseCollection(file.projects, 'projects', 'name');
  const rawOrders = file.purchaseOrders ?? file.orders;
  const orders = parseCollection(rawOrders, 'purchaseOrders', 'poNumber');
  const shipments = parseCollection(file.shipments, 'shipments');

  if (!projects.length && !orders.length && !shipments.length) {
    throw new Error('The file contains no Procurement records.');
  }

  let rates = null;
  const fx = file.settings?.fx ?? file.rates;
  if (fx !== undefined) {
    if (!isObject(fx)) throw new Error('Invalid FX rates object.');
    validateFields(fx, 'settings.fx');
    rates = fx;
  }

  const warnings = [];
  const projectIds = new Set(projects.map((p) => p.id));
  const orderIds = new Set(orders.map((o) => o.id));
  if (projects.length) {
    for (const order of orders) {
      if (order.projectId && !projectIds.has(order.projectId)) {
        warnings.push(`PO ${order.poNumber || order.id}: projectId ${order.projectId} not in file projects`);
      }
    }
    for (const shipment of shipments) {
      if (shipment.projectId && !projectIds.has(shipment.projectId)) {
        warnings.push(`Shipment ${shipment.id}: projectId ${shipment.projectId} not in file projects`);
      }
      if (shipment.poId && orders.length && !orderIds.has(shipment.poId)) {
        warnings.push(`Shipment ${shipment.id}: poId ${shipment.poId} not in file purchaseOrders`);
      }
    }
  }

  return {
    projects,
    orders,
    shipments,
    rates,
    counts: [
      { collection: 'projects', count: projects.length },
      { collection: 'purchaseOrders', count: orders.length },
      { collection: 'shipments', count: shipments.length },
    ],
    total: projects.length + orders.length + shipments.length,
    warnings,
  };
}
