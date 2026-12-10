const EXACT_PLACEHOLDERS = new Set([
  "you@example.com",
  "traco-service@project.iam.gserviceaccount.com",
]);

const PLACEHOLDER_PREFIXES = [
  "replace-with-",
  "REPLACE_WITH_",
  "pk_test_replace-with-",
  "sk_test_replace-with-",
];

export function getRealEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let trimmed = value.trim();
  if (!trimmed) return undefined;

  // Strip accidental matching surrounding quotes copied from .env files into hosting UIs
  while (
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

export function normalizeEmail(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase();
  return trimmed || undefined;
}

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailAddress(value: string | undefined | null): boolean {
  if (!value) return false;
  return BASIC_EMAIL_REGEX.test(value.trim());
}
