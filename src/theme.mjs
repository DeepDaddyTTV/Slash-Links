export const DEFAULTS = {
  light: { Accent: '#0A6E52', Background: '#F3F6F4', Panel: '#FFFFFF', Text: '#13201B', Border: '#D5DEDA' },
  dark: { Accent: '#5CCBA1', Background: '#101614', Panel: '#19211E', Text: '#EDF3F0', Border: '#2F3B37' }
};

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Black or white, whichever is easier to read on the color.
export const readableOn = hex => luminance(hex) > 0.179 ? '#000000' : '#FFFFFF';

export function palette(values, scheme) {
  return Object.fromEntries(Object.entries(DEFAULTS[scheme]).map(([part, initial]) => [part, values[`${scheme}${part}`] || initial]));
}

function variables(values, scheme) {
  const colors = palette(values, scheme);
  return `color-scheme:${scheme};--accent:${colors.Accent};--on-accent:${readableOn(colors.Accent)};--background:${colors.Background};--panel:${colors.Panel};--text:${colors.Text};--border:${colors.Border}`;
}

// The scheme to use where the visitor's own choice is not known.
export const baseScheme = values => values.theme === 'dark' ? 'dark' : 'light';

// data-theme is set when a visitor has picked a theme with the switch at the top right.
export function themeCss(values) {
  const base = baseScheme(values);
  const other = base === 'dark' ? 'light' : 'dark';
  return [`:root{${variables(values, base)}}`,
    values.theme === 'auto' && `@media (prefers-color-scheme:dark){:root:not([data-theme]){${variables(values, 'dark')}}}`,
    `:root[data-theme=${other}]{${variables(values, other)}}`].filter(Boolean).join('\n');
}

export function markSvg(values) {
  const accent = values[`${baseScheme(values)}Accent`] || DEFAULTS.light.Accent;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" rx="8" fill="${accent}"/><path d="M22.5 7.5 13.5 28.5" stroke="${readableOn(accent)}" stroke-width="5" stroke-linecap="round"/></svg>`;
}
