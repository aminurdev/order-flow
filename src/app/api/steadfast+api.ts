import { errorResponse, jsonResponse } from '@/server/auth';
import { dbStore } from '@/server/db';
import { authenticateRequest } from '@/server/session';
import {
  orderToSteadFastPayload,
  steadfastApi,
  SteadFastApiError,
  SteadFastCredentials,
  validateOrderForSteadFast,
} from '@/server/steadfast';
import { SteadFastDeliveryStatus } from '@/types/models';

async function getSteadFastConfig(): Promise<{
  baseUrl: string;
  creds: SteadFastCredentials | null;
}> {
  const settings = await dbStore.getSettings();
  const apiKey = settings.steadfastApiKey?.trim() || process.env.STEADFAST_API_KEY?.trim() || '';
  const secretKey =
    settings.steadfastSecretKey?.trim() || process.env.STEADFAST_SECRET_KEY?.trim() || '';
  const baseUrl =
    settings.steadfastBaseUrl?.trim() ||
    process.env.STEADFAST_BASE_URL?.trim() ||
    'https://portal.packzy.com/api/v1';

  return {
    baseUrl,
    creds: apiKey && secretKey ? { apiKey, secretKey, baseUrl } : null,
  };
}

function formatBulkError(rawError: unknown, fallbackMessage?: string): string {
  if (fallbackMessage) return fallbackMessage;
  if (Array.isArray(rawError)) return rawError.join(' ');
  if (typeof rawError === 'string' && rawError.trim()) {
    try {
      const parsed = JSON.parse(rawError);
      if (Array.isArray(parsed)) return parsed.join(', ');
    } catch {
      return rawError;
    }
    return rawError;
  }
  return 'SteadFast rejected this order item.';
}

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const action = String(body?.action || '');
    const { baseUrl, creds } = await getSteadFastConfig();

    // 1. Ping (No API credentials needed!)
    if (action === 'ping') {
      const data = await steadfastApi.ping(baseUrl);
      return jsonResponse({ success: true, data });
    }

    if (!creds) {
      return errorResponse(
        'SteadFast Api-Key and Secret-Key are not configured. Admin can add them in SteadFast → API Keys.',
        400
      );
    }

    // 2. Place Single Order (Admin Only) — POST /create_order
    if (action === 'place_order') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can place orders to SteadFast Courier.', 403);
      }
      const orderId = String(body?.orderId || '').trim();
      if (!orderId) return errorResponse('orderId is required.', 400);

      const order = await dbStore.findOrderById(orderId);
      if (!order) return errorResponse('Order not found.', 404);
      if (order.status === 'placed' && order.consignment_id) {
        return errorResponse(
          `Order is already placed (Consignment #${order.consignment_id}).`,
          400
        );
      }

      const validationErr = validateOrderForSteadFast(order);
      if (validationErr) return errorResponse(validationErr, 400);

      const payload = orderToSteadFastPayload(order);
      const result = await steadfastApi.createOrder(creds, payload);
      const consignment = result.consignment;
      if (!consignment) {
        return errorResponse(result.message || 'SteadFast did not return consignment data.', 502);
      }

      const now = new Date().toISOString();
      const updated = await dbStore.updateOrder(order._id, {
        status: 'placed',
        consignment_id: consignment.consignment_id,
        tracking_code: consignment.tracking_code,
        tracking_link: consignment.tracking_link || null,
        delivery_status: (consignment.status || 'in_review') as SteadFastDeliveryStatus,
        service_alert: result.service_alert || null,
        placedAt: now,
        placedBy: auth.user._id,
        placedByName: auth.user.name,
        updatedAt: now,
      });

      return jsonResponse({
        success: true,
        message: result.message || 'Consignment has been created successfully.',
        data: updated,
        consignment,
        service_alert: result.service_alert || null,
      });
    }

    // 3. Bulk Order Create Extended (Admin Only) — POST /create_order/bulk-order/extended
    if (action === 'bulk_place') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can bulk-place orders to SteadFast Courier.', 403);
      }
      const orderIds: string[] = Array.isArray(body?.orderIds) ? body.orderIds : [];
      if (orderIds.length === 0) {
        return errorResponse('Select at least one pending order to place.', 400);
      }
      if (orderIds.length > 500) {
        return errorResponse('Maximum 500 orders can be placed in a single bulk batch.', 400);
      }

      const orders = await dbStore.findOrdersByIds(orderIds);
      const pendingOrders = orders.filter((o) => o.status !== 'placed');
      if (pendingOrders.length === 0) {
        return errorResponse('All selected orders have already been placed.', 400);
      }

      const invalidErrors: { invoice: string; error: string }[] = [];
      const validOrders = pendingOrders.filter((o) => {
        const err = validateOrderForSteadFast(o);
        if (err) {
          invalidErrors.push({ invoice: o.invoice, error: err });
          return false;
        }
        return true;
      });

      if (validOrders.length === 0) {
        return errorResponse(
          `No valid orders to send: ${invalidErrors.map((e) => `${e.invoice}: ${e.error}`).join('; ')}`,
          400
        );
      }

      const payloads = validOrders.map(orderToSteadFastPayload);
      const result = await steadfastApi.bulkCreateOrdersExtended(creds, payloads);
      const rows = Array.isArray(result.data) ? result.data : [];

      const byInvoice = new Map(validOrders.map((o) => [o.invoice, o]));
      const now = new Date().toISOString();
      let placedCount = 0;
      let failedCount = invalidErrors.length;
      const details: {
        invoice: string;
        status: 'success' | 'error';
        consignment_id?: number | null;
        tracking_code?: string | null;
        tracking_link?: string | null;
        error?: string;
      }[] = invalidErrors.map((e) => ({
        invoice: e.invoice,
        status: 'error',
        error: e.error,
      }));

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const cleanStatus = String(row.status || '').trim().toLowerCase();
        // Match by invoice or fallback to position (per new docs!)
        const matched =
          byInvoice.get(String(row.invoice || '').trim()) || validOrders[i];
        const cleanTracking =
          row.tracking_code && String(row.tracking_code).trim().toLowerCase() !== 'null'
            ? String(row.tracking_code).trim()
            : null;

        if (cleanStatus === 'success' && row.consignment_id && matched) {
          await dbStore.updateOrder(matched._id, {
            status: 'placed',
            consignment_id: Number(row.consignment_id),
            tracking_code: cleanTracking,
            tracking_link: row.tracking_link || null,
            delivery_status: 'in_review',
            placedAt: now,
            placedBy: auth.user._id,
            placedByName: auth.user.name,
            updatedAt: now,
          });
          placedCount++;
          details.push({
            invoice: matched.invoice,
            status: 'success',
            consignment_id: Number(row.consignment_id),
            tracking_code: cleanTracking,
            tracking_link: row.tracking_link || null,
          });
        } else {
          failedCount++;
          details.push({
            invoice: String(row.invoice || matched?.invoice || 'Unknown'),
            status: 'error',
            error: formatBulkError(row.error, row.error_message),
          });
        }
      }

      return jsonResponse({
        success: true,
        message: `Placed ${placedCount} order(s) to SteadFast${failedCount > 0 ? `, ${failedCount} failed` : ''}.`,
        placedCount,
        failedCount,
        details,
      });
    }

    // 4. Check Delivery Status — uses /status_with_return_status_by_cid for CID!
    if (action === 'check_status') {
      const type =
        body?.type === 'cid' ||
        body?.type === 'cid_with_return' ||
        body?.type === 'invoice' ||
        body?.type === 'trackingCode'
          ? body.type
          : 'cid_with_return';
      const value = String(body?.value || '').trim();
      const orderId = body?.orderId ? String(body.orderId).trim() : '';

      if (!value) {
        return errorResponse('Provide a Consignment ID, Invoice ID, or Tracking Code.', 400);
      }

      let result;
      if (type === 'cid_with_return' || type === 'cid') {
        result = await steadfastApi.getStatusWithReturnByCid(creds, value);
      } else if (type === 'invoice') {
        result = await steadfastApi.getStatusByInvoice(creds, value);
      } else {
        result = await steadfastApi.getStatusByTrackingCode(creds, value);
      }

      let updatedOrder = null;
      if (orderId && result.delivery_status) {
        updatedOrder = await dbStore.updateOrder(orderId, {
          delivery_status: result.delivery_status,
          updatedAt: new Date().toISOString(),
        });
      }

      return jsonResponse({
        success: true,
        delivery_status: result.delivery_status,
        order: updatedOrder,
      });
    }

    // 5. Full Step-by-Step Tracking Timeline — GET /trackings_by_invoice/{invoice}
    if (action === 'trackings_by_invoice') {
      const invoice = String(body?.invoice || '').trim();
      if (!invoice) return errorResponse('Invoice ID is required.', 400);
      const res = await steadfastApi.getTrackingsByInvoice(creds, invoice);
      return jsonResponse({ success: true, tracking: res.tracking });
    }

    // 6. Sync Active Placed Orders Statuses (Admin) — uses status_with_return_status_by_cid
    if (action === 'sync_all_statuses') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can bulk-sync delivery statuses.', 403);
      }
      const placedOrders = await dbStore.listOrders({ status: 'placed' });
      const activeOrders = placedOrders.filter(
        (o) =>
          o.consignment_id &&
          o.delivery_status !== 'delivered' &&
          o.delivery_status !== 'cancelled_return_received' &&
          o.delivery_status !== 'partial_delivered_return_received'
      );

      let synced = 0;
      for (const order of activeOrders.slice(0, 30)) {
        try {
          const res = await steadfastApi.getStatusWithReturnByCid(
            creds,
            String(order.consignment_id)
          );
          if (res.delivery_status && res.delivery_status !== order.delivery_status) {
            await dbStore.updateOrder(order._id, {
              delivery_status: res.delivery_status,
              updatedAt: new Date().toISOString(),
            });
          }
          synced++;
        } catch (err: any) {
          // Stop immediately on 401/429 to avoid triggering SteadFast lockout!
          if (err instanceof SteadFastApiError && (err.status === 401 || err.status === 429)) {
            throw err;
          }
        }
      }

      return jsonResponse({
        success: true,
        syncedCount: synced,
        message: `Synced live status for ${synced} order(s).`,
      });
    }

    // 7. Live Parcel States — GET /parcel_states (Admin)
    if (action === 'parcel_states') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can view parcel state counts.', 403);
      }
      const res = await steadfastApi.getParcelStates(creds);
      return jsonResponse({ success: true, states: res.states });
    }

    // 8. Parcels in a Specific State — GET /parcel_states/{state} (Admin)
    if (action === 'parcels_by_state') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can list parcels by state.', 403);
      }
      const state = body?.state;
      if (
        !['in_review', 'delivery_processing', 'cod_processing', 'return_requests'].includes(
          state
        )
      ) {
        return errorResponse('Invalid parcel state.', 400);
      }
      const res = await steadfastApi.getParcelsByState(creds, state, {
        page: Number(body?.page || 1),
        per_page: Number(body?.per_page || 20),
        sort: body?.sort === 'asc' ? 'asc' : 'desc',
      });
      return jsonResponse({ success: true, data: res.data, meta: res.meta });
    }

    // 9. Outcome Stats — GET /stats (Admin)
    if (action === 'stats') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can view SteadFast stats.', 403);
      }
      const res = await steadfastApi.getStats(creds, {
        from: body?.from ? String(body.from) : undefined,
        to: body?.to ? String(body.to) : undefined,
      });
      return jsonResponse({ success: true, data: res });
    }

    // 10. Create Pickup Request — POST /create_pickup_request (Admin)
    if (action === 'create_pickup_request') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can request rider pickup.', 403);
      }
      const res = await steadfastApi.createPickupRequest(creds, {
        address_id: Number(body?.address_id),
        police_station_id: Number(body?.police_station_id),
        address: String(body?.address || '').trim(),
        contact_number: String(body?.contact_number || '').trim(),
        note: body?.note ? String(body.note).trim() : undefined,
        estim_qty: body?.estim_qty ? Number(body.estim_qty) : undefined,
      });
      return jsonResponse({ success: true, message: res.message, data: res.data }, 201);
    }

    // 11. Create Return Request — POST /create_return_request (Admin)
    if (action === 'create_return_request') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can create return requests.', 403);
      }
      const res = await steadfastApi.createReturnRequest(creds, {
        consignment_id: body?.consignment_id ? Number(body.consignment_id) : undefined,
        invoice: body?.invoice ? String(body.invoice).trim() : undefined,
        tracking_code: body?.tracking_code ? String(body.tracking_code).trim() : undefined,
        reason: body?.reason ? String(body.reason).trim().slice(0, 500) : undefined,
      });
      return jsonResponse({ success: true, data: res }, 201);
    }

    // 12. List Return Requests — GET /get_return_requests (Admin)
    if (action === 'get_return_requests') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can view return requests.', 403);
      }
      const res = await steadfastApi.getReturnRequests(creds, Number(body?.page || 1));
      return jsonResponse({ success: true, data: res });
    }

    // 13. Single Return Request — GET /get_return_request/{id} (Admin)
    if (action === 'get_return_request') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can view return requests.', 403);
      }
      const res = await steadfastApi.getReturnRequest(creds, body?.id);
      return jsonResponse({ success: true, data: res });
    }

    // 14. Current Balance — GET /get_balance (Admin Only)
    if (action === 'get_balance') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can view SteadFast account balance.', 403);
      }
      const result = await steadfastApi.getBalance(creds);
      return jsonResponse({
        success: true,
        current_balance: result.current_balance,
      });
    }

    // 15. Payouts List — GET /payments (Admin Only)
    if (action === 'get_payments') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can view payouts.', 403);
      }
      const res = await steadfastApi.getPayments(creds, {
        sort: body?.sort === 'asc' ? 'asc' : 'desc',
        page: Number(body?.page || 1),
      });
      return jsonResponse({ success: true, payments: res.payments || [] });
    }

    // 16. Single Payout Detail — GET /payments/{payment_id} (Admin Only)
    if (action === 'get_payment_detail') {
      if (auth.user.role !== 'admin') {
        return errorResponse('Only Admin can view payout details.', 403);
      }
      const res = await steadfastApi.getPaymentDetail(creds, body?.paymentId);
      return jsonResponse({ success: true, data: res });
    }

    // 17. Police Stations (Thanas) — GET /police_stations
    if (action === 'police_stations') {
      const res = await steadfastApi.getPoliceStations(creds);
      return jsonResponse({ success: true, data: res });
    }

    // 18. NEW Fraud Check — GET /fraud_check/score/{phone} (All Authenticated Users)
    if (action === 'fraud_check') {
      const phone = String(body?.phone || '').trim();
      if (!phone) return errorResponse('Phone number is required.', 400);
      const result = await steadfastApi.fraudCheckScore(creds, phone);
      return jsonResponse({
        success: true,
        data: result,
      });
    }

    return errorResponse(`Unknown SteadFast action: "${action}"`, 400);
  } catch (err: any) {
    if (err instanceof SteadFastApiError) {
      return jsonResponse(
        {
          success: false,
          error: err.message,
          code: err.code,
          retryable: err.retryable,
          errors: err.errors,
        },
        err.status >= 400 && err.status < 600 ? err.status : 500
      );
    }
    return errorResponse(err?.message || 'SteadFast API request failed.', 500);
  }
}
