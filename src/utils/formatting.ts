// Utility functions for formatting amounts and currencies

/**
 * Format satoshis with proper decimal representation and units
 */
export function formatSatoshis(satoshis: number, options: {
  showIcon?: boolean;
  showUnit?: boolean;
  precision?: number;
  shortForm?: boolean;
} = {}): string {
  const {
    showIcon = true,
    showUnit = true,
    precision = 8,
    shortForm = false
  } = options;

  // Convert satoshis to sBTC (divide by 100,000,000)
  const sbtc = satoshis / 100000000;

  // Format the number with appropriate precision
  let formatted: string;
  
  if (sbtc >= 1) {
    // Show full sBTC amount for amounts >= 1
    formatted = sbtc.toFixed(Math.min(precision, 8)).replace(/\.?0+$/, '');
  } else if (sbtc >= 0.001) {
    // Show in sBTC for amounts >= 0.001
    formatted = sbtc.toFixed(Math.min(precision, 8)).replace(/\.?0+$/, '');
  } else {
    // Show in satoshis for very small amounts
    if (shortForm) {
      formatted = `${satoshis.toLocaleString()} sats`;
    } else {
      formatted = `${satoshis.toLocaleString()} satoshis`;
    }
    return showIcon ? `₿ ${formatted}` : formatted;
  }

  // Build the display string
  let display = formatted;
  
  if (showUnit) {
    display += ' sBTC';
  }
  
  if (showIcon) {
    display = `₿ ${display}`;
  }
  
  return display;
}

/**
 * Format satoshis for dashboard display with comparison
 */
export function formatPaymentAmount(expected: number, received?: number, options: {
  showIcon?: boolean;
  showComparison?: boolean;
} = {}): string {
  const { showIcon = true, showComparison = true } = options;
  
  const expectedFormatted = formatSatoshis(expected, { showIcon, precision: 8 });
  
  if (!received || !showComparison) {
    return expectedFormatted;
  }
  
  const receivedFormatted = formatSatoshis(received, { showIcon: false, precision: 8 });
  
  if (received === expected) {
    return expectedFormatted;
  } else if (received > expected) {
    const overpayment = received - expected;
    const overpaymentFormatted = formatSatoshis(overpayment, { showIcon: false, precision: 8 });
    return `${receivedFormatted} (expected ${expectedFormatted.replace('₿ ', '')}, +${overpaymentFormatted} extra)`;
  } else {
    // This shouldn't happen with our validation, but handle it
    return `${receivedFormatted} (expected ${expectedFormatted.replace('₿ ', '')})`;
  }
}

/**
 * Format balance for display
 */
export function formatBalance(satoshis: number, options: {
  showIcon?: boolean;
  showUnit?: boolean;
  compact?: boolean;
} = {}): string {
  const { showIcon = true, showUnit = true, compact = false } = options;
  
  if (compact && satoshis >= 100000000) { // >= 1 sBTC
    const sbtc = satoshis / 100000000;
    let formatted = sbtc.toFixed(2).replace(/\.?0+$/, '');
    
    if (showUnit) formatted += ' sBTC';
    if (showIcon) formatted = `₿ ${formatted}`;
    
    return formatted;
  }
  
  return formatSatoshis(satoshis, { showIcon, showUnit, precision: 8 });
}

/**
 * Get appropriate currency icon
 */
export function getCurrencyIcon(currency: string): string {
  switch (currency.toLowerCase()) {
    case 'sbtc':
      return '₿';
    case 'btc':
      return '₿';
    case 'sat':
    case 'sats':
    case 'satoshi':
    case 'satoshis':
      return '⚡'; // Lightning bolt for satoshis
    default:
      return '💰';
  }
}

/**
 * Format for API responses (keep numbers as is, but provide formatted display)
 */
export interface FormattedAmount {
  raw: number;
  formatted: string;
  display: string;
  unit: string;
  icon: string;
}

export function formatAmountForAPI(satoshis: number): FormattedAmount {
  return {
    raw: satoshis,
    formatted: formatSatoshis(satoshis, { showIcon: false, showUnit: false }),
    display: formatSatoshis(satoshis, { showIcon: true, showUnit: true }),
    unit: 'sBTC',
    icon: '₿'
  };
}