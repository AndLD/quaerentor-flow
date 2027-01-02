#!/usr/bin/env node
// Writes the values that the workflow Deploy sends to a server of the service, from the variables of its process, which hold those of the
// GitHub environment `production`. The names are those of deploy/service/.env.example; one that is not optional and is missing fails the run.
// It prints names and a count only, never a value.
//
// Usage: node deploy/service/env.mjs <output file>      (the file is created readable by its owner only)
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnvFile } from '../sync-github-env.mjs'

const EXAMPLE = fileURLToPath(new URL('./.env.example', import.meta.url))

// The address of the pool's own pages: https:// and a host name, no path, port or trailing slash
const POOL_ADDRESS = /^https:\/\/(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

/** The names that may be left out: each has a default in the code, or turns something off. */
export const OPTIONAL = Object.freeze([
  'ALARM_TELEGRAM_TOKEN',
  'ALARM_TELEGRAM_CHAT',
  'CERTIFICATE_TRIAL',
  'COGNITO_ADMIN_ACCESS_KEY_ID',
  'COGNITO_ADMIN_SECRET_ACCESS_KEY',
  'COGNITO_DOMAIN',
  'CREEM_LIVE_API_KEY',
  'CREEM_LIVE_WEBHOOK_SECRET',
  'CREEM_TEST_API_KEY',
  'CREEM_TEST_WEBHOOK_SECRET',
  'EMAIL_EVENTS_SECRET',
  'EMAIL_EVENTS_TOPIC_ARN',
  'EMAIL_FROM',
  'GEMINI_MODEL',
  'GEMINI_FALLBACK_MODEL',
  'LEGAL_CONTACT_EMAIL',
  'LEGAL_OPERATOR_ADDRESS',
  'LEGAL_OPERATOR_NAME',
  'LOG_LEVEL',
  'SEARCH_CONSOLE_CODE',
  'SEARCH_INDEXING',
  'SENTRY_DSN',
  'SERVICE_CANDIDATES_CLEANUP_DAYS',
  'SERVICE_CANDIDATES_CLEANUP_ENABLED',
  'SES_ACCESS_KEY_ID',
  'SES_CONFIGURATION_SET',
  'SES_REGION',
  'SES_SECRET_ACCESS_KEY',
  'SERVICE_TELEGRAM_BOT_NAME',
  'SERVICE_TELEGRAM_BOT_TOKEN',
  'SUPPORT_EMAIL',
  'SUPPORT_URL',
  'UMAMI_SCRIPT_URL',
  'UMAMI_WEBSITE_ID'
])

// The address of a project in Sentry's EU region, as isEuSentryDsn of the kernel (packages/kernel/src/error-reporting.ts) takes it
const EU_SENTRY_DSN = /^https:\/\/[A-Za-z0-9]{8,64}@([a-z0-9-]+\.)+ingest\.de\.sentry\.io\/\d{1,20}$/

// A name the site is reached by: no scheme, path or port, which the Caddyfile and the guides add themselves
const HOST_NAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

/** The alarm chat's values, pasted by hand into the repository's secrets: the spaces and the line's end around one are not part of it. */
const ALARM = Object.freeze(['ALARM_TELEGRAM_TOKEN', 'ALARM_TELEGRAM_CHAT'])

/**
 * How a key of Creem's test store begins (the same constant as CREEM_TEST_KEY_PREFIX of the billing module, which the API checks at its start); a live
 * key never begins so. The deployment refuses a key in the wrong store's place first, so that the run fails before the server is touched.
 */
const CREEM_TEST_KEY_PREFIX = 'creem_test_'

/** The values of Telegram, pasted by hand the same way. */
const PASTED = Object.freeze([
  ...ALARM,
  'SENTRY_DSN',
  'SERVICE_TELEGRAM_BOT_NAME',
  'SERVICE_TELEGRAM_BOT_TOKEN',
  'COGNITO_ADMIN_ACCESS_KEY_ID',
  'COGNITO_ADMIN_SECRET_ACCESS_KEY',
  'EMAIL_EVENTS_SECRET',
  'EMAIL_EVENTS_TOPIC_ARN',
  'EMAIL_FROM',
  'SES_REGION',
  'SES_ACCESS_KEY_ID',
  'SES_SECRET_ACCESS_KEY'
])

/**
 * The runner's clean-up of the candidate records (I-116, I-176) under the names of the service, for the names the runner reads. The VM's process
 * reads CANDIDATES_CLEANUP_ENABLED and CANDIDATES_CLEANUP_DAYS of the same environment, so the service's own names carry the values and the
 * runner's names exist only in the file written here; a name that is not in an example file of an app never reaches that app (service.sh).
 */
const CLEANUP = Object.freeze({
  SERVICE_CANDIDATES_CLEANUP_ENABLED: 'CANDIDATES_CLEANUP_ENABLED',
  SERVICE_CANDIDATES_CLEANUP_DAYS: 'CANDIDATES_CLEANUP_DAYS'
})

const tidied = (env) => ({ ...env, ...Object.fromEntries(PASTED.map((name) => [name, env[name]?.trim()])) })

/** The `KEY=value` lines, in the order of the example file; throws an Error that names (without values) what is missing or cannot be sent. */
export function serviceValues(exampleText, env) {
  const names = [...parseEnvFile(exampleText).keys()]
  const missing = names.filter((name) => !env[name] && !OPTIONAL.includes(name))
  if (missing.length > 0) throw new Error(`the environment production lacks ${missing.join(', ')}`)
  const unfit = names.filter((name) => /[\r\n']/.test(env[name] ?? ''))
  if (unfit.length > 0) throw new Error(`the value of ${unfit.join(', ')} has a quote or more than one line`)
  if (!HOST_NAME.test(env.SITE_DOMAIN ?? '')) throw new Error('SITE_DOMAIN is a domain name, such as example.com')
  if (env.COGNITO_DOMAIN && !POOL_ADDRESS.test(env.COGNITO_DOMAIN))
    throw new Error("COGNITO_DOMAIN is the pool's address: https:// and a host name")
  // The key that resets a person's multi-factor sign-in (I-171): both or none, as the API refuses to start with one of them
  if (env.COGNITO_ADMIN_ACCESS_KEY_ID && !env.COGNITO_ADMIN_SECRET_ACCESS_KEY)
    throw new Error(
      'COGNITO_ADMIN_SECRET_ACCESS_KEY is missing: it is set with COGNITO_ADMIN_ACCESS_KEY_ID, or neither is'
    )
  if (env.COGNITO_ADMIN_SECRET_ACCESS_KEY && !env.COGNITO_ADMIN_ACCESS_KEY_ID)
    throw new Error(
      'COGNITO_ADMIN_ACCESS_KEY_ID is missing: it is set with COGNITO_ADMIN_SECRET_ACCESS_KEY, or neither is'
    )
  // The emails through SES (16.7): the API refuses to start with a part of them, so the deployment refuses it first, naming the missing one
  const sends = Boolean(env.EMAIL_FROM && env.SES_REGION)
  if (env.EMAIL_FROM && !env.SES_REGION)
    throw new Error('SES_REGION is missing: it is set with EMAIL_FROM, or neither is')
  if (env.SES_REGION && !env.EMAIL_FROM)
    throw new Error('EMAIL_FROM is missing: it is set with SES_REGION, or neither is')
  if (env.EMAIL_FROM && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.EMAIL_FROM))
    throw new Error('EMAIL_FROM is an address, such as no-reply@example.com')
  if (env.SES_REGION && !/^[a-z]{2}(-[a-z]+)+-\d$/.test(env.SES_REGION))
    throw new Error('SES_REGION is an AWS region, such as eu-central-1')
  // The password of an address that SNS posts to: it stands in a URL, so letters, digits, hyphens and underscores, as long as Terraform wants it
  if (env.EMAIL_EVENTS_SECRET && !/^[A-Za-z0-9_-]{32,}$/.test(env.EMAIL_EVENTS_SECRET))
    throw new Error('EMAIL_EVENTS_SECRET is at least 32 letters, digits, hyphens or underscores')
  // The route of SES's events takes only the messages of the service's own topic (I-180): the secret opens it, so it never stands without that topic
  if (env.EMAIL_EVENTS_SECRET && !env.EMAIL_EVENTS_TOPIC_ARN)
    throw new Error('EMAIL_EVENTS_TOPIC_ARN is missing: it is set with EMAIL_EVENTS_SECRET, or neither is')
  if (env.EMAIL_EVENTS_TOPIC_ARN && !env.EMAIL_EVENTS_SECRET)
    throw new Error('EMAIL_EVENTS_SECRET is missing: it is set with EMAIL_EVENTS_TOPIC_ARN, or neither is')
  if (env.EMAIL_EVENTS_TOPIC_ARN) {
    const region = /^arn:aws(?:-cn)?:sns:([a-z]{2}(?:-[a-z]+)+-\d):\d{12}:[A-Za-z0-9_-]{1,256}$/.exec(
      env.EMAIL_EVENTS_TOPIC_ARN
    )?.[1]
    if (region === undefined)
      throw new Error('EMAIL_EVENTS_TOPIC_ARN is an SNS topic ARN, such as arn:aws:sns:eu-central-1:123456789012:name')
    if (env.SES_REGION && region !== env.SES_REGION)
      throw new Error('EMAIL_EVENTS_TOPIC_ARN is in the region of SES_REGION')
  }
  if (env.SES_ACCESS_KEY_ID && !env.SES_SECRET_ACCESS_KEY)
    throw new Error('SES_SECRET_ACCESS_KEY is missing: it is set with SES_ACCESS_KEY_ID, or neither is')
  if (env.SES_SECRET_ACCESS_KEY && !env.SES_ACCESS_KEY_ID)
    throw new Error('SES_ACCESS_KEY_ID is missing: it is set with SES_SECRET_ACCESS_KEY, or neither is')
  if ((env.SES_CONFIGURATION_SET || env.SES_ACCESS_KEY_ID) && !sends)
    throw new Error('SES_CONFIGURATION_SET and the key of SES are set with EMAIL_FROM and SES_REGION, or not at all')
  // The payment gateway (phase 17): each store's key and webhook secret come together, each in its own store's place, and never one secret for both; the
  // API refuses to start otherwise, so the deployment refuses it first, naming the values and never their content
  for (const [store, key, secret] of [
    ['live', 'CREEM_LIVE_API_KEY', 'CREEM_LIVE_WEBHOOK_SECRET'],
    ['test', 'CREEM_TEST_API_KEY', 'CREEM_TEST_WEBHOOK_SECRET']
  ]) {
    if (env[key] && !env[secret]) throw new Error(`${secret} is missing: it is set with ${key}, or neither is`)
    if (env[secret] && !env[key]) throw new Error(`${key} is missing: it is set with ${secret}, or neither is`)
    if (env[key] && env[key].startsWith(CREEM_TEST_KEY_PREFIX) !== (store === 'test'))
      throw new Error(`${key} holds a key of the ${store === 'test' ? 'live' : 'test'} store`)
  }
  if (env.CREEM_LIVE_WEBHOOK_SECRET && env.CREEM_LIVE_WEBHOOK_SECRET === env.CREEM_TEST_WEBHOOK_SECRET)
    throw new Error(
      'CREEM_LIVE_WEBHOOK_SECRET and CREEM_TEST_WEBHOOK_SECRET are the same: each store signs with its own'
    )
  if (env.CERTIFICATE_TRIAL && env.CERTIFICATE_TRIAL !== 'on') throw new Error('CERTIFICATE_TRIAL is on or not set')
  // The address of support goes to every page and to the bot's answers, so the deployment refuses a value that is no address
  if (env.SUPPORT_EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.SUPPORT_EMAIL))
    throw new Error('SUPPORT_EMAIL is an email address, such as support@example.com')
  // The web server refuses to start with an address that is not https, so the deployment refuses it first
  if (env.SUPPORT_URL && !/^https:\/\/[^\s/]+\S*$/.test(env.SUPPORT_URL))
    throw new Error('SUPPORT_URL is an https address, such as https://example.com/donate')
  // The site's id alone turns the measuring on, with the script of Umami's cloud (I-162); the web server refuses to start with the script's address
  // and no id, or with a script that is not https, so the deployment refuses it first
  if (env.UMAMI_SCRIPT_URL && !env.UMAMI_WEBSITE_ID)
    throw new Error('UMAMI_SCRIPT_URL is set only with UMAMI_WEBSITE_ID')
  if (env.UMAMI_SCRIPT_URL && !/^https:\/\/[^\s/]+\S*$/.test(env.UMAMI_SCRIPT_URL))
    throw new Error('UMAMI_SCRIPT_URL is an https address, such as https://umami.example.com/script.js')
  if (
    env.UMAMI_WEBSITE_ID &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(env.UMAMI_WEBSITE_ID)
  )
    throw new Error('UMAMI_WEBSITE_ID is the UUID of the site in Umami')
  // The errors of the code go to Sentry's EU region only (record 0010): the three processes refuse any other address at their start, so the deployment
  // refuses it first, and never prints it
  if (env.SENTRY_DSN && !EU_SENTRY_DSN.test(env.SENTRY_DSN))
    throw new Error(
      'SENTRY_DSN is an address of Sentry’s EU region: https://<key>@<host>.ingest.de.sentry.io/<project id>'
    )
  if (env.SEARCH_INDEXING && env.SEARCH_INDEXING !== 'on') throw new Error('SEARCH_INDEXING is on or not set')
  if (env.SEARCH_CONSOLE_CODE && !/^[A-Za-z0-9_-]{20,100}$/.test(env.SEARCH_CONSOLE_CODE))
    throw new Error('SEARCH_CONSOLE_CODE is the token of the record, without google-site-verification=')
  // The runner refuses to start with any other value, so the deployment refuses it first
  if (env.SERVICE_CANDIDATES_CLEANUP_ENABLED && !['true', 'false'].includes(env.SERVICE_CANDIDATES_CLEANUP_ENABLED))
    throw new Error('SERVICE_CANDIDATES_CLEANUP_ENABLED is true, false or not set')
  if (env.SERVICE_CANDIDATES_CLEANUP_DAYS && !/^[1-9][0-9]{0,5}$/.test(env.SERVICE_CANDIDATES_CLEANUP_DAYS))
    throw new Error('SERVICE_CANDIDATES_CLEANUP_DAYS is a whole number of days, such as 30')
  const values = names.filter((name) => env[name]).map((name) => `${CLEANUP[name] ?? name}=${env[name]}\n`)
  // With the pool's address the API turns the sign-in with Google on, and needs the site's own address, which the pool sends it back to; the links of
  // the emails begin with it too (16.7): derived from the domain, so that no second value can disagree with it
  if (env.COGNITO_DOMAIN || sends) values.push(`SITE_URL=https://${env.SITE_DOMAIN}\n`)
  // The website's address for the search engines, derived from the domain like SITE_URL: only a deployment that is on for them has it
  if (env.SEARCH_INDEXING === 'on') values.push(`SITE_ORIGIN=https://${env.SITE_DOMAIN}\n`)
  return values.join('')
}

function main() {
  const output = process.argv[2]
  if (!output) {
    process.stderr.write('usage: node deploy/service/env.mjs <output file>\n')
    process.exitCode = 2
    return
  }
  try {
    const env = tidied(process.env)
    const text = serviceValues(readFileSync(EXAMPLE, 'utf8'), env)
    writeFileSync(output, text, { mode: 0o600 })
    process.stdout.write(`env: wrote ${text.split('\n').length - 1} values\n`)
    // The service runs without the chat's two values, and says nothing to anyone: the run says so
    if (ALARM.some((name) => !env[name]))
      process.stdout.write(
        '::warning::env: the alarms of the service are off: ALARM_TELEGRAM_TOKEN or ALARM_TELEGRAM_CHAT is not set\n'
      )
  } catch (error) {
    process.stderr.write(`env: ${error.message}\n`)
    process.exitCode = 1
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
