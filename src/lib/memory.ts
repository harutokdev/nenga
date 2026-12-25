/** Small preferences kept on this phone only. Private browsing may refuse; that is fine. */
const PREFIX = 'nenga.';

export function recall(key: string): string {
  try {
    return localStorage.getItem(PREFIX + key) ?? '';
  } catch {
    return '';
  }
}

export function remember(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Nothing depends on it: the name is simply typed again next time.
  }
}
