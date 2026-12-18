import {
    PROPERTIES_CONTINUED_VALUE_REGEX,
    PROPERTIES_KEY_REGEX,
    PROPERTIES_MONARCH_LANGUAGE,
    PROPERTIES_VALUE_END_REGEX
} from './MonacoEditor.propertiesLanguage';

// The key rule as it was before it was made linear (SonarQube S5852).
const PREVIOUS_KEY_REGEX = /(^[^=:\n]+)(?=\s*[=:])/;

// What Monarch runs: the rule's source wrapped in ^(?:...), a leading ^ moved out of it
// (monaco-editor's monarchCompile.js).
const asMonarchCompiles = regex => {
    const source = regex.source;
    return new RegExp(`^(?:${source.startsWith('^') ? source.substring(1) : source})`);
};

const matchOf = (regex, text) => {
    const match = text.match(regex);
    return match ? [...match] : null;
};

const REPRESENTATIVE_LINES = [
    '',
    'key=value',
    'key = value',
    'key:value',
    'key : value',
    '  indented.key   =   value',
    'key\t=\tvalue',
    'key',
    'key with spaces',
    '=value',
    ':value',
    'a.b.c=x=y:z',
    'a.b.c:x=y',
    'key = value \\',
    'path=C:\\\\dir\\\\',
    '# a comment = not a key',
    'k' + ' '.repeat(50),
    'k' + ' '.repeat(50) + '=',
    'k' + ' '.repeat(50) + 'x',
    'é=ü',
    'key\u2028=value',
    // Not a line Monarch passes, but the rule matches the same on it.
    'key\n= value',
    'key  \n  : value',
    'key\nvalue',
    'key \n'
];

// Every string of up to five characters over the characters that matter to the rule.
const allStrings = (alphabet, maxLength) => {
    const strings = [''];
    let previous = [''];
    for (let length = 1; length <= maxLength; length++) {
        const next = [];
        previous.forEach(prefix => alphabet.forEach(character => next.push(prefix + character)));
        strings.push(...next);
        previous = next;
    }
    return strings;
};

describe('the properties Monarch grammar', () => {
    it('uses the exported rules', () => {
        expect(PROPERTIES_MONARCH_LANGUAGE.tokenizer.root[1][0]).toBe(PROPERTIES_KEY_REGEX);
        expect(PROPERTIES_MONARCH_LANGUAGE.tokenizer.value[1][0]).toBe(PROPERTIES_CONTINUED_VALUE_REGEX);
        expect(PROPERTIES_MONARCH_LANGUAGE.tokenizer.value[2][0]).toBe(PROPERTIES_VALUE_END_REGEX);
    });

    it('matches keys exactly as the previous key rule did, on representative lines', () => {
        REPRESENTATIVE_LINES.forEach(line => {
            expect([line, matchOf(PROPERTIES_KEY_REGEX, line)]).toEqual([line, matchOf(PREVIOUS_KEY_REGEX, line)]);
            expect([line, matchOf(asMonarchCompiles(PROPERTIES_KEY_REGEX), line)])
                .toEqual([line, matchOf(asMonarchCompiles(PREVIOUS_KEY_REGEX), line)]);
        });
    });

    it('matches keys exactly as the previous key rule did, on every short string', () => {
        const differences = allStrings(['a', ' ', '\t', '=', ':', '\n', '\\'], 5).filter(text => (
            JSON.stringify(matchOf(PROPERTIES_KEY_REGEX, text)) !== JSON.stringify(matchOf(PREVIOUS_KEY_REGEX, text))
            || JSON.stringify(matchOf(asMonarchCompiles(PROPERTIES_KEY_REGEX), text))
                !== JSON.stringify(matchOf(asMonarchCompiles(PREVIOUS_KEY_REGEX), text))
        ));
        expect(differences).toEqual([]);
    });

    it('tokenizes a long line in linear time', () => {
        // The previous key rule took about 0.4 s on the first of these lines.
        const n = 20000;
        const lines = ['a' + ' '.repeat(n), 'a' + ' '.repeat(n) + 'x', 'a' + '\\'.repeat(n) + 'x', ('a\\\\ ').repeat(n / 4)];
        const rules = [PROPERTIES_KEY_REGEX, PROPERTIES_CONTINUED_VALUE_REGEX, PROPERTIES_VALUE_END_REGEX].map(asMonarchCompiles);
        const start = Date.now();
        lines.forEach(line => rules.forEach(rule => rule.test(line)));
        // Linear, they take about a millisecond; the margin is for a slow CI machine.
        expect(Date.now() - start).toBeLessThan(250);
    });

    it('tells a continued value from a value that ends', () => {
        const continued = asMonarchCompiles(PROPERTIES_CONTINUED_VALUE_REGEX);
        expect(continued.test('value \\')).toBe(true);
        expect(continued.test('value \\  ')).toBe(true);
        expect(continued.test('value\\\\\\')).toBe(true);
        expect(continued.test('value\\\\')).toBe(false);
        expect(continued.test('value')).toBe(false);
        expect(asMonarchCompiles(PROPERTIES_VALUE_END_REGEX).exec('value \\\\')[0]).toBe('value \\\\');
    });
});
