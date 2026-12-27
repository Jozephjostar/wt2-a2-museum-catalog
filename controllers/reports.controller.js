import * as reportsService from '../services/reports.service.js';

export async function exhibitionsSummary(req, res) {
  const report = await reportsService.getExhibitionsSummaryReport(req.query);
  return res.status(200).json(report);
}
