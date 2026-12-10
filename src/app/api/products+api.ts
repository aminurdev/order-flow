import { errorResponse, jsonResponse } from '@/server/auth';
import { dbStore, generateId } from '@/server/db';
import { authenticateRequest, requireAdminRequest } from '@/server/session';
import { Product } from '@/types/models';

export async function GET(request: Request) {
  const auth = await authenticateRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const url = new URL(request.url);
    const onlyActive = url.searchParams.get('activeOnly') === 'true';
    const products = await dbStore.listProducts(onlyActive);
    return jsonResponse({ success: true, data: products });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to load products.', 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const name = String(body?.name || '').trim();
    const sku = String(body?.sku || '').trim();
    const price = Number(body?.price ?? 0);
    const category = String(body?.category || 'General').trim() || 'General';
    const stock = Number(body?.stock ?? 0);

    if (!name) return errorResponse('Product name is required.', 400);
    if (Number.isNaN(price) || price < 0) {
      return errorResponse('Price must be 0 or greater.', 400);
    }

    const now = new Date().toISOString();
    const product: Product = {
      _id: generateId(),
      name,
      sku: sku || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      price,
      category,
      stock: Number.isNaN(stock) ? 0 : Math.max(0, stock),
      active: body?.active !== false,
      createdAt: now,
      updatedAt: now,
    };

    const created = await dbStore.createProduct(product);
    return jsonResponse({ success: true, data: created }, 201);
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to create product.', 500);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const body = await request.json();
    const id = String(body?.id || '').trim();
    if (!id) return errorResponse('Product id is required.', 400);

    const patch: Partial<Product> = { updatedAt: new Date().toISOString() };
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.sku === 'string') patch.sku = body.sku.trim();
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (Number.isNaN(price) || price < 0) {
        return errorResponse('Price must be 0 or greater.', 400);
      }
      patch.price = price;
    }
    if (typeof body.category === 'string') patch.category = body.category.trim() || 'General';
    if (body.stock !== undefined) {
      const stock = Number(body.stock);
      if (!Number.isNaN(stock)) patch.stock = Math.max(0, stock);
    }
    if (typeof body.active === 'boolean') patch.active = body.active;

    const updated = await dbStore.updateProduct(id, patch);
    if (!updated) return errorResponse('Product not found.', 404);
    return jsonResponse({ success: true, data: updated });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to update product.', 500);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdminRequest(request);
  if ('response' in auth) return auth.response;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    if (!id) return errorResponse('Product id is required.', 400);

    const deleted = await dbStore.deleteProduct(id);
    if (!deleted) return errorResponse('Product not found.', 404);
    return jsonResponse({ success: true });
  } catch (err: any) {
    return errorResponse(err?.message || 'Failed to delete product.', 500);
  }
}
