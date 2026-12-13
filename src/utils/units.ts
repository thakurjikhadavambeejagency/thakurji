import type { Product } from '../types';
import { clampNumber } from './format';

export interface DualUnitInfo {
  hasDualUnit: boolean;
  primaryUnit: string;
  secondaryUnit: string;
  conversionRate: number;
  primaryRate: number;
  secondaryRate: number;
  conversionLabel: string;
}

export function formatQtyClean(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (Number.isInteger(val)) return String(val);
  return String(Number(val.toFixed(3)));
}

export function getProductDualUnits(product: Pick<
  Product,
  'unit' | 'secondaryUnit' | 'conversionRate' | 'sellingPrice' | 'secondarySellingPrice'
>): DualUnitInfo {
  const primaryUnit = (product.unit || 'Unit').trim() || 'Unit';
  const secondaryUnit = (product.secondaryUnit || '').trim();
  const conversionRate =
    secondaryUnit &&
    secondaryUnit.toLowerCase() !== primaryUnit.toLowerCase() &&
    Number.isFinite(product.conversionRate) &&
    (product.conversionRate ?? 0) > 0
      ? Number(product.conversionRate)
      : 0;

  const hasDualUnit = Boolean(secondaryUnit && conversionRate > 0);
  const primaryRate = clampNumber(product.sellingPrice || 0, 0);
  const computedSecondaryRate = hasDualUnit
    ? product.secondarySellingPrice && product.secondarySellingPrice > 0
      ? clampNumber(product.secondarySellingPrice, 0)
      : clampNumber(primaryRate / conversionRate, 0)
    : primaryRate;

  return {
    hasDualUnit,
    primaryUnit,
    secondaryUnit: hasDualUnit ? secondaryUnit : '',
    conversionRate,
    primaryRate,
    secondaryRate: computedSecondaryRate,
    conversionLabel: hasDualUnit
      ? `1 ${primaryUnit} = ${formatQtyClean(conversionRate)} ${secondaryUnit}`
      : '',
  };
}

/**
 * Formats available stock across both primary and secondary units (e.g., "48 Bag (2,400 Kg)").
 */
export function formatDualStock(product: Product): {
  primaryText: string;
  secondaryText: string;
  conversionText: string;
} {
  const info = getProductDualUnits(product);
  const primaryText = `${formatQtyClean(product.stockQty)} ${info.primaryUnit}`;
  if (!info.hasDualUnit) {
    return { primaryText, secondaryText: '', conversionText: '' };
  }
  const totalSecondary = clampNumber(product.stockQty * info.conversionRate, 0);
  return {
    primaryText,
    secondaryText: `${formatQtyClean(totalSecondary)} ${info.secondaryUnit}`,
    conversionText: info.conversionLabel,
  };
}

/**
 * Converts a billed quantity in either primary or secondary unit into primary stock units to deduct.
 */
export function toPrimaryStockQty(
  qty: number,
  unitMode: 'primary' | 'secondary',
  product: Product
): number {
  const info = getProductDualUnits(product);
  if (unitMode === 'secondary' && info.hasDualUnit && info.conversionRate > 0) {
    return clampNumber(qty / info.conversionRate, 0);
  }
  return clampNumber(qty, 0);
}

/**
 * Returns max available quantity in the chosen billing unit.
 */
export function getAvailableQtyInUnit(
  product: Product,
  unitMode: 'primary' | 'secondary'
): number {
  const info = getProductDualUnits(product);
  if (unitMode === 'secondary' && info.hasDualUnit) {
    return clampNumber(product.stockQty * info.conversionRate, 0);
  }
  return clampNumber(product.stockQty, 0);
}

/**
 * Builds a concise pack summary for a billed line item, e.g., "100 Kg" when billing 2 Bags (1 Bag=50Kg)
 * or "0.5 Bag" when billing 25 Kg.
 */
export function formatBilledPackEquivalence(
  qty: number,
  unitMode: 'primary' | 'secondary',
  product: Product
): string {
  const info = getProductDualUnits(product);
  if (!info.hasDualUnit || qty <= 0) return '';
  if (unitMode === 'primary') {
    const secQty = clampNumber(qty * info.conversionRate, 0);
    return `${formatQtyClean(secQty)} ${info.secondaryUnit} (${info.conversionLabel})`;
  }
  const priQty = clampNumber(qty / info.conversionRate, 0);
  return `${formatQtyClean(priQty)} ${info.primaryUnit} (${info.conversionLabel})`;
}
