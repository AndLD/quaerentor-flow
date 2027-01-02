import type { Report, ReportAllowance, ReportSummary } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** The signed-in visitor's own reports, the last changed first (task 18.2). */
export async function readReports(): Promise<ReportSummary[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/support/reports'), 'the reports')).reports
}

/** One of the visitor's own reports with its conversation, or nothing when it is not theirs. */
export async function readReport(reportId: string): Promise<Report | null> {
  const api = await createServerApi()
  const answer = await api.GET('/support/reports/{reportId}', { params: { path: { reportId } } })
  // A name that is no id, or a report of another, is one that does not exist
  if (answer.response.status === 404 || answer.response.status === 400) return null
  return answerOf(answer, 'a report')
}

/** How many new reports the visitor has left, and whether pictures can be kept. */
export async function readReportAllowance(): Promise<ReportAllowance> {
  const api = await createServerApi()
  return answerOf(await api.GET('/support/reports/allowance'), 'the allowance of reports')
}
