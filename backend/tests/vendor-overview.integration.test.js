const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');

jest.mock('../models', () => ({
  GoodsReceive: { aggregate: jest.fn() },
  Location: { find: jest.fn() },
  Product: { find: jest.fn() },
  Settings: { findOne: jest.fn() },
  StockMovement: { aggregate: jest.fn() },
  User: { findById: jest.fn() },
  Vendor: { findById: jest.fn() },
  VendorLedger: { aggregate: jest.fn(), find: jest.fn() },
  VendorStatement: { find: jest.fn() },
}));

const models = require('../models');
const vendorRoutes = require('../routes/vendorRoutes');
const errorMiddleware = require('../middlewares/errorMiddleware');

const secret = 'vendor-overview-integration-test-secret';
const userId = new mongoose.Types.ObjectId('65c000000000000000000001');
const vendorId = new mongoose.Types.ObjectId('65c000000000000000000002');
const productId = new mongoose.Types.ObjectId('65c000000000000000000003');
const locationId = new mongoose.Types.ObjectId('65c000000000000000000004');
const centralId = new mongoose.Types.ObjectId('65c000000000000000000005');
const orderId = new mongoose.Types.ObjectId('65c000000000000000000006');
const returnId = new mongoose.Types.ObjectId('65c000000000000000000007');
let permissions;
let ledgerRows;

function query(value) {
  const chain = {
    select: jest.fn(() => chain),
    sort: jest.fn(() => chain),
    lean: jest.fn(async () => value),
  };
  return chain;
}

describe('vendor overview API', () => {
  const app = express();
  app.use(express.json());
  app.use('/api/vendors', vendorRoutes);
  app.use(errorMiddleware);
  const auth = { Authorization: `Bearer ${jwt.sign({ sub: userId.toString() }, secret)}` };

  beforeEach(() => {
    process.env.JWT_SECRET = secret;
    jest.clearAllMocks();
    permissions = ['vendors:read'];
    ledgerRows = [
      {
        _id: new mongoose.Types.ObjectId(), vendorId, productId, orderId, locationId,
        entryType: 'SALE', quantity: 3, vendorPayable: 0.3, companyNet: 0.1,
        createdAt: new Date('2026-08-03T10:00:00.000Z'),
      },
      {
        _id: new mongoose.Types.ObjectId(), vendorId, productId, orderId, returnId, locationId,
        entryType: 'RETURN', quantity: 3, vendorPayable: 0.3, companyNet: -0.1,
        createdAt: new Date('2026-08-05T10:00:00.000Z'),
      },
    ];
    models.User.findById.mockReturnValue({
      populate: jest.fn().mockResolvedValue({
        _id: userId, isActive: true, locationId, roleId: { name: 'Manager', permissions },
      }),
    });
    models.Vendor.findById.mockReturnValue(query({
      _id: vendorId, name: 'Rahim', memberId: 'PB-1', shopName: 'Rahim Store', productCategory: 'Food', mobile: '01700000000',
    }));
    models.Product.find.mockReturnValue(query([{ _id: productId, name: 'Rice', vendorPrice: 0.1, mrp: 0.2 }]));
    models.Location.find.mockImplementation((filter) => query(
      filter.type === 'CENTRAL'
        ? [{ _id: centralId }]
        : [{ _id: locationId, name: 'Main outlet' }],
    ));
    models.StockMovement.aggregate.mockResolvedValue([{
      _id: productId, warehouse: 0.1 + 0.2, outlets: 4, received: 10,
    }]);
    models.VendorLedger.aggregate.mockImplementation(async (pipeline) => {
      if (pipeline.some((stage) => stage.$facet)) {
        return [{
          totals: [{
            salesUnits: 3, returnUnits: 3, salesAmountCents: 90, returnAmountCents: 90,
            earningsCents: 0, salesEarningsCents: 30,
          }],
          accruing: [{ amountCents: 0 }],
          topProducts: [],
          outlets: [],
          trend: [],
          recent: [],
        }];
      }
      if (pipeline.some((stage) => stage.$group?.sales)) return [{ sales: 3 }];
      return [{ _id: productId, soldQty: 3, payableCents: 30 }];
    });
    models.VendorLedger.find.mockImplementation((filter) => query(ledgerRows.filter((entry) => (
      entry.vendorId.toString() === filter.vendorId.toString()
      && entry.createdAt >= filter.createdAt.$gte
      && entry.createdAt < filter.createdAt.$lt
      && (!filter.locationId || entry.locationId.toString() === filter.locationId.toString())
      && (!filter.entryType || filter.entryType.$in.includes(entry.entryType))
    ))));
    models.VendorStatement.find.mockReturnValue(query([]));
    models.Settings.findOne.mockReturnValue(query({ vendorPayoutCutoffDates: [] }));
    models.GoodsReceive.aggregate.mockResolvedValue([]);
  });

  it('returns per-product stock, sales and an aggregated summary without float glitches', async () => {
    const response = await request(app).get(`/api/vendors/${vendorId}/overview`).set(auth);

    expect(response.status).toBe(200);
    expect(response.body.vendor.memberId).toBe('PB-1');
    expect(response.body.products[0]).toMatchObject({
      receivedQty: 10, warehouseStock: 0.3, outletStock: 4, currentStock: 4.3, soldQty: 3, payable: 0.3,
    });
    expect(response.body.summary).toEqual({
      totalProducts: 1, totalAvailableStock: 4.3, totalSoldUnits: 3, totalValuation: 0.43, totalPayable: 0.3,
    });
  });

  it('scopes ledger aggregations to the authenticated location and matches ledger earnings with returns', async () => {
    const response = await request(app)
      .get(`/api/vendors/${vendorId}/overview?startDate=2026-08-01&endDate=2026-08-31`)
      .set(auth);

    expect(response.status).toBe(200);
    const summaryPipeline = models.VendorLedger.aggregate.mock.calls
      .map(([pipeline]) => pipeline)
      .find((pipeline) => pipeline.some((stage) => stage.$facet));
    expect(summaryPipeline[0].$match).toMatchObject({
      vendorId,
      locationId,
      createdAt: {
        $gte: new Date('2026-08-01T00:00:00.000Z'),
        $lt: new Date('2026-09-01T00:00:00.000Z'),
      },
    });
    expect(response.body.transactionSummary.financial).toMatchObject({
      vendorEarnings: 0.3,
      netEarnings: 0,
      sales: { units: 3, amount: 0.9 },
      returns: { units: 3, amount: 0.9 },
    });
    expect(response.body.transactionSummary.financial).not.toHaveProperty('companyMargin');

    const ledgerResponse = await request(app)
      .get(`/api/vendors/${vendorId}/ledger?startDate=2026-08-01&endDate=2026-08-31`)
      .set(auth);
    expect(ledgerResponse.status).toBe(200);
    expect(response.body.transactionSummary.financial.vendorEarnings)
      .toBe(ledgerResponse.body.totals.vendorPayable);
  });

  it('balances approved statements awaiting payment with accruing earnings', async () => {
    models.VendorStatement.find.mockReturnValue(query([{
      _id: new mongoose.Types.ObjectId(),
      periodStart: new Date('2026-08-01T00:00:00.000Z'),
      periodEnd: new Date('2026-08-31T23:59:59.999Z'),
      status: 'Approved',
      netPayable: 12.34,
    }]));
    models.VendorLedger.aggregate.mockImplementation(async (pipeline) => {
      if (pipeline.some((stage) => stage.$facet)) return [{
        totals: [{ salesUnits: 0, returnUnits: 0, earningsCents: 0 }],
        accruing: [{ amountCents: 566 }],
        topProducts: [], outlets: [], trend: [], recent: [],
      }];
      return [{ _id: productId, soldQty: 3, payableCents: 30 }];
    });

    const response = await request(app).get(`/api/vendors/${vendorId}/overview`).set(auth);

    expect(response.status).toBe(200);
    const { financial } = response.body.transactionSummary;
    expect(financial.balanceDue).toBe(18);
    expect(financial.balanceDue).toBe(
      financial.approvedAwaitingPayment + financial.accruing,
    );
  });

  it('returns only stock and product data without vendor-ledger permission', async () => {
    permissions = ['products:read'];
    models.User.findById.mockReturnValue({
      populate: jest.fn().mockResolvedValue({
        _id: userId, isActive: true, locationId,
        roleId: { name: 'Stock Viewer', permissions },
      }),
    });

    const response = await request(app).get(`/api/vendors/${vendorId}/overview`).set(auth);

    expect(response.status).toBe(200);
    expect(response.body.transactionSummary.financial).toBeUndefined();
    expect(response.body.products[0]).not.toHaveProperty('unitPrice');
    expect(response.body.products[0]).not.toHaveProperty('payable');
    expect(response.body.summary).not.toHaveProperty('totalPayable');
    expect(response.body.summary).not.toHaveProperty('totalValuation');
  });

  it('returns zero transaction totals for a vendor with no ledger activity', async () => {
    models.VendorLedger.aggregate.mockImplementation(async (pipeline) => {
      if (pipeline.some((stage) => stage.$facet)) return [{
        totals: [], accruing: [], topProducts: [], outlets: [], trend: [], recent: [],
      }];
      return [];
    });

    const response = await request(app).get(`/api/vendors/${vendorId}/overview`).set(auth);

    expect(response.status).toBe(200);
    expect(response.body.transactionSummary.financial).toMatchObject({
      sales: { units: 0, amount: 0 },
      returns: { units: 0, amount: 0 },
      vendorEarnings: 0,
      netEarnings: 0,
      accruing: 0,
      balanceDue: 0,
    });
  });

  it('returns a non-member vendor code without presenting it as a Probashi member ID', async () => {
    models.Vendor.findById.mockReturnValue(query({
      _id: vendorId,
      name: 'Local Vendor',
      memberId: 'VND-0001',
      vendorCode: 'VND-0001',
      membershipType: 'Non-member',
      shopName: 'Local Shop',
    }));

    const response = await request(app).get(`/api/vendors/${vendorId}/overview`).set(auth);

    expect(response.status).toBe(200);
    expect(response.body.vendor).toEqual(expect.objectContaining({
      memberId: null,
      vendorCode: 'VND-0001',
      membershipType: 'Non-member',
    }));
  });

  it('rejects an invalid date range', async () => {
    const response = await request(app)
      .get(`/api/vendors/${vendorId}/overview?startDate=2026-08-10&endDate=2026-08-01`).set(auth);
    expect(response.status).toBe(400);
  });

  it('returns 404 for an unknown vendor', async () => {
    models.Vendor.findById.mockReturnValue(query(null));
    const response = await request(app).get(`/api/vendors/${vendorId}/overview`).set(auth);
    expect(response.status).toBe(404);
  });
});
