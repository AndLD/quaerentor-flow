import { type FixedItemTestProblem, type FixedItemTestResult, fixedItemTestSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { createApiClient } from '@/lib/api/client'
import { type ItemDraft, type SecretValues, testOf } from '@/lib/bots/items-draft'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PendingLabel } from '@/components/account/pending-label'

/** The test of an item's requests: sent now as the form holds them, with each answer and the values read from it. */
export function RequestTest({
  botId,
  item,
  typed
}: {
  botId: string
  item: ItemDraft
  typed: SecretValues
}): JSX.Element {
  const t = useTranslations('Bots.items')
  const [api] = useState(() => createApiClient())
  const [result, setResult] = useState<FixedItemTestResult>()
  const form = useApiForm({
    schema: fixedItemTestSchema,
    send: (body) => api.POST('/bots/{botId}/fixed-item-tests', { params: { path: { botId } }, body }),
    onSuccess: (_body, answer) => {
      setResult(answer)
    }
  })
  const problemText = ({ code, detail }: FixedItemTestProblem): string =>
    detail === undefined ? t(`testProblem.${code}`) : `${t(`testProblem.${code}`)} (${detail})`

  return (
    <div className="grid min-w-0 gap-3">
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        disabled={form.pending}
        onClick={() => {
          setResult(undefined)
          void form.run(testOf(item, typed))
        }}
      >
        <PendingLabel pending={form.pending} label={t('test')} pendingLabel={t('testing')} />
      </Button>
      <p className="text-sm text-muted-foreground">{t('testHint')}</p>
      {form.invalid.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {t('testInvalid')}
        </p>
      )}
      <FormFailure failure={form.failure} />
      <div role="status" className="grid min-w-0 gap-3 text-sm">
        {result?.answers.map((answer, index) => (
          <div key={answer.requestId} className="grid min-w-0 gap-1">
            <p className="font-medium">{t('answer', { number: index + 1 })}</p>
            {answer.problem && <p className="text-destructive">{problemText(answer.problem)}</p>}
            {answer.body !== undefined && (
              <pre
                tabIndex={0}
                aria-label={t('answer', { number: index + 1 })}
                className="max-h-60 overflow-auto rounded-md border p-3 text-xs break-all whitespace-pre-wrap"
              >
                {answer.body}
              </pre>
            )}
            {answer.cut && <p className="text-muted-foreground">{t('answerCut')}</p>}
          </div>
        ))}
        {result !== undefined && result.values.length > 0 && (
          <dl className="grid gap-1">
            {result.values.map((value) => (
              <div key={value.name} className="flex flex-wrap gap-x-2">
                <dt className="font-medium">{`{${value.name}}`}</dt>
                <dd className={value.problem ? 'text-destructive' : 'break-all'}>
                  {value.problem ? problemText(value.problem) : value.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  )
}
