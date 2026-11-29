jest.mock('../models', () => ({
  AuditLog: { create: jest.fn() },
  Product: { find: jest.fn() },
  Settings: { findOne: jest.fn() },
  StockMovement: { aggregate: jest.fn() },
  Vendor: { find: jest.fn() },
  VendorLedger: { find: jest.fn() },
  VendorStatement: { create: jest.fn(), findOne: jest.fn() },
}));

const models = require('../models');
const { periodForToday, runSettlementJob } = require('../services/vendorSettlementJob');
const { periodBounds } = require('../services/vendorSettlementService');

function query(value) {
  const chain = { select: jest.fn(() => chain), sort: jest.fn(() => chain), lean: jest.fn(async () => value) };
  return chain;
}

describe('vendor settlement scheduled job', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    models.Product.find.mockReturnValue(query([]));
    models.VendorLedger.find.mockReturnValue(query([]));
    models.StockMovement.aggregate.mockResolvedValue([]);
    models.VendorStatement.create.mockImplementation(async ([data]) => [{ ...data, _id: 'x', toObject: () => data }]);
  });

  it('computes the closed period only on a cut-off date', () => {
    expect(periodForToday([1, 16], new Date('2026-08-16T05:00:00Z')))
      .toEqual({ startDate: '2026-08-01', endDate: '2026-08-15' });
    expect(periodForToday([1, 16], new Date('2026-09-01T05:00:00Z')))
      .toEqual({ startDate: '2026-08-16', endDate: '2026-08-31' });
    expect(periodForToday([1], new Date('2026-09-01T05:00:00Z')))
      .toEqual({ startDate: '2026-08-01', endDate: '2026-08-31' });
    expect(periodForToday([1, 16], new Date('2026-08-10T05:00:00Z'))).toBeNull();
  });

  it.each([
    [[1, 11, 21], '2026-03-11', '2026-03-01', '2026-03-10'],
    [[1, 11, 21], '2026-04-01', '2026-03-21', '2026-03-31'],
    [[1, 11, 21], '2026-05-01', '2026-04-21', '2026-04-30'],
    [[1, 8, 16, 24], '2026-03-08', '2026-03-01', '2026-03-07'],
    [[1, 8, 16, 24], '2026-03-16', '2026-03-08', '2026-03-15'],
    [[1, 8, 16, 24], '2026-03-24', '2026-03-16', '2026-03-23'],
    [[1, 8, 16, 24], '2026-04-01', '2026-03-24', '2026-03-31'],
    [[1, 8, 16, 24], '2026-05-01', '2026-04-24', '2026-04-30'],
    [[1, 11, 21], '2026-03-01', '2026-02-21', '2026-02-28'],
    [[1, 11, 21], '2024-03-01', '2024-02-21', '2024-02-29'],
    [[1, 8, 16, 24], '2026-03-01', '2026-02-24', '2026-02-28'],
    [[1, 8, 16, 24], '2024-03-01', '2024-02-24', '2024-02-29'],
    [[1, 11, 21, 31], '2026-05-01', '2026-04-30', '2026-04-30'],
  ])('computes configured %i-cycle period %s correctly', (cutoffs, date, startDate, endDate) => {
    expect(periodForToday(cutoffs, new Date(`${date}T05:00:00Z`)))
      .toEqual({ startDate, endDate });
  });

  it('assigns every ledger day to exactly one 4-cycle statement period', () => {
    const cutoffs = [1, 8, 16, 24];
    const boundaries = [
      '2026-08-08',
      '2026-08-16',
      '2026-08-24',
      '2026-09-01',
    ];
    const periods = boundaries.map((date) => periodForToday(cutoffs, new Date(`${date}T05:00:00Z`)));
    const ledgerLines = Array.from({ length: 31 }, (_, index) => ({
      createdAt: new Date(Date.UTC(2026, 7, index + 1, 12)),
    }));
    const assignmentCounts = ledgerLines.map((line) => periods.filter((period) => {
      const { start, endExclusive } = periodBounds(period.startDate, period.endDate);
      return line.createdAt >= start && line.createdAt < endExclusive;
    }).length);

    expect(periods).toEqual([
      { startDate: '2026-08-01', endDate: '2026-08-07' },
      { startDate: '2026-08-08', endDate: '2026-08-15' },
      { startDate: '2026-08-16', endDate: '2026-08-23' },
      { startDate: '2026-08-24', endDate: '2026-08-31' },
    ]);
    expect(assignmentCounts).toEqual(Array(31).fill(1));
  });

  it('switches schedules at the next old cut-off without changing existing statement periods', async () => {
    const settings = {
      vendorPayoutCutoffDates: [1, 8, 16, 24],
      vendorSettlementScheduleHistory: [
        { cyclePerMonth: 2, cutoffDates: [1, 16] },
        { cyclePerMonth: 4, cutoffDates: [1, 8, 16, 24], effectiveFrom: new Date('2026-08-16T00:00:00.000Z') },
      ],
    };
    const existing = {
      vendorId: 'v1',
      periodStart: new Date('2026-08-01T00:00:00.000Z'),
      periodEnd: new Date('2026-08-15T23:59:59.999Z'),
      status: 'Approved',
    };
    models.Settings.findOne.mockReturnValue(query(settings));
    models.Vendor.find.mockReturnValue(query([{ _id: 'v1' }]));
    models.VendorStatement.findOne.mockImplementation((filter) => query(
      filter.periodStart.getTime() === existing.periodStart.getTime()
        && filter.periodEnd.getTime() === existing.periodEnd.getTime()
        ? existing
        : null,
    ));

    const oldScheduleCutoff = await runSettlementJob(new Date('2026-08-16T05:00:00Z'));
    const nextNewScheduleCutoff = await runSettlementJob(new Date('2026-08-24T05:00:00Z'));
    const followingNewScheduleCutoff = await runSettlementJob(new Date('2026-09-01T05:00:00Z'));

    expect(oldScheduleCutoff).toMatchObject({
      created: 0,
      skipped: 1,
      period: { startDate: '2026-08-01', endDate: '2026-08-15' },
    });
    expect(nextNewScheduleCutoff.period).toEqual({
      startDate: '2026-08-16',
      endDate: '2026-08-23',
    });
    expect(followingNewScheduleCutoff.period).toEqual({
      startDate: '2026-08-24',
      endDate: '2026-08-31',
    });
    const switchPeriods = [
      oldScheduleCutoff.period,
      nextNewScheduleCutoff.period,
      followingNewScheduleCutoff.period,
    ];
    const dailyAssignments = Array.from({ length: 31 }, (_, index) => {
      const timestamp = new Date(Date.UTC(2026, 7, index + 1, 12));
      return switchPeriods.filter((period) => {
        const { start, endExclusive } = periodBounds(period.startDate, period.endDate);
        return timestamp >= start && timestamp < endExclusive;
      }).length;
    });
    expect(dailyAssignments).toEqual(Array(31).fill(1));
    expect(existing).toMatchObject({ status: 'Approved' });
    expect(models.VendorStatement.create).toHaveBeenCalledTimes(2);
    expect(models.VendorStatement.create.mock.calls[0][0][0]).toMatchObject({
      periodStart: new Date('2026-08-16T00:00:00.000Z'),
      periodEnd: new Date('2026-08-23T23:59:59.999Z'),
    });
  });

  it('creates system-audited Draft statements once per vendor period', async () => {
    models.Settings.findOne.mockReturnValue(query({ vendorPayoutCutoffDates: [1, 16] }));
    models.Vendor.find.mockReturnValue(query([{ _id: 'v1' }, { _id: 'v2' }]));
    models.VendorStatement.findOne
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query({ _id: 'existing' }));

    const result = await runSettlementJob(new Date('2026-08-16T05:00:00Z'));

    expect(result).toMatchObject({ created: 1, skipped: 1 });
    expect(models.VendorStatement.create).toHaveBeenCalledTimes(1);
    expect(models.VendorStatement.create.mock.calls[0][0][0]).toMatchObject({
      vendorId: 'v1', status: 'Draft', autoGenerated: true,
    });
    expect(models.AuditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      metadata: expect.objectContaining({ system: true }),
    }));
  });

  it('does nothing off a cut-off date', async () => {
    models.Settings.findOne.mockReturnValue(query({ vendorPayoutCutoffDates: [1, 16] }));
    const result = await runSettlementJob(new Date('2026-08-10T05:00:00Z'));
    expect(result.created).toBe(0);
    expect(models.VendorStatement.create).not.toHaveBeenCalled();
  });

  it('is idempotent when the same cut-off job is run twice', async () => {
    const savedStatements = [];
    models.Settings.findOne.mockReturnValue(query({ vendorPayoutCutoffDates: [1, 16] }));
    models.Vendor.find.mockReturnValue(query([{ _id: 'v1' }]));
    models.VendorStatement.findOne.mockImplementation((filter) => query(
      savedStatements.find((statement) => (
        statement.vendorId === filter.vendorId
        && statement.periodStart.getTime() === filter.periodStart.getTime()
        && statement.periodEnd.getTime() === filter.periodEnd.getTime()
      )) || null,
    ));
    models.VendorStatement.create.mockImplementation(async ([data]) => {
      savedStatements.push(data);
      return [{ ...data, _id: 'x', toObject: () => data }];
    });

    const first = await runSettlementJob(new Date('2026-08-16T05:00:00Z'));
    const second = await runSettlementJob(new Date('2026-08-16T05:00:00Z'));

    expect(first.created).toBe(1);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(1);
    expect(savedStatements).toHaveLength(1);
  });
});
