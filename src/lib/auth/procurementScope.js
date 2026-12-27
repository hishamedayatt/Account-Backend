export function allowedProcurementProjects(user) {
  if (!user || user.role === 'superuser') return null;

  const access = user.procurementAccess || (user.procurementProjectIds?.length ? 'selected' : 'all');
  if (access === 'all') return null;
  if (access === 'none') return new Set();
  return new Set((user.procurementProjectIds || []).map(String));
}
