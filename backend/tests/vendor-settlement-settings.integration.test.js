const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');

jest.mock('../models', () => ({
  AuditLog: { create: jest.fn() },
  Location: { findOneAndUpdate: jest.fn(), updateMany: jest.fn() },
  Settings: Object.assign(jest.fn(), { findOne: jest.fn(), findOneAndUpdate: jest.fn() }),
  User: { findById: jest.fn() },
}));

const {
  AuditLog, Settings, User,
} = require('../models');
const settingsRoutes = require('../routes/settingsRoutes');
const errorMiddleware = require('../middlewares/errorMiddleware');

const secret = 'vendor-settlement-settings-test-secret';
const userId = '65b000000000000000000011';
const settingsId = '65b000000000000000000012';
let user;
let stored;

function settingsDocument(fields = {}) {
  const data = {
    _id: settingsId,
    vendorSettlementCyclePerMonth: 1,
    vendorPayoutCutoffDates: [],
    vendorSettlementScheduleHistory: [],
    discountLimitByRole: new Map(),
    ...fields,
  };
  return {
    ...data,
    toObject: () => ({ ...data, discountLimitByRole: Object.fromEntries(data.discountLimitByRole) }),
  };
}

function chain(value) {
  return {
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
}

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', settingsRoutes);
  app.use(errorMiddleware);
  return app;
}

function authHeader() {
  return { Authorization: `Bearer ${jwt.sign({ sub: userId }, secret, { expiresIn: '1h' })}` };
}

describe('vendor settlement settings API', () => {
  const app = createApp();

  beforeEach(() => {
    process.env.JWT_SECRET = secret;
    jest.clearAllMocks();
    user = {
      _id: userId,
      isActive: true,
      roleId: { name: 'Super Admin', permissions: ['*'] },
    };
    stored = settingsDocument();
    Settings.findOne.mockReturnValue(chain(stored));
    Settings.findOneAndUpdate.mockImplementation((filter, update) => {
      stored = settingsDocument({ ...stored, ...update.$set });
      return Promise.resolve(stored);
    });
    User.findById.mockReturnValue({ populate: jest.fn().mockImplementation(async () => user) });
    AuditLog.create.mockResolvedValue({});
  });

  it.each([
    [3, [1, 11, 21]],
    [4, [1, 8, 16, 24]],
  ])('saves and audits a %i-cycle configuration', async (cycleCount, cutoffDates) => {
    stored = settingsDocument({
      vendorSettlementCyclePerMonth: 2,
      vendorPayoutCutoffDates: [1, 16],
    });
    Settings.findOne.mockReturnValue(chain(stored));

    const response = await request(app).put('/api/settings').set(authHeader()).send({
      vendorSettlementCyclePerMonth: cycleCount,
      vendorPayoutCutoffDates: cutoffDates,
    });

    expect(response.status).toBe(200);
    expect(stored.vendorSettlementCyclePerMonth).toBe(cycleCount);
    expect(stored.vendorPayoutCutoffDates).toEqual(cutoffDates);
    expect(stored.vendorSettlementScheduleHistory).toEqual(expect.arrayContaining([
      expect.objectContaining({ cyclePerMonth: 2, cutoffDates: [1, 16] }),
      expect.objectContaining({ cyclePerMonth: cycleCount, cutoffDates }),
    ]));
    expect(AuditLog.create).toHaveBeenLastCalledWith(expect.objectContaining({
      actorId: userId,
      entity: 'VendorSettlementSchedule',
      before: {
        vendorSettlementCyclePerMonth: 2,
        vendorPayoutCutoffDates: [1, 16],
      },
      after: {
        vendorSettlementCyclePerMonth: cycleCount,
        vendorPayoutCutoffDates: cutoffDates,
      },
      metadata: expect.objectContaining({
        changedFields: ['vendorSettlementCyclePerMonth', 'vendorPayoutCutoffDates'],
      }),
    }));
  });

  it('refuses non-Super-Admin schedule changes and preserves the configured schedule on ordinary saves', async () => {
    user.roleId = { name: 'Finance', permissions: ['settings:read', 'settings:write'] };
    stored = settingsDocument({ vendorSettlementCyclePerMonth: 2, vendorPayoutCutoffDates: [1, 16] });
    Settings.findOne.mockReturnValue(chain(stored));

    const denied = await Promise.all([
      request(app).put('/api/settings').set(authHeader()).send({
        vendorSettlementCyclePerMonth: 3,
        vendorPayoutCutoffDates: [1, 11, 21],
      }),
      request(app).put('/api/settings').set(authHeader()).send({
        vendorSettlementCyclePerMonth: 4,
        vendorPayoutCutoffDates: [1, 8, 16, 24],
      }),
    ]);

    expect(denied.map((response) => response.status)).toEqual([403, 403]);
    expect(Settings.findOneAndUpdate).not.toHaveBeenCalled();
    expect(stored).toMatchObject({
      vendorSettlementCyclePerMonth: 2,
      vendorPayoutCutoffDates: [1, 16],
    });

    stored = settingsDocument({
      vatEnabled: false,
      vendorSettlementCyclePerMonth: 4,
      vendorPayoutCutoffDates: [1, 8, 16, 24],
    });
    Settings.findOne.mockReturnValue(chain(stored));
    const saved = await request(app).put('/api/settings').set(authHeader()).send({
      vatEnabled: true,
      vendorSettlementCyclePerMonth: 4,
      vendorPayoutCutoffDates: [1, 8, 16, 24],
    });

    expect(Settings.findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(Settings.findOneAndUpdate.mock.calls[0][1].$set).toEqual({ vatEnabled: true });
    expect(saved.status).toBe(200);
    expect(stored).toMatchObject({
      vatEnabled: true,
      vendorSettlementCyclePerMonth: 4,
      vendorPayoutCutoffDates: [1, 8, 16, 24],
    });
    expect(AuditLog.create).toHaveBeenCalledTimes(1);
  });

  it('validates cutoff dates as whole, increasing days in range', async () => {
    const invalidSchedules = [
      [3, [1, 16, 8]],
      [3, [1, 8.5, 21]],
      [3, [1, 8, 32]],
      [3, [1, 8, 8]],
    ];

    for (const [cycleCount, cutoffDates] of invalidSchedules) {
      const response = await request(app).put('/api/settings').set(authHeader()).send({
        vendorSettlementCyclePerMonth: cycleCount,
        vendorPayoutCutoffDates: cutoffDates,
      });
      expect(response.status).toBe(400);
    }

    expect(Settings.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
