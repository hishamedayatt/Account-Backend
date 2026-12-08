export const ROLES = {
  SUPERUSER: 'superuser',
  PROCUREMENT: 'procurement',
  FINANCE: 'finance',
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
  if (r === ROLES.SUPERUSER || r === ROLES.VIEWER) return true;
  return r === moduleName;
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
  if (r === ROLES.PROCUREMENT) return '/procurement';
  if (r === ROLES.FINANCE) return '/accounts';
  return '/';
}

export function roleLabel(role, lang = 'ar') {
  const r = normalizeRole(role);
  const labels = {
    superuser: lang === 'ar' ? 'مدير النظام (صلاحية كاملة)' : 'Super User (Full Access)',
    procurement: lang === 'ar' ? 'قسم المشتريات (قراءة وتعديل)' : 'Procurement (Read & Write)',
    finance: lang === 'ar' ? 'قسم المالية (قراءة وتعديل)' : 'Finance (Read & Write)',
    viewer: lang === 'ar' ? 'موظف (عرض فقط)' : 'Viewer (Read Only)',
  };
  return labels[r] || labels.viewer;
}
