/**
 * Words for the corner chips: a function from a key (and {name} values) to text, as a host's own `t` is.
 */
import { CHIP_WORDS } from './words-table';

export type Words = (key: string, vars?: Record<string, unknown>) => string;

/** The language the chips speak for a code ("da-DK", "pt_BR", "nn" …), or English. */
export function chipLang(code: string | null | undefined): string {
  const c = String(code ?? '').toLowerCase().replace('_', '-');
  if (CHIP_WORDS[c]) return c;
  const base = c.split('-')[0];
  if (base === 'pt') return c === 'pt-pt' ? 'pt-pt' : 'pt-br';
  if (base === 'nn' || base === 'no') return 'nb';
  return CHIP_WORDS[base] ? base : 'en';
}

/** The chips' own words in a language, English where a line is missing. */
export function chipWords(lang: string | null | undefined): Words {
  const table = CHIP_WORDS[chipLang(lang)];
  return (key, vars = {}) =>
    (table[key] ?? CHIP_WORDS.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}
