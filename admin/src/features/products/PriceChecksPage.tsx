import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { useMarkPriceChecked, usePriceChecks, type PriceCheckResult, type PriceCheckRow, type PriceCheckStatus } from './api';

/** The storefront stops showing a price this many days after its checked date. */
export const PRICE_STALE_DAYS = 7;

/** True when the checked date is missing or older than the storefront's limit, so the price is no longer shown. */
export function isPriceCheckStale(date: string | null, now: Date = new Date()): boolean {
  if (!date) return true;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return today - Date.parse(`${date}T00:00:00Z`) > PRICE_STALE_DAYS * 86_400_000;
}

const storeKey = (productId: number, merchantId: number | null) => `${productId}:${merchantId ?? 'main'}`;

interface CheckOutcome { status: PriceCheckStatus; stamped: number; skipped: Array<{ name: string; reason: string }> }

export function PriceChecksPage() {
  const { t } = useTranslation();
  const query = usePriceChecks();
  const markMutation = useMarkPriceChecked();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [outcome, setOutcome] = useState<CheckOutcome | null>(null);
  const rows: PriceCheckRow[] = query.data ?? [];
  const chosen = rows.filter((row) => selected.has(storeKey(row.product_id, row.merchant_id)));

  function toggle(row: PriceCheckRow, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      const key = storeKey(row.product_id, row.merchant_id);
      if (checked) next.add(key); else next.delete(key);
      return next;
    });
  }

  // A price unchanged needs a price on every ticked row; an out-of-stock mark needs none.
  const someWithoutPrice = chosen.some((row) => row.price === null);

  async function mark(status: PriceCheckStatus) {
    const names = new Map(rows.map((row) => [storeKey(row.product_id, row.merchant_id), row.product_name]));
    try {
      const items = chosen.map((row) => ({ product_id: row.product_id, merchant_id: row.merchant_id, price: row.price }));
      const result: PriceCheckResult = await markMutation.mutateAsync({ items, status });
      setOutcome({
        status,
        stamped: result.stamped,
        skipped: result.skipped.map((item) => ({
          name: names.get(storeKey(item.product_id, item.merchant_id)) ?? `#${item.product_id}`,
          reason: item.reason,
        })),
      });
      setSelected(new Set());
    } catch (error: any) {
      toast.error(error.message || t('common.error_occurred'));
    }
  }

  return <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
    <div className="mb-6 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <Link to="/products" className="text-sm text-slate-500 hover:text-slate-700">{t('products.price_checks.back')}</Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{t('products.price_checks.title')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t('products.price_checks.note')}</p>
      </div>
      <div className="flex flex-col items-stretch gap-2 sm:items-end">
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={chosen.length === 0 || someWithoutPrice || markMutation.isPending} onClick={() => mark('checked')} className="whitespace-nowrap">
            {markMutation.isPending ? t('common.saving') : t('products.price_checks.mark_button', { count: chosen.length })}
          </Button>
          <Button variant="secondary" disabled={chosen.length === 0 || markMutation.isPending} onClick={() => mark('out_of_stock')} className="whitespace-nowrap">
            {t('products.price_checks.out_of_stock_button', { count: chosen.length })}
          </Button>
        </div>
        {someWithoutPrice && <p className="text-xs text-amber-700">{t('products.price_checks.needs_price')}</p>}
      </div>
    </div>

    {outcome && <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <p className="font-medium text-slate-800">{t(outcome.status === 'out_of_stock' ? 'products.price_checks.saved_out_of_stock' : 'products.price_checks.saved', { count: outcome.stamped })}</p>
      {outcome.skipped.length > 0 && <div className="mt-2">
        <p className="font-medium text-amber-700">{t('products.price_checks.skipped', { count: outcome.skipped.length })}</p>
        <ul className="mt-1 list-disc pl-5 text-slate-600">
          {outcome.skipped.map((item, index) => <li key={index}>{item.name}: {t(`products.price_checks.reason.${item.reason}`)}</li>)}
        </ul>
      </div>}
    </div>}

    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="border-b bg-slate-50">
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="w-10 px-4 py-3"><span className="sr-only">{t('products.price_checks.tick')}</span></th>
              <th className="px-4 py-3">{t('products.price_checks.column_product')}</th>
              <th className="px-4 py-3">{t('products.price_checks.column_store')}</th>
              <th className="px-4 py-3">{t('products.price_checks.column_price')}</th>
              <th className="px-4 py-3">{t('products.price_checks.column_checked')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {rows.map((row) => {
              const key = storeKey(row.product_id, row.merchant_id);
              const stale = isPriceCheckStale(row.price_checked_date);
              return <tr key={key}>
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label={`${t('products.price_checks.tick')}: ${row.product_name}`}
                    checked={selected.has(key)}
                    onChange={(event) => toggle(row, event.target.checked)}
                  />
                </td>
                <td className="px-4 py-3"><Link to={`/products/${row.product_id}`} className="font-medium text-brand-600 hover:underline">{row.product_name}</Link></td>
                <td className="px-4 py-3">
                  {row.store_url
                    ? <a href={row.store_url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline">{row.store_name ?? row.store_url}</a>
                    : row.store_name}
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                  {row.price ?? <span className="text-slate-400">{t('products.price_checks.no_price')}</span>}
                  {row.out_of_stock_date && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${isPriceCheckStale(row.out_of_stock_date) ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
                    {t('products.price_checks.out_of_stock_since', { date: row.out_of_stock_date })}
                    {isPriceCheckStale(row.out_of_stock_date) && ` · ${t('products.price_checks.out_of_stock_expired')}`}
                  </span>}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span className={stale ? 'font-medium text-red-700' : 'text-slate-700'}>{row.price_checked_date ?? t('products.price_checks.no_date')}</span>
                  {stale && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">{row.price_checked_date ? t('products.price_checks.stale', { days: PRICE_STALE_DAYS }) : t('products.price_checks.missing')}</span>}
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      {!query.isLoading && rows.length === 0 && <div className="px-6 py-10 text-center text-sm text-slate-500">{t('products.price_checks.empty')}</div>}
    </div>
  </div>;
}
