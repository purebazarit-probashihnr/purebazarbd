const Joi = require('joi');
const { AuditLog, Location, Settings } = require('../models');
const { resolveAuditNames } = require('../services/auditResolver');
const { scheduleHistoryWithChange } = require('../services/vendorSettlementSchedule');
const { isSuperAdmin } = require('../utils/locationScope');
const paymentMethods = ['Cash', 'Bank', 'bKash', 'Nagad', 'Card', 'Wallet'];
const vendorPayoutMethods = ['Cash', 'Bank', 'bKash', 'Nagad'];
const settingsInputSchema = Joi.object({
  shareholderDiscountPercent: Joi.number().min(0).max(100),
  stockAdjustmentApprovalLimit: Joi.number().min(0).precision(2),
  lowStockThreshold: Joi.number().min(0).precision(2),
  centralWarehouseLowStockEnabled: Joi.boolean(),
  dailySalesTarget: Joi.number().min(0).precision(2),
  lateGraceMinutes: Joi.number().integer().min(0),
  offlineSessionHours: Joi.number().integer().min(1).max(24),
  lockCashierToPos: Joi.boolean(),
  allowWalletPaymentOffline: Joi.boolean(),
  maximumOfflineWalletAmountPerBill: Joi.number().min(0).precision(2),
  showPricesOnChallan: Joi.boolean(),
  vatEnabled: Joi.boolean(),
  defaultVatRate: Joi.number().min(0).max(100),
  vatPriceMode: Joi.string().valid('INCLUDED', 'EXCLUDED'),
  vatCalculationOrder: Joi.string().valid('DISCOUNT_THEN_VAT', 'VAT_THEN_DISCOUNT'),
  discountLimitByRole: Joi.object().pattern(
    Joi.string().pattern(/^(?!\$)(?!.*\.).+$/),
    Joi.number().min(0).max(100),
  ),
  enabledPaymentMethods: Joi.array().items(Joi.string().valid(...paymentMethods)).unique(),
  receiptLayout: Joi.object().unknown(true),
  vendorTerms: Joi.array().items(Joi.object({
    version: Joi.string().trim().min(1).required(),
    terms: Joi.string().trim().min(1).required(),
    effectiveFrom: Joi.date().iso().required(),
  }).unknown(false)).unique('version'),
  probashiStatus: Joi.string().valid('NotConfigured', 'Active', 'Inactive'),
  vendorSettlementCyclePerMonth: Joi.number().integer().valid(1, 2, 3, 4),
  vendorPayoutCutoffDates: Joi.array().items(Joi.number().integer().min(1).max(31)).unique().custom((dates, helpers) => (
    dates.some((date, index) => index > 0 && date <= dates[index - 1])
      ? helpers.error('array.order')
      : dates
  )).messages({
    'array.order': 'Vendor payout cut-off dates must be in strictly increasing order',
  }),
  enabledVendorPayoutMethods: Joi.array().items(Joi.string().valid(...vendorPayoutMethods)).unique(),
  commissionEnabled: Joi.boolean(),
  vendorWalletPayoutEnabled: Joi.boolean(),
  outlets: Joi.array().items(Joi.object().unknown(true)),
}).min(1).unknown(false);

function statusError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function settingsResponse(settings) {
  const result = settings.toObject
    ? settings.toObject({ flattenMaps: true })
    : {
      ...settings,
      discountLimitByRole: settings.discountLimitByRole instanceof Map
        ? Object.fromEntries(settings.discountLimitByRole)
        : settings.discountLimitByRole || {},
    };
  if (result.lateGraceMinutes == null) result.lateGraceMinutes = 10;
  if (result.showPricesOnChallan == null) result.showPricesOnChallan = false;
  if (result.offlineSessionHours == null) result.offlineSessionHours = 24;
  if (result.lockCashierToPos == null) result.lockCashierToPos = false;
  if (result.allowWalletPaymentOffline == null) result.allowWalletPaymentOffline = false;
  if (result.maximumOfflineWalletAmountPerBill == null) result.maximumOfflineWalletAmountPerBill = 2000;
  delete result.offlineNumberCounters;
  delete result.vendorSettlementScheduleHistory;
  delete result.singleton;
  return result;
}

function termsMatch(existing, incoming) {
  return existing.version === incoming.version
    && existing.terms === incoming.terms
    && new Date(existing.effectiveFrom).getTime() === new Date(incoming.effectiveFrom).getTime();
}

async function syncOutletLocations(outlets) {
  const names = [...new Set(outlets.map((outlet) => String(outlet.name || '').trim()).filter(Boolean))];
  await Promise.all(names.map((name) => Location.findOneAndUpdate(
    { type: 'OUTLET', name },
    { $set: { isActive: true }, $setOnInsert: { type: 'OUTLET', name } },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  )));
  await Location.updateMany({ type: 'OUTLET', name: { $nin: names } }, { $set: { isActive: false } });
}

async function getSettings(req, res, next) {
  try {
    const settings = await Settings.findOne({ singleton: 'global' }).lean();
    return res.json({ success: true, settings: settingsResponse(settings || new Settings()) });
  } catch (error) {
    return next(error);
  }
}

async function updateSettings(req, res, next) {
  try {
    const { error, value } = settingsInputSchema.validate(req.body, {
      abortEarly: false,
      convert: true,
    });
    if (error) {
      const validationError = statusError('Request validation failed', 400);
      validationError.errors = error.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message,
      }));
      throw validationError;
    }

    const current = await Settings.findOne({ singleton: 'global' });
    const existingTerms = current?.vendorTerms || [];
    if (value.vendorTerms) {
      if (value.vendorTerms.length < existingTerms.length
        || existingTerms.some((term, index) => !termsMatch(term, value.vendorTerms[index]))) {
        throw statusError('Vendor terms versions cannot be removed or changed', 400);
      }
      const knownVersions = new Set(existingTerms.map((term) => term.version));
      const newTerms = value.vendorTerms.slice(existingTerms.length);
      if (newTerms.some((term) => knownVersions.has(term.version))) {
        throw statusError('Vendor terms versions must be unique', 400);
      }
    }

    const oldCycle = current?.vendorSettlementCyclePerMonth ?? 1;
    const oldCutoffDates = current?.vendorPayoutCutoffDates || [];
    const cycle = value.vendorSettlementCyclePerMonth ?? oldCycle;
    const cutoffDates = value.vendorPayoutCutoffDates ?? oldCutoffDates;
    const scheduleChanged = cycle !== oldCycle
      || cutoffDates.length !== oldCutoffDates.length
      || cutoffDates.some((date, index) => date !== oldCutoffDates[index]);
    if (cutoffDates.length && cutoffDates.length !== cycle) {
      throw statusError('The number of cut-off dates must match the settlement cycle', 400);
    }
    if (scheduleChanged && cutoffDates.length !== cycle) {
      throw statusError('Enter one cut-off date for each settlement cycle', 400);
    }

    if (!isSuperAdmin(req.user) && scheduleChanged) {
      throw statusError('Only Super Admin can change the vendor settlement schedule', 403);
    }

    if (!isSuperAdmin(req.user)) {
      delete value.vendorSettlementCyclePerMonth;
      delete value.vendorPayoutCutoffDates;
    } else if (scheduleChanged) {
      value.vendorSettlementScheduleHistory = scheduleHistoryWithChange(
        current?.vendorSettlementScheduleHistory || [],
        { cyclePerMonth: oldCycle, cutoffDates: oldCutoffDates },
        { cyclePerMonth: cycle, cutoffDates },
        new Date(),
      );
    }

    const before = current ? settingsResponse(current) : null;
    const settings = await Settings.findOneAndUpdate(
      { singleton: 'global' },
      { $set: value },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    const after = settingsResponse(settings);
    if (value.outlets) await syncOutletLocations(value.outlets);
    await AuditLog.create({
      actorId: req.user._id,
      action: 'UPDATE',
      entity: 'Settings',
      entityId: settings._id,
      before,
      after,
      metadata: { changedFields: Object.keys(value) },
      ipAddress: req.ip,
    });
    if (isSuperAdmin(req.user) && scheduleChanged) {
      const history = settings.vendorSettlementScheduleHistory || [];
      const latestSchedule = history[history.length - 1];
      await AuditLog.create({
        actorId: req.user._id,
        action: 'UPDATE',
        entity: 'VendorSettlementSchedule',
        entityId: settings._id,
        before: {
          vendorSettlementCyclePerMonth: oldCycle,
          vendorPayoutCutoffDates: oldCutoffDates,
        },
        after: {
          vendorSettlementCyclePerMonth: cycle,
          vendorPayoutCutoffDates: cutoffDates,
        },
        metadata: {
          changedFields: [
            ...(cycle !== oldCycle ? ['vendorSettlementCyclePerMonth'] : []),
            ...(
              cutoffDates.length !== oldCutoffDates.length
              || cutoffDates.some((date, index) => date !== oldCutoffDates[index])
                ? ['vendorPayoutCutoffDates']
                : []
            ),
          ],
          effectiveFrom: latestSchedule?.effectiveFrom || null,
        },
        ipAddress: req.ip,
      });
    }
    return res.json({ success: true, settings: after });
  } catch (error) {
    return next(error);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const filter = {};
    if (req.query.who) filter.actorId = req.query.who;
    if (req.query.what) {
      filter.$or = [{ action: req.query.what }, { entity: req.query.what }];
    }
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) {
        const endDate = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
          ? `${req.query.to}T23:59:59.999Z`
          : req.query.to;
        filter.createdAt.$lte = new Date(endDate);
      }
    }

    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('actorId', 'name email')
      .lean();
    return res.json({ success: true, auditLogs: await resolveAuditNames(logs) });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getSettings, listAuditLogs, updateSettings };
