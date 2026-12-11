/**
 * Money formatting. The stories ask for budgets "displayed in dollars", e.g. 4000000 -> "$4,000,000".
 *
 * Budgets in the source are whole dollars, so no cents are shown. A budget of 0 is formatted as
 * "$0": in this TMDB data 0 usually means "unknown", but the API reports the source value rather
 * than reinterpreting it, and the README documents what 0 means (spec D11).
 */
const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatUsd(amount: number | null): string | null {
  return amount === null ? null : usd.format(amount);
}
