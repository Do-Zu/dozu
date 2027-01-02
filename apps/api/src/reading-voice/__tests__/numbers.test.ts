import { spellDigits, spellEnglish, spellEnglishYear, spellVietnamese, toEnglishOrdinal } from '../numbers';
import { spokenForm } from '../spoken';

describe('Vietnamese whole numbers', () => {
    it.each([
        ['0', 'không'],
        ['1', 'một'],
        ['5', 'năm'],
        ['10', 'mười'],
        ['11', 'mười một'],
        ['14', 'mười bốn'],
        ['15', 'mười lăm'],
        ['20', 'hai mươi'],
        ['21', 'hai mươi mốt'],
        ['24', 'hai mươi tư'],
        ['25', 'hai mươi lăm'],
        ['34', 'ba mươi tư'],
        ['45', 'bốn mươi lăm'],
        ['99', 'chín mươi chín'],
        ['100', 'một trăm'],
        ['101', 'một trăm linh một'],
        ['104', 'một trăm linh bốn'],
        ['105', 'một trăm linh năm'],
        ['110', 'một trăm mười'],
        ['115', 'một trăm mười lăm'],
        ['120', 'một trăm hai mươi'],
        ['214', 'hai trăm mười bốn'],
        ['999', 'chín trăm chín mươi chín'],
        ['1000', 'một nghìn'],
        ['1001', 'một nghìn không trăm linh một'],
        ['1500', 'một nghìn năm trăm'],
        ['2000', 'hai nghìn'],
        ['2005', 'hai nghìn không trăm linh năm'],
        ['2010', 'hai nghìn không trăm mười'],
        ['2024', 'hai nghìn không trăm hai mươi tư'],
        ['2100', 'hai nghìn một trăm'],
        ['10000', 'mười nghìn'],
        ['11000', 'mười một nghìn'],
        ['12345', 'mười hai nghìn ba trăm bốn mươi lăm'],
        ['100000', 'một trăm nghìn'],
        ['1000000', 'một triệu'],
        ['1200000', 'một triệu hai trăm nghìn'],
        ['1500000', 'một triệu năm trăm nghìn'],
        ['1000005', 'một triệu không trăm linh năm'],
        ['1000200', 'một triệu hai trăm'],
        ['2500000000', 'hai tỷ năm trăm triệu'],
        ['1000000000000', 'một nghìn tỷ'],
        ['1500000000000', 'một nghìn tỷ năm trăm tỷ'],
    ])('reads %s as "%s"', (digits, words) => {
        expect(spellVietnamese(digits)).toBe(words);
    });

    it('reads digit by digit what is not a quantity: a leading zero and more than 15 digits', () => {
        expect(spellVietnamese('007')).toBe('không không bảy');
        expect(spellVietnamese('0912')).toBe('không chín một hai');
        expect(spellVietnamese('1234567890123456')).toBe('một hai ba bốn năm sáu bảy tám chín không một hai ba bốn năm sáu');
    });

    it('refuses anything but digits', () => {
        expect(() => spellVietnamese('12a')).toThrow();
    });
});

describe('English whole numbers and years', () => {
    it.each([
        ['0', 'zero'],
        ['7', 'seven'],
        ['13', 'thirteen'],
        ['20', 'twenty'],
        ['35', 'thirty five'],
        ['100', 'one hundred'],
        ['105', 'one hundred five'],
        ['999', 'nine hundred ninety nine'],
        ['1000', 'one thousand'],
        ['1500', 'one thousand five hundred'],
        ['2024', 'two thousand twenty four'],
        ['1500000', 'one million five hundred thousand'],
        ['1000001', 'one million one'],
        ['2500000000', 'two billion five hundred million'],
    ])('reads %s as "%s"', (digits, words) => {
        expect(spellEnglish(digits)).toBe(words);
    });

    it.each([
        ['1100', 'eleven hundred'],
        ['1492', 'fourteen ninety two'],
        ['1900', 'nineteen hundred'],
        ['1905', 'nineteen oh five'],
        ['1984', 'nineteen eighty four'],
        ['2000', 'two thousand'],
        ['2005', 'two thousand five'],
        ['2010', 'twenty ten'],
        ['2024', 'twenty twenty four'],
        ['2099', 'twenty ninety nine'],
    ])('reads the year %s as "%s"', (digits, words) => {
        expect(spellEnglishYear(digits)).toBe(words);
    });

    it('does not take other numbers for years', () => {
        expect(spellEnglishYear('1099')).toBeNull();
        expect(spellEnglishYear('2100')).toBeNull();
        expect(spellEnglishYear('999')).toBeNull();
        expect(spellEnglishYear('12345')).toBeNull();
    });

    it('makes ordinals by changing the last word', () => {
        expect(toEnglishOrdinal('one')).toBe('first');
        expect(toEnglishOrdinal('two')).toBe('second');
        expect(toEnglishOrdinal('three')).toBe('third');
        expect(toEnglishOrdinal('four')).toBe('fourth');
        expect(toEnglishOrdinal('five')).toBe('fifth');
        expect(toEnglishOrdinal('eight')).toBe('eighth');
        expect(toEnglishOrdinal('nine')).toBe('ninth');
        expect(toEnglishOrdinal('twelve')).toBe('twelfth');
        expect(toEnglishOrdinal('twenty')).toBe('twentieth');
        expect(toEnglishOrdinal('twenty one')).toBe('twenty first');
        expect(toEnglishOrdinal('one hundred')).toBe('one hundredth');
    });

    it('spells digits one by one', () => {
        expect(spellDigits('3014', 'en')).toBe('three zero one four');
        expect(spellDigits('3014', 'vi')).toBe('ba không một bốn');
    });
});

describe('a Vietnamese word as it is said', () => {
    it.each([
        // years and plain numbers
        ['2024', 'hai nghìn không trăm hai mươi tư'],
        ['2024,', 'hai nghìn không trăm hai mươi tư,'],
        ['(2024)', '(hai nghìn không trăm hai mươi tư)'],
        ['15', 'mười lăm'],
        ['21', 'hai mươi mốt'],
        ['105', 'một trăm linh năm'],
        ['007', 'không không bảy'],
        // decimals: the comma is the point, each digit after it on its own
        ['1,5', 'một phẩy năm'],
        ['3,14', 'ba phẩy một bốn'],
        ['0,05', 'không phẩy không năm'],
        ['3.14', 'ba phẩy một bốn'],
        ['12,5%', 'mười hai phẩy năm phần trăm'],
        // percent
        ['12%', 'mười hai phần trăm'],
        ['12%.', 'mười hai phần trăm.'],
        ['%', 'phần trăm'],
        // ranges
        ['3-5', 'ba đến năm'],
        ['3–5', 'ba đến năm'],
        ['1.500-2.000', 'một nghìn năm trăm đến hai nghìn'],
        ['12-05-2024', 'mười hai không năm hai nghìn không trăm hai mươi tư'],
        // thousands
        ['1.500.000', 'một triệu năm trăm nghìn'],
        ['1.500', 'một nghìn năm trăm'],
        ['1,500,000', 'một triệu năm trăm nghìn'],
        ['12.345.678,9', 'mười hai triệu ba trăm bốn mươi lăm nghìn sáu trăm bảy mươi tám phẩy chín'],
        // signs and units
        ['-3', 'âm ba'],
        ['(-3)', '(âm ba)'],
        ['+5', 'cộng năm'],
        ['5+3', 'năm cộng ba'],
        ['35°C', 'ba mươi lăm độ C'],
        ['90°', 'chín mươi độ'],
        ['250.000đ', 'hai trăm năm mươi nghìn đồng'],
        ['2×3', 'hai nhân ba'],
        ['=', 'bằng'],
        ['3D', 'ba D'],
        ['COVID-19', 'COVID-mười chín'],
        ['1.2.3', 'một hai ba'],
        // left alone
        ['xin', 'xin'],
        ['vắc-xin', 'vắc-xin'],
    ])('says %s as "%s"', (written, said) => {
        // letters already in the word come back with their accents as separate marks (NFKD): compared as written
        expect(spokenForm(written, 'vi').normalize('NFC')).toBe(said);
    });
});

describe('an English word as it is said', () => {
    it.each([
        ['2024', 'twenty twenty four'],
        ['2024,', 'twenty twenty four,'],
        ['1990s', 'nineteen nineties'],
        ['35', 'thirty five'],
        ['1.5', 'one point five'],
        ['0.05', 'zero point zero five'],
        ['12%', 'twelve percent'],
        ['2024%', 'two thousand twenty four percent'],
        ['3-5', 'three to five'],
        ['1,500,000', 'one million five hundred thousand'],
        ['1,500', 'one thousand five hundred'],
        ['1.500', 'one point five zero zero'],
        ['-3', 'minus three'],
        ['+5', 'plus five'],
        ['1st', 'first'],
        ['2nd', 'second'],
        ['3rd', 'third'],
        ['4th', 'fourth'],
        ['21st', 'twenty first'],
        ['35°C', 'thirty five degrees Celsius'],
        ['98.6°F', 'ninety eight point six degrees Fahrenheit'],
        ['2×3', 'two times three'],
        ['x=2', 'x equals two'],
        ['e.g.,', 'for example,'],
        ['Q&A', 'Q and A'],
        ['3D', 'three D'],
        ['hello', 'hello'],
        ['well-known', 'well-known'],
    ])('says %s as "%s"', (written, said) => {
        expect(spokenForm(written, 'en')).toBe(said);
    });
});
