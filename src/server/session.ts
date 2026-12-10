import { User } from '@/types/models';
import { errorResponse, getBearerToken, verifySessionToken } from './auth';
import { dbStore, sanitizeUser } from './db';

export async function authenticateRequest(
  request: Request
): Promise<{ user: User } | { response: Response }> {
  const token = getBearerToken(request);
  const payload = verifySessionToken(token);
  if (!payload) {
    return { response: errorResponse('Authentication required. Please sign in.', 401) };
  }
  const stored = await dbStore.findUserById(payload.sub);
  if (!stored || !stored.active) {
    return {
      response: errorResponse('Account is inactive or no longer exists.', 401),
    };
  }
  return { user: sanitizeUser(stored) };
}

export async function requireAdminRequest(
  request: Request
): Promise<{ user: User } | { response: Response }> {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth;
  if (auth.user.role !== 'admin') {
    return { response: errorResponse('Admin permission required for this action.', 403) };
  }
  return auth;
}
