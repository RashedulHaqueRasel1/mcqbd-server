/** Turns what a student types into patterns that find it however it was stored */

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const toAsciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
const toBengaliDigits = (s: string) => s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Bengali ড়, ঢ় and য় can each be stored as one character or as two (letter + dot),
// and phone keyboards differ in which they type
const TWO_FORMS: [string, string][] = [
  ['ড়', 'ড়'],
  ['ঢ়', 'ঢ়'],
  ['য়', 'য়'],
];

const eitherForm = (pattern: string) =>
  TWO_FORMS.reduce((out, [two, one]) => out.split(two).join(`(?:${two}|${one})`), pattern);

/** The words of a search; every one of them has to match something */
export const searchTerms = (query: unknown): string[] =>
  typeof query === 'string'
    ? query
        .normalize('NFC') // writes the dotted letters as two characters
        .slice(0, 100)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 6)
    : [];

/** Case-insensitive, with Bengali and English digits treated alike */
export const termPattern = (term: string): RegExp => {
  const forms = [...new Set([term, toAsciiDigits(term), toBengaliDigits(term)])];
  return new RegExp(forms.map((f) => eitherForm(escapeRegex(f))).join('|'), 'i');
};
