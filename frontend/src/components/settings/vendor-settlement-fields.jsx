'use client';

import { Input, Select } from '@/components/ui';
import { payoutMethods, MethodChoices, SettingsSection } from '@/components/settings/settings-fields';
import { T } from '@/i18n/language-provider';
import { cutoffDateErrors, settlementPeriods } from './vendor-settlement-schedule.cjs';

export default function VendorSettlementFields({
  settings,
  setField,
  isSuperAdmin,
  onCycleCountChange,
  children,
}) {
  const cycleCount = Number(settings.vendorSettlementCyclePerMonth);
  const cutoffDates = settings.vendorPayoutCutoffDates || [];
  const dateErrors = cutoffDateErrors(cycleCount, cutoffDates);
  const periods = settlementPeriods(cycleCount, cutoffDates);

  return (
    <SettingsSection title="Vendor settlement" description="Set settlement frequency, cut-off dates, terms, and payout options.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Settlement cycles per month"
          value={cycleCount}
          disabled={!isSuperAdmin}
          onChange={(event) => onCycleCountChange(Number(event.target.value))}
        >
          {[1, 2, 3, 4]
            .filter((count) => isSuperAdmin || count <= 2 || count === cycleCount)
            .map((count) => <option key={count} value={count}>{count} {count === 1 ? 'cycle' : 'cycles'}</option>)}
        </Select>
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: cycleCount }, (_, index) => (
            <Input
              key={index}
              label={`Cut-off date ${index + 1}`}
              type="number"
              min="1"
              max="31"
              value={cutoffDates[index] ?? ''}
              error={dateErrors[index]}
              disabled={!isSuperAdmin}
              onChange={(event) => {
                const dates = Array.from({ length: cycleCount }, (_, dateIndex) => cutoffDates[dateIndex] ?? '');
                dates[index] = event.target.value === '' ? '' : Number(event.target.value);
                setField('vendorPayoutCutoffDates', dates);
              }}
            />
          ))}
        </div>
      </div>
      {!isSuperAdmin && <p className="text-xs text-slate-500"><T>{"Only Super Admin can change vendor settlement cycles or cut-off dates."}</T></p>}
      {periods.length > 0 && (
        <div className="space-y-1 text-xs text-slate-600">
          <p><T>{"Resulting periods in a 31-day month:"}</T></p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {periods.map((period) => (
              <span key={period.cycle}>
                <T>{"Cycle"}</T> {period.cycle}: <T>{"day"}</T> {period.startDay}-{period.endDay}
              </span>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500"><T>{"In short months, cut-off dates after the last day are clamped to month-end, as they are for statement generation."}</T></p>
      <MethodChoices label="Enabled vendor payout methods" methods={payoutMethods} value={settings.enabledVendorPayoutMethods} onChange={(value) => setField('enabledVendorPayoutMethods', value)} />
      {children}
    </SettingsSection>
  );
}
