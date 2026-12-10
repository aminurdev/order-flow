import { jsonResponse, errorResponse } from '@/server/auth';
import { dbStore } from '@/server/db';

export async function GET() {
  try {
    const health = await dbStore.getHealth();
    return jsonResponse({ success: true, data: health });
  } catch (err: any) {
    return errorResponse(err?.message || 'Health check failed', 500);
  }
}
