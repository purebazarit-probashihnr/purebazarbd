function ledgerMatch(vendorId, range, locationId) {
  return {
    vendorId,
    ...(range ? { createdAt: range } : {}),
    ...(locationId ? { locationId } : {}),
  };
}

function ledgerPipeline(vendorId, range, locationId, periods, outletIds, trendBounds) {
  const noStatementPeriods = periods.map(({ periodStart, periodEnd }) => ({
    createdAt: { $gte: periodStart, $lte: periodEnd },
  }));
  const trendStart = range?.$gte
    ? new Date(Math.max(range.$gte.getTime(), trendBounds.start.getTime()))
    : trendBounds.start;
  const trendEnd = range?.$lt
    ? new Date(Math.min(range.$lt.getTime(), trendBounds.end.getTime()))
    : trendBounds.end;
  return [
    { $match: ledgerMatch(vendorId, range, locationId) },
    {
      $lookup: {
        from: 'orders',
        let: { orderId: '$orderId', productId: '$productId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$orderId'] } } },
          { $unwind: '$lines' },
          { $match: { $expr: { $eq: ['$lines.productId', '$$productId'] } } },
          { $project: { _id: 0, orderNumber: 1, productName: '$lines.productName', amount: '$lines.total' } },
        ],
        as: 'orderLine',
      },
    },
    {
      $lookup: {
        from: 'returns',
        let: { returnId: '$returnId', productId: '$productId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$_id', '$$returnId'] } } },
          { $unwind: '$lines' },
          { $match: { $expr: { $eq: ['$lines.productId', '$$productId'] } } },
          { $project: { _id: 0, returnNumber: 1, amount: '$lines.amount' } },
        ],
        as: 'returnLine',
      },
    },
    {
      $set: {
        orderLine: { $arrayElemAt: ['$orderLine', 0] },
        returnLine: { $arrayElemAt: ['$returnLine', 0] },
      },
    },
    {
      $facet: {
        totals: [{
          $group: {
            _id: null,
            salesUnits: { $sum: { $cond: [{ $eq: ['$entryType', 'SALE'] }, '$quantity', 0] } },
            returnUnits: { $sum: { $cond: [{ $eq: ['$entryType', 'RETURN'] }, '$quantity', 0] } },
            salesAmountCents: {
              $sum: {
                $cond: [
                  { $eq: ['$entryType', 'SALE'] },
                  { $round: [{ $multiply: [{ $ifNull: ['$orderLine.amount', 0] }, 100] }, 0] },
                  0,
                ],
              },
            },
            returnAmountCents: {
              $sum: {
                $cond: [
                  { $eq: ['$entryType', 'RETURN'] },
                  { $round: [{ $multiply: [{ $ifNull: ['$returnLine.amount', 0] }, 100] }, 0] },
                  0,
                ],
              },
            },
            earningsCents: {
              $sum: {
                $multiply: [
                  { $round: [{ $multiply: ['$vendorPayable', 100] }, 0] },
                  { $cond: [{ $eq: ['$entryType', 'SALE'] }, 1, -1] },
                ],
              },
            },
            salesEarningsCents: {
              $sum: {
                $cond: [
                  { $eq: ['$entryType', 'SALE'] },
                  { $round: [{ $multiply: ['$vendorPayable', 100] }, 0] },
                  0,
                ],
              },
            },
          },
        }],
        accruing: [
          ...(noStatementPeriods.length ? [{ $match: { $nor: noStatementPeriods } }] : []),
          {
            $group: {
              _id: null,
              amountCents: {
                $sum: {
                  $multiply: [
                    { $round: [{ $multiply: ['$vendorPayable', 100] }, 0] },
                    { $cond: [{ $eq: ['$entryType', 'SALE'] }, 1, -1] },
                  ],
                },
              },
            },
          },
        ],
        topProducts: [
          { $match: { entryType: 'SALE' } },
          {
            $group: {
              _id: '$productId',
              productName: { $first: '$orderLine.productName' },
              units: { $sum: '$quantity' },
              amountCents: {
                $sum: { $round: [{ $multiply: [{ $ifNull: ['$orderLine.amount', 0] }, 100] }, 0] },
              },
            },
          },
          { $sort: { amountCents: -1, _id: 1 } },
          { $limit: 5 },
        ],
        outlets: [
          ...(outletIds.length
            ? [{ $match: { entryType: 'SALE', locationId: { $in: outletIds } } }]
            : [{ $match: { _id: null } }]),
          {
            $group: {
              _id: '$locationId',
              units: { $sum: '$quantity' },
              amountCents: {
                $sum: { $round: [{ $multiply: [{ $ifNull: ['$orderLine.amount', 0] }, 100] }, 0] },
              },
            },
          },
          { $sort: { amountCents: -1, _id: 1 } },
        ],
        trend: [
          { $match: { createdAt: { $gte: trendStart, $lt: trendEnd } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'UTC' } },
              amountCents: {
                $sum: {
                  $multiply: [
                    { $round: [{ $multiply: ['$vendorPayable', 100] }, 0] },
                    { $cond: [{ $eq: ['$entryType', 'SALE'] }, 1, -1] },
                  ],
                },
              },
            },
          },
          { $sort: { _id: 1 } },
        ],
        recent: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 10 },
          {
            $project: {
              _id: 1,
              createdAt: 1,
              entryType: 1,
              quantity: 1,
              productName: { $ifNull: ['$orderLine.productName', '$productId'] },
              reference: {
                $cond: [
                  { $eq: ['$entryType', 'SALE'] },
                  '$orderLine.orderNumber',
                  '$returnLine.returnNumber',
                ],
              },
              amountCents: {
                $cond: [
                  { $eq: ['$entryType', 'SALE'] },
                  { $round: [{ $multiply: [{ $ifNull: ['$orderLine.amount', 0] }, 100] }, 0] },
                  { $multiply: [{ $round: [{ $multiply: [{ $ifNull: ['$returnLine.amount', 0] }, 100] }, 0] }, -1] },
                ],
              },
            },
          },
        ],
      },
    },
  ];
}

function sixMonthBounds(now) {
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

function monthLabels(now, range) {
  const labels = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const key = date.toISOString().slice(0, 7);
    const monthStart = new Date(`${key}-01T00:00:00.000Z`);
    const monthEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
    const inRange = (!range?.$gte || monthEnd > range.$gte)
      && (!range?.$lt || monthStart < range.$lt);
    labels.push({ label: key, amount: 0, inRange });
  }
  return labels;
}

module.exports = { ledgerMatch, ledgerPipeline, monthLabels, sixMonthBounds };
