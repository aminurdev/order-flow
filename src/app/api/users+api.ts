import { errorResponse, hashPassword, jsonResponse } from '@/server/auth';
import { dbStore, generateId, StoredUser } from '@/server/db';
import { requireAdminRequest } from '@/server/session';
import { UserRole } from '@/types/models';

export async function GET(request: Request) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const users = await dbStore.listUsers();
    return jsonResponse({ success: true, data: users });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to load users.', 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const name = String(body?.name || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const phone = String(body?.phone || '').trim();
    const password = String(body?.password || '');
    const role: UserRole = body?.role === 'admin' ? 'admin' : 'user';

    if (!name || !email || !password) {
      return errorResponse('Name, email, and password are required.', 400);
    }
    if (password.length < 4) {
      return errorResponse('Password must be at least 4 characters.', 400);
    }

    const existing = await dbStore.findUserByEmail(email);
    if (existing) {
      return errorResponse('A user with this email already exists.', 409);
    }

    const newUser: StoredUser = {
      _id: generateId(),
      name,
      email,
      phone,
      role,
      active: true,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      createdBy: auth.user._id,
    };

    const created = await dbStore.createUser(newUser);
    return jsonResponse({ success: true, data: created }, 201);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to create user.', 500);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    if (!id) return errorResponse('User id is required.', 400);

    const patch: Partial<StoredUser> = {};
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.phone === 'string') patch.phone = body.phone.trim();
    if (body.role === 'admin' || body.role === 'user') {
      if (id === auth.user._id && body.role !== 'admin') {
        return errorResponse('You cannot remove your own admin role.', 400);
      }
      patch.role = body.role;
    }
    if (typeof body.active === 'boolean') {
      if (id === auth.user._id && !body.active) {
        return errorResponse('You cannot deactivate your own account.', 400);
      }
      patch.active = body.active;
    }
    if (typeof body.password === 'string' && body.password.trim()) {
      if (body.password.trim().length < 4) {
        return errorResponse('New password must be at least 4 characters.', 400);
      }
      patch.passwordHash = hashPassword(body.password.trim());
    }

    const updated = await dbStore.updateUser(id, patch);
    if (!updated) return errorResponse('User not found.', 404);
    return jsonResponse({ success: true, data: updated });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to update user.', 500);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    if (!id) return errorResponse('User id is required.', 400);
    if (id === auth.user._id) {
      return errorResponse('You cannot delete your own active account.', 400);
    }

    const deleted = await dbStore.deleteUser(id);
    if (!deleted) return errorResponse('User not found.', 404);
    return jsonResponse({ success: true });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to delete user.', 500);
  }
}
