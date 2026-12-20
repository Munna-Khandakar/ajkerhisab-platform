export class MoneyError extends Error {
  override name = 'MoneyError';
}

/** Raised when two amounts in different currencies are combined. */
export class CurrencyMismatchError extends MoneyError {
  override name = 'CurrencyMismatchError';
  constructor(a: string, b: string) {
    super(`Cannot combine ${a} and ${b} amounts`);
  }
}

/** Raised when user input cannot be represented exactly as money. */
export class MoneyParseError extends MoneyError {
  override name = 'MoneyParseError';
}
