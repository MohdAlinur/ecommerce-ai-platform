export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'auratech_theme';

export function normalizeTheme(value: unknown): ThemeMode | null {
  if (value === 'light' || value === 'dark') {
    return value;
  }
  return null;
}

export function resolveInitialTheme(
  stored: unknown,
  prefersDark: boolean,
): ThemeMode {
  const normalized = normalizeTheme(stored);
  if (normalized) {
    return normalized;
  }
  return prefersDark ? 'dark' : 'light';
}

export function getNextTheme(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}
