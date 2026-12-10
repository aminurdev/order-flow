import { errorResponse, jsonResponse } from '@/server/auth';
import { dbStore, generateId } from '@/server/db';
import { authenticateRequest } from '@/server/session';
import { normalizeBdPhone } from '@/server/steadfast';
import { Order, OrderProductItem, OrderSource } from '@/types/models';
import { generateInvoiceId } from '@/utils/order-parser';

function sanitizeProducts(items: unknown): OrderProductItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((p: any) => ({
      productId: String(p?.productId || ''),
      name: String(p?.name || '').trim(),
      price: Math.max(0, Number(p?.price ?? 0) || 0),
      quantity: Math.max(1, Number(p?.quantity ?? 1) || 1),
    }))
    .filter((p) => p.name.length > 0);
}

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) {
      const order = await dbStore.findOrderById(id);
      if (!order) return errorResponse('Order not found.', 404);
      return jsonResponse({ success: true, data: order });
    }

    const status = url.searchParams.get('status') || 'all';
    const search = url.searchParams.get('search') || '';
    const mine = url.searchParams.get('mine') === 'true';

    const orders = await dbStore.listOrders({
      status,
      search,
      createdBy: mine ? auth.user._id : undefined,
    });

    return jsonResponse({ success: true, data: orders });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to load orders.', 500);
  }
}

export async function POST(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const rawList = Array.isArray(body?.orders) ? body.orders : [body];
    if (rawList.length === 0) {
      return errorResponse('At least one order is required.', 400);
    }

    const settings = await dbStore.getSettings();
    const now = new Date().toISOString();
    const toCreate: Order[] = [];

    for (const item of rawList) {
      const recipient_name = String(item?.recipient_name || '').trim();
      const recipient_phone = normalizeBdPhone(String(item?.recipient_phone || ''));
      const recipient_address = String(item?.recipient_address || '').trim();
      const cod_amount = Number(item?.cod_amount ?? 0);

      if (!recipient_name) {
        return errorResponse('Recipient name is required.', 400);
      }
      if (!/^01\d{9}$/.test(recipient_phone)) {
        return errorResponse(
          `Recipient phone must be 11 digits starting with 01 (got "${item?.recipient_phone || ''}").`,
          400
        );
      }
      if (!recipient_address) {
        return errorResponse('Recipient address is required.', 400);
      }
      if (Number.isNaN(cod_amount) || cod_amount < 0 || cod_amount > 1_000_000) {
        return errorResponse('COD amount must be between 0 and 1,000,000 BDT.', 400);
      }

      let invoice = String(item?.invoice || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '');
      if (!invoice) {
        invoice = generateInvoiceId(settings.invoicePrefix || 'ORD');
      }

      // Ensure unique invoice
      const existing = await dbStore.findOrderByInvoice(invoice);
      if (existing || toCreate.some((o) => o.invoice === invoice)) {
        invoice = `${invoice}-${Math.floor(10 + Math.random() * 89)}`;
      }

      const source: OrderSource =
        item?.source === 'call' || item?.source === 'message' ? item.source : 'other';

      const altPhone = item?.alternative_phone
        ? normalizeBdPhone(String(item.alternative_phone))
        : '';

      toCreate.push({
        _id: generateId(),
        invoice,
        recipient_name: recipient_name.slice(0, 100),
        recipient_phone,
        alternative_phone: /^01\d{9}$/.test(altPhone) ? altPhone : undefined,
        recipient_email: item?.recipient_email
          ? String(item.recipient_email).trim()
          : undefined,
        recipient_address: recipient_address.slice(0, 490),
        cod_amount,
        delivery_type: item?.delivery_type === 1 ? 1 : 0,
        exchange: Boolean(item?.exchange),
        products: sanitizeProducts(item?.products),
        manualProductText: String(item?.manualProductText || '').trim(),
        note: String(item?.note || '').trim().slice(0, 480),
        rawInput: item?.rawInput ? String(item.rawInput) : undefined,
        source,
        status: 'pending',
        consignment_id: null,
        tracking_code: null,
        tracking_link: null,
        delivery_status: null,
        service_alert: null,
        placedAt: null,
        placedBy: null,
        placedByName: null,
        createdBy: auth.user._id,
        createdByName: auth.user.name,
        createdAt: now,
        updatedAt: now,
      });
    }

    const created = await dbStore.createOrders(toCreate);
    return jsonResponse(
      {
        success: true,
        data: created.length === 1 && !Array.isArray(body?.orders) ? created[0] : created,
        count: created.length,
      },
      201
    );
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to create order.', 500);
  }
}

export async function PATCH(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    if (!id) return errorResponse('Order id is required.', 400);

    const existing = await dbStore.findOrderById(id);
    if (!existing) return errorResponse('Order not found.', 404);

    // Core business rule: Once placed by Admin, regular Users CANNOT edit!
    if (existing.status === 'placed' && auth.user.role !== 'admin') {
      return errorResponse(
        'This order has already been placed by Admin and cannot be edited by staff.',
        403
      );
    }

    const patch: Partial<Order> = { updatedAt: new Date().toISOString() };

    if (typeof body.recipient_name === 'string') {
      const name = body.recipient_name.trim();
      if (!name) return errorResponse('Recipient name cannot be empty.', 400);
      patch.recipient_name = name.slice(0, 100);
    }
    if (typeof body.recipient_phone === 'string') {
      const phone = normalizeBdPhone(body.recipient_phone);
      if (!/^01\d{9}$/.test(phone)) {
        return errorResponse('Recipient phone must be 11 digits starting with 01.', 400);
      }
      patch.recipient_phone = phone;
    }
    if (typeof body.alternative_phone === 'string') {
      const alt = normalizeBdPhone(body.alternative_phone);
      patch.alternative_phone = /^01\d{9}$/.test(alt) ? alt : '';
    }
    if (typeof body.recipient_email === 'string') {
      patch.recipient_email = body.recipient_email.trim();
    }
    if (body.delivery_type === 0 || body.delivery_type === 1) {
      patch.delivery_type = body.delivery_type;
    }
    if (typeof body.exchange === 'boolean') {
      patch.exchange = body.exchange;
    }
    if (typeof body.recipient_address === 'string') {
      const address = body.recipient_address.trim();
      if (!address) return errorResponse('Recipient address cannot be empty.', 400);
      patch.recipient_address = address.slice(0, 490);
    }
    if (body.cod_amount !== undefined) {
      const cod = Number(body.cod_amount);
      if (Number.isNaN(cod) || cod < 0 || cod > 1_000_000) {
        return errorResponse('COD amount must be between 0 and 1,000,000 BDT.', 400);
      }
      patch.cod_amount = cod;
    }
    if (typeof body.invoice === 'string' && body.invoice.trim()) {
      const cleaned = body.invoice.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      if (cleaned && cleaned !== existing.invoice) {
        const dup = await dbStore.findOrderByInvoice(cleaned);
        if (dup && dup._id !== existing._id) {
          return errorResponse('Invoice ID is already used by another order.', 409);
        }
        patch.invoice = cleaned;
      }
    }
    if (Array.isArray(body.products)) {
      patch.products = sanitizeProducts(body.products);
    }
    if (typeof body.manualProductText === 'string') {
      patch.manualProductText = body.manualProductText.trim();
    }
    if (typeof body.note === 'string') {
      patch.note = body.note.trim().slice(0, 480);
    }
    if (body.source === 'call' || body.source === 'message' || body.source === 'other') {
      patch.source = body.source;
    }

    const updated = await dbStore.updateOrder(id, patch);
    return jsonResponse({ success: true, data: updated });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to update order.', 500);
  }
}

export async function DELETE(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    if (!id) return errorResponse('Order id is required.', 400);

    const existing = await dbStore.findOrderById(id);
    if (!existing) return errorResponse('Order not found.', 404);

    // Core business rule: Once placed by Admin, regular Users CANNOT delete!
    if (existing.status === 'placed' && auth.user.role !== 'admin') {
      return errorResponse(
        'This order has already been placed by Admin and cannot be deleted by staff.',
        403
      );
    }

    await dbStore.deleteOrder(id);
    return jsonResponse({ success: true });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to delete order.', 500);
  }
}
