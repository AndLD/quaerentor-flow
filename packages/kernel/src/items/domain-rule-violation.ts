/** A value broke a rule of the domain: a bug of the caller or bad data from the store, never a failure of a service. */
export class DomainRuleViolation extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DomainRuleViolation'
  }
}
