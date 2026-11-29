const {
  GoodsReceive, Location, Settings, VendorLedger, VendorStatement,
} = require('../models');
const { nextCutoffAfter } = require('./vendorSettlementSchedule');
const {
  ledgerMatch, ledgerPipeline, monthLabels, sixMonthBounds,
} = require('./vendorTransactionSummaryAggregation');

const cents = (value) => Math.round((Number(value) + Number.EPSILON) * 100);
const money = (value) => cents(value || 0) / 100;
const qty = (value) => Math.round(((Number(value) || 0) + Number.EPSILON) * 1000) / 1000;

function statementRange(startDate, endDate) {
  const filter = {};
  if (startDate) filter.periodEnd = { $gte: new Date(`${startDate}T00:00:00.000Z`) };
  if (endDate) filter.periodStart = { $lte: new Date(`${endDate}T23:59:59.999Z`) };
  return filter;
}

async function getVendorTransactionSummary({
  vendorId, range, locationId, products, includeMoney, now = new Date(),
}) {
  const productStock = products.reduce((result, product) => {
    result.received += product.receivedQty;
    result.inStock += product.currentStock;
    result.warehouseValueCents += Math.round(product.warehouseStock * cents(product.unitPrice));
    result.outletValueCents += Math.round(product.outletStock * cents(product.unitPrice));
    return result;
  }, { received: 0, inStock: 0, warehouseValueCents: 0, outletValueCents: 0 });

  if (!includeMoney) {
    const [units] = await VendorLedger.aggregate([
      { $match: ledgerMatch(vendorId, range, locationId) },
      {
        $group: {
          _id: null,
          sales: { $sum: { $cond: [{ $eq: ['$entryType', 'SALE'] }, '$quantity', 0] } },
        },
      },
    ]);
    const sold = qty(units?.sales);
    const denominator = sold + productStock.inStock;
    return {
      stockPerformance: {
        received: qty(productStock.received),
        sold,
        inStock: qty(productStock.inStock),
        sellThroughPercent: denominator ? Math.round((sold / denominator) * 10000) / 100 : 0,
      },
    };
  }

  const statementFilter = {
    vendorId,
    ...statementRange(range?.$gte?.toISOString().slice(0, 10), range?.$lt
      ? new Date(range.$lt.getTime() - 1).toISOString().slice(0, 10)
      : null),
  };
  const [outlets, statements, settings] = await Promise.all([
    Location.find({
      type: 'OUTLET',
      isActive: { $ne: false },
      ...(locationId ? { _id: locationId } : {}),
    }).select('_id name').lean(),
    VendorStatement.find(statementFilter).sort({ periodStart: -1, createdAt: -1 }).lean(),
    Settings.findOne({ singleton: 'global' }).lean(),
  ]);
  const trendBounds = sixMonthBounds(now);
  const [aggregation] = await VendorLedger.aggregate(ledgerPipeline(
    vendorId,
    range,
    locationId,
    statements,
    outlets.map((outlet) => outlet._id),
    trendBounds,
  ));
  const totals = aggregation?.totals?.[0] || {};
  const accruing = aggregation?.accruing?.[0]?.amountCents || 0;
  const approvedCents = statements.filter((item) => item.status === 'Approved')
    .reduce((sum, item) => sum + cents(item.netPayable), 0);
  const paidStatements = statements.filter((item) => item.status === 'Paid');
  const paidCents = paidStatements.reduce((sum, item) => sum + cents(item.netPayable), 0);
  const netEarningsCents = totals.earningsCents || 0;
  const trendByMonth = new Map((aggregation?.trend || []).map((item) => [item._id, item.amountCents / 100]));
  const trend = monthLabels(now, range).map((month) => ({
    label: month.label,
    amount: month.inRange ? money(trendByMonth.get(month.label) || 0) : 0,
  }));
  const activity = (aggregation?.recent || []).map((item) => ({
    id: String(item._id),
    date: item.createdAt,
    type: item.entryType,
    reference: item.reference || '—',
    productName: item.productName,
    units: qty(item.quantity),
    amount: item.amountCents / 100,
  }));
  const receives = await GoodsReceive.aggregate([
    {
      $match: {
        vendorId,
        ownerType: 'VENDOR',
        status: 'Approved',
        ...(range ? { createdAt: range } : {}),
        ...(locationId ? { warehouseId: locationId } : {}),
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 10 },
    { $project: { _id: 1, createdAt: 1, vendorChallanNumber: 1, lines: 1 } },
  ]);
  const productPrices = new Map(products.map((product) => [product.productId, cents(product.unitPrice)]));
  receives.forEach((receive) => {
    const amountCents = (receive.lines || []).reduce((sum, line) => (
      sum + Math.round((Number(line.acceptedQuantity) || 0) * (productPrices.get(String(line.productId)) || 0))
    ), 0);
    activity.push({
      id: String(receive._id),
      date: receive.createdAt,
      type: 'GRN',
      reference: receive.vendorChallanNumber || String(receive._id).slice(-8),
      productName: null,
      units: qty((receive.lines || []).reduce((sum, line) => sum + (Number(line.acceptedQuantity) || 0), 0)),
      amount: amountCents / 100,
    });
  });
  paidStatements.forEach((statement) => {
    if (!statement.paidAt) return;
    activity.push({
      id: String(statement._id),
      date: statement.paidAt,
      type: 'PAYOUT',
      reference: statement.paymentReference || statement.statementNumber,
      productName: null,
      units: null,
      amount: -money(statement.netPayable),
    });
  });
  activity.sort((a, b) => new Date(b.date) - new Date(a.date) || b.id.localeCompare(a.id));

  const approvedAndAccruingCents = approvedCents + accruing;
  const nextCutoff = nextCutoffAfter(
    settings?.vendorSettlementScheduleHistory,
    {
      cyclePerMonth: settings?.vendorSettlementCyclePerMonth,
      cutoffDates: settings?.vendorPayoutCutoffDates,
    },
    now,
  );
  const statementCounts = { Draft: 0, Approved: 0, Paid: 0 };
  statements.forEach((statement) => { statementCounts[statement.status] += 1; });

  return {
    stockPerformance: {
      received: qty(productStock.received),
      sold: qty(totals.salesUnits),
      inStock: qty(productStock.inStock),
      sellThroughPercent: totals.salesUnits + productStock.inStock
        ? Math.round((totals.salesUnits / (totals.salesUnits + productStock.inStock)) * 10000) / 100
        : 0,
      stockValue: {
        warehouse: money(productStock.warehouseValueCents / 100),
        outlets: money(productStock.outletValueCents / 100),
      },
    },
    financial: {
      sales: { units: qty(totals.salesUnits), amount: (totals.salesAmountCents || 0) / 100 },
      returns: { units: qty(totals.returnUnits), amount: (totals.returnAmountCents || 0) / 100 },
      vendorEarnings: (totals.salesEarningsCents || 0) / 100,
      netEarnings: netEarningsCents / 100,
      paidOut: paidCents / 100,
      approvedAwaitingPayment: approvedCents / 100,
      accruing: accruing / 100,
      balanceDue: approvedAndAccruingCents / 100,
      lastStatement: statements[0] ? {
        periodStart: statements[0].periodStart,
        periodEnd: statements[0].periodEnd,
        amount: money(statements[0].netPayable),
        status: statements[0].status,
      } : null,
      nextCutoff,
      lastPayout: paidStatements.length ? (() => {
        const latest = paidStatements.sort((a, b) => new Date(b.paidAt || 0) - new Date(a.paidAt || 0))[0];
        return {
          date: latest.paidAt,
          method: latest.paymentMethod,
          amount: money(latest.netPayable),
        };
      })() : null,
      statementCounts,
      topProducts: (aggregation?.topProducts || []).map((item) => ({
        productId: String(item._id),
        name: item.productName,
        units: qty(item.units),
        amount: item.amountCents / 100,
      })),
      byOutlet: (aggregation?.outlets || []).map((item) => ({
        locationId: String(item._id),
        name: outlets.find((outlet) => String(outlet._id) === String(item._id))?.name || 'Outlet',
        units: qty(item.units),
        amount: item.amountCents / 100,
      })),
      trend,
      recentActivity: activity.slice(0, 10),
    },
  };
}

module.exports = { getVendorTransactionSummary };
