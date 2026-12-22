import { z } from 'zod';
import { NextResponse } from 'next/server';
import { dashboardWriteAccess } from '@/lib/auth/modulePermissions';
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

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, configured: false, error: 'Email provider is not configured on the server (RESEND_API_KEY).' },
      { status: 501 },
    );
  }

  const { to, cc, subject, body, htmlBody } = parsed.data;
  const from = process.env.ALERT_FROM_EMAIL?.trim() || 'Washnah Alerts <alerts@washnah.com>';

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to,
        ...(cc?.length ? { cc } : {}),
        subject,
        text: body,
        ...(htmlBody ? { html: htmlBody } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return NextResponse.json(
        { ok: false, error: data.message || 'Failed to send alert email.' },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, id: data.id || '' });
  } catch {
    return NextResponse.json({ ok: false, error: 'Email service unavailable.' }, { status: 502 });
  }
}
