import {
  createSessionToken,
  errorResponse,
  jsonResponse,
  verifyPassword,
} from '@/server/auth';
import { dbStore, sanitizeSettings, sanitizeUser } from '@/server/db';
import { authenticateRequest } from '@/server/session';

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  const settings = await dbStore.getSettings();
  const health = await dbStore.getHealth();

  return jsonResponse({
    success: true,
    user: auth.user,
    settings: sanitizeSettings(settings, auth.user.role === 'admin'),
    health,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (!email || !password) {
      return errorResponse('Email and password are required.', 400);
    }

    await dbStore.ensureAdminSeeded();

    const stored = await dbStore.findUserByEmail(email);
    if (!stored) {
      const hasAdmin = await dbStore.hasAnyAdmin();
      if (!hasAdmin) {
        return errorResponse(
          'No admin account exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env and restart the server.',
          503
        );
      }
      return errorResponse('Invalid email or password.', 401);
    }
    if (!stored.active) {
      return errorResponse('Your account has been disabled by Admin.', 403);
    }
    if (!verifyPassword(password, stored.passwordHash)) {
      return errorResponse('Invalid email or password.', 401);
    }

    const user = sanitizeUser(stored);
    const token = createSessionToken(user);
    const settings = await dbStore.getSettings();
    const health = await dbStore.getHealth();

    return jsonResponse({
      success: true,
      token,
      user,
      settings: sanitizeSettings(settings, user.role === 'admin'),
      health,
    });
  } catch (err: any) {
    return errorResponse(err?.message || 'Sign in failed.', 500);
  }
}
