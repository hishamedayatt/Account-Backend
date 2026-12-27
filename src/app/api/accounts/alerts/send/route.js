import { z } from 'zod';
import { NextResponse } from 'next/server';
import { dashboardWriteAccess } from '@/lib/auth/modulePermissions';
import { isPortalMailConfigured, sendPortalEmail } from '@/lib/mail';
import { validationError } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';

const alertEmailBody = z.object({
  to: z.array(z.string().trim().pipe(z.email())).min(1),
  cc: z.array(z.string().trim().pipe(z.email())).optional(),
  subject: z.string().trim().min(1).max(300),
  body: z.string().min(1).max(50_000),
  htmlBody: z.string().max(100_000).optional(),
});

export async function POST(request) {
  const access = await dashboardWriteAccess('finance');
  if (!access.allowed) {
    return NextResponse.json({ error: 'Write access required' }, { status: access.status });
  }

  const parsed = alertEmailBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: validationError(parsed) }, { status: 400 });
  }

  if (!(await isPortalMailConfigured())) {
    return NextResponse.json(
      { ok: false, configured: false, error: 'Portal mail is not configured on the server (SMTP_HOST/SMTP_USER/SMTP_PASS).' },
      { status: 501 },
    );
  }

  const { to, cc, subject, body, htmlBody } = parsed.data;
  const result = await sendPortalEmail({ to, cc, subject, text: body, html: htmlBody });
  if (!result.sent) {
    return NextResponse.json(
      { ok: false, error: result.error || 'Failed to send alert email.' },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, id: result.id || '' });
}
