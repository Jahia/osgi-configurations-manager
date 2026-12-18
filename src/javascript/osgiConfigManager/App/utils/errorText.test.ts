import { errorText } from './errorText';

describe('errorText', () => {
    it('drops the final full stop, which the sentence around it supplies', () => {
        expect(errorText(new Error('Access denied.'))).toBe('Access denied');
        expect(errorText(new Error('  Disk full. \n'))).toBe('Disk full');
    });

    it('keeps a message without a full stop and accepts a plain string', () => {
        expect(errorText(new Error('Timeout'))).toBe('Timeout');
        expect(errorText('Refused')).toBe('Refused');
    });

    it('is never empty', () => {
        expect(errorText(new Error(''))).toBe('unknown error');
        expect(errorText(undefined)).toBe('unknown error');
    });

    // The trailing full stops and blanks were removed by /[.\s]+$/; the loop that replaced it
    // gives the same text.
    it('drops every trailing full stop and blank, as the expression it replaced did', () => {
        const cases = ['Failed...', 'Failed . . .', 'a.b.c', 'Failed.\u00a0.', '...', ' . ', 'v1.2 failed!', 'Done.\u2028', 'x. y.'];
        cases.forEach(message => {
            const expected = message.trim().replace(/[.\s]+$/, '') || 'unknown error';
            expect(errorText(new Error(message))).toBe(expected);
        });
        expect(errorText({ toString: () => 'Custom.' })).toBe('Custom');
        expect(errorText(42)).toBe('42');
    });

    // The expression took about 30 s on this message, past the test's timeout.
    it('reads a long run of full stops in linear time', () => {
        const message = `${'. '.repeat(100000)}x`;
        expect(errorText(new Error(message))).toBe(message);
    });
});
