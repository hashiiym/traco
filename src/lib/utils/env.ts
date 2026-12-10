const PLACEHOLDER_MARKERS = [
  "replace-with-",
  "REPLACE_WITH_",
  "you@example.com",
  "traco-service@project.iam.gserviceaccount.com",
];

export function getRealEnvValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (PLACEHOLDER_MARKERS.some((marker) => trimmed.includes(marker))) {
    return undefined;
  }
  return trimmed;
}
