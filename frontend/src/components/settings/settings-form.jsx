'use client';

import { useEffect, useState } from 'react';
import useToastMessages from '@/hooks/use-toast-messages';
import { useSelector } from 'react-redux';
import { Button, Input, Select } from '@/components/ui';
import { getRoles, getSettings, updateSettings } from '@/services/admin';
import {
  defaultSettings,
  MethodChoices,
  paymentMethods,
  settingFields,
  SettingsSection,
  ToggleField,
} from '@/components/settings/settings-fields';
import {
  cleanOutlets,
  defaultRoleNames,
  DiscountLimitsEditor,
  limitsToRows,
  OutletsEditor,
  ReceiptLayoutEditor,
  rowsToLimits,
  validateLimits,
  validateOutlets,
} from '@/components/settings/settings-editors';
import { T } from '@/i18n/language-provider';
import VendorSettlementFields from './vendor-settlement-fields';
import { cutoffDateErrors } from './vendor-settlement-schedule.cjs';

export default function SettingsForm() {
  const { token, user } = useSelector((state) => state.auth);
  const isSuperAdmin = user?.role === 'Super Admin';
  const [settings, setSettings] = useState(defaultSettings);
  const [limitRows, setLimitRows] = useState([]);
  const [newTerm, setNewTerm] = useState({ version: '', terms: '', effectiveFrom: '' });
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useToastMessages({ success: notice, error });

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      getSettings(token),
      getRoles(token).then(({ data }) => data.roles.map((role) => role.name)).catch(() => defaultRoleNames),
    ])
      .then(([{ data }, roleNames]) => {
        if (!active) return;
        const values = { ...defaultSettings, ...data.settings };
        setSettings(values);
        setLimitRows(limitsToRows(values.discountLimitByRole, roleNames));
        setLoaded(true);
      })
      .catch((requestError) => active && setError(requestError.response?.data?.message || 'Unable to load settings.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [token, reloadCount]);

  function setField(name, value) {
    setSettings((current) => ({ ...current, [name]: value }));
    setError('');
    setNotice('');
  }

  function addVendorTerm(event) {
    event.preventDefault();
    if (!newTerm.version.trim() || !newTerm.terms.trim() || !newTerm.effectiveFrom) {
      setError('Enter a version, terms, and effective date before adding a vendor terms version.');
      return;
    }
    setField('vendorTerms', [...settings.vendorTerms, {
      version: newTerm.version.trim(),
      terms: newTerm.terms.trim(),
      effectiveFrom: new Date(`${newTerm.effectiveFrom}T00:00:00.000Z`).toISOString(),
    }]);
    setNewTerm({ version: '', terms: '', effectiveFrom: '' });
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    const limitError = validateLimits(limitRows) || validateOutlets(settings.outlets);
    if (limitError) {
      setError(limitError);
      return;
    }
    const cutoffDates = settings.vendorPayoutCutoffDates || [];
    const dateErrors = cutoffDateErrors(settings.vendorSettlementCyclePerMonth, cutoffDates);
    if (dateErrors.some(Boolean)
      || (cutoffDates.length > 0 && cutoffDates.length !== Number(settings.vendorSettlementCyclePerMonth))) {
      setError('Correct the cut-off dates highlighted below.');
      return;
    }

    const payload = Object.fromEntries(settingFields.map((field) => [field, settings[field]]));
    payload.discountLimitByRole = rowsToLimits(limitRows);
    payload.outlets = cleanOutlets(settings.outlets);
    setSaving(true);
    try {
      const { data } = await updateSettings(token, payload);
      const values = { ...defaultSettings, ...data.settings };
      setSettings(values);
      setLimitRows((rows) => limitsToRows(values.discountLimitByRole, rows.map((row) => row.role)));
      setNotice('');
      setTimeout(() => setNotice('Settings saved successfully.'), 0);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status" className="py-10 text-center text-slate-500"><T>{"Loading settings..."}</T></p>;
  if (!loaded) {
    return (
      <section className="space-y-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-slate-500"><T>{"Workspace configuration"}</T></p>
          <h1 className="text-2xl font-semibold text-slate-900"><T>{"Settings"}</T></h1>
        </div>
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error || 'Settings could not be loaded.'}</p>
        <Button type="button" variant="secondary" onClick={() => setReloadCount((count) => count + 1)}>Retry</Button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-slate-500"><T>{"Workspace configuration"}</T></p>
          <h1 className="text-2xl font-semibold text-slate-900"><T>{"Settings"}</T></h1>
          <p className="mt-1 text-sm text-slate-600"><T>{"Manage checkout, tax, stock, vendor, and outlet settings."}</T></p>
        </div>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save settings'}</Button>
      </div>


      <SettingsSection title="Sales, tax, and discounts" description="Configure checkout tax calculations and discount limits.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Shareholder discount (%)" type="number" min="0" max="100" step="0.01" value={settings.shareholderDiscountPercent} onChange={(event) => setField('shareholderDiscountPercent', Number(event.target.value))} />
          <Input label="Default VAT rate (%)" type="number" min="0" max="100" step="0.01" value={settings.defaultVatRate} onChange={(event) => setField('defaultVatRate', Number(event.target.value))} />
          <Select label="VAT price mode" value={settings.vatPriceMode} onChange={(event) => setField('vatPriceMode', event.target.value)}>
            <option value="INCLUDED"><T>{"Included in price"}</T></option><option value="EXCLUDED"><T>{"Added to price"}</T></option>
          </Select>
          <Select label="VAT calculation order" value={settings.vatCalculationOrder} onChange={(event) => setField('vatCalculationOrder', event.target.value)}>
            <option value="DISCOUNT_THEN_VAT"><T>{"Discount, then VAT"}</T></option><option value="VAT_THEN_DISCOUNT"><T>{"VAT, then discount"}</T></option>
          </Select>
        </div>
        <ToggleField label="Enable VAT" checked={settings.vatEnabled} onChange={(event) => setField('vatEnabled', event.target.checked)} />
        <DiscountLimitsEditor rows={limitRows} onChange={(rows) => { setLimitRows(rows); setError(''); setNotice(''); }} />
      </SettingsSection>

      <SettingsSection title="Stock adjustments" description="Adjustments valued above this limit require Super Admin approval. Values use product purchase cost.">
        <Input
          label="Super Admin approval limit"
          type="number"
          min="0"
          step="0.01"
          value={settings.stockAdjustmentApprovalLimit}
          onChange={(event) => setField('stockAdjustmentApprovalLimit', Number(event.target.value))}
        />
      </SettingsSection>

      <SettingsSection title="Transfer challan" description="Configure whether transfer challans include product prices.">
        <ToggleField
          label="Show prices on challan"
          checked={Boolean(settings.showPricesOnChallan)}
          onChange={(event) => setField('showPricesOnChallan', event.target.checked)}
        />
      </SettingsSection>

      <SettingsSection title="Low stock alerts" description="Outlets warn only when stock falls below this minimum (in main units, e.g. boxes).       Central Warehouse is checked only when enabled below.">
        <Input
          label="Low stock alert threshold"
          type="number"
          min="0"
          step="0.01"
          value={settings.lowStockThreshold}
          onChange={(event) => setField('lowStockThreshold', Number(event.target.value))}
        />
             <ToggleField
               label="Enable Central Warehouse Low Stock Warnings"
               checked={Boolean(settings.centralWarehouseLowStockEnabled)}
               onChange={(event) => setField('centralWarehouseLowStockEnabled', event.target.checked)}
             />
      </SettingsSection>

      <SettingsSection title="Attendance" description="Set how many minutes after a scheduled shift start count as late.">
        <Input
          label="Late grace minutes"
          type="number"
          min="0"
          step="1"
          value={settings.lateGraceMinutes}
          onChange={(event) => setField('lateGraceMinutes', Number(event.target.value))}
        />
      </SettingsSection>

      <SettingsSection title="Offline POS and cashier access" description="Set the maximum offline login window and optionally keep cashiers in POS modules.">
        <Input
          label="Offline session duration (hours, maximum 24)"
          type="number"
          min="1"
          max="24"
          step="1"
          value={settings.offlineSessionHours}
          onChange={(event) => setField('offlineSessionHours', Number(event.target.value))}
        />
        <ToggleField
          label="Lock cashier to POS"
          description="Users without other module permissions, and users with an open shift, are limited to POS and Cashier Shift."
          checked={Boolean(settings.lockCashierToPos)}
          onChange={(event) => setField('lockCashierToPos', event.target.checked)}
        />
        <ToggleField
          label="Allow wallet payment offline"
          description="Allow wallet payments to be recorded while offline."
          checked={Boolean(settings.allowWalletPaymentOffline)}
          onChange={(event) => setField('allowWalletPaymentOffline', event.target.checked)}
        />
        <Input
          label="Maximum offline wallet amount per bill (৳)"
          type="number"
          min="0"
          step="0.01"
          value={settings.maximumOfflineWalletAmountPerBill}
          onChange={(event) => setField('maximumOfflineWalletAmountPerBill', Number(event.target.value))}
        />
      </SettingsSection>

      <SettingsSection title="Payments and receipt" description="Choose accepted checkout methods and configure the receipt layout.">
        <MethodChoices label="Enabled payment methods" methods={paymentMethods} value={settings.enabledPaymentMethods} onChange={(value) => setField('enabledPaymentMethods', value)} />
        <ReceiptLayoutEditor value={settings.receiptLayout} onChange={(value) => setField('receiptLayout', value)} />
      </SettingsSection>

      <VendorSettlementFields
        settings={settings}
        setField={setField}
        isSuperAdmin={isSuperAdmin}
        onCycleCountChange={(count) => {
          const dates = Array.from(
            { length: count },
            (_, index) => settings.vendorPayoutCutoffDates[index] ?? '',
          );
          setSettings((current) => ({
            ...current,
            vendorSettlementCyclePerMonth: count,
            vendorPayoutCutoffDates: dates,
          }));
          setError('');
          setNotice('');
        }}
      >
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-800"><T>{"Vendor terms versions"}</T></h3>
            <p className="mt-1 text-xs text-slate-500"><T>{"Existing versions are locked; new versions are appended."}</T></p>
          </div>
          {settings.vendorTerms.map((term) => (
            <div key={term.version} className="rounded border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-800">Version {term.version} · effective {new Date(term.effectiveFrom).toLocaleDateString()}</p>
              <p className="mt-1 whitespace-pre-wrap text-slate-600">{term.terms}</p>
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="New version" value={newTerm.version} onChange={(event) => setNewTerm((current) => ({ ...current, version: event.target.value }))} />
            <Input label="Effective date" type="date" value={newTerm.effectiveFrom} onChange={(event) => setNewTerm((current) => ({ ...current, effectiveFrom: event.target.value }))} />
            <Input label="Terms" value={newTerm.terms} onChange={(event) => setNewTerm((current) => ({ ...current, terms: event.target.value }))} />
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={addVendorTerm}>Append vendor terms</Button>
        </div>
      </VendorSettlementFields>

      <SettingsSection title="Integrations and outlets" description="Probashi credentials are intentionally not managed here.">
        <Select label="Probashi status" value={settings.probashiStatus} onChange={(event) => setField('probashiStatus', event.target.value)}>
          <option value="NotConfigured"><T>{"Not configured"}</T></option><option value="Active"><T>{"Active"}</T></option><option value="Inactive"><T>{"Inactive"}</T></option>
        </Select>
        <OutletsEditor outlets={settings.outlets} onChange={(value) => setField('outlets', value)} />
      </SettingsSection>

      <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save settings'}</Button></div>
    </form>
  );
}
