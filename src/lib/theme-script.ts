/**
 * The theme bootstrap, kept free of imports so next.config.ts can load it to hash it for the
 * Content-Security-Policy (see security-headers.ts).
 */
export const THEME_STORAGE_KEY = 'theme';

/**
 * Runs in <head> before first paint so the right theme is applied without a flash.
 * Kept as a string because it is inlined into the document.
 */
export const themeInitScript = `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');var d=s==='dark'||(s!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})();`;
