const EXACT_PLACEHOLDERS = new Set([
  "you@example.com",
  "traco-service@project.iam.gserviceaccount.com",
]);

const PLACEHOLDER_PREFIXES = ["replace-with-", "REPLACE_WITH_"];

export function getRealEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let trimmed = value.trim();
  if (!trimmed) return undefined;

  // Strip accidental matching surrounding quotes copied from .env files into hosting UIs
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return undefined;

  if (
    EXACT_PLACEHOLDERS.has(trimmed) ||
    PLACEHOLDER_PREFIXES.some((prefix) => trimmed.includes(prefix))
  ) {
    return undefined;
  }
  return trimmed;
}

export function getFirstRealEnvValue(
  ...candidates: Array<string | undefined>
): string | undefined {
  for (const candidate of candidates) {
    const val = getRealEnvValue(candidate);
    if (val) return val;
  }
  return undefined;
}
