import { errorResponse, jsonResponse } from '@/server/auth';
import { dbStore, sanitizeSettings } from '@/server/db';
import { authenticateRequest } from '@/server/session';
import { AppSettings, LineFieldKey } from '@/types/models';

const VALID_LINE_FIELDS: LineFieldKey[] = [
  'recipient_name',
  'recipient_phone',
  'recipient_address',
  'cod_amount',
  'product_or_note',
];

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const settings = await dbStore.getSettings();
    return jsonResponse({
      success: true,
      data: sanitizeSettings(settings, auth.user.role === 'admin'),
    });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to load settings.', 500);
  }
}

export async function PATCH(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const isAdmin = auth.user.role === 'admin';
    const patch: Partial<AppSettings> = {};

    // Input form preferences — both Admin & Users can customize form defaults (or Admin sets workspace defaults)
    if (body.defaultOrderInputMode === 'textarea' || body.defaultOrderInputMode === 'form') {
      patch.defaultOrderInputMode = body.defaultOrderInputMode;
    }
    if (
      body.productInputMode === 'both' ||
      body.productInputMode === 'select' ||
      body.productInputMode === 'text'
    ) {
      patch.productInputMode = body.productInputMode;
    }
    if (Array.isArray(body.lineByLineOrder)) {
      const filtered = body.lineByLineOrder.filter((f: any) =>
        VALID_LINE_FIELDS.includes(f)
      ) as LineFieldKey[];
      if (filtered.length >= 4) {
        patch.lineByLineOrder = filtered;
      }
    }
    if (typeof body.autoCalculateCodFromProducts === 'boolean') {
      patch.autoCalculateCodFromProducts = body.autoCalculateCodFromProducts;
    }

    // Admin-only settings (SteadFast API keys, invoice prefix, default delivery charge)
    if (isAdmin) {
      if (body.defaultDeliveryCharge !== undefined) {
        const charge = Number(body.defaultDeliveryCharge);
        if (!Number.isNaN(charge) && charge >= 0) {
          patch.defaultDeliveryCharge = charge;
        }
      }
      if (typeof body.invoicePrefix === 'string' && body.invoicePrefix.trim()) {
        patch.invoicePrefix = body.invoicePrefix.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
      }
      if (typeof body.steadfastBaseUrl === 'string' && body.steadfastBaseUrl.trim()) {
        patch.steadfastBaseUrl = body.steadfastBaseUrl.trim();
      }
      if (typeof body.steadfastApiKey === 'string') {
        patch.steadfastApiKey = body.steadfastApiKey.trim();
      }
      if (typeof body.steadfastSecretKey === 'string') {
        patch.steadfastSecretKey = body.steadfastSecretKey.trim();
      }
    }

    const updated = await dbStore.updateSettings(patch);
    return jsonResponse({
      success: true,
      data: sanitizeSettings(updated, isAdmin),
    });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to save settings.', 500);
  }
}
