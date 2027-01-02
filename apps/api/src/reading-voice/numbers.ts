/**
 * Numbers as words, so the voice never has to read digits (it garbled "2024" in Vietnamese). No `@/` imports.
 *
 * Vietnamese conventions, one each:
 *  - the tens digit 1 is "mười", a later 1 is "mốt" ("hai mươi mốt"), 5 after a tens digit is "lăm" ("mười lăm"), and 4 is
 *    "tư" after "mươi" but "bốn" otherwise ("hai mươi tư", "mười bốn", "một trăm linh bốn");
 *  - a missing tens digit is "linh" ("một trăm linh năm", never "lẻ");
 *  - a group of three digits below a higher one keeps "không trăm" when its hundreds are 0 ("hai nghìn không trăm hai mươi tư");
 *  - groups are nghìn, triệu, tỷ, nghìn tỷ; a group of 000 is left out;
 *  - a number with a leading zero ("007"), or of more than 15 digits, is read digit by digit.
 * English: no "and" ("one hundred five"), and a year is read in pairs ("twenty twenty-four").
 */

const MAX_DIGITS = 15;

const VI_DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const VI_GROUPS = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ'];

/** 1 to 99. `afterHundred`: a unit with no tens digit is then "linh năm". */
function viTwo(n: number, afterHundred: boolean): string {
    if (n < 10) return `${afterHundred ? 'linh ' : ''}${VI_DIGITS[n]}`;
    const tens = Math.floor(n / 10);
    const unit = n % 10;
    if (tens === 1) return unit === 0 ? 'mười' : `mười ${unit === 5 ? 'lăm' : VI_DIGITS[unit]}`;
    const last = unit === 1 ? 'mốt' : unit === 4 ? 'tư' : unit === 5 ? 'lăm' : VI_DIGITS[unit];
    return unit === 0 ? `${VI_DIGITS[tens]} mươi` : `${VI_DIGITS[tens]} mươi ${last}`;
}

/** 1 to 999. `leading` is the highest group, which never starts with "không trăm". */
function viGroup(n: number, leading: boolean): string {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    if (hundreds > 0) return rest === 0 ? `${VI_DIGITS[hundreds]} trăm` : `${VI_DIGITS[hundreds]} trăm ${viTwo(rest, true)}`;
    return leading ? viTwo(rest, false) : `không trăm ${viTwo(rest, true)}`;
}

/** Each digit on its own, for what is not a quantity: "007", a long number, what follows a decimal point. */
export function spellDigits(digits: string, language: 'en' | 'vi'): string {
    const names = language === 'vi' ? VI_DIGITS : EN_SMALL.slice(0, 10);
    return [...digits].map(d => names[Number(d)]).join(' ');
}

/** A whole number written with digits only. */
export function spellVietnamese(digits: string): string {
    if (!/^\d+$/.test(digits)) throw new Error('Only digits can be spelled');
    if ((digits.length > 1 && digits[0] === '0') || digits.length > MAX_DIGITS) return spellDigits(digits, 'vi');
    const groups: number[] = [];
    for (let end = digits.length; end > 0; end -= 3) groups.push(Number(digits.slice(Math.max(0, end - 3), end)));
    if (groups.every(g => g === 0)) return VI_DIGITS[0];
    const words: string[] = [];
    for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i] === 0) continue;
        words.push(viGroup(groups[i], i === groups.length - 1));
        if (VI_GROUPS[i]) words.push(VI_GROUPS[i]);
    }
    return words.join(' ');
}

const EN_SMALL = [
    'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_GROUPS = ['', 'thousand', 'million', 'billion', 'trillion'];

/** 1 to 99 */
function enTwo(n: number): string {
    if (n < 20) return EN_SMALL[n];
    return n % 10 === 0 ? EN_TENS[n / 10] : `${EN_TENS[Math.floor(n / 10)]} ${EN_SMALL[n % 10]}`;
}

function enGroup(n: number): string {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    const head = hundreds > 0 ? `${EN_SMALL[hundreds]} hundred` : '';
    if (rest === 0) return head;
    return head ? `${head} ${enTwo(rest)}` : enTwo(rest);
}

export function spellEnglish(digits: string): string {
    if (!/^\d+$/.test(digits)) throw new Error('Only digits can be spelled');
    if ((digits.length > 1 && digits[0] === '0') || digits.length > MAX_DIGITS) return spellDigits(digits, 'en');
    const groups: number[] = [];
    for (let end = digits.length; end > 0; end -= 3) groups.push(Number(digits.slice(Math.max(0, end - 3), end)));
    if (groups.every(g => g === 0)) return 'zero';
    const words: string[] = [];
    for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i] === 0) continue;
        words.push(enGroup(groups[i]));
        if (EN_GROUPS[i]) words.push(EN_GROUPS[i]);
    }
    return words.join(' ');
}

/** A four-digit number from 1100 to 2099 standing alone, as people say a year: "twenty twenty-four", "nineteen oh five". */
export function spellEnglishYear(digits: string): string | null {
    if (!/^\d{4}$/.test(digits)) return null;
    const year = Number(digits);
    if (year < 1100 || year > 2099) return null;
    if (year >= 2000 && year <= 2009) return year === 2000 ? 'two thousand' : `two thousand ${EN_SMALL[year - 2000]}`;
    const first = Number(digits.slice(0, 2));
    const last = Number(digits.slice(2));
    if (last === 0) return `${enTwo(first)} hundred`;
    return `${enTwo(first)} ${last < 10 ? `oh ${EN_SMALL[last]}` : enTwo(last)}`;
}

const EN_ORDINALS: Record<string, string> = {
    one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth',
};

/** "twenty one" -> "twenty first": only the last word changes. */
export function toEnglishOrdinal(cardinal: string): string {
    const words = cardinal.split(' ');
    const last = words[words.length - 1];
    words[words.length - 1] = EN_ORDINALS[last] ?? (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`);
    return words.join(' ');
}
