import {
  LineFieldKey,
  OrderProductItem,
  Product,
  RequiredOrderFieldKey,
} from '@/types/models';

export const DEFAULT_REQUIRED_ORDER_FIELDS: RequiredOrderFieldKey[] = [
  'recipient_name',
  'recipient_phone',
  'recipient_address',
];

export const REQUIRED_FIELD_META: {
  key: RequiredOrderFieldKey;
  label: string;
  hint: string;
  core?: boolean;
}[] = [
  {
    key: 'recipient_name',
    label: 'Customer Name',
    hint: 'Recipient full name (required by courier)',
    core: true,
  },
  {
    key: 'recipient_phone',
    label: 'Phone Number',
    hint: '11-digit BD mobile starting with 01',
    core: true,
  },
  {
    key: 'recipient_address',
    label: 'Delivery Address',
    hint: 'House, road, area & city',
    core: true,
  },
  {
    key: 'cod_amount',
    label: 'COD Amount (৳)',
    hint: 'Must include cash-on-delivery amount',
  },
  {
    key: 'product',
    label: 'Product / Item',
    hint: 'Must include a product name or catalog item',
  },
  {
    key: 'note',
    label: 'Delivery Note',
    hint: 'Must include a delivery instruction or note',
  },
];

export interface ParsedOrderDraft {
  recipient_name: string;
  recipient_phone: string;
  recipient_address: string;
  cod_amount: number;
  hasExplicitCod: boolean;
  manualProductText: string;
  matchedProducts: OrderProductItem[];
  note: string;
  invoice?: string;
  rawBlock: string;
  missingFields: string[];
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
  if (extractPhone(normalized)) {
    const withoutPhone = normalized.replace(
      /(?:\+?88)?\s*01[3-9][\s\-]?\d{2,4}[\s\-]?\d{4,6}/g,
      ''
    );
    const m = withoutPhone.match(
      /(?:৳|tk|bdt|taka)?\s*(\d+(?:\.\d{1,2})?)\s*(?:tk|bdt|taka|৳)?/i
    );
    return m ? Number(m[1]) : null;
  }
  const m = normalized.match(
    /(?:৳|tk|bdt|taka)?\s*(\d+(?:\.\d{1,2})?)\s*(?:tk|bdt|taka|৳)?/i
  );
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
  if (
    ['phone', 'mobile', 'cell', 'contact', 'call', 'ফোন', 'মোবাইল', 'নাম্বার'].includes(
      rawKey
    )
  ) {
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

/**
 * Splits raw pasted text cleanly into order blocks while eliminating giant
 * whitespace gaps that commonly appear in copied WhatsApp/Messenger messages.
 */
function splitIntoOrderBlocks(rawText: string): string[] {
  const cleaned = rawText
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n');

  // 1. Respect explicit `---` separators first
  const explicitSections = cleaned
    .split(/\n[ \t]*-{3,}[ \t]*\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const finalBlocks: string[] = [];

  for (const section of explicitSections) {
    const rawChunks = section
      .split(/\n[ \t]*\n+/)
      .map((chunk) =>
        chunk
          .split('\n')
          .map((line) => line.replace(/[ \t]+/g, ' ').trim())
          .filter(Boolean)
          .join('\n')
      )
      .filter(Boolean);

    if (rawChunks.length <= 1) {
      if (rawChunks[0]) finalBlocks.push(rawChunks[0]);
      continue;
    }

    // Count how many blank-line chunks actually contain a phone number
    const chunksWithPhone = rawChunks.filter((c) => extractPhone(c) !== null).length;

    // If 0 or 1 chunk has a phone number, those blank lines were just extra whitespace inside ONE order!
    if (chunksWithPhone <= 1) {
      finalBlocks.push(rawChunks.join('\n'));
      continue;
    }

    // Multiple orders separated by blank lines: merge any stray single-line chunk (no phone)
    // into its adjacent order block so stray blank lines don't create bogus empty orders.
    const merged: string[] = [];
    let pendingPrefix: string[] = [];

    for (const chunk of rawChunks) {
      const hasPhone = extractPhone(chunk) !== null;
      const lineCount = chunk.split('\n').length;

      if (!hasPhone && lineCount === 1) {
        if (merged.length === 0) {
          pendingPrefix.push(chunk);
        } else {
          // If it looks like a name label, attach to next order; otherwise append to previous order
          const labeled = detectLabel(chunk);
          if (labeled?.key === 'recipient_name') {
            pendingPrefix.push(chunk);
          } else {
            merged[merged.length - 1] = `${merged[merged.length - 1]}\n${chunk}`;
          }
        }
      } else {
        if (pendingPrefix.length > 0) {
          merged.push([...pendingPrefix, chunk].join('\n'));
          pendingPrefix = [];
        } else {
          merged.push(chunk);
        }
      }
    }

    if (pendingPrefix.length > 0) {
      if (merged.length > 0) {
        merged[merged.length - 1] = `${merged[merged.length - 1]}\n${pendingPrefix.join('\n')}`;
      } else {
        merged.push(pendingPrefix.join('\n'));
      }
    }

    finalBlocks.push(...merged);
  }

  return finalBlocks;
}

/**
 * Cleans clipboard text before inserting into the Quick Paste box:
 * trims every line, removes invisible characters and big whitespace gaps,
 * and separates multiple orders cleanly with a compact `---` divider.
 */
export function normalizePastedText(raw: string): string {
  const blocks = splitIntoOrderBlocks(raw);
  if (blocks.length === 0) return '';
  return blocks.join('\n---\n');
}

export function validateOrderFields(
  fields: {
    recipient_name: string;
    recipient_phone: string;
    recipient_address: string;
    cod_amount: number;
    hasExplicitCod?: boolean;
    productsCount?: number;
    manualProductText?: string;
    note?: string;
  },
  requiredFields: RequiredOrderFieldKey[] = DEFAULT_REQUIRED_ORDER_FIELDS
): { missingFields: string[]; warnings: string[]; isValid: boolean } {
  const req = new Set<RequiredOrderFieldKey>(
    requiredFields.length > 0 ? requiredFields : DEFAULT_REQUIRED_ORDER_FIELDS
  );

  const missingFields: string[] = [];
  const warnings: string[] = [];

  const name = fields.recipient_name.trim();
  const phone = fields.recipient_phone.trim();
  const address = fields.recipient_address.trim();
  const cod = Number(fields.cod_amount);
  const hasProducts =
    (fields.productsCount ?? 0) > 0 || Boolean(fields.manualProductText?.trim());
  const hasNote = Boolean(fields.note?.trim());

  if (req.has('recipient_name') && !name) {
    missingFields.push('Customer Name');
  } else if (name.length > 100) {
    warnings.push('Customer Name exceeds 100 characters');
  }

  if (req.has('recipient_phone')) {
    if (!phone) {
      missingFields.push('Phone Number');
    } else if (!/^01\d{9}$/.test(phone)) {
      warnings.push('Phone Number must be 11 digits starting with 01');
    }
  } else if (phone && !/^01\d{9}$/.test(phone)) {
    warnings.push('Phone Number must be 11 digits starting with 01');
  }

  if (req.has('recipient_address') && !address) {
    missingFields.push('Delivery Address');
  } else if (address.length > 490) {
    warnings.push('Delivery Address exceeds 490 characters');
  }

  if (Number.isNaN(cod) || cod < 0 || cod > 1_000_000) {
    warnings.push('COD Amount must be between 0 and 1,000,000');
  } else if (req.has('cod_amount') && fields.hasExplicitCod === false && cod <= 0) {
    missingFields.push('COD Amount');
  } else if (req.has('cod_amount') && cod <= 0) {
    missingFields.push('COD Amount');
  }

  if (req.has('product') && !hasProducts) {
    missingFields.push('Product / Item');
  }

  if (req.has('note') && !hasNote) {
    missingFields.push('Delivery Note');
  }

  return {
    missingFields,
    warnings,
    isValid: missingFields.length === 0 && warnings.length === 0,
  };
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
  catalog: Product[] = [],
  requiredFields: RequiredOrderFieldKey[] = DEFAULT_REQUIRED_ORDER_FIELDS
): ParsedOrderDraft {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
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
          recipient_phone =
            extractPhone(labeled.value) ||
            toEnglishDigits(labeled.value).replace(/\D/g, '');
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

  const hasExplicitCod = cod_amount !== null;
  const finalCod =
    cod_amount !== null
      ? cod_amount
      : matchedProducts.reduce((sum, p) => sum + p.price * p.quantity, 0);

  const validation = validateOrderFields(
    {
      recipient_name,
      recipient_phone,
      recipient_address,
      cod_amount: finalCod,
      hasExplicitCod: hasExplicitCod || matchedProducts.length > 0,
      productsCount: matchedProducts.length,
      manualProductText,
      note,
    },
    requiredFields
  );

  return {
    recipient_name: recipient_name.trim(),
    recipient_phone,
    recipient_address: recipient_address.trim(),
    cod_amount: finalCod,
    hasExplicitCod,
    manualProductText: manualProductText.trim(),
    matchedProducts,
    note: note.trim(),
    invoice,
    rawBlock: block,
    missingFields: validation.missingFields,
    warnings: validation.warnings,
    isValid: validation.isValid,
  };
}

/**
 * Parses one or multiple pasted orders separated cleanly without whitespace bloat.
 */
export function parseLineByLineOrders(
  rawText: string,
  lineOrder?: LineFieldKey[],
  catalog: Product[] = [],
  requiredFields: RequiredOrderFieldKey[] = DEFAULT_REQUIRED_ORDER_FIELDS
): ParsedOrderDraft[] {
  const blocks = splitIntoOrderBlocks(rawText);
  if (blocks.length === 0) return [];
  return blocks.map((b) => parseSingleBlock(b, lineOrder, catalog, requiredFields));
}
