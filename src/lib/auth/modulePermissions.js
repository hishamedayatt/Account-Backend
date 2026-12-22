import { cookies } from 'next/headers';
import { SESSION_COOKIE } from './session';
import { currentSession } from './currentSession';
import { canAccessModule, canWriteModule } from './rbac';

async function moduleAccess(moduleName, check) {
  const { user, status } = await currentSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) return { allowed: false, status, user: null };
  const allowed = check(user.role, moduleName);
  return { allowed, status: allowed ? 200 : 403, user };
}

export const dashboardWriteAccess = (moduleName) => moduleAccess(moduleName, canWriteModule);
export const dashboardReadAccess = (moduleName) => moduleAccess(moduleName, canAccessModule);
