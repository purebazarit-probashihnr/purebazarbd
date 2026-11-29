const { getVendorOverview } = require('../services/vendorOverviewService');

async function overview(req, res, next) {
  try {
    const permissions = req.user?.permissions || [];
    const includeMoney = permissions.includes('*') || permissions.includes('vendors:read');
    const data = await getVendorOverview(req.params.vendorId, {
      ...req.query,
      locationId: req.locationId,
      includeMoney,
    });
    return res.json({ success: true, ...data });
  } catch (error) {
    return next(error);
  }
}

module.exports = { overview };
