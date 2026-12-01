/**
 * Normalized token symbol fragment used for ZIP root directory names (before `-rwa`).
 * Must stay in sync with {@link sanitizeDirectoryName}.
 */
export function sanitizeTokenSymbolDirectoryBase(symbol: string): string {
  return symbol
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Sanitize a token symbol into a valid directory name for the ZIP root.
 *
 * Algorithm: lowercase → replace each run of non-alphanumerics with one hyphen →
 * trim the leading/trailing hyphen → append `-rwa`. Every step is linear in the
 * input length (no backtracking on long hyphen runs).
 */
export function sanitizeDirectoryName(symbol: string): string {
  return `${sanitizeTokenSymbolDirectoryBase(symbol)}-rwa`;
}
