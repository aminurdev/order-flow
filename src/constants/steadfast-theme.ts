import { TextStyle } from 'react-native';
import { Easing, cubicBezier } from 'react-native-reanimated';
import { SteadFastDeliveryStatus } from '@/types/models';

/**
 * Single visual source of truth for the SteadFast theme.
 * Palette & patterns derived from the SteadFast merchant & rider design system:
 * - Signature Emerald Green (#00A87E) + Deep Forest Wallet (#064E3B) + Soft Mint (#E6F7F2)
 * - Clean neutral canvas (#F4F7F6) with crisp white hairline-bordered cards (#FFFFFF / #E6EEEC)
 * - Strict 4/8pt spacing grid, continuous corner radii, tabular numerals, and UI-thread motion curves
 */
export const SteadfastTheme = {
  // Brand Emerald Accents
  primary: '#00A87E',
  primaryDark: '#008A68',
  primaryPressed: '#007C5D',
  primaryBanner: '#0B7B5E',
  primaryDeep: '#064E3B',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E6F7F2',
  primaryContainerSoft: '#F0FBF7',
  primaryBorder: '#A7E8D5',
  onPrimaryContainer: '#046C52',
  primaryTint08: 'rgba(0, 168, 126, 0.08)',
  primaryBorder18: 'rgba(0, 168, 126, 0.22)',

  // Neutral Surfaces (60% Base)
  background: '#F4F7F6',
  canvas: '#F4F7F6',
  surface: '#FFFFFF',
  surfaceSubtle: '#F8FAFB',
  surfaceVariant: '#EDF2F0',
  surfaceContainer: '#F1F5F4',
  surfaceContainerHigh: '#E4ECE9',

  // Typography Ink (30% Hierarchy)
  onSurface: '#0F172A',
  onSurfaceVariant: '#475569',
  muted: '#7B8A97',

  // Hairlines & Borders
  outline: '#D5E0DD',
  outlineVariant: '#E5EEEC',
  divider: '#ECF2F0',

  // Semantic Status Tokens (Steadfast bordered-pill palette)
  success: '#059669',
  successContainer: '#ECFDF5',
  successBorder: '#A7F3D0',
  onSuccessContainer: '#065F46',

  info: '#2563EB',
  infoContainer: '#EFF6FF',
  infoBorder: '#BFDBFE',
  onInfoContainer: '#1D4ED8',

  warning: '#D97706',
  warningContainer: '#FFFBEB',
  warningBorder: '#FDE68A',
  onWarningContainer: '#92400E',

  noteBg: '#FEF3C7',
  noteBorder: '#FDE68A',
  noteLabel: '#92400E',

  error: '#DC2626',
  errorContainer: '#FEF2F2',
  errorBorder: '#FECACA',
  onErrorContainer: '#991B1B',

  purple: '#7C3AED',
  purpleContainer: '#F5F3FF',
  purpleBorder: '#DDD6FE',

  teal: '#0D9488',
  tealContainer: '#F0FDFA',
  tealBorder: '#99F6E4',

  // 4/8-point Spacing Grid
  space: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
  },

  // Continuous Corner Radii
  radius: {
    xs: 8,
    sm: 10,
    md: 14,
    lg: 16,
    xl: 22,
    pill: 9999,
  },

  // Tinted CSS boxShadow tokens
  shadows: {
    subtle: '0 1px 3px rgba(6, 78, 59, 0.05)',
    card: '0 2px 8px rgba(15, 23, 42, 0.05)',
    raised: '0 6px 18px rgba(0, 168, 126, 0.22)',
    fab: '0 8px 20px rgba(0, 168, 126, 0.34)',
    toast: '0 10px 28px rgba(6, 78, 59, 0.24)',
    tabBar: '0 -4px 16px rgba(15, 23, 42, 0.05)',
  },

  // Motion Tokens (expo-animation curves & durations)
  motion: {
    press: 120,
    fast: 160,
    base: 220,
    sheet: 280,
  },

  // Disciplined Typography Ramp
  type: {
    title: {
      fontSize: 22,
      fontWeight: '700',
      lineHeight: 28,
      letterSpacing: -0.35,
      color: '#0F172A',
    },
    headline: {
      fontSize: 16,
      fontWeight: '600',
      lineHeight: 22,
      color: '#0F172A',
    },
    body: {
      fontSize: 14.5,
      fontWeight: '400',
      lineHeight: 21,
      color: '#0F172A',
    },
    caption: {
      fontSize: 12.5,
      fontWeight: '500',
      lineHeight: 17,
      color: '#475569',
    },
  } as Record<'title' | 'headline' | 'body' | 'caption', TextStyle>,

  tabularNums: {
    fontVariant: ['tabular-nums'],
  } as TextStyle,
} as const;

// Shared Reanimated easing curves (expo-animation §5)
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
export const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
export const CSS_EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);

export interface DeliveryStatusMeta {
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  bg: string;
  border: string;
  icon: string;
}

export const DELIVERY_STATUS_META: Record<SteadFastDeliveryStatus, DeliveryStatusMeta> = {
  in_review: {
    label: 'In Review',
    shortLabel: 'In Review',
    description: 'Just created and awaiting SteadFast approval.',
    color: SteadfastTheme.info,
    bg: SteadfastTheme.infoContainer,
    border: SteadfastTheme.infoBorder,
    icon: 'schedule',
  },
  pending: {
    label: 'In Transit',
    shortLabel: 'In Transit',
    description: 'Booked and with SteadFast. Out for delivery soon.',
    color: SteadfastTheme.primaryDark,
    bg: SteadfastTheme.primaryContainer,
    border: SteadfastTheme.primaryBorder,
    icon: 'local-shipping',
  },
  hold: {
    label: 'On Hold',
    shortLabel: 'Hold',
    description: 'Held — usually an address or payment question. Contact support.',
    color: SteadfastTheme.warning,
    bg: SteadfastTheme.warningContainer,
    border: SteadfastTheme.warningBorder,
    icon: 'pause-circle-filled',
  },
  delivered_approval_pending: {
    label: 'Delivered (Pending)',
    shortLabel: 'Delivered*',
    description: 'Rider marked delivered; awaiting accounts confirmation.',
    color: SteadfastTheme.teal,
    bg: SteadfastTheme.tealContainer,
    border: SteadfastTheme.tealBorder,
    icon: 'fact-check',
  },
  partial_delivered_approval_pending: {
    label: 'Partial (Pending)',
    shortLabel: 'Partial*',
    description: 'Rider marked partially delivered; awaiting confirmation.',
    color: SteadfastTheme.warning,
    bg: SteadfastTheme.warningContainer,
    border: SteadfastTheme.warningBorder,
    icon: 'rule',
  },
  cancelled_approval_pending: {
    label: 'Cancelled (Pending)',
    shortLabel: 'Cancel*',
    description: 'Rider marked cancelled; awaiting confirmation.',
    color: SteadfastTheme.error,
    bg: SteadfastTheme.errorContainer,
    border: SteadfastTheme.errorBorder,
    icon: 'cancel-schedule-send',
  },
  unknown_approval_pending: {
    label: 'Unknown (Pending)',
    shortLabel: 'Unknown*',
    description: 'Awaiting confirmation; contact SteadFast support.',
    color: SteadfastTheme.purple,
    bg: SteadfastTheme.purpleContainer,
    border: SteadfastTheme.purpleBorder,
    icon: 'help-outline',
  },
  delivered: {
    label: 'Delivered',
    shortLabel: 'Delivered',
    description: 'Delivered and confirmed. COD is now owed to you.',
    color: SteadfastTheme.success,
    bg: SteadfastTheme.successContainer,
    border: SteadfastTheme.successBorder,
    icon: 'check-circle',
  },
  partial_delivered: {
    label: 'Partial Delivered',
    shortLabel: 'Partial',
    description: 'Part of the order was delivered and confirmed.',
    color: SteadfastTheme.warning,
    bg: SteadfastTheme.warningContainer,
    border: SteadfastTheme.warningBorder,
    icon: 'pie-chart',
  },
  cancelled: {
    label: 'Cancelled',
    shortLabel: 'Cancelled',
    description: 'Not delivered and confirmed. Parcel returns to you.',
    color: SteadfastTheme.error,
    bg: SteadfastTheme.errorContainer,
    border: SteadfastTheme.errorBorder,
    icon: 'cancel',
  },
  exceptional: {
    label: 'Exceptional',
    shortLabel: 'Exceptional',
    description: 'Lost, damaged, or off normal path. Contact SteadFast support.',
    color: SteadfastTheme.error,
    bg: SteadfastTheme.errorContainer,
    border: SteadfastTheme.errorBorder,
    icon: 'report-problem',
  },
  unknown: {
    label: 'Unknown',
    shortLabel: 'Unknown',
    description: 'Unrecognised status. Contact SteadFast support.',
    color: SteadfastTheme.muted,
    bg: SteadfastTheme.surfaceVariant,
    border: SteadfastTheme.outline,
    icon: 'help',
  },
  partial_delivered_return_proccessing: {
    label: 'Partial Return Prep',
    shortLabel: 'Return Prep',
    description: 'Part delivered; the rest is being prepared for return.',
    color: SteadfastTheme.purple,
    bg: SteadfastTheme.purpleContainer,
    border: SteadfastTheme.purpleBorder,
    icon: 'assignment-return',
  },
  partial_delivered_return_rider_assigned: {
    label: 'Partial Returning',
    shortLabel: 'Returning',
    description: 'Part delivered; a rider is bringing the rest back.',
    color: SteadfastTheme.purple,
    bg: SteadfastTheme.purpleContainer,
    border: SteadfastTheme.purpleBorder,
    icon: 'two-wheeler',
  },
  partial_delivered_return_received: {
    label: 'Partial Returned',
    shortLabel: 'Returned',
    description: 'Part delivered; you have received the remaining items back.',
    color: SteadfastTheme.teal,
    bg: SteadfastTheme.tealContainer,
    border: SteadfastTheme.tealBorder,
    icon: 'inventory',
  },
  cancelled_return_proccessing: {
    label: 'Return Processing',
    shortLabel: 'Return Prep',
    description: 'Cancelled; parcel is being prepared for return.',
    color: SteadfastTheme.error,
    bg: SteadfastTheme.errorContainer,
    border: SteadfastTheme.errorBorder,
    icon: 'assignment-return',
  },
  cancelled_return_rider_assigned: {
    label: 'Return Rider Assigned',
    shortLabel: 'Returning',
    description: 'Cancelled; a rider is bringing the parcel back to you.',
    color: SteadfastTheme.purple,
    bg: SteadfastTheme.purpleContainer,
    border: SteadfastTheme.purpleBorder,
    icon: 'two-wheeler',
  },
  cancelled_return_received: {
    label: 'Return Received',
    shortLabel: 'Returned',
    description: 'Cancelled; you have received the parcel back.',
    color: SteadfastTheme.teal,
    bg: SteadfastTheme.tealContainer,
    border: SteadfastTheme.tealBorder,
    icon: 'inventory',
  },
};

export function getDeliveryStatusMeta(
  status: SteadFastDeliveryStatus | null | undefined
): DeliveryStatusMeta {
  if (!status || !(status in DELIVERY_STATUS_META)) {
    return {
      label: 'Pending Placement',
      shortLabel: 'Pending',
      description: 'Saved internally. Waiting for Admin to place on SteadFast.',
      color: SteadfastTheme.warning,
      bg: SteadfastTheme.warningContainer,
      border: SteadfastTheme.warningBorder,
      icon: 'hourglass-empty',
    };
  }
  return DELIVERY_STATUS_META[status];
}

export function formatBDT(amount: number | string | undefined | null): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '৳0';
  return `৳${num.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`;
}

export function formatRelativeTime(isoDate: string | null | undefined, nowMs = Date.now()): string {
  if (!isoDate) return '';
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return '';

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'Just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return diffMin === 1 ? '1 minute ago' : `${diffMin} minutes ago`;
  }

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return diffHr === 1 ? '1 hour ago' : `${diffHr} hours ago`;
  }

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay} days ago`;

  const diffWeek = Math.floor(diffDay / 7);
  if (diffWeek < 5) {
    return diffWeek === 1 ? '1 week ago' : `${diffWeek} weeks ago`;
  }

  return new Date(ts).toLocaleDateString();
}
