// A character the end of a message loses: a full stop, or a blank.
const TRAILING_CHARACTER = /[.\s]/;

// The message of what was thrown: an Error's own, else the value as text.
const messageOf = (error: unknown): string => {
    if (error instanceof Error) {
        return error.message;
    }
    // Anything else thrown is shown as String() shows it, an object without a toString of its own
    // included ("[object Object]"): the callers pass what a catch received.
    return String(error ?? ''); // NOSONAR: see above
};

/**
 * The text of a failure, to place inside a sentence of the interface ("Could not save: {{error}}.
 * Your changes are still in the editor."): without its final full stops and blanks, which would
 * otherwise be doubled, and never empty. Read from the end, one character at a time: the
 * expression /[.\s]+$/ did the same in quadratic time on a long run of them before other text.
 */
export const errorText = (error: unknown): string => {
    const raw = messageOf(error).trim();
    let end = raw.length;
    while (end > 0 && TRAILING_CHARACTER.test(raw[end - 1])) {
        end--;
    }
    return raw.slice(0, end) || 'unknown error';
};
