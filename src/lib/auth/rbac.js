export const ROLES = {
  SUPERUSER: 'superuser',
  PROCUREMENT: 'procurement',
  PROCUREMENT_READ: 'procurement_read',
  FINANCE: 'finance',
  FINANCE_READ: 'finance_read',
  VIEWER: 'viewer',
};

export const VALID_ROLES = new Set(Object.values(ROLES));

export function normalizeRole(role, legacyModule = null) {
  const r = String(role || '').trim().toLowerCase();
  if (VALID_ROLES.has(r)) return r;
  if (legacyModule === 'procurement') return ROLES.PROCUREMENT;
  if (legacyModule === 'finance') return ROLES.FINANCE;
  if (legacyModule === 'admin') return ROLES.SUPERUSER;
  return ROLES.VIEWER;
}

export function canAccessModule(role, moduleName) {
  const r = normalizeRole(role);
  if (moduleName === 'users') return canManageUsers(r);
  if (moduleName === ROLES.FINANCE) return r !== ROLES.PROCUREMENT_READ;
  if (moduleName === ROLES.PROCUREMENT) return r !== ROLES.FINANCE_READ;
  return false;
}

export function canWriteModule(role, moduleName) {
  return role === ROLES.SUPERUSER || (
    (moduleName === ROLES.PROCUREMENT || moduleName === ROLES.FINANCE) && role === moduleName
  );
}

export function canManageUsers(role) {
  return normalizeRole(role) === ROLES.SUPERUSER;
}

export function homePathForRole(role) {
  const r = normalizeRole(role);
  if (r === ROLES.PROCUREMENT || r === ROLES.PROCUREMENT_READ) return '/procurement';
  if (r === ROLES.FINANCE || r === ROLES.FINANCE_READ) return '/accounts';
  return '/';
}

export function roleLabel(role, lang = 'ar') {
  const r = normalizeRole(role);
  const labels = {
    superuser: lang === 'ar' ? 'مدير النظام (صلاحية كاملة)' : 'Super User (Full Access)',
    procurement: lang === 'ar' ? 'قسم المشتريات (قراءة وتعديل)' : 'Procurement (Read & Write)',
    procurement_read: lang === 'ar' ? 'قسم المشتريات (عرض فقط)' : 'Procurement (Read Only)',
    finance: lang === 'ar' ? 'قسم المالية (قراءة وتعديل)' : 'Finance (Read & Write)',
    finance_read: lang === 'ar' ? 'قسم المالية (عرض فقط)' : 'Finance (Read Only)',
    viewer: lang === 'ar' ? 'موظف (عرض فقط)' : 'Viewer (Read Only)',
  };
  return labels[r] || labels.viewer;
}
