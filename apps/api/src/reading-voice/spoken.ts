/**
 * What one written word is said as: digits and a few symbols become words, because the voice reads digits badly.
 * Everything else is left as it is, except that the word comes back in decomposed Unicode form (NFKD), as the model reads it. Works on one word of the text at a time, so the sound of each word can be weighed
 * (see speechWeights in text.ts). No `@/` imports.
 */
import { spellDigits, spellEnglish, spellEnglishYear, spellVietnamese, toEnglishOrdinal } from './numbers';
import type { Language } from './model';

const WORDS = {
    vi: { percent: 'phần trăm', to: 'đến', minus: 'âm', plus: 'cộng', equals: 'bằng', times: 'nhân', divided: 'chia', and: 'và', point: 'phẩy', degrees: 'độ', celsius: 'độ C', fahrenheit: 'độ F', dong: 'đồng' },
    en: { percent: 'percent', to: 'to', minus: 'minus', plus: 'plus', equals: 'equals', times: 'times', divided: 'divided by', and: 'and', point: 'point', degrees: 'degrees', celsius: 'degrees Celsius', fahrenheit: 'degrees Fahrenheit', dong: 'dong' },
} as const;

const letterOrDigit = /[\p{L}\p{N}]/u;

/** A number written with separators, as words: 1.500.000, 1,5, 3.14, 1,500,000. */
function spellNumber(token: string, language: Language): string {
    const spell = language === 'vi' ? spellVietnamese : spellEnglish;
    const group = language === 'vi' ? '\\.' : ',';
    const other = language === 'vi' ? ',' : '\\.';
    const point = WORDS[language].point;

    const grouped = new RegExp(`^[1-9]\\d{0,2}(?:${group}\\d{3})+$`);
    // the other convention is taken for thousands only when it cannot be a decimal: two or more groups
    const groupedOther = new RegExp(`^[1-9]\\d{0,2}(?:${other}\\d{3}){2,}$`);
    const onlyDigits = (s: string) => s.replace(/[.,]/g, '');

    if (/^\d+$/.test(token)) return spell(token);
    if (grouped.test(token) || groupedOther.test(token)) return spell(onlyDigits(token));

    // a decimal: the separator of the language, or the other one when it is the only one
    const decimal = language === 'vi' ? ',' : '.';
    const parts = token.split(decimal);
    if (parts.length === 2 && (/^\d+$/.test(parts[0]) || grouped.test(parts[0])) && /^\d+$/.test(parts[1])) {
        return `${spell(onlyDigits(parts[0]))} ${point} ${spellDigits(parts[1], language)}`;
    }
    const single = token.split(language === 'vi' ? '.' : ',');
    if (single.length === 2 && !token.includes(decimal) && /^\d+$/.test(single[0]) && /^\d+$/.test(single[1])) {
        return `${spell(single[0])} ${point} ${spellDigits(single[1], language)}`;
    }
    // something else, such as 1.2.3: each part on its own
    return token.split(/[.,]/).map(spell).join(' ');
}

const plural = (words: string): string => {
    const at = words.lastIndexOf(' ') + 1;
    const last = words.slice(at);
    return words.slice(0, at) + (last.endsWith('y') ? `${last.slice(0, -1)}ies` : `${last}s`);
};

// a number, with the sign before it and what may stand right after it
const NUMBER_WITH_UNIT = /(?:(?<![\p{L}\p{N}])([-+]))?(\d+(?:[.,]\d+)*)(%|°[CFcf]?|(?:₫|đ|st|nd|rd|th|s)(?![\p{L}\p{N}]))?/giu;

export function spokenForm(word: string, language: Language): string {
    const words = WORDS[language];
    let w = word.normalize('NFKD').replace(/[\u2010-\u2015\u2212]/g, '-');

    // the helper's own expressions, here so that the word can be weighed by what is said
    w = w.replaceAll('@', ' at ').replaceAll('e.g.,', 'for example, ').replaceAll('i.e.,', 'that is, ');

    // 12-05-2024 is a date or a number to dial, 3-5 is a range
    const numbersJoined = w.match(/\d[\d.,]*(?:-\d[\d.,]*)+/g) ?? [];
    for (const run of numbersJoined) {
        const sep = run.split('-').length > 2 ? ' ' : ` ${words.to} `;
        w = w.replace(run, run.replace(/-/g, sep));
    }

    w = w.replace(NUMBER_WITH_UNIT, (match, sign: string | undefined, digits: string, unit: string | undefined, offset: number, all: string) => {
        let spoken: string;
        let rest = '';
        const suffix = unit?.toLowerCase();
        const plain = /^\d+$/.test(digits);
        if (language === 'en' && plain && !sign && (suffix === undefined || suffix === 's') && spellEnglishYear(digits)) {
            spoken = spellEnglishYear(digits)!;
            if (suffix === 's') spoken = plural(spoken);
        } else {
            spoken = spellNumber(digits, language);
            if (suffix === '%') rest = words.percent;
            else if (suffix === '°c') rest = words.celsius;
            else if (suffix === '°f') rest = words.fahrenheit;
            else if (suffix === '°') rest = words.degrees;
            else if ((suffix === 'đ' || suffix === '₫') && language === 'vi') rest = words.dong;
            else if (suffix === '₫' || suffix === 'đ') rest = unit!;
            else if (suffix && /^(st|nd|rd|th)$/.test(suffix) && language === 'en' && plain) spoken = toEnglishOrdinal(spoken);
            else if (suffix && /^(st|nd|rd|th|s)$/.test(suffix)) rest = unit!;
        }
        if (sign === '-') spoken = `${words.minus} ${spoken}`;
        else if (sign === '+') spoken = `${words.plus} ${spoken}`;
        const out = rest ? `${spoken} ${rest}` : spoken;
        const before = offset > 0 && letterOrDigit.test(all[offset - 1]) ? ' ' : '';
        const after = letterOrDigit.test(all[offset + match.length] ?? '') ? ' ' : '';
        return `${before}${out}${after}`;
    });

    // symbols that are said, wherever they stand
    w = w
        .replace(/%/g, ` ${words.percent} `)
        .replace(/°C/g, ` ${words.celsius} `)
        .replace(/°F/g, ` ${words.fahrenheit} `)
        .replace(/°/g, ` ${words.degrees} `)
        .replace(/=/g, ` ${words.equals} `)
        .replace(/\+/g, ` ${words.plus} `)
        .replace(/[×]/g, ` ${words.times} `)
        .replace(/[÷]/g, ` ${words.divided} `)
        .replace(/&/g, ` ${words.and} `);

    return w.replace(/\s+/g, ' ').trim();
}
