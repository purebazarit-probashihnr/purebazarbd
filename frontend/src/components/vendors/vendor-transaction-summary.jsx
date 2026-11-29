'use client';

import Link from 'next/link';
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import { Card } from '@/components/ui';
import { T, useLanguage } from '@/i18n/language-provider';
import { formatDate, money, qty } from './vendor-format';
import '../dashboard/dashboard.css';

function InfoTip({ text }) {
  const { t } = useLanguage();
  const explanation = t(text);
  return (
    <span className="ml-1 inline-flex align-middle text-slate-400" title={explanation} aria-label={explanation}>
      <Info size={13} />
    </span>
  );
}

function Metric({ label, value, detail, info }) {
  return (
    <Card className="dash-kpi">
      <div className="dashboard-metric-top">
        <span className="dashboard-metric-label"><T>{label}</T><InfoTip text={info} /></span>
      </div>
      <strong className="dashboard-metric-value">{value}</strong>
      {detail && <span className="dashboard-metric-description">{detail}</span>}
    </Card>
  );
}

function SummaryTrend({ values }) {
  const { t } = useLanguage();
  return (
    <div className="dash-chart-box" style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={values} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="vendor-earnings-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#82C341" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#82C341" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} />
          <YAxis tickFormatter={(value) => new Intl.NumberFormat('en-BD', { notation: 'compact' }).format(value)}
            tick={{ fontSize: 11, fill: 'var(--muted)' }} tickLine={false} axisLine={false} width={42} />
          <Tooltip
            formatter={(value) => money(value)}
            labelFormatter={(label) => label}
            contentStyle={{ borderRadius: 10, borderColor: 'var(--line)' }}
            itemStyle={{ color: '#334155' }}
            labelStyle={{ color: '#64748b' }}
          />
          <Area type="monotone" dataKey="amount" name={t('Net earnings')} stroke="#82C341"
            strokeWidth={2} fill="url(#vendor-earnings-fill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function PeriodText({ period }) {
  if (!period?.startDate && !period?.endDate) return <T>{'All time'}</T>;
  return <>{period.startDate || '—'} – {period.endDate || '—'}</>;
}

export default function VendorTransactionSummary({
  data, vendorId, period, canReadMoney,
}) {
  const summary = data?.transactionSummary;
  const stock = summary?.stockPerformance;
  const financial = summary?.financial;
  if (!stock) return null;

  const balanceParts = financial && (
    <>
      <p><T>{'Approved statements awaiting payment'}</T><InfoTip text="Sum of approved statement amounts that have not been marked paid." />: {money(financial.approvedAwaitingPayment)}</p>
      <p><T>{'Accruing (not yet in a statement)'}</T><InfoTip text="Net vendor earnings from ledger entries not covered by a statement period." />: {money(financial.accruing)}</p>
    </>
  );

  return (
    <section className="space-y-4" aria-label="Transaction summary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold text-slate-900"><T>{'Transaction summary'}</T></h2>
        <p className="text-sm text-slate-500">
          <T>{'Selected period:'}</T> <PeriodText period={period} />
        </p>
      </div>

      {canReadMoney && financial && (
        <>
          <p className="text-xs text-slate-500">
            <T>{'Ledger figures follow the selected or assigned location; statements and payouts are company-wide.'}</T>
          </p>
          <div className="dash-metrics">
            <Metric label="Sales" value={money(financial.sales.amount)}
              detail={<>{qty(financial.sales.units)} <T>{financial.sales.units === 1 ? 'unit' : 'units'}</T></>}
              info="Total of vendor-product sales line amounts at the selling price, plus units sold." />
            <Metric label="Vendor earnings" value={money(financial.vendorEarnings)}
              detail={<T>{'From vendor-price snapshots for sales'}</T>}
              info="Sum of each sale quantity multiplied by the vendor price saved on its ledger entry." />
            <Metric label="Returns" value={money(financial.returns.amount)}
              detail={<>{qty(financial.returns.units)} <T>{financial.returns.units === 1 ? 'unit' : 'units'}</T></>}
              info="Total refund amount for returned vendor products and the returned units." />
            <Metric label="Net earnings" value={money(financial.netEarnings)}
              detail={<T>{'Vendor earnings after reversed returns'}</T>}
              info="Vendor earnings from sales minus vendor earnings reversed for returns." />
            <Metric label="Paid out" value={money(financial.paidOut)}
              detail={<T>{'Paid statements for the selected statement period'}</T>}
              info="Sum of paid statement amounts whose statement periods overlap the selected period." />
            <Metric label="Balance due" value={money(financial.balanceDue)}
              detail={balanceParts}
              info="Approved statements awaiting payment plus ledger earnings not yet covered by any statement." />
          </div>

          <Card title="Settlement status">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs uppercase text-slate-500"><T>{'Last statement'}</T><InfoTip text="The newest statement whose business period overlaps the selected period." /></p>
                {financial.lastStatement ? (
                  <p className="mt-1 text-sm font-medium">
                    {formatDate(financial.lastStatement.periodStart)} – {formatDate(financial.lastStatement.periodEnd)}
                    <br />{money(financial.lastStatement.amount)} · <T>{financial.lastStatement.status}</T>
                  </p>
                ) : <p className="mt-1 text-sm text-slate-500"><T>{'No statements in this period'}</T></p>}
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500"><T>{'Next cut-off date'}</T><InfoTip text="The next vendor settlement cut-off from the saved settlement schedule." /></p>
                <p className="mt-1 text-sm font-medium">{financial.nextCutoff ? formatDate(financial.nextCutoff) : '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500"><T>{'Last payout'}</T><InfoTip text="The most recent paid vendor statement in the selected statement period." /></p>
                {financial.lastPayout ? (
                  <p className="mt-1 text-sm font-medium">
                    {formatDate(financial.lastPayout.date)} · <T>{financial.lastPayout.method || '—'}</T>
                    <br />{money(financial.lastPayout.amount)}
                  </p>
                ) : <p className="mt-1 text-sm text-slate-500"><T>{'No payouts in this period'}</T></p>}
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500"><T>{'Statements by status'}</T><InfoTip text="Counts of vendor statements whose periods overlap the selected period." /></p>
                <p className="mt-1 text-sm font-medium">
                  <T>{'Draft'}</T> {financial.statementCounts.Draft} ·
                  {' '}<T>{'Approved'}</T> {financial.statementCounts.Approved} ·
                  {' '}<T>{'Paid'}</T> {financial.statementCounts.Paid}
                </p>
              </div>
            </div>
          </Card>
        </>
      )}

      <Card title="Stock and performance">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Received (GRN)" value={qty(stock.received)}
            info="Accepted vendor goods-receive quantities recorded in the selected period." />
          <Metric label="Sold" value={qty(stock.sold)}
            info="Gross quantity on vendor ledger sale lines in the selected period; returns are shown separately." />
          <Metric label="In stock" value={qty(stock.inStock)}
            info="Current stock across the central warehouse and outlets, regardless of selected period." />
          <Metric label="Sell-through" value={`${stock.sellThroughPercent}%`}
            info="Gross units sold divided by gross units sold plus current in-stock units." />
        </div>
        {canReadMoney && stock.stockValue && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Metric label="Warehouse stock value" value={money(stock.stockValue.warehouse)}
              info="Current central-warehouse stock multiplied by each product's vendor price." />
            <Metric label="Outlet stock value" value={money(stock.stockValue.outlets)}
              info="Current outlet stock multiplied by each product's vendor price." />
          </div>
        )}
        {canReadMoney && financial?.topProducts?.length > 0 && (
          <div className="mt-5">
            <h3 className="mb-2 text-sm font-semibold text-slate-800">
              <T>{'Top 5 products by sales amount'}</T><InfoTip text="The five products with the highest selling-price sales total in the selected period." />
            </h3>
            <ol className="divide-y divide-slate-100">
              {financial.topProducts.map((product) => (
                <li key={product.productId} className="flex justify-between gap-3 py-2 text-sm">
                  <span>{product.name}</span>
                  <span className="text-right">{qty(product.units)} <T>{'units'}</T> · {money(product.amount)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {canReadMoney && !financial?.topProducts?.length && (
          <p className="mt-4 text-sm text-slate-500"><T>{'No sales in this period'}</T></p>
        )}
      </Card>

      {canReadMoney && financial && (
        <div className="dash-grid even">
          <Card title="Net earnings trend" description="Monthly net vendor earnings for the last six months.">
            <p className="mb-2 text-xs text-slate-500">
              <T>{'Monthly net earnings equal sales vendor payables less returned vendor payables.'}</T>
              <InfoTip text="Each month sums vendor-ledger sale payables and subtracts return payables." />
            </p>
            <SummaryTrend values={financial.trend} />
            {!financial.trend.some((month) => month.amount !== 0)
              && <p className="text-sm text-slate-500"><T>{'No sales in this period'}</T></p>}
          </Card>
          <Card title="Sales by outlet" description="Sales in outlets visible to your account.">
            <p className="mb-2 text-xs text-slate-500">
              <T>{'Sales totals use posted sale lines at the selling price.'}</T>
              <InfoTip text="Sales amounts are the total of each vendor-product order line after discounts." />
            </p>
            {financial.byOutlet.length ? (
              <ul className="divide-y divide-slate-100">
                {financial.byOutlet.map((outlet) => (
                  <li key={outlet.locationId} className="flex justify-between gap-3 py-3 text-sm">
                    <span>{outlet.name}</span>
                    <span className="text-right">{qty(outlet.units)} <T>{'units'}</T> · {money(outlet.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500"><T>{'No sales in this period'}</T></p>}
          </Card>
        </div>
      )}

      {canReadMoney && financial && (
        <Card title="Recent activity" description="Latest sales lines, returns, payouts, and goods receives.">
          {financial.recentActivity.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-2 py-2"><T>{'Date'}</T></th>
                    <th className="px-2 py-2"><T>{'Type'}</T></th>
                    <th className="px-2 py-2"><T>{'Reference'}</T></th>
                    <th className="px-2 py-2"><T>{'Amount'}</T><InfoTip text="Sales and goods receives are positive; returns and payouts are shown as reversals." /></th>
                  </tr>
                </thead>
                <tbody>
                  {financial.recentActivity.map((item) => (
                    <tr key={`${item.type}-${item.id}`} className="border-t border-slate-100">
                      <td className="px-2 py-2">{formatDate(item.date)}</td>
                      <td className="px-2 py-2"><T>{item.type}</T>{item.productName ? ` · ${item.productName}` : ''}</td>
                      <td className="px-2 py-2">
                        <Link className="font-medium text-blue-700 hover:underline"
                          href={`/vendors/ledger?vendorId=${vendorId}`}>{item.reference}</Link>
                      </td>
                      <td className="px-2 py-2">{money(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-500"><T>{'No recent vendor activity in this period'}</T></p>}
        </Card>
      )}

      {!canReadMoney && (
        <p className="text-xs text-slate-500"><T>{'Financial details are hidden for your account.'}</T></p>
      )}
    </section>
  );
}
