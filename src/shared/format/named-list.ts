/**
 * Parses TMDB list columns (`genres`, `productionCompanies`) into plain name arrays.
 *
 * The columns hold JSON like [{"id": 18, "name": "Drama"}]. Clients only need the names, so
 * ["Drama"] is returned.
 *
 * Data quirk (spec FM-18): 483 productionCompanies values are not valid JSON, because names
 * containing double quotes were not escaped:
 *   [{"name": "Zespól Filmowy "X"", "id": 6804}]
 * JSON.parse throws on these, so we fall back to extracting each name with a regex. The regex
 * anchors on the `", "id":` that always follows a name in this column, which is what lets it keep
 * the quotes inside the name.
 */
const NAME_FOLLOWED_BY_ID = /"name":\s*"(.*?)",\s*"id":/g;

function hasName(value: unknown): value is { name: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}

export function parseNamedList(raw: string | null): string[] {
  if (raw === null || raw.trim() === '') return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(hasName).map((item) => item.name) : [];
  } catch {
    return Array.from(raw.matchAll(NAME_FOLLOWED_BY_ID), (match) => match[1] ?? '').filter(
      (name) => name !== '',
    );
  }
}
