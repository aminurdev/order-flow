import { TextStyle } from 'react-native';
import { SteadFastDeliveryStatus } from '@/types/models';

/**
 * Single visual source of truth combining:
 * - `expo-design-system`: 4/8pt spacing grid, continuous radii, CSS boxShadow, motion tokens
 * - `mobile-app-ui-design`: 60/30/10 Google Material 3 palette, 4-size / 2-weight type ramp, tabular-nums
 */
export const GoogleTheme = {
  // 10% Brand Accent (Google Blue)
  primary: '#1A73E8',
  primaryDark: '#1557B0',
  onPrimary: '#FFFFFF',
  primaryContainer: '#E8F0FE',
  onPrimaryContainer: '#174EA6',
  primaryTint05: 'rgba(26, 115, 232, 0.06)',
  primaryBorder05: 'rgba(26, 115, 232, 0.14)',

  secondary: '#00639B',
  secondaryContainer: '#D3E3FD',
  onSecondaryContainer: '#041E49',

  // 60% Neutral Base
  background: '#FFFFFF',
  canvas: '#F8FAFD',
  surface: '#FFFFFF',
  surfaceVariant: '#F1F3F4',
  surfaceContainer: '#F0F4F9',
  surfaceContainerHigh: '#E9EEF6',

  // 30% Text & Structural Ink (opacity hierarchy)
  onSurface: '#1F1F1F',
  onSurfaceVariant: '#5F6368',
  muted: '#80868B',

  outline: '#DADCE0',
  outlineVariant: '#ECEFF1',
  divider: '#F1F3F4',

  // Semantic Status Tokens (used sparingly for real meaning)
  success: '#137333',
  successContainer: '#E6F4EA',
  onSuccessContainer: '#0D5224',

  warning: '#B06000',
  warningContainer: '#FEF7E0',
  onWarningContainer: '#7A4100',

  error: '#D93025',
  errorContainer: '#FCE8E6',
  onErrorContainer: '#A50E0E',

  purple: '#7627BB',
  purpleContainer: '#F3E8FD',

  teal: '#007B83',
  tealContainer: '#E4F7FB',

  // Strict 4/8-point Spacing Grid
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
    sm: 12,
    md: 16,
    lg: 20,
    xl: 24,
    pill: 9999,
  },

  // CSS boxShadow (expo-native-ui / expo-design-system — never legacy RN shadow props)
  shadows: {
    subtle: '0 1px 2px rgba(26, 115, 232, 0.06)',
    card: '0 2px 8px rgba(31, 31, 31, 0.06)',
    raised: '0 6px 20px rgba(26, 115, 232, 0.14)',
    toast: '0 8px 24px rgba(15, 23, 42, 0.20)',
  },

  // Motion Tokens (expo-animation)
  motion: {
    press: 120,
    fast: 150,
    base: 240,
  },

  // Disciplined 4-Size / 2-Weight Typography Ramp (mobile-app-ui-design)
  type: {
    title: {
      fontSize: 24,
      fontWeight: '700',
      lineHeight: 32,
      letterSpacing: -0.4,
      color: '#1F1F1F',
    },
    headline: {
      fontSize: 16,
      fontWeight: '600',
      lineHeight: 22,
      color: '#1F1F1F',
    },
    body: {
      fontSize: 15,
      fontWeight: '400',
      lineHeight: 22,
      color: '#1F1F1F',
    },
    caption: {
      fontSize: 13,
      fontWeight: '400',
      lineHeight: 18,
      color: '#5F6368',
    },
  } as Record<'title' | 'headline' | 'body' | 'caption', TextStyle>,

  tabularNums: {
    fontVariant: ['tabular-nums'],
  } as TextStyle,
} as const;

export interface DeliveryStatusMeta {
  label: string;
  shortLabel: string;
  description: string;
  color: string;
  bg: string;
  icon: string;
}

export const DELIVERY_STATUS_META: Record<SteadFastDeliveryStatus, DeliveryStatusMeta> = {
  in_review: {
    label: 'In Review',
    shortLabel: 'In Review',
    description: 'Just created and awaiting SteadFast approval.',
    color: GoogleTheme.primary,
    bg: GoogleTheme.primaryContainer,
    icon: 'schedule',
  },
  pending: {
    label: 'In Transit',
    shortLabel: 'In Transit',
    description: 'Booked and with SteadFast. Not yet attempted.',
    color: GoogleTheme.secondary,
    bg: GoogleTheme.secondaryContainer,
    icon: 'local-shipping',
  },
  hold: {
    label: 'On Hold',
    shortLabel: 'Hold',
    description: 'Held — usually an address or payment question. Contact support.',
    color: GoogleTheme.warning,
    bg: GoogleTheme.warningContainer,
    icon: 'pause-circle-filled',
  },
  delivered_approval_pending: {
    label: 'Delivered (Pending)',
    shortLabel: 'Delivered*',
    description: 'Rider marked delivered; awaiting accounts confirmation.',
    color: GoogleTheme.teal,
    bg: GoogleTheme.tealContainer,
    icon: 'fact-check',
  },
  partial_delivered_approval_pending: {
    label: 'Partial (Pending)',
    shortLabel: 'Partial*',
    description: 'Rider marked partially delivered; awaiting confirmation.',
    color: GoogleTheme.warning,
    bg: GoogleTheme.warningContainer,
    icon: 'rule',
  },
  cancelled_approval_pending: {
    label: 'Cancelled (Pending)',
    shortLabel: 'Cancel*',
    description: 'Rider marked cancelled; awaiting confirmation.',
    color: GoogleTheme.error,
    bg: GoogleTheme.errorContainer,
    icon: 'cancel-schedule-send',
  },
  unknown_approval_pending: {
    label: 'Unknown (Pending)',
    shortLabel: 'Unknown*',
    description: 'Awaiting confirmation; contact SteadFast support.',
    color: GoogleTheme.purple,
    bg: GoogleTheme.purpleContainer,
    icon: 'help-outline',
  },
  delivered: {
    label: 'Delivered',
    shortLabel: 'Delivered',
    description: 'Delivered and confirmed. COD is now owed to you.',
    color: GoogleTheme.success,
    bg: GoogleTheme.successContainer,
    icon: 'check-circle',
  },
  partial_delivered: {
    label: 'Partial Delivered',
    shortLabel: 'Partial',
    description: 'Part of the order was delivered and confirmed.',
    color: GoogleTheme.warning,
    bg: GoogleTheme.warningContainer,
    icon: 'pie-chart',
  },
  cancelled: {
    label: 'Cancelled',
    shortLabel: 'Cancelled',
    description: 'Not delivered and confirmed. Parcel returns to you.',
    color: GoogleTheme.error,
    bg: GoogleTheme.errorContainer,
    icon: 'cancel',
  },
  exceptional: {
    label: 'Exceptional',
    shortLabel: 'Exceptional',
    description: 'Lost, damaged, or off normal path. Contact SteadFast support.',
    color: GoogleTheme.error,
    bg: GoogleTheme.errorContainer,
    icon: 'report-problem',
  },
  unknown: {
    label: 'Unknown',
    shortLabel: 'Unknown',
    description: 'Unrecognised status. Contact SteadFast support.',
    color: GoogleTheme.muted,
    bg: GoogleTheme.surfaceVariant,
    icon: 'help',
  },
  partial_delivered_return_proccessing: {
    label: 'Partial Return Processing',
    shortLabel: 'Return Prep',
    description: 'Part delivered; the rest is being prepared for return.',
    color: GoogleTheme.purple,
    bg: GoogleTheme.purpleContainer,
    icon: 'assignment-return',
  },
  partial_delivered_return_rider_assigned: {
    label: 'Partial Return Rider Assigned',
    shortLabel: 'Returning',
    description: 'Part delivered; a rider is bringing the rest back.',
    color: GoogleTheme.purple,
    bg: GoogleTheme.purpleContainer,
    icon: 'two-wheeler',
  },
  partial_delivered_return_received: {
    label: 'Partial Return Received',
    shortLabel: 'Returned',
    description: 'Part delivered; you have received the remaining items back.',
    color: GoogleTheme.teal,
    bg: GoogleTheme.tealContainer,
    icon: 'inventory',
  },
  cancelled_return_proccessing: {
    label: 'Return Processing',
    shortLabel: 'Return Prep',
    description: 'Cancelled; parcel is being prepared for return.',
    color: GoogleTheme.error,
    bg: GoogleTheme.errorContainer,
    icon: 'assignment-return',
  },
  cancelled_return_rider_assigned: {
    label: 'Return Rider Assigned',
    shortLabel: 'Returning',
    description: 'Cancelled; a rider is bringing the parcel back to you.',
    color: GoogleTheme.purple,
    bg: GoogleTheme.purpleContainer,
    icon: 'two-wheeler',
  },
  cancelled_return_received: {
    label: 'Return Received',
    shortLabel: 'Returned',
    description: 'Cancelled; you have received the parcel back.',
    color: GoogleTheme.teal,
    bg: GoogleTheme.tealContainer,
    icon: 'inventory',
  },
};

export function getDeliveryStatusMeta(
  status: SteadFastDeliveryStatus | null | undefined
): DeliveryStatusMeta {
  if (!status || !(status in DELIVERY_STATUS_META)) {
    return {
      label: 'Pending',
      shortLabel: 'Pending',
      description: 'Saved internally. Waiting for Admin to place on SteadFast.',
      color: GoogleTheme.warning,
      bg: GoogleTheme.warningContainer,
      icon: 'radio-button-unchecked',
    };
  }
  return DELIVERY_STATUS_META[status];
}

export function formatBDT(amount: number | string | undefined | null): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '৳0';
  return `৳${num.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`;
}
