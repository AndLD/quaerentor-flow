import { ConfigurationError } from '@quaerentor/kernel'

export interface EmailEventsSettings {
  /** The password of the subscription's address; empty, the route of the events is not there. */
  readonly secret: string
  /** The ARN of the SNS topic that SES publishes to (an output of deploy/terraform/identity); the messages of any other topic are refused. */
  readonly topicArn: string
  /** SES's region (empty without the sender): the topic is in it. */
  readonly region: string
}

/** `arn:aws:sns:<region>:<account>:<name>`, as Terraform prints the topic's (the partition `aws-cn` is China's). */
const TOPIC_ARN = /^arn:aws(?:-cn)?:sns:([a-z]{2}(?:-[a-z]+)+-\d):\d{12}:[A-Za-z0-9_-]{1,256}$/

/**
 * The settings of the route of SES's events, when they can work: the secret opens the route, so it is set with the topic whose messages are
 * taken, and the topic with the secret (an open route would take any message that the address's password lets in, I-180). Neither is the route's absence.
 */
export function emailEventsOf({ secret, topicArn, region }: EmailEventsSettings): { secret: string; topicArn: string } {
  const problems: string[] = []
  if (secret !== '' && topicArn === '') problems.push('EMAIL_EVENTS_TOPIC_ARN: needed with EMAIL_EVENTS_SECRET')
  if (secret === '' && topicArn !== '') problems.push('EMAIL_EVENTS_SECRET: needed with EMAIL_EVENTS_TOPIC_ARN')
  if (topicArn !== '') {
    const topicRegion = TOPIC_ARN.exec(topicArn)?.[1]
    if (topicRegion === undefined)
      problems.push('EMAIL_EVENTS_TOPIC_ARN: an SNS topic ARN, arn:aws:sns:<region>:<account>:<name>')
    else if (region !== '' && topicRegion !== region)
      problems.push('EMAIL_EVENTS_TOPIC_ARN: in the region of SES_REGION')
  }
  if (problems.length > 0) throw new ConfigurationError(problems)
  return { secret, topicArn }
}
