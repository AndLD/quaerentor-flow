import { EMAIL_KIND_GROUP, EMAIL_KIND_GROUP_OF, REPORT_STATUS } from '@quaerentor/contracts'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { renderEmail } from '../../src/notifications/application/email-render.js'
import { EMAIL_LANGUAGES, titleOf } from '../../src/notifications/application/email-titles.js'

// The emails that tell a user of an answer and of a change of the status of a report (task 18.6), and the email that tells the admins of an incident.

const SITE = 'https://news.example'
const REPORT = '00000000-0000-4000-8000-0000000000b1'
const INCIDENT = '00000000-0000-4000-8000-0000000000c1'
const render = (
  template: Parameters<typeof renderEmail>[0]['template'],
  language: string,
  params = {}
): ReturnType<typeof renderEmail> => renderEmail({ template, params, language, siteUrl: SITE })

describe('the emails of the support (task 18.6)', () => {
  it('are sent to one person, on at first, as the emails to one person are', () => {
    expect(EMAIL_KIND_GROUP_OF[NOTIFICATION_KIND.ProblemReplied]).toBe(EMAIL_KIND_GROUP.One)
    expect(EMAIL_KIND_GROUP_OF[NOTIFICATION_KIND.ReportStatusChanged]).toBe(EMAIL_KIND_GROUP.One)
  })

  it.each(EMAIL_LANGUAGES)(
    'lead an answer to the page of the report, in %s, and say that an answer to the email does not reach us',
    (language) => {
      const email = render(NOTIFICATION_KIND.ProblemReplied, language, { reportId: REPORT })

      expect(email.subject).toContain(titleOf(NOTIFICATION_KIND.ProblemReplied, language))
      expect(email.text).toContain(`${SITE}/${language}/app/reports/${REPORT}`)
      expect(email.html).toContain(`href="${SITE}/${language}/app/reports/${REPORT}"`)
      expect(email.text.split('\n')).toHaveLength(5)
      // The line that says that an answer to the email is not read
      expect(email.text.split('\n')[1]).toMatch(/\S{3}/)
      expect(email.text.split('\n')[1]).not.toBe(titleOf(NOTIFICATION_KIND.ProblemReplied, language))
    }
  )

  it.each(EMAIL_LANGUAGES)(
    'name the new status of the report in the language of the user, %s, once for an answer and a status together',
    (language) => {
      const status = render(NOTIFICATION_KIND.ReportStatusChanged, language, {
        reportId: REPORT,
        status: REPORT_STATUS.Resolved
      })
      const both = render(NOTIFICATION_KIND.ProblemReplied, language, {
        reportId: REPORT,
        status: REPORT_STATUS.WontFix
      })
      const answer = render(NOTIFICATION_KIND.ProblemReplied, language, { reportId: REPORT })

      expect(status.subject).toContain(titleOf(NOTIFICATION_KIND.ReportStatusChanged, language))
      expect(status.text.split('\n')[2]).not.toBe(answer.text.split('\n')[2])
      expect(status.text).toContain(`/app/reports/${REPORT}`)
      expect(both.text.split('\n').length).toBe(answer.text.split('\n').length + 1)
    }
  )

  it('writes the status and the open link in English, and holds no word but the service’s', () => {
    const email = render(NOTIFICATION_KIND.ReportStatusChanged, 'en', {
      reportId: REPORT,
      status: REPORT_STATUS.InProgress
    })

    expect(email.text).toContain('Status: In progress')
    expect(email.text).toContain('Open the report')
    expect(email.text).toContain('An answer to this email does not reach us.')
  })

  it('writes the narrow no-break space of French before the colon of the status', () => {
    const email = render(NOTIFICATION_KIND.ReportStatusChanged, 'fr', {
      reportId: REPORT,
      status: REPORT_STATUS.Resolved
    })

    expect(email.text).toContain('Statut\u202f: Résolu')
  })

  it('leads the admins’ email of an incident to its page, saying its severity', () => {
    const email = render(NOTIFICATION_KIND.Incident, 'en', { incidentId: INCIDENT, source: 'stage', severity: 'high' })

    expect(email.text).toContain(`${SITE}/en/admin/support/incidents/${INCIDENT}`)
    expect(email.text).toContain('Severity: High')
    expect(email.text).toContain('Open the incident')
  })

  it('keeps an email of an event with no report where it was: the service page, with no word of a report', () => {
    const email = render(NOTIFICATION_KIND.ProblemReplied, 'en', {})

    expect(email.text).not.toContain('An answer to this email does not reach us.')
    expect(email.text).toContain(`${SITE}/en/app`)
  })

  it('shows a status that is not on the list as it was given, and no severity for another kind', () => {
    const status = render(NOTIFICATION_KIND.ReportStatusChanged, 'en', { reportId: REPORT, status: 'odd' })
    const other = render(NOTIFICATION_KIND.Incident, 'en', { incidentId: INCIDENT, severity: 'odd' })

    expect(status.text).toContain('Status: odd')
    expect(other.text).toContain('Severity: odd')
  })

  it.each(EMAIL_LANGUAGES)('says the severity of an incident in the language of the admin, %s', (language) => {
    const email = render(NOTIFICATION_KIND.Incident, language, { incidentId: INCIDENT, severity: 'critical' })
    const low = render(NOTIFICATION_KIND.Incident, language, { incidentId: INCIDENT, severity: 'low' })

    expect(email.text).toContain(`/${language}/admin/support/incidents/${INCIDENT}`)
    expect(email.text).not.toBe(low.text)
    expect(email.text).not.toContain('critical')
  })

  it.each(['de', 'pl'])('says when a maintenance starts and when it is expected to end, in %s', (language) => {
    const email = render(NOTIFICATION_KIND.MaintenanceAnnounced, language, {
      startsAt: '2027-01-10T10:00:00.000Z',
      expectedEnd: '2027-01-10T11:00:00.000Z'
    })

    expect(email.text).toContain('2027')
    expect(email.text.split('\n')[1]).toMatch(/\S{3}.*\S{3}/)
  })
})
