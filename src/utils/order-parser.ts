import { LineFieldKey, OrderProductItem, Product } from '@/types/models';

export interface ParsedOrderDraft {
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  cod_amount: number;
  manualProductText: string;
  matchedProducts: OrderProductItem[];
  note: string;
  invoice?: string;
  rawBlock: string;
  warnings: string[];
  isValid: boolean;
}

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toEnglishDigits(input: string): string {
  return input.replace(/[০-৯]/g, (ch) => BENGALI_DIGITS[ch] ?? ch);
}

export function extractPhone(raw: string): string | null {
  const normalized = toEnglishDigits(raw);
  const match = normalized.match(/(?:\+?88)?\s*(01[3-9][\s\-]?\d{2,4}[\s\-]?\d{4,6})/);
  if (!match) return null;
  const digits = match[1].replace(/\D/g, '');
  if (digits.length === 11) return digits;
  return null;
}

export function extractCodAmount(raw: string): number | null {
  const normalized = toEnglishDigits(raw).replace(/,/g, '');
  // Avoid matching phone numbers
  if (extractPhone(normalized)) {
    const withoutPhone = normalized.replace(/(?:\+?88)?\s*01[3-9][\s\-]?\d{2,4}[\s\-]?\d{4,6}/g, '');
    const m = withoutPhone.match(/(?:৳|tk|bdt|taka)?\s*(\d+(?:\.\d{1,2})?)\s*(?:tk|bdt|taka|৳)?/i);
    return m ? Number(m[1]) : null;
  }
  const m = normalized.match(/(?:৳|tk|bdt|taka)?\s*(\d+(?:\.\d{1,2})?)\s*(?:tk|bdt|taka|৳)?/i);
  if (!m) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) && val >= 0 ? val : null;
}

function isPureAmountLine(raw: string): boolean {
  const normalized = toEnglishDigits(raw).trim().replace(/,/g, '');
  return /^(?:(?:cod|amount|total|price|bill|tk|bdt|৳|টাকা|দাম|বিল)\s*[:=-]?\s*)?(?:৳|tk|bdt)?\s*\d+(?:\.\d{1,2})?\s*(?:tk|bdt|taka|৳|টাকা)?$/i.test(
    normalized
  );
}

function detectLabel(line: string): { key: string; value: string } | null {
  const match = line.match(
    /^\s*(name|customer|recipient|নাম|phone|mobile|cell|contact|call|ফোন|মোবাইল|নাম্বার|address|addr|location|ঠিকানা|cod|amount|price|total|bill|টাকা|দাম|বিল|product|products|item|items|প্রোডাক্ট|পণ্য|note|notes|instruction|delivery|নোট|invoice|inv|ইনভয়েস)\s*[:=\-–—]\s*(.+)$/i
  );
  if (!match) return null;
  const rawKey = match[1].toLowerCase();
  const value = match[2].trim();

  if (['name', 'customer', 'recipient', 'নাম'].includes(rawKey)) {
    return { key: 'recipient_name', value };
  }
  if (['phone', 'mobile', 'cell', 'contact', 'call', 'ফোন', 'মোবাইল', 'নাম্বার'].includes(rawKey)) {
    return { key: 'recipient_phone', value };
  }
  if (['address', 'addr', 'location', 'ঠিকানা'].includes(rawKey)) {
    return { key: 'recipient_address', value };
  }
  if (['cod', 'amount', 'price', 'total', 'bill', 'টাকা', 'দাম', 'বিল'].includes(rawKey)) {
    return { key: 'cod_amount', value };
  }
  if (['product', 'products', 'item', 'items', 'প্রোডাক্ট', 'পণ্য'].includes(rawKey)) {
    return { key: 'product', value };
  }
  if (['note', 'notes', 'instruction', 'delivery', 'নোট'].includes(rawKey)) {
    return { key: 'note', value };
  }
  if (['invoice', 'inv', 'ইনভয়েস'].includes(rawKey)) {
    return { key: 'invoice', value };
  }
  return null;
}

function matchProductsFromText(text: string, catalog: Product[]): OrderProductItem[] {
  if (!text.trim() || catalog.length === 0) return [];
  const lower = text.toLowerCase();
  const matched: OrderProductItem[] = [];
  for (const prod of catalog) {
    if (!prod.active) continue;
    const byName = prod.name.length >= 3 && lower.includes(prod.name.toLowerCase());
    const bySku = prod.sku && prod.sku.length >= 3 && lower.includes(prod.sku.toLowerCase());
    if (byName || bySku) {
      matched.push({
        productId: prod._id,
        name: prod.name,
        price: prod.price,
        quantity: 1,
      });
    }
  }
  return matched;
}

export function generateInvoiceId(prefix = 'ORD'): string {
  const cleanPrefix = (prefix || 'ORD').replace(/[^a-zA-Z0-9_-]/g, '') || 'ORD';
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${cleanPrefix}-${yy}${mm}${dd}-${rand}`;
}

export function parseSingleBlock(
  block: string,
  lineOrder: LineFieldKey[] = [
    'recipient_name',
    'recipient_phone',
    'recipient_address',
    'cod_amount',
    'product_or_note',
  ],
  catalog: Product[] = []
): ParsedOrderDraft {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let recipient_name = '';
  let recipient_phone = '';
  let recipient_address = '';
  let cod_amount: number | null = null;
  let manualProductText = '';
  let note = '';
  let invoice: string | undefined;

  const unlabeledLines: string[] = [];

  // Pass 1: Extract explicitly labeled lines
  for (const line of lines) {
    const labeled = detectLabel(line);
    if (labeled) {
      switch (labeled.key) {
        case 'recipient_name':
          recipient_name = labeled.value;
          break;
        case 'recipient_phone':
          recipient_phone = extractPhone(labeled.value) || toEnglishDigits(labeled.value).replace(/\D/g, '');
          break;
        case 'recipient_address':
          recipient_address = recipient_address
            ? `${recipient_address}, ${labeled.value}`
            : labeled.value;
          break;
        case 'cod_amount': {
          const parsed = extractCodAmount(labeled.value);
          if (parsed !== null) cod_amount = parsed;
          break;
        }
        case 'product':
          manualProductText = manualProductText
            ? `${manualProductText}, ${labeled.value}`
            : labeled.value;
          break;
        case 'note':
          note = note ? `${note} | ${labeled.value}` : labeled.value;
          break;
        case 'invoice':
          invoice = labeled.value.replace(/[^a-zA-Z0-9_-]/g, '');
          break;
      }
    } else {
      unlabeledLines.push(line);
    }
  }

  // Pass 2: Smart detection on unlabeled lines (phone & pure amount first)
  const remaining: string[] = [];
  for (const line of unlabeledLines) {
    if (!recipient_phone) {
      const phone = extractPhone(line);
      if (phone) {
        recipient_phone = phone;
        // If there is leftover text on the same line (e.g. "John Smith 01712345678"), preserve it
        const leftover = toEnglishDigits(line)
          .replace(/(?:\+?88)?\s*01[3-9][\s\-]?\d{2,4}[\s\-]?\d{4,6}/g, '')
          .replace(/^[,|\-–—\s]+|[,|\-–—\s]+$/g, '')
          .trim();
        if (leftover && !recipient_name && leftover.length <= 50) {
          recipient_name = leftover;
        }
        continue;
      }
    }
    if (cod_amount === null && isPureAmountLine(line)) {
      const amt = extractCodAmount(line);
      if (amt !== null) {
        cod_amount = amt;
        continue;
      }
    }
    remaining.push(line);
  }

  // Pass 3: Assign remaining unlabeled lines following user's configured line order
  const pendingFields = lineOrder.filter((f) => {
    if (f === 'recipient_name') return !recipient_name;
    if (f === 'recipient_phone') return !recipient_phone;
    if (f === 'recipient_address') return !recipient_address;
    if (f === 'cod_amount') return cod_amount === null;
    return true;
  });

  for (const line of remaining) {
    const nextField = pendingFields.shift();
    if (!nextField || nextField === 'product_or_note') {
      if (!manualProductText) {
        manualProductText = line;
      } else {
        note = note ? `${note} | ${line}` : line;
      }
    } else if (nextField === 'recipient_name') {
      recipient_name = line;
    } else if (nextField === 'recipient_phone') {
      recipient_phone = extractPhone(line) || toEnglishDigits(line).replace(/\D/g, '');
    } else if (nextField === 'recipient_address') {
      recipient_address = line;
    } else if (nextField === 'cod_amount') {
      const amt = extractCodAmount(line);
      if (amt !== null) {
        cod_amount = amt;
      } else if (!recipient_address) {
        recipient_address = line;
      } else {
        manualProductText = manualProductText ? `${manualProductText}, ${line}` : line;
      }
    }
  }

  const matchedProducts = matchProductsFromText(
    `${manualProductText} ${note} ${block}`,
    catalog
  );

  // If COD wasn't given but products matched, suggest product sum
  const finalCod =
    cod_amount !== null
      ? cod_amount
      : matchedProducts.reduce((sum, p) => sum + p.price * p.quantity, 0);

  const warnings: string[] = [];
  if (!recipient_name.trim()) warnings.push('Missing recipient name');
  if (recipient_name.length > 100) warnings.push('Name exceeds 100 chars');
  if (!/^01\d{9}$/.test(recipient_phone)) warnings.push('Phone must be 11 digits starting with 01');
  if (!recipient_address.trim()) warnings.push('Missing delivery address');
  if (recipient_address.length > 490) warnings.push('Address exceeds 490 chars');
  if (finalCod < 0 || finalCod > 1_000_000) warnings.push('COD must be 0–1,000,000');

  return {
    recipient_name: recipient_name.trim(),
    recipient_phone,
    recipient_address: recipient_address.trim(),
    cod_amount: finalCod,
    manualProductText: manualProductText.trim(),
    matchedProducts,
    note: note.trim(),
    invoice,
    rawBlock: block,
    warnings,
    isValid:
      Boolean(recipient_name.trim()) &&
      /^01\d{9}$/.test(recipient_phone) &&
      Boolean(recipient_address.trim()) &&
      finalCod >= 0 &&
      finalCod <= 1_000_000,
  };
}

/**
 * Parses one or multiple pasted orders separated by blank lines or '---'.
 */
export function parseLineByLineOrders(
  rawText: string,
  lineOrder?: LineFieldKey[],
  catalog: Product[] = []
): ParsedOrderDraft[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const blocks = trimmed
    .split(/\r?\n\s*(?:---+|\r?\n)\s*/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((b) => parseSingleBlock(b, lineOrder, catalog));
}
