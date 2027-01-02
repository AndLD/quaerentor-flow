// Tests of the gateway's catalog files (task 17.1): the four products that test and live share, their prices against the plans of the
// specification, and the file of the test store alone, which must never name a product of live. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')
const CATALOG = JSON.parse(read('./creem.catalog.json'))
const TEST_ONLY = JSON.parse(read('./creem.test-only.catalog.json'))
const PLANS = read('../../docs/product/plans-and-limits.md')

/** The keys that the service names the products by; 17.2 and later build on them, so a rename is a change of the plan. */
const KEYS = ['plus-monthly', 'plus-yearly', 'pro-monthly', 'pro-yearly']
const PERIOD = { monthly: 'every-month', yearly: 'every-year' }

/** The price in cents of a plan and a period, read from the table of plans-and-limits.md ("$3 a month or $18 a year"). */
function specifiedPrice(plan, period) {
  const row = PLANS.split('\n').find((line) => line.startsWith(`| **${plan}** |`))
  assert.ok(row, `the plan ${plan} has a row in plans-and-limits.md`)
  const match = row.match(/\$(\d+) a month or \$(\d+) a year/)
  assert.ok(match, `the row of ${plan} gives a monthly and a yearly price`)
  return Number(period === 'monthly' ? match[1] : match[2]) * 100
}

describe('creem.catalog.json', () => {
  it('holds exactly the four products, each keyed by its external_id', () => {
    assert.deepEqual(CATALOG.products.map((product) => product.external_id).sort(), [...KEYS].sort())
    assert.equal(CATALOG.version, 1)
    assert.equal(CATALOG.discounts, undefined, 'the codes are the service’s, never the catalog’s')
  })

  for (const key of KEYS) {
    const [plan, period] = key.split('-')
    const name = plan[0].toUpperCase() + plan.slice(1)
    it(`sells ${key} in USD with the tax inside, at the price of the specification`, () => {
      const product = CATALOG.products.find((entry) => entry.external_id === key)
      assert.equal(product.currency, 'USD')
      assert.equal(product.tax_mode, 'inclusive')
      assert.equal(product.billing_type, 'recurring')
      assert.equal(product.billing_period, PERIOD[period])
      assert.equal(product.price, specifiedPrice(name, period))
      assert.equal(product.trial_period_days, undefined, 'the service runs the trial, not the gateway')
    })
  }
})

describe('creem.test-only.catalog.json', () => {
  it('names no product of live, so that applying it to live could not change one', () => {
    for (const product of TEST_ONLY.products) {
      assert.match(product.external_id, /^test-/)
      assert.ok(!KEYS.includes(product.external_id))
    }
    for (const discount of TEST_ONLY.discounts ?? []) assert.match(discount.external_id, /^test-/)
  })
})
