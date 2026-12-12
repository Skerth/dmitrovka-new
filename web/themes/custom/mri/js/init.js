/**
 * Инициализация до первой отрисовки.
 *
 * 1. mri-js — маркер работающего JS.
 * 2. data-bs-theme — по настройке темы: авто = системная схема,
 *    light/dark — фиксированный режим.
 */
(function (drupalSettings) {
  const root = document.documentElement;
  const mri = (drupalSettings && drupalSettings.mri) || {};
  const mode = mri.colorScheme || 'auto';
  const scheme = window.matchMedia('(prefers-color-scheme: dark)');

  root.classList.add('mri-js');

  const setTheme = (dark) => root.setAttribute('data-bs-theme', dark ? 'dark' : 'light');

  if (mode === 'light' || mode === 'dark') {
    setTheme(mode === 'dark');
  } else {
    setTheme(scheme.matches);
    scheme.addEventListener('change', () => setTheme(scheme.matches));
  }
})(window.drupalSettings);
