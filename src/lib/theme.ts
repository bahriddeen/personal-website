import { useCallback, useSyncExternalStore } from 'react';
import { THEME_STORAGE_KEY } from '@/lib/theme-script';

export { themeInitScript } from '@/lib/theme-script';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = THEME_STORAGE_KEY;
const listeners = new Set<() => void>();

function stored(): Theme | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'dark' || v === 'light' ? v : null;
  } catch {
    return null;
  }
}

function apply(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

function getSnapshot(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function getServerSnapshot(): Theme {
  return 'light';
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Until the visitor picks a theme, keep following the system setting.
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onSystemChange = () => {
    if (stored()) return;
    apply(mq.matches ? 'dark' : 'light');
    onChange();
  };
  mq.addEventListener('change', onSystemChange);
  return () => {
    listeners.delete(onChange);
    mq.removeEventListener('change', onSystemChange);
  };
}

export function setTheme(theme: Theme) {
  apply(theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage: the choice just won't persist.
  }
  listeners.forEach((l) => l());
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const toggle = useCallback(() => setTheme(getSnapshot() === 'dark' ? 'light' : 'dark'), []);
  return { theme, toggle };
}
