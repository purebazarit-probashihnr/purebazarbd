const mongoose = require('mongoose');

const vendorTermSchema = new mongoose.Schema({
  version: { type: String, required: true, trim: true },
  terms: { type: String, required: true, trim: true },
  effectiveFrom: { type: Date, required: true },
}, { _id: false });

const settingsSchema = new mongoose.Schema({
  singleton: { type: String, default: 'global', unique: true, immutable: true },
  shareholderDiscountPercent: { type: Number, min: 0, max: 100, default: 5 },
  stockAdjustmentApprovalLimit: { type: Number, min: 0, default: 0 },
  lowStockThreshold: { type: Number, min: 0, default: 10 },
  centralWarehouseLowStockEnabled: { type: Boolean, default: false },
  dailySalesTarget: { type: Number, min: 0, default: 0 },
  lateGraceMinutes: { type: Number, min: 0, default: 10 },
  showPricesOnChallan: { type: Boolean, default: false },
  vatEnabled: { type: Boolean, default: false },
  defaultVatRate: { type: Number, min: 0, max: 100, default: 0 },
  vatPriceMode: { type: String, enum: ['INCLUDED', 'EXCLUDED'], default: 'EXCLUDED' },
  vatCalculationOrder: { type: String, enum: ['DISCOUNT_THEN_VAT', 'VAT_THEN_DISCOUNT'], default: 'DISCOUNT_THEN_VAT' },
  discountLimitByRole: { type: Map, of: Number, default: {} },
  enabledPaymentMethods: { type: [String], enum: ['Cash', 'Bank', 'bKash', 'Nagad', 'Card', 'Wallet'], default: ['Cash', 'Bank', 'bKash', 'Nagad'] },
  receiptLayout: { type: mongoose.Schema.Types.Mixed, default: {} },
  vendorTerms: { type: [vendorTermSchema], default: [] },
  offlineSessionHours: { type: Number, min: 1, max: 24, default: 24 },
  lockCashierToPos: { type: Boolean, default: false },
  allowWalletPaymentOffline: { type: Boolean, default: false },
  maximumOfflineWalletAmountPerBill: { type: Number, min: 0, default: 2000 },
  offlineNumberCounters: { type: Map, of: Number, default: {} },
  probashiStatus: { type: String, enum: ['NotConfigured', 'Active', 'Inactive'], default: 'NotConfigured' },
  vendorSettlementCyclePerMonth: { type: Number, enum: [1, 2, 3, 4], default: 1 },
  vendorPayoutCutoffDates: {
    type: [{ type: Number, min: 1, max: 31, validate: Number.isInteger }],
    default: [],
    validate: {
      validator: (dates) => new Set(dates).size === dates.length,
      message: 'Vendor payout cut-off dates must be unique',
    },
  },
  vendorSettlementScheduleHistory: {
    type: [{
      _id: false,
      cyclePerMonth: { type: Number, enum: [1, 2, 3, 4], required: true },
      cutoffDates: [{ type: Number, min: 1, max: 31, validate: Number.isInteger }],
      effectiveFrom: { type: Date },
    }],
    default: [],
  },
  enabledVendorPayoutMethods: { type: [String], enum: ['Cash', 'Bank', 'bKash', 'Nagad'], default: ['Cash', 'Bank', 'bKash', 'Nagad'] },
  commissionEnabled: { type: Boolean, default: false },
  vendorWalletPayoutEnabled: { type: Boolean, default: false },
  outlets: { type: [mongoose.Schema.Types.Mixed], default: [] },
}, { timestamps: true });

settingsSchema.pre('validate', function validateVendorSettlementSchedule() {
  const dates = this.vendorPayoutCutoffDates || [];
  if (dates.some((day, index) => index > 0 && day <= dates[index - 1])) {
    this.invalidate('vendorPayoutCutoffDates', 'Vendor payout cut-off dates must be in strictly increasing order');
  }
  if (dates.length && dates.length !== this.vendorSettlementCyclePerMonth) {
    this.invalidate('vendorPayoutCutoffDates', 'Vendor payout cut-off dates must match the settlement cycle count');
  }
});

module.exports = mongoose.models.Settings || mongoose.model('Settings', settingsSchema);