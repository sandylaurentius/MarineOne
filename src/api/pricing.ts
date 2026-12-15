/** Simulated pricing engine: configurable tariffs (optional volume tiers and minimum charge), key-account rate. */
import type { Customer, PricingLine, PricingQuote, Service, ServiceCode, Tariff } from '@/data/types';

export const DEFAULT_TAX_RATE = 0.11; // demo setting
export const KEY_ACCOUNT_DISCOUNT = 0.05; // demo contract rate

export interface QuoteInput {
  serviceCodes: ServiceCode[];
  boxCount?: number;
  tonnage?: number;
  tariffs: Tariff[];
  services: Service[];
  customer?: Customer;
  taxRate?: number;
  quotedAt: string;
}

/** The order must give the cargo quantity (MT): priced per MT, or the service needs it (see Service.tonnageRequired). */
export const needsTonnage = (s: Pick<Service, 'pricingUnit' | 'tonnageRequired'>) => s.pricingUnit === 'per_mt' || !!s.tonnageRequired;

export function tierFor(tariff: Tariff, qty: number) {
  return tariff.tiers.find((t) => qty >= t.min && (t.max === undefined || qty <= t.max)) ?? tariff.tiers[tariff.tiers.length - 1];
}

export function quote(input: QuoteInput): PricingQuote & { warnings: string[] } {
  const lines: PricingLine[] = [];
  const warnings: string[] = [];
  const tariffIds: string[] = [];
  for (const code of input.serviceCodes) {
    const tariff = input.tariffs.find((t) => t.serviceCode === code && t.active);
    const svc = input.services.find((s) => s.code === code);
    if (!tariff || !svc) {
      warnings.push(`No active tariff for ${code}`);
      continue;
    }
    tariffIds.push(tariff.id);
    let qty = 1;
    if (svc.pricingUnit === 'per_box') {
      qty = Math.max(0, Math.round(input.boxCount ?? 0));
      if (!qty) warnings.push(`${svc.shortName}: number of containers required for per-box pricing`);
    } else if (svc.pricingUnit === 'per_mt') {
      qty = Math.max(0, Math.round(input.tonnage ?? 0));
      if (!qty) warnings.push(`${svc.shortName}: cargo tonnage required for per-MT pricing`);
    }
    const tier = tierFor(tariff, qty);
    let amount = qty * tier.price;
    let desc = `${svc.name}`;
    if (tariff.tiers.length > 1) desc += ` – tier ${tier.min.toLocaleString('en-US')}${tier.max ? '–' + tier.max.toLocaleString('en-US') : '+'} ${tariff.unitLabel}`;
    if (tariff.minCharge && amount < tariff.minCharge && qty > 0) {
      // Show the arithmetic: the tariff line as quoted, then the top-up to the minimum charge.
      lines.push({ description: desc, qty, unit: tariff.unitLabel, unitPrice: tier.price, amount });
      const topUp = tariff.minCharge - amount;
      lines.push({ description: `Minimum charge top-up (minimum Rp ${tariff.minCharge.toLocaleString('en-US')} per order)`, qty: 1, unit: 'lot', unitPrice: topUp, amount: topUp });
      continue;
    }
    lines.push({ description: desc, qty, unit: tariff.unitLabel, unitPrice: tier.price, amount });
    amount = 0;
  }
  let subtotal = lines.reduce((s, l) => s + l.amount, 0);
  if (input.customer?.accountTier === 'Key Account' && subtotal > 0) {
    const disc = -Math.round(subtotal * KEY_ACCOUNT_DISCOUNT);
    lines.push({ description: `Key-account contract rate (−${KEY_ACCOUNT_DISCOUNT * 100}%)`, qty: 1, unit: 'lot', unitPrice: disc, amount: disc });
    subtotal += disc;
  }
  const taxRate = input.taxRate ?? DEFAULT_TAX_RATE;
  const tax = Math.round(subtotal * taxRate);
  return { lines, subtotal, taxRate, tax, total: subtotal + tax, tariffIds, quotedAt: input.quotedAt, warnings };
}
