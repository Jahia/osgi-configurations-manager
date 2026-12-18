// The Monarch grammar of the raw .cfg editor ('properties' language), kept apart from
// MonacoEditor.jsx so that its regular expressions can be tested without Monaco.
//
// Monarch matches a rule against one line of the model at a time, never with its line break, and
// anchored at the current position: it compiles each rule's source as `^(?:<source>)` and matches
// the rest of the line with it (monarchCompile.js, monarchLexer.js). Monaco does not tokenize a line
// longer than editor.maxTokenizationLineLength (20,000 characters by default).

// A key, at the start of the line, up to the first '=' or ':' after it. The greedy run of key
// characters stops right before the first separator or line break, so only there can the separator
// follow: testing the lookahead at that one place matches what `(^[^=:\n]+)(?=\s*[=:])` matched,
// without retrying it at every shorter prefix, which took ~0.4 s on a 20,000-character line of
// spaces with no separator. (\n never occurs in a line Monarch passes; the alternative keeps the
// match identical on any input.)
export const PROPERTIES_KEY_REGEX = /(^[^=:\n]+)(?=[=:]|\n\s*[=:])/;

// A value whose line ends with an odd run of backslashes (a continuation): the run is the whole
// trailing run of the line, as the character before it is not a backslash. Anchored as Monarch
// anchors it, each backtracking step of `.*` costs at most the run that follows that one character,
// so a line is matched in linear time; only an unanchored search would be quadratic.
export const PROPERTIES_CONTINUED_VALUE_REGEX = /.*[^\\](\\\\)*\\\s*$/; // NOSONAR S5852: linear as Monarch anchors it, see above

// The rest of a value that does not continue. Anchored, `.*` stops at the end of the line, where `$`
// holds at once.
export const PROPERTIES_VALUE_END_REGEX = /.*$/; // NOSONAR S5852: linear as Monarch anchors it, see above

export const PROPERTIES_MONARCH_LANGUAGE = {
    tokenizer: {
        root: [
            [/^\s*[#!].*$/, 'comment'],
            // Keys: Any character except separator or newline, at start of line
            [PROPERTIES_KEY_REGEX, 'key'],
            // Delimiter: switch to 'value' state immediately
            [/[=:]/, { token: 'delimiter', next: '@value' }],
            // Fallback: If no delimiter, treat whole line as key
            [/[^=:\n]+/, 'key']
        ],
        value: [
            // Rule 1: Empty continuation (just slashes)
            // ^ (Start) (Pairs) \ (End)
            [/^(\\\\)*\\\s*$/, 'string'],

            // Rule 2: Content then continuation
            // .* (Content) [Non-Slash] (Pairs) \ (End)
            [PROPERTIES_CONTINUED_VALUE_REGEX, 'string'],

            // Rule 3: End of value (Pop)
            [PROPERTIES_VALUE_END_REGEX, { token: 'string', next: '@pop' }]
        ]
    }
};
