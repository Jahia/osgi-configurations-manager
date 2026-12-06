import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import { configureMonacoYaml } from 'monaco-yaml';
// What Tab does is a page-wide Monaco state that its Ctrl+M command toggles. The editor's
// tabFocusMode option is only OR-ed with it: a toolbar driving the option could not be turned off by
// Ctrl+M, nor show what Ctrl+M chose. The state has no public API, so the toolbar reads and sets it
// here, through the subpath the package exports for its ESM sources.
import { TabFocus } from 'monaco-editor/editor/browser/config/tabFocus.js';
import { Button, Input, Typography } from '@jahia/moonstone';
import { WithTooltip } from './WithTooltip';
import { Add, Undo, RotateRight, Code, Lock, Unlock, Visibility, Hidden, Check } from '@jahia/moonstone';
import { useTranslation } from 'react-i18next';
import { osgiService } from '../api/osgiService';
import { lookupKnownPlaintext, rememberPlaintext } from '../utils/cryptoTree';
import { useToast } from '../hooks/useToast';
import { buildPropertyDocumentation, findExactMetatypePropertyMatch, formatDefaultValue, getLocalizedTypeLabel, getPropertyLabel, matchesMetatypePropertyQuery } from '../utils/metatypeUtils';
import { CHROME_TOKENS, PANEL_ACTIONS_STYLE, VISUALLY_HIDDEN_STYLE } from './AppChrome';
import { findSecretValues, secretKeyTester } from '../utils/secretMask';
import { createOwnMonacoWorker } from '../utils/monacoWorkers';
import { setWorkerFactory } from '../../../vendor/monaco-worker-manager';
import type { OsgiMetatypeDefinition, OsgiMetatypeProperty } from '../api/osgiService';
import type { TFunction } from 'i18next';
import type { ValidationError } from '../hooks/useOsgiConfigs';

const isExpectedCancellation = (reason: unknown) => {
    if (!reason) {
        return false;
    }

    if (typeof reason === 'string') {
        return reason === 'Canceled';
    }

    return reason.name === 'Canceled' || reason.message === 'Canceled';
};

const TOOLBAR_BUTTON_ICON_STYLE: React.CSSProperties = { width: '16px', height: '16px' };

const RAW_EDITOR_TOOLBAR_STYLE: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    padding: '10px 12px',
    borderBottom: `1px solid ${CHROME_TOKENS.panelBorderColor}`,
    backgroundColor: CHROME_TOKENS.subtleSurfaceColor,
    flexWrap: 'wrap'
};

const RAW_EDITOR_TOOLBAR_GROUP_STYLE: React.CSSProperties = {
    ...PANEL_ACTIONS_STYLE,
    gap: '8px',
    flexWrap: 'wrap'
};

const RAW_EDITOR_DIVIDER_STYLE: React.CSSProperties = {
    width: '1px',
    height: '20px',
    background: CHROME_TOKENS.panelBorderColor
};

const RAW_EDITOR_SURFACE_STYLE: React.CSSProperties = {
    flex: 1,
    minHeight: 0,
    display: 'flex',
    gap: '16px',
    marginTop: '12px'
};

const RAW_EDITOR_MAIN_PANEL_STYLE: React.CSSProperties = {
    flex: '1 1 auto',
    minWidth: 0,
    border: `1px solid ${CHROME_TOKENS.panelBorderColor}`,
    borderRadius: '6px',
    overflow: 'hidden',
    background: CHROME_TOKENS.panelBackgroundColor,
    display: 'flex',
    flexDirection: 'column'
};

const RAW_EDITOR_CANVAS_STYLE: React.CSSProperties = {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    background: CHROME_TOKENS.panelBackgroundColor
};

// Below this width the property panel goes under the editor rather than beside it, where it left
// the editor a sliver (WCAG 1.4.10). Not flex-wrap: in this fixed-height box a wrapped line takes its
// content's height, and the editor, absolutely positioned in its canvas, collapsed to nothing.
const RAW_EDITOR_STACK_BELOW_PX = 720;

// Stacked, the editor and the panel share the height: with the editor's 300px kept whole, a short
// window left the panel no room for a single property.
const RAW_EDITOR_STACKED_MAIN_PANEL_STYLE: React.CSSProperties = { flex: '1 1 55%', minHeight: '180px' };
const RAW_EDITOR_STACKED_PANEL_STYLE: React.CSSProperties = { flex: '1 1 45%', width: 'auto', minHeight: '140px' };

const RAW_EDITOR_PANEL_STYLE: React.CSSProperties = {
    flex: '0 0 340px',
    width: '340px',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    border: `1px solid ${CHROME_TOKENS.panelBorderColor}`,
    borderRadius: '6px',
    background: CHROME_TOKENS.panelBackgroundColor,
    overflow: 'hidden'
};

const RAW_EDITOR_PANEL_SECTION_STYLE: React.CSSProperties = {
    padding: '14px 16px'
};

const RAW_EDITOR_SEARCH_STYLE: React.CSSProperties = {
    width: '100%'
};

const RawToolbarDivider = () => <div style={RAW_EDITOR_DIVIDER_STYLE} />;

// The inline decoration over a masked secret: the characters stay in the model (and in their
// place, so the cursor and the selection keep their columns) but are drawn transparent, over one
// dot per character.
const MASKED_SECRET_CLASS = 'ocm-masked-secret';
const MASKED_SECRET_STYLE = `
.${MASKED_SECRET_CLASS} {
    color: transparent !important;
    /* The dots take Monaco's own text colour, which follows its high-contrast themes; Monaco keeps
       forced-color-adjust: none on the editor, so the system colours would not reach them. */
    background-image: radial-gradient(circle at center, var(--vscode-editor-foreground, #4a5561) 0, var(--vscode-editor-foreground, #4a5561) 2px, transparent 2.5px);
    background-size: 1ch 100%;
    background-repeat: repeat-x;
    background-position: left center;
}`;

// The black Moonstone tooltip, where a native title showed late and grey. describeTooltip keeps
// the text as the button's description too, when it says more than the label (a shortcut, a reason).
const RawToolbarButton = ({ dataCy, dataState, tooltip, describeTooltip = false, ...props }: React.ComponentProps<typeof Button> & { dataCy: string; dataState?: string; tooltip: string; describeTooltip?: boolean }) => (
    <div data-cy={dataCy} data-state={dataState}>
        <WithTooltip label={tooltip} describe={describeTooltip}>
            <Button variant="ghost" {...props} />
        </WithTooltip>
    </div>
);

if (!window.__osgiConfigManagerIgnoreMonacoCancellation) {
    window.addEventListener('unhandledrejection', event => {
        if (isExpectedCancellation(event.reason)) {
            event.preventDefault();
        }
    });
    window.__osgiConfigManagerIgnoreMonacoCancellation = true;
}

// The YAML worker comes from this module, whoever set window.MonacoEnvironment. That global is one
// slot for the whole page, and another module bundling Monaco may claim it first: its getWorker
// then handed us a yaml.worker.js built against its own Monaco, and live YAML validation stopped
// once the two versions diverged (see vendor/monaco-worker-manager/index.ts).
setWorkerFactory(createOwnMonacoWorker);

// Monaco's own editor worker can only be found through the global. It is set only when absent so
// that another module's editor keeps its workers; when that module set it first, Monaco either
// talks to its editor worker or falls back to the main thread, and both keep the editor working.
if (!window.MonacoEnvironment) {
    window.MonacoEnvironment = {
        getWorker(workerId, label) {
            return createOwnMonacoWorker(label);
        },
    };
}

// Configure YAML support once
configureMonacoYaml(monaco, {
    enableSchemaRequest: true,
    hover: true,
    completion: true,
    validate: true,
    format: true,
});

// Explicitly register 'properties' language if not present
const allLanguages = monaco.languages.getLanguages();
if (!allLanguages.some(l => l.id === 'properties')) {
    monaco.languages.register({ id: 'properties' });
}

monaco.languages.setMonarchTokensProvider('properties', {
    tokenizer: {
        root: [
            [/^\s*[#!].*$/, 'comment'],
            // Keys: Any character except separator or newline, at start of line
            [/(^[^=:\n]+)(?=\s*[=:])/, 'key'],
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
            [/.*[^\\](\\\\)*\\\s*$/, 'string'],

            // Rule 3: End of value (Pop)
            [/.*$/, { token: 'string', next: '@pop' }]
        ]
    }
});

// Define custom theme for better properties highlighting
monaco.editor.defineTheme('properties-theme', {
    base: 'vs',
    inherit: true,
    rules: [
        { token: 'key', foreground: '0000FF', fontStyle: 'bold' }, // Blue bold keys
        { token: 'comment', foreground: '008000' }, // Green comments
        { token: 'delimiter', foreground: '000000', fontStyle: 'bold' },
        { token: 'string', foreground: '000000' }
    ],
    colors: {}
});

// Register formatter for properties
try {
    monaco.languages.registerDocumentFormattingEditProvider('properties', {
        provideDocumentFormattingEdits: (model) => {
            const text = model.getValue();
            const lines = text.split('\n');
            let inContinuation = false;
            let currentIndent = ''; // String of spaces for alignment

            const formattedLines = lines.map(line => {
                const trimmed = line.trim();

                // If comment or empty, preserve line (user might have indentation)
                if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
                    // Reset continuation state on empty/comment lines (assuming comments break properties)
                    inContinuation = false;
                    return line;
                }

                // Detection logic:
                // If we are already in a continuation block, we MUST preserve this line AS IS (indentation matters).
                // Or maybe we want to normalize indentation?
                // User requirement: "formatter removes indentation... [in] table mode".
                // Implying they WANT indentation.
                // So if inContinuation, return `line` (raw).

                if (inContinuation) {
                    // Check if THIS line ends continuation?
                    // Count backslashes at end of RAW line or TRIMMED line?
                    // Trimmed line usually safest for checking trailing char.

                    let slashCount = 0;
                    for (let i = trimmed.length - 1; i >= 0; i--) {
                        if (trimmed[i] === '\\') slashCount++;
                        else break;
                    }
                    if (slashCount % 2 === 0) {
                        inContinuation = false;
                    }

                    // Align with the previous line's value start
                    return currentIndent + trimmed;
                }

                // Not in continuation. Is this a new property?
                const hasSeparator = trimmed.indexOf('=') !== -1 || trimmed.indexOf(':') !== -1;

                if (!hasSeparator) {
                    // No separator. Could be key-only property OR a line that should have been continuation but wasn't detected?
                    // Treat as raw line.
                    return line;
                }

                // Check if this line starts a continuation
                let slashCount = 0;
                for (let i = trimmed.length - 1; i >= 0; i--) {
                    if (trimmed[i] === '\\') slashCount++;
                    else break;
                }
                if (slashCount % 2 === 1) {
                    inContinuation = true;
                }

                // Format "Key = Value"
                // Split on first = or :
                const eqIdx = line.indexOf('=');
                const colIdx = line.indexOf(':');
                let sepIdx = eqIdx;
                let sepChar = '=';

                if (eqIdx === -1) { sepIdx = colIdx; sepChar = ':'; }
                else if (colIdx !== -1 && colIdx < eqIdx) { sepIdx = colIdx; sepChar = ':'; }

                const key = line.substring(0, sepIdx).trim();
                const value = line.substring(sepIdx + 1).trim();

                const formattedLine = `${key} ${sepChar} ${value}`;

                // Calculate indent for next lines: length of key + sep + spaces
                // "key = " -> length is key.length + 1 (space) + 1 (sep) + 1 (space)
                // If using tabs? assuming spaces for now.
                const indentLength = key.length + 3; // " = " is 3 chars
                currentIndent = ' '.repeat(indentLength);

                return formattedLine;
            });
            const formattedText = formattedLines.join('\n');

            return [
                {
                    range: model.getFullModelRange(),
                    text: formattedText
                }
            ];
        }
    });
} catch (e) {
    // Ignore
}

const countTrailingBackslashes = (str = '') => {
    let count = 0;
    let i = str.length - 1;
    while (i >= 0 && str[i] === '\\') {
        count++;
        i--;
    }

    return count;
};

const extractExistingPropertyKeys = (text = '') => {
    const keys = new Set();
    const lines = text.split('\n');
    let inContinuation = false;

    lines.forEach(line => {
        const trimmed = line.trim();

        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
            return;
        }

        if (inContinuation) {
            if (countTrailingBackslashes(line) % 2 === 0) {
                inContinuation = false;
            }

            return;
        }

        const eqIdx = line.indexOf('=');
        const colIdx = line.indexOf(':');
        let separatorIndex = -1;

        if (eqIdx === -1 && colIdx === -1) {
            keys.add(trimmed);
        } else {
            separatorIndex = eqIdx === -1 ? colIdx : (colIdx === -1 ? eqIdx : Math.min(eqIdx, colIdx));
            keys.add(line.substring(0, separatorIndex).trim());
        }

        if (countTrailingBackslashes(line) % 2 === 1) {
            inContinuation = true;
        }
    });

    return keys;
};

const getYamlTopLevelEntry = (line = '', lineNumber = 1) => {
    const trailingTrimmedLine = line.replace(/\s+$/, '');
    const trimmed = trailingTrimmedLine.trim();

    if (!trimmed || trimmed.startsWith('#')) {
        return null;
    }

    const leadingIndent = trailingTrimmedLine.length - trailingTrimmedLine.trimStart().length;
    if (leadingIndent > 0) {
        return null;
    }

    const content = trailingTrimmedLine.slice(leadingIndent);
    if (content.startsWith('-')) {
        return null;
    }

    const colonIndex = content.indexOf(':');
    if (colonIndex <= 0) {
        return null;
    }

    const key = content.substring(0, colonIndex).trim();
    if (!key) {
        return null;
    }

    return {
        key,
        lineNumber,
        startColumn: leadingIndent + 1,
        endColumn: leadingIndent + key.length + 1,
        separatorColumn: leadingIndent + colonIndex + 1,
        line: trailingTrimmedLine
    };
};

const extractExistingYamlTopLevelKeys = (text = '') => {
    const keys = new Set();
    text.split('\n').forEach((line, index) => {
        const entry = getYamlTopLevelEntry(line, index + 1);
        if (entry?.key) {
            keys.add(entry.key);
        }
    });
    return keys;
};

const getYamlContext = (line: string, column: number) => {
    const leadingIndent = line.length - line.trimStart().length;
    const trimmed = line.trim();

    if (trimmed.startsWith('#') || leadingIndent > 0) {
        return null;
    }

    const content = line.slice(leadingIndent);
    if (content.trimStart().startsWith('-')) {
        return null;
    }

    const colonIndex = content.indexOf(':');
    if (trimmed === '' || colonIndex === -1 || column - 1 <= leadingIndent + colonIndex) {
        const keyStart = leadingIndent + 1;
        return {
            kind: 'key',
            key: line.slice(keyStart - 1, Math.max(keyStart - 1, column - 1)).trim(),
            range: {
                startColumn: keyStart,
                endColumn: Math.max(keyStart, column)
            }
        };
    }

    const key = content.substring(0, colonIndex).trim();
    const valuePrefix = content.substring(colonIndex + 1, Math.max(colonIndex + 1, column - leadingIndent - 1));
    const leadingWhitespace = (valuePrefix.match(/^\s*/) || [''])[0].length;
    const valueStartColumn = leadingIndent + colonIndex + leadingWhitespace + 2;

    return {
        kind: 'value',
        key,
        range: {
            startColumn: valueStartColumn,
            endColumn: Math.max(valueStartColumn, column)
        }
    };
};

const getYamlHoverContext = (model: monaco.editor.ITextModel, position: monaco.Position) => {
    const entry = getYamlTopLevelEntry(model.getLineContent(position.lineNumber), position.lineNumber);
    if (!entry) {
        return null;
    }

    if (position.column < entry.startColumn || position.column > entry.endColumn) {
        return null;
    }

    return {
        key: entry.key,
        range: new monaco.Range(position.lineNumber, entry.startColumn, position.lineNumber, entry.endColumn)
    };
};

const getPropertyContext = (line: string, column: number) => {
    const linePrefix = line.slice(0, Math.max(0, column - 1));
    const trimmedPrefix = linePrefix.trim();
    if (trimmedPrefix.startsWith('#') || trimmedPrefix.startsWith('!')) {
        return null;
    }

    const eqIdx = line.indexOf('=');
    const colIdx = line.indexOf(':');
    const separatorIndex = eqIdx === -1 ? colIdx : (colIdx === -1 ? eqIdx : Math.min(eqIdx, colIdx));

    if (separatorIndex === -1 || column - 1 <= separatorIndex) {
        const keyStart = (line.match(/^\s*/) || [''])[0].length + 1;
        return {
            kind: 'key',
            key: linePrefix.trim(),
            range: {
                startColumn: keyStart,
                endColumn: Math.max(keyStart, column)
            },
            hasSeparator: separatorIndex !== -1
        };
    }

    const key = line.substring(0, separatorIndex).trim();
    const beforeValue = line.substring(0, separatorIndex + 1);
    const valuePrefix = line.substring(separatorIndex + 1, Math.max(separatorIndex + 1, column - 1));
    const leadingWhitespace = (valuePrefix.match(/^\s*/) || [''])[0].length;

    return {
        kind: 'value',
        key,
        range: {
            startColumn: beforeValue.length + leadingWhitespace + 1,
            endColumn: Math.max(beforeValue.length + leadingWhitespace + 1, column)
        }
    };
};

const getHoverContext = (model: monaco.editor.ITextModel, position: monaco.Position) => {
    const line = model.getLineContent(position.lineNumber);
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) {
        return null;
    }

    const eqIdx = line.indexOf('=');
    const colIdx = line.indexOf(':');
    const separatorIndex = eqIdx === -1 ? colIdx : (colIdx === -1 ? eqIdx : Math.min(eqIdx, colIdx));
    const keyEnd = separatorIndex === -1 ? line.length : separatorIndex;
    const keyStart = (line.match(/^\s*/) || [''])[0].length;
    const key = line.substring(0, keyEnd).trim();

    if (!key) {
        return null;
    }

    if (position.column - 1 < keyStart || position.column - 1 > keyEnd) {
        return null;
    }

    return {
        key,
        range: new monaco.Range(position.lineNumber, keyStart + 1, position.lineNumber, keyEnd + 1)
    };
};

const getInsertionText = (property: OsgiMetatypeProperty) => {
    const defaultValue = formatDefaultValue(property);
    return `${property.id} = ${defaultValue}`;
};

const formatYamlScalar = (value: string, property: OsgiMetatypeProperty) => {
    if (value === undefined || value === null) {
        return '';
    }

    const stringValue = String(value);
    if (stringValue === '') {
        return "''";
    }

    const type = property?.type;
    if (['boolean', 'byte', 'short', 'integer', 'long', 'float', 'double'].includes(type)) {
        return stringValue;
    }

    if (/^[A-Za-z0-9._/-]+$/.test(stringValue)) {
        return stringValue;
    }

    return JSON.stringify(stringValue);
};

const getYamlInsertionText = (property: OsgiMetatypeProperty) => {
    const defaultValues = Array.isArray(property?.defaultValues) ? property.defaultValues.filter(value => value !== undefined && value !== null) : [];
    const isMultiValued = property?.cardinality !== 0 || defaultValues.length > 1;

    if (isMultiValued) {
        if (defaultValues.length > 0) {
            return `${property.id}:\n${defaultValues.map(value => `  - ${formatYamlScalar(value, property)}`).join('\n')}`;
        }

        return `${property.id}:\n  - `;
    }

    const defaultValue = defaultValues[0];
    return `${property.id}: ${defaultValue !== undefined ? formatYamlScalar(defaultValue, property) : ''}`;
};

const getValueSuggestions = (property: OsgiMetatypeProperty, t: TFunction) => {
    if (!property) {
        return [];
    }

    type ValueSuggestion = {label: string; kind: monaco.languages.CompletionItemKind; detail: string; insertText: string};
    const suggestions: (ValueSuggestion & {documentation: {value: string}})[] = [];
    const seen = new Set<string>();
    const pushSuggestion = (suggestion: ValueSuggestion) => {
        const key = `${suggestion.insertText}::${suggestion.detail || ''}`;
        if (!seen.has(key)) {
            seen.add(key);
            suggestions.push({
                documentation: {
                    value: buildPropertyDocumentation(property, t)
                },
                ...suggestion
            });
        }
    };

    if (Array.isArray(property.options) && property.options.length > 0) {
        property.options.forEach(option => {
            pushSuggestion({
                label: option.label || option.value,
                kind: monaco.languages.CompletionItemKind.EnumMember,
                detail: t('editor.metatype.suggestion.allowedValue'),
                insertText: option.value
            });
        });

        return suggestions;
    }

    if (property.type === 'boolean') {
        ['true', 'false'].forEach(option => {
            pushSuggestion({
                label: option,
                kind: monaco.languages.CompletionItemKind.Value,
                detail: getLocalizedTypeLabel(property.type, t),
                insertText: option
            });
        });
    }

    const defaultValues = Array.isArray(property.defaultValues) ? property.defaultValues.filter(Boolean) : [];
    defaultValues.forEach(defaultValue => {
        pushSuggestion({
            label: defaultValue,
            kind: monaco.languages.CompletionItemKind.Value,
            detail: t('editor.metatype.suggestion.defaultValue'),
            insertText: defaultValue
        });
    });

    if (defaultValues.length > 1) {
        const joinedDefaultValue = defaultValues.join(', ');
        pushSuggestion({
            label: joinedDefaultValue,
            kind: monaco.languages.CompletionItemKind.Value,
            detail: t('editor.metatype.suggestion.defaultValues'),
            insertText: joinedDefaultValue
        });
    }

    if (suggestions.length > 0) {
        return suggestions;
    }

    switch (property.type) {
        case 'byte':
        case 'short':
        case 'integer':
        case 'long':
            pushSuggestion({
                label: '0',
                kind: monaco.languages.CompletionItemKind.Value,
                detail: getLocalizedTypeLabel(property.type, t),
                insertText: '0'
            });
            break;
        case 'float':
        case 'double':
            pushSuggestion({
                label: '0.0',
                kind: monaco.languages.CompletionItemKind.Value,
                detail: getLocalizedTypeLabel(property.type, t),
                insertText: '0.0'
            });
            break;
        case 'character':
            pushSuggestion({
                label: 'a',
                kind: monaco.languages.CompletionItemKind.Value,
                detail: getLocalizedTypeLabel(property.type, t),
                insertText: 'a'
            });
            break;
        default:
            break;
    }

    return suggestions;
};

const getYamlValueSuggestions = (property: OsgiMetatypeProperty, t: TFunction) => (
    getValueSuggestions(property, t).map(suggestion => ({
        ...suggestion,
        insertText: formatYamlScalar(suggestion.insertText, property)
    }))
);

// Save is refused while the content has errors, and the header says which ones: pass the error
// markers along with the verdict. A duplicate key in a .cfg file is an error; an unknown key, or a
// duplicate top-level YAML key under a Metatype (which YAML itself reports), only a warning.
const reportValidation = (onValidate: MonacoEditorProps['onValidate'], markers: monaco.editor.IMarker[]) => {
    const errors = markers
        .filter(marker => marker.severity === monaco.MarkerSeverity.Error)
        .map(marker => ({ line: marker.startLineNumber, message: marker.message }));
    onValidate(errors.length === 0, errors);
};

interface MonacoEditorProps {
    value: string;
    onChange: (value: string) => void;
    onValidate: (isValid: boolean, errors: ValidationError[]) => void;
    language?: string;
    metatypeDefinition?: OsgiMetatypeDefinition | null;
    filename: string;
}

export const MonacoEditor = ({ value, onChange, onValidate, language = 'yaml', metatypeDefinition, filename }: MonacoEditorProps) => {
    const { error: toastError, warning: toastWarning } = useToast();
    const { t } = useTranslation('osgi-configurations-manager');
    const containerRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
    const validatePropertiesRef = useRef(() => {});
    const [showPropertyPanel, setShowPropertyPanel] = useState(false);
    const [propertySearch, setPropertySearch] = useState('');
    const propertySearchId = useId();
    const propertySearchHintId = useId();
    const propertyPanelId = useId();
    const propertyPanelTitleId = useId();
    const surfaceRef = useRef<HTMLDivElement | null>(null);
    const [stacked, setStacked] = useState(false);
    // Polite, never a value: what Encrypt, Decrypt or an insertion did, which changes no field the
    // user is on (WCAG 4.1.3). Cleared first, so that the same text twice is announced twice, and
    // a few seconds later, so that it does not linger for the virtual cursor.
    const [editorStatus, setEditorStatus] = useState('');
    const statusTimerRef = useRef<number | undefined>(undefined);
    const announce = (text: string) => {
        setEditorStatus('');
        window.clearTimeout(statusTimerRef.current);
        window.requestAnimationFrame(() => setEditorStatus(text));
        statusTimerRef.current = window.setTimeout(() => setEditorStatus(''), 5000);
    };
    useEffect(() => () => window.clearTimeout(statusTimerRef.current), []);
    // The property search's count, a moment after the last key: on every key it cut the echo of
    // what was typed.
    const [searchStatus, setSearchStatus] = useState('');
    // Secret values are masked until the user asks to see them; the choice is not kept per file.
    const [secretsVisible, setSecretsVisible] = useState(false);
    // Monaco takes Tab to indent, so a keyboard user could not leave the editor without knowing
    // its Ctrl+M (Ctrl+Shift+M on macOS) toggle (WCAG 2.1.2). The toolbar exposes the same mode.
    const [tabMovesFocus, setTabMovesFocus] = useState(() => TabFocus.getTabFocusMode());
    const [secretCount, setSecretCount] = useState(0);
    const secretDecorationsRef = useRef(null);
    const applySecretMaskRef = useRef(() => {});
    const supportsMetatypeAssistance = (language === 'properties' || language === 'yaml') &&
        Array.isArray(metatypeDefinition?.properties) &&
        metatypeDefinition.properties.length > 0;
    const propertyMap = useMemo(() => {
        const entries = Array.isArray(metatypeDefinition?.properties)
            ? metatypeDefinition.properties.map(property => [property.id, property])
            : [];
        return new Map(entries);
    }, [metatypeDefinition]);
    const propertyMapRef = useRef(propertyMap);
    const hasMetatypeRef = useRef(supportsMetatypeAssistance);
    const existingKeys = useMemo(() => (
        language === 'yaml' ? extractExistingYamlTopLevelKeys(value) : extractExistingPropertyKeys(value)
    ), [language, value]);
    const filteredProperties = useMemo(() => {
        if (!supportsMetatypeAssistance) {
            return [];
        }

        const search = propertySearch.trim().toLowerCase();
        const properties = metatypeDefinition.properties || [];
        if (!search) {
            return properties;
        }

        return properties.filter(property => matchesMetatypePropertyQuery(property, search));
    }, [supportsMetatypeAssistance, metatypeDefinition, propertySearch]);
    const exactSearchMatch = useMemo(() => (
        findExactMetatypePropertyMatch(metatypeDefinition?.properties || [], propertySearch)
    ), [metatypeDefinition, propertySearch]);

    useEffect(() => {
        setPropertySearch('');
        setShowPropertyPanel(false);
        setSecretsVisible(false);
    }, [filename]);

    // The panel can go away while it has the focus (another file, a Metatype that disappears):
    // the focus then goes back to its toggle, or to the editor, rather than to <body> (WCAG 2.4.3).
    const panelShown = showPropertyPanel && supportsMetatypeAssistance;
    const focusInPanelRef = useRef(false);
    const addPropertyButton = () => document.querySelector('[data-cy="editor-add-metatype-property"] button');
    useEffect(() => {
        if (panelShown || !focusInPanelRef.current) {
            return;
        }
        focusInPanelRef.current = false;
        if (!document.activeElement || document.activeElement === document.body) {
            const toggle = addPropertyButton();
            if (toggle && !toggle.disabled) {
                toggle.focus();
            } else {
                editorRef.current?.focus();
            }
        }
    }, [panelShown]);

    const openPropertyPanel = () => {
        setShowPropertyPanel(true);
        // The search field, once the panel is there.
        window.requestAnimationFrame(() => document.getElementById(propertySearchId)?.focus());
    };
    const closePropertyPanel = ({ returnFocus = false } = {}) => {
        focusInPanelRef.current = false;
        setShowPropertyPanel(false);
        // A search kept for the next opening would come back with its count already said.
        setPropertySearch('');
        if (returnFocus) {
            window.requestAnimationFrame(() => addPropertyButton()?.focus());
        }
    };

    useEffect(() => {
        if (!panelShown || !propertySearch.trim()) {
            setSearchStatus('');
            return undefined;
        }
        const timer = window.setTimeout(() => setSearchStatus(filteredProperties.length > 0
            ? t('editor.metatype.searchCount', { count: filteredProperties.length })
            : t('editor.metatype.noResults')), 400);
        return () => window.clearTimeout(timer);
    }, [panelShown, propertySearch, filteredProperties.length, t]);

    useEffect(() => {
        const surface = surfaceRef.current;
        if (!surface || typeof ResizeObserver === 'undefined') {
            return undefined;
        }
        const observer = new ResizeObserver(entries => {
            const width = entries[0]?.contentRect.width;
            if (width) {
                setStacked(width < RAW_EDITOR_STACK_BELOW_PX);
            }
        });
        observer.observe(surface);
        return () => observer.disconnect();
    }, []);

    const editorAriaLabel = filename
        ? t('editor.rawEditorLabelFor', { name: filename, interpolation: { escapeValue: false } })
        : t('editor.rawEditorLabel');

    useEffect(() => {
        propertyMapRef.current = propertyMap;
        hasMetatypeRef.current = supportsMetatypeAssistance;

        if ((language === 'properties' || language === 'yaml') && editorRef.current) {
            validatePropertiesRef.current();
        }
    }, [supportsMetatypeAssistance, language, propertyMap, t]);

    useEffect(() => {
        if (!editorRef.current) {
            return;
        }

        editorRef.current.updateOptions({
            wordBasedSuggestions: (language === 'properties' || (language === 'yaml' && supportsMetatypeAssistance)) ? 'off' : 'matchingDocuments'
        });
    }, [language, supportsMetatypeAssistance]);

    useEffect(() => {
        if (containerRef.current) {
            editorRef.current = monaco.editor.create(containerRef.current, {
                value: value,
                language: language,
                // 'vs', Monaco's light theme: 'vs-light' is not a theme name, and only fell back to it.
                theme: language === 'properties' ? 'properties-theme' : 'vs',
                wordBasedSuggestions: language === 'properties' ? 'off' : 'matchingDocuments',
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                fontSize: 14,
                lineNumbers: 'on',
                glyphMargin: true,
                folding: true,
                fixedOverflowWidgets: true, // Allow popups to escape container clipping (e.g. z-index issues with toolbar)
                automaticLayout: false, // We use ResizeObserver
                // Since 0.53 Monaco takes keyboard input through the browser's EditContext API where
                // it exists (Chromium), which its own typings call experimental, instead of its hidden
                // textarea. Keep the textarea, the input path up to 0.52: with EditContext, focusing
                // the textarea no longer focuses the editor, and the raw editor e2e specs could not
                // type into it.
                editContext: false,
                // Says which file it edits: every raw editor had the same name (WCAG 2.4.6).
                ariaLabel: editorAriaLabel,
                // Ctrl+click on a URL in a value opened a new window (WCAG 3.2.5).
                links: false
            });

            // Explicitly handle resizing
            const resizeObserver = new ResizeObserver(() => {
                if (editorRef.current) {
                    editorRef.current.layout();
                }
            });
            resizeObserver.observe(containerRef.current);

            // Change listener
            const subscription = editorRef.current.onDidChangeModelContent(() => {
                const newValue = editorRef.current.getValue();
                // If language isn't properties, we update here.
                // If it IS properties, we'll override this below to include validation logic.
                // Actually, cleaner is to have a single onChange handler that decides.
                // But since 'subscription' is const, let's keep the override pattern or just manage via if/else.
                // Optimized below.
                onChange(newValue);
            });

            // Validation listener
            let markerSubscription = { dispose: () => { } };

            if (language === 'yaml') {
                const validateYamlMetatype = () => {
                    const model = editorRef.current?.getModel();
                    if (!model) {
                        return;
                    }

                    const currentPropertyMap = propertyMapRef.current;
                    const currentHasMetatype = hasMetatypeRef.current;
                    const markers = [];
                    const seenKeys = new Map();

                    if (currentHasMetatype) {
                        model.getValue().split('\n').forEach((line, index) => {
                            const entry = getYamlTopLevelEntry(line, index + 1);
                            if (!entry) {
                                return;
                            }

                            if (seenKeys.has(entry.key)) {
                                markers.push({
                                    severity: monaco.MarkerSeverity.Warning,
                                    startLineNumber: entry.lineNumber,
                                    startColumn: entry.startColumn,
                                    endLineNumber: entry.lineNumber,
                                    endColumn: line.length + 1,
                                    message: t('editor.validation.duplicateKey', { key: entry.key })
                                });
                            } else {
                                seenKeys.set(entry.key, entry.lineNumber);
                            }

                            if (!currentPropertyMap.has(entry.key)) {
                                markers.push({
                                    severity: monaco.MarkerSeverity.Warning,
                                    startLineNumber: entry.lineNumber,
                                    startColumn: entry.startColumn,
                                    endLineNumber: entry.lineNumber,
                                    endColumn: line.length + 1,
                                    message: t('editor.validation.unknownMetatypeProperty', { key: entry.key })
                                });
                            }
                        });
                    }

                    monaco.editor.setModelMarkers(model, 'yaml-metatype', markers);

                    if (onValidate) {
                        reportValidation(onValidate, monaco.editor.getModelMarkers({ resource: model.uri }));
                    }
                };

                validatePropertiesRef.current = validateYamlMetatype;
                validateYamlMetatype();

                subscription.dispose();

                const changeListener = editorRef.current.onDidChangeModelContent(() => {
                    validateYamlMetatype();
                    const newValue = editorRef.current.getValue();
                    onChange(newValue);
                });

                const yamlMarkersListener = monaco.editor.onDidChangeMarkers(changedResources => {
                    const model = editorRef.current?.getModel();
                    if (!model) {
                        return;
                    }

                    const currentUri = model.uri.toString();
                    const isCurrentModelUpdated = changedResources.some(resource => resource.toString() === currentUri);
                    if (!isCurrentModelUpdated || !onValidate) {
                        return;
                    }

                    reportValidation(onValidate, monaco.editor.getModelMarkers({ resource: model.uri }));
                });

                markerSubscription = {
                    dispose: () => {
                        changeListener.dispose();
                        yamlMarkersListener.dispose();
                    }
                };
            } else if (language === 'properties') {
                // Custom validation for properties
                const validateProperties = () => {
                    const model = editorRef.current.getModel();
                    if (!model) return;

                    const text = model.getValue();
                    const lines = text.split('\n');
                    const markers = [];
                    const seenKeys = new Map(); // key -> lineIndex
                    const currentPropertyMap = propertyMapRef.current;
                    const currentHasMetatype = hasMetatypeRef.current;

                    const countTrailingBackslashes = (str: string) => {
                        let count = 0;
                        let i = str.length - 1;
                        while (i >= 0 && str[i] === '\\') {
                            count++;
                            i--;
                        }
                        return count;
                    };

                    let inContinuation = false;

                    lines.forEach((line, index) => {
                        const trimmed = line.trim();

                        // Comments are ignored and do not interrupt continuation logic in standard java properties,
                        // assuming they are removed from the stream.
                        if (trimmed && (trimmed.startsWith('#') || trimmed.startsWith('!'))) {
                            return;
                        }

                        if (!trimmed) {
                            return;
                        }

                        if (inContinuation) {
                            // Check if this line continues
                            const slashCount = countTrailingBackslashes(line);
                            if (slashCount % 2 === 0) {
                                inContinuation = false;
                            }
                            // No validation needed for continuation line content
                            return;
                        }

                        // Check for lines starting with separator = or : (invalid key)
                        // OR lines without any separator (invalid format, key must have value assignment)
                        // But ignore comments (#, !) and empty lines
                        if (trimmed.startsWith('=') || trimmed.startsWith(':')) {
                            markers.push({
                                severity: monaco.MarkerSeverity.Error,
                                startLineNumber: index + 1,
                                startColumn: 1,
                                endLineNumber: index + 1,
                                endColumn: line.length + 1,
                                message: t('editor.validation.missingKey'),
                            });
                        } else {
                            let key = '';
                            const eqIdx = line.indexOf('=');
                            const colIdx = line.indexOf(':');
                            if (eqIdx === -1 && colIdx === -1) {
                                // key with empty value (technically valid per spec 4.4)
                                key = trimmed;
                            } else {
                                // Extract key
                                let sepIdx = eqIdx;
                                if (eqIdx === -1) sepIdx = colIdx;
                                else if (colIdx !== -1) sepIdx = Math.min(eqIdx, colIdx);

                                key = line.substring(0, sepIdx).trim();
                            }

                            // An error, which blocks Save, as in the visual editor: the second value
                            // silently replaced the first on reload. Compared regardless of case, as
                            // Configuration Admin does, which refuses Foo and foo in one configuration.
                            const normalizedKey = key.toLowerCase();
                            if (seenKeys.has(normalizedKey)) {
                                markers.push({
                                    severity: monaco.MarkerSeverity.Error,
                                    startLineNumber: index + 1,
                                    startColumn: 1,
                                    endLineNumber: index + 1,
                                    endColumn: line.length + 1,
                                    message: t('editor.validation.duplicateKeyAt', {
                                        key,
                                        line: seenKeys.get(normalizedKey) + 1,
                                        interpolation: { escapeValue: false }
                                    }),
                                });
                            } else {
                                seenKeys.set(normalizedKey, index);
                            }

                            if (currentHasMetatype && key && !currentPropertyMap.has(key)) {
                                markers.push({
                                    severity: monaco.MarkerSeverity.Warning,
                                    startLineNumber: index + 1,
                                    startColumn: 1,
                                    endLineNumber: index + 1,
                                    endColumn: line.length + 1,
                                    message: t('editor.validation.unknownMetatypeProperty', { key }),
                                });
                            }

                            // Check if this new property initiates a continuation
                            const slashCount = countTrailingBackslashes(line);
                            if (slashCount % 2 === 1) {
                                inContinuation = true;
                            }
                        }
                    });

                    monaco.editor.setModelMarkers(model, 'properties', markers);

                    if (onValidate) {
                        reportValidation(onValidate, markers);
                    }
                };

                validatePropertiesRef.current = validateProperties;

                // Run initial validation
                validateProperties();

                // Dispose the simple subscription we created above
                subscription.dispose();

                // Create a combined change listener that includes validation
                const changeListener = editorRef.current.onDidChangeModelContent(() => {
                    validateProperties();
                    const newValue = editorRef.current.getValue();
                    onChange(newValue);
                });

                // Assign to markerSubscription for disposal
                markerSubscription = changeListener;
            }

            return () => {
                // subscription is disposed manually for properties/yaml custom listeners
                if (language !== 'properties' && language !== 'yaml') {
                    subscription.dispose();
                }
                validatePropertiesRef.current = () => {};
                markerSubscription.dispose();
                resizeObserver.disconnect();
                if (editorRef.current) editorRef.current.dispose();
            };
        }
    }, [language]); // Re-create if language changes (rare)

    // The editor is created once per language: its name follows the file and the interface language.
    useEffect(() => {
        editorRef.current?.updateOptions({ ariaLabel: editorAriaLabel });
    }, [editorAriaLabel, language]);

    // Ctrl+M changes the mode from inside the editor: keep the toolbar's toggle in step.
    useEffect(() => {
        const subscription = TabFocus.onDidChangeTabFocus(setTabMovesFocus);
        return () => subscription.dispose();
    }, []);

    // Masks the value of every secret (see secretMask) with an inline decoration, again at every
    // change of the content, of the Metatype or of the show/hide choice.
    applySecretMaskRef.current = () => {
        const editor = editorRef.current;
        if (!editor || typeof editor.createDecorationsCollection !== 'function') {
            return;
        }
        const secrets = (language === 'properties' || language === 'yaml')
            ? findSecretValues(editor.getValue(), language, secretKeyTester(metatypeDefinition))
            : [];
        setSecretCount(secrets.length);
        const decorations = secretsVisible ? [] : secrets.flatMap(secret => secret.ranges.map(range => ({
            range: new monaco.Range(range.lineNumber, range.startColumn, range.lineNumber, range.endColumn),
            options: {inlineClassName: MASKED_SECRET_CLASS}
        })));
        if (!secretDecorationsRef.current) {
            secretDecorationsRef.current = editor.createDecorationsCollection(decorations);
        } else {
            secretDecorationsRef.current.set(decorations);
        }
    };

    useEffect(() => {
        const editor = editorRef.current;
        if (!editor) {
            return undefined;
        }
        applySecretMaskRef.current();
        const listener = editor.onDidChangeModelContent(() => applySecretMaskRef.current());
        return () => {
            listener.dispose();
            secretDecorationsRef.current = null;
        };
    }, [language]);

    useEffect(() => {
        applySecretMaskRef.current();
    }, [secretsVisible, metatypeDefinition]);

    useEffect(() => {
        if ((language !== 'properties' && language !== 'yaml') || !editorRef.current) {
            return;
        }

        const editor = editorRef.current;
        const completionProvider = monaco.languages.registerCompletionItemProvider(language, {
            triggerCharacters: language === 'yaml' ? [':', ' '] : ['=', ':', ' '],
            provideCompletionItems: (model, position, completionContext) => {
                if (!supportsMetatypeAssistance) {
                    return { suggestions: [] };
                }

                const line = model.getLineContent(position.lineNumber);
                const context = language === 'yaml'
                    ? getYamlContext(line, position.column)
                    : getPropertyContext(line, position.column);
                if (!context) {
                    return { suggestions: [] };
                }

                if (context.kind === 'key') {
                    // Not on a space (YAML indentation): the list opened unasked, and the next Enter
                    // inserted a whole property instead of a new line. Typing a letter or Ctrl+Space
                    // still lists the keys.
                    if (completionContext?.triggerKind === monaco.languages.CompletionTriggerKind.TriggerCharacter) {
                        return { suggestions: [] };
                    }
                    const showFullLineInsert = line.trim() === '';
                    const suggestions = (metatypeDefinition.properties || []).map(property => ({
                        label: property.id,
                        kind: monaco.languages.CompletionItemKind.Property,
                        detail: property.type ? getLocalizedTypeLabel(property.type, t) : getPropertyLabel(property),
                        documentation: {
                            value: buildPropertyDocumentation(property, t)
                        },
                        insertText: showFullLineInsert
                            ? (language === 'yaml' ? getYamlInsertionText(property) : getInsertionText(property))
                            : property.id,
                        range: new monaco.Range(
                            position.lineNumber,
                            context.range.startColumn,
                            position.lineNumber,
                            context.range.endColumn
                        )
                    }));

                    return { suggestions };
                }

                const property = propertyMap.get(context.key);
                if (!property) {
                    return { suggestions: [] };
                }

                const valueSuggestions = language === 'yaml'
                    ? getYamlValueSuggestions(property, t)
                    : getValueSuggestions(property, t);

                return {
                    suggestions: valueSuggestions.map(suggestion => ({
                        ...suggestion,
                        range: new monaco.Range(
                            position.lineNumber,
                            context.range.startColumn,
                            position.lineNumber,
                            context.range.endColumn
                        )
                    }))
                };
            }
        });

        const hoverProvider = monaco.languages.registerHoverProvider(language, {
            provideHover: (model, position) => {
                if (!supportsMetatypeAssistance) {
                    return null;
                }

                const hoverContext = language === 'yaml'
                    ? getYamlHoverContext(model, position)
                    : getHoverContext(model, position);
                if (!hoverContext) {
                    return null;
                }

                const property = propertyMap.get(hoverContext.key);
                if (!property) {
                    return null;
                }

                return {
                    range: hoverContext.range,
                    contents: [{ value: buildPropertyDocumentation(property, t) }]
                };
            }
        });

        return () => {
            completionProvider.dispose();
            hoverProvider.dispose();
        };
    }, [supportsMetatypeAssistance, language, metatypeDefinition, propertyMap, t]);

    // Update editor value if it changes from outside
    useEffect(() => {
        if (editorRef.current && editorRef.current.getValue() !== value) {
            // Check if value is different to avoid cursor jump
            if (editorRef.current.getValue() !== value) {
                editorRef.current.setValue(value);
            }
        }
    }, [value]);

    const handleUndo = () => {
        editorRef.current?.trigger('toolbar', 'undo');
    };

    const handleRedo = () => {
        editorRef.current?.trigger('toolbar', 'redo');
    };

    const handleFormat = () => {
        editorRef.current?.getAction('editor.action.formatDocument').run();
    };

    const handleEncryptSelection = async () => {
        const editor = editorRef.current;
        if (!editor) return;

        const position = editor.getPosition();
        const model = editor.getModel();
        const lineContent = model.getLineContent(position.lineNumber);

        // Smart Logic: Always target the Value of the current line.
        // Regex: (Group 1: Key)(Group 2: Separator)(Group 3: Value)

        const match = lineContent.match(/^([^=:]+?)( ?[=:] ?)(.*)$/);
        // ^ begin
        // ([^=:]+?) lazy capture key
        // ( ?[=:] ?) separator with optional spaces
        // (.*)$ capture rest as value

        // It did nothing, and said nothing, on a line with no value or one already encrypted.
        const valueTrimmed = match ? (match[3] || '').trim() : '';
        if (!valueTrimmed) {
            toastWarning(t('notification.encryptNoValue'));
            return;
        }

        // Prevent double encryption
        if (valueTrimmed.startsWith('ENC(')) {
            toastWarning(t('notification.encryptAlready'));
            return;
        }
        const valuePart = match[3];

        // Calculate Range
        // We want to replace the RAW value part, preserving leading spaces if possible?
        // User said: "encrypter seulement ce qui est apres = et le premier esapce"
        // This suggests preserving the first space after =.
        // My regex ( ?[=:] ?) consumes the first space if present.
        // So 'match[3]' is what follows.

        // Find the start index of match[3] in the line
        // Robust way:
        const fullMatch = match[0];
        const keyAndSep = match[1] + match[2];
        const startColumn = keyAndSep.length + 1; // 1-based
        const endColumn = lineContent.length + 1;

        // But we want to encrypt 'valueTrimmed' or 'valuePart'?
        // Usually we want to encrypt the actual value content.
        // If "key =    secret", we encrypt "secret".
        // Result: "key =    ENC(encrypted...)"
        // This looks cleaner.

        const valStartIndexOffset = valuePart.indexOf(valueTrimmed);
        const actualStartCol = startColumn + valStartIndexOffset;

        const range = new monaco.Range(
            position.lineNumber,
            actualStartCol,
            position.lineNumber,
            actualStartCol + valueTrimmed.length
        );

        try {
            const result = await osgiService.encrypt(valueTrimmed, filename);
            if (result && result.encryptedValue) {
                // The new ciphertext is not in the saved file, so the file-bound server decryption
                // would refuse it until the file is saved. Remember the pair so the Decrypt button
                // and the switch back to visual mode can still show the value.
                rememberPlaintext(result.encryptedValue, valueTrimmed);
                editor.executeEdits('source', [{
                    range: range,
                    text: result.encryptedValue
                }]);
                announce(t('editor.aria.lineEncrypted', { line: position.lineNumber }));
            }
        } catch (e) {
            console.error("Encryption failed", e);
            toastError(t('notification.encryptFailed'));
        }
    };

    const handleDecryptSelection = async () => {
        const editor = editorRef.current;
        if (!editor) return;

        const position = editor.getPosition();
        const model = editor.getModel();
        const lineContent = model.getLineContent(position.lineNumber);

        // Find ENC(...) pattern
        const encStart = lineContent.indexOf('ENC(');
        const encEnd = lineContent.lastIndexOf(')');

        if (encStart === -1 || encEnd === -1 || encEnd <= encStart) {
            toastWarning(t('notification.decryptNoValue'));
            return;
        }

        // Extract the ENC string
        const textToDecrypt = lineContent.substring(encStart, encEnd + 1);

        const range = new monaco.Range(
            position.lineNumber,
            encStart + 1, // 1-based
            position.lineNumber,
            encEnd + 2 // inclusive end
        );

        try {
            // A ciphertext this page produced itself (encrypted but not saved yet) is not in the
            // file, so the file-bound server call would refuse it; the page still knows its plaintext.
            const known = lookupKnownPlaintext(textToDecrypt);
            const result = known === undefined
                ? await osgiService.decrypt(textToDecrypt, filename)
                : { decryptedValue: known };
            const decryptedValue = result?.decryptedValue;
            if (!decryptedValue || decryptedValue === textToDecrypt) {
                // The server hands an undecryptable value back unchanged (encrypted with another
                // instance's secret) rather than failing the request.
                toastError(t('notification.decryptRefused'));
                return;
            }

            rememberPlaintext(textToDecrypt, decryptedValue);
            editor.executeEdits('source', [{
                range: range,
                text: decryptedValue
            }]);
            announce(t('editor.aria.lineDecrypted', { line: position.lineNumber }));
        } catch (e) {
            // Refused by the server: the ciphertext is not in the saved file (or not readable).
            console.error("Decryption failed", e);
            toastError(t('notification.decryptRefused'));
        }
    };

    const insertProperty = (property: OsgiMetatypeProperty) => {
        const editor = editorRef.current;
        if (!editor || !property) {
            return;
        }

        const model = editor.getModel();
        const position = editor.getPosition();
        if (!model || !position) {
            return;
        }

        const currentLine = model.getLineContent(position.lineNumber);
        const insertionText = language === 'yaml' ? getYamlInsertionText(property) : getInsertionText(property);
        const lineIsEmpty = currentLine.trim() === '';
        const text = lineIsEmpty ? insertionText : `\n${insertionText}`;
        const range = lineIsEmpty
            ? new monaco.Range(position.lineNumber, 1, position.lineNumber, currentLine.length + 1)
            : new monaco.Range(position.lineNumber, currentLine.length + 1, position.lineNumber, currentLine.length + 1);

        editor.executeEdits('metatype', [{ range, text }]);
        editor.focus();
        announce(t('editor.aria.propertyInserted', {
            id: property.id,
            line: lineIsEmpty ? position.lineNumber : position.lineNumber + 1,
            interpolation: { escapeValue: false }
        }));
    };

    const showRawPropertyPanel = language === 'properties' || language === 'yaml';

    return (
        <div style={{ flex: 1, minHeight: 0, minWidth: 0, width: '100%', display: 'flex', flexDirection: 'column' }}>
            <style>{MASKED_SECRET_STYLE}</style>
            <div role="status" data-cy="raw-editor-status" style={VISUALLY_HIDDEN_STYLE}>{editorStatus}</div>
            <div
                ref={surfaceRef}
                data-cy="raw-editor-surface"
                data-stacked={stacked ? 'true' : 'false'}
                style={stacked ? { ...RAW_EDITOR_SURFACE_STYLE, flexDirection: 'column' } : RAW_EDITOR_SURFACE_STYLE}
            >
                <div style={stacked ? { ...RAW_EDITOR_MAIN_PANEL_STYLE, ...RAW_EDITOR_STACKED_MAIN_PANEL_STYLE } : RAW_EDITOR_MAIN_PANEL_STYLE}>
                    <div data-cy="raw-editor-toolbar" style={RAW_EDITOR_TOOLBAR_STYLE}>
                        <div style={RAW_EDITOR_TOOLBAR_GROUP_STYLE}>
                            <RawToolbarButton
                                dataCy="raw-editor-undo"
                                label={t('editor.button.undo')}
                                icon={<Undo style={TOOLBAR_BUTTON_ICON_STYLE} />}
                                onClick={handleUndo}
                                tooltip={t('tooltip.undo')}
                            />
                            <RawToolbarButton
                                dataCy="raw-editor-redo"
                                label={t('editor.button.redo')}
                                icon={<RotateRight style={TOOLBAR_BUTTON_ICON_STYLE} />}
                                onClick={handleRedo}
                                tooltip={t('tooltip.redo')}
                            />
                            <RawToolbarDivider />
                            <RawToolbarButton
                                dataCy="raw-editor-format"
                                label={t('editor.button.format')}
                                icon={<Code style={TOOLBAR_BUTTON_ICON_STYLE} />}
                                onClick={handleFormat}
                                tooltip={t('tooltip.format')}
                            />
                            <RawToolbarDivider />
                            <RawToolbarButton
                                dataCy="raw-editor-encrypt"
                                label={t('editor.button.encrypt')}
                                icon={<Lock style={TOOLBAR_BUTTON_ICON_STYLE} />}
                                onClick={handleEncryptSelection}
                                tooltip={t('tooltip.encryptSelection')}
                                describeTooltip
                            />
                            <RawToolbarButton
                                dataCy="raw-editor-decrypt"
                                label={t('editor.button.decrypt')}
                                icon={<Unlock style={TOOLBAR_BUTTON_ICON_STYLE} />}
                                onClick={handleDecryptSelection}
                                tooltip={t('tooltip.decryptSelection')}
                                describeTooltip
                            />
                            <RawToolbarDivider />
                            <RawToolbarButton
                                dataCy="raw-editor-toggle-secrets"
                                dataState={secretsVisible ? 'visible' : 'masked'}
                                label={secretsVisible ? t('editor.button.hideSecrets') : t('editor.button.showSecrets', { count: secretCount })}
                                icon={secretsVisible ? <Hidden style={TOOLBAR_BUTTON_ICON_STYLE} /> : <Visibility style={TOOLBAR_BUTTON_ICON_STYLE} />}
                                onClick={() => setSecretsVisible(visible => !visible)}
                                disabled={secretCount === 0 && !secretsVisible}
                                tooltip={secretsVisible ? t('tooltip.hideSecrets') : t('tooltip.showSecrets')}
                                describeTooltip
                            />
                            <RawToolbarDivider />
                            <RawToolbarButton
                                dataCy="raw-editor-tab-focus"
                                dataState={tabMovesFocus ? 'on' : 'off'}
                                label={t('editor.button.tabMovesFocus')}
                                aria-pressed={tabMovesFocus}
                                // aria-pressed is not drawn: on, the button is outlined and ticked, like
                                // the current editor mode, so the state shows without a screen reader.
                                variant={tabMovesFocus ? 'default' : 'ghost'}
                                icon={tabMovesFocus ? <Check style={TOOLBAR_BUTTON_ICON_STYLE} /> : undefined}
                                onClick={() => TabFocus.setTabFocusMode(!TabFocus.getTabFocusMode())}
                                tooltip={t('tooltip.tabMovesFocus')}
                                describeTooltip
                            />
                            {showRawPropertyPanel && (
                                <>
                                    <RawToolbarDivider />
                                    {/* A disclosure: it opens and closes the panel, and says which. */}
                                    <RawToolbarButton
                                        dataCy="editor-add-metatype-property"
                                        // Named after the panel it opens: "Add Property" also named the
                                        // visual editor's button, which adds a row.
                                        label={t('editor.metatype.availableProperties')}
                                        icon={<Add style={TOOLBAR_BUTTON_ICON_STYLE} />}
                                        onClick={() => {
                                            if (!supportsMetatypeAssistance) {
                                                return;
                                            }
                                            if (panelShown) {
                                                closePropertyPanel();
                                            } else {
                                                openPropertyPanel();
                                            }
                                        }}
                                        disabled={!supportsMetatypeAssistance}
                                        aria-expanded={supportsMetatypeAssistance ? panelShown : undefined}
                                        // Only while the panel exists: it is not rendered when closed.
                                        aria-controls={panelShown ? propertyPanelId : undefined}
                                        tooltip={!supportsMetatypeAssistance
                                            ? t('tooltip.addMetatypePropertyDisabled')
                                            : (panelShown ? t('tooltip.hideMetatypeProperties') : t('tooltip.addMetatypeProperty'))}
                                        describeTooltip
                                    />
                                </>
                            )}
                        </div>

                    </div>

                    {/* The editor sits 2px inside its canvas, whose focus ring (index.tsx) draws in that band:
                        on Monaco itself, its own layers painted over any outline. */}
                    <div className="osgi-raw-editor-canvas" style={RAW_EDITOR_CANVAS_STYLE}>
                        <div
                            ref={containerRef}
                            style={{
                                position: 'absolute',
                                top: '2px',
                                left: '2px',
                                right: '2px',
                                bottom: '2px',
                                overflow: 'hidden'
                            }}
                        />
                    </div>
                </div>

                {panelShown && (
                    <section
                        id={propertyPanelId}
                        data-cy="metatype-property-panel"
                        aria-labelledby={propertyPanelTitleId}
                        style={stacked ? { ...RAW_EDITOR_PANEL_STYLE, ...RAW_EDITOR_STACKED_PANEL_STYLE } : RAW_EDITOR_PANEL_STYLE}
                        onFocus={() => {
                            focusInPanelRef.current = true;
                        }}
                        onBlur={event => {
                            if (!event.currentTarget.contains(event.relatedTarget)) {
                                focusInPanelRef.current = false;
                            }
                        }}
                    >
                        <div
                            style={{
                                ...RAW_EDITOR_PANEL_SECTION_STYLE,
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'flex-start',
                                gap: '8px',
                                borderBottom: `1px solid ${CHROME_TOKENS.panelBorderColor}`
                            }}
                        >
                            <div style={{ minWidth: 0, flex: 1 }}>
                                <Typography component="h3" id={propertyPanelTitleId} variant="body" weight="bold" style={{ margin: 0 }}>{t('editor.metatype.availableProperties')}</Typography>
                                {metatypeDefinition?.name && (
                                    <Typography variant="caption" color="textSecondary">{metatypeDefinition.name}</Typography>
                                )}
                            </div>
                            {/* Its visible text is its whole name: "Hide" alone did not say what it hid. */}
                            <RawToolbarButton
                                dataCy="raw-editor-hide-property-panel"
                                label={t('editor.button.hideAvailableProperties')}
                                onClick={() => closePropertyPanel({ returnFocus: true })}
                            />
                        </div>

                        <div style={RAW_EDITOR_PANEL_SECTION_STYLE}>
                            {metatypeDefinition?.description && (
                                <Typography variant="caption" color="textSecondary" style={{ display: 'block', marginBottom: '12px' }}>
                                    {metatypeDefinition.description}
                                </Typography>
                            )}

                            {/* Its placeholder was the field's only name (WCAG 1.3.1, 4.1.2). */}
                            <Typography component="label" htmlFor={propertySearchId} variant="caption" weight="bold" style={{ display: 'block', marginBottom: '4px' }}>
                                {t('editor.metatype.searchLabel')}
                            </Typography>
                            <Input
                                data-cy="raw-editor-property-search"
                                id={propertySearchId}
                                value={propertySearch}
                                onChange={event => setPropertySearch(event.target.value)}
                                onKeyDown={event => {
                                    if (event.key !== 'Enter') {
                                        return;
                                    }

                                    if (exactSearchMatch) {
                                        insertProperty(exactSearchMatch);
                                    } else if (filteredProperties.length === 1) {
                                        insertProperty(filteredProperties[0]);
                                    }
                                }}
                                placeholder={t('editor.metatype.searchPlaceholder')}
                                aria-describedby={propertySearchHintId}
                                style={RAW_EDITOR_SEARCH_STYLE}
                            />
                            <Typography id={propertySearchHintId} variant="caption" style={{ display: 'block', marginTop: '4px', color: 'var(--color-gray_dark)' }}>
                                {t('editor.metatype.searchEnterHint')}
                            </Typography>
                            {/* Mounted with the panel, empty until a search: the count was never said, and
                                "no results" mounted together with its text (WCAG 4.1.3). */}
                            <div role="status" data-cy="raw-editor-property-search-status" style={VISUALLY_HIDDEN_STYLE}>{searchStatus}</div>
                        </div>

                        <div style={{ ...RAW_EDITOR_PANEL_SECTION_STYLE, overflow: 'auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: 0 }}>
                            {filteredProperties.length === 0 && (
                                <Typography variant="caption" color="textSecondary">
                                    {t('editor.metatype.noResults')}
                                </Typography>
                            )}

                            {/* A list of cards, so its size and each card's position are said (WCAG 1.3.1). */}
                            <ul role="list" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {filteredProperties.map(property => {
                                const alreadyPresent = existingKeys.has(property.id);
                                const defaultValue = formatDefaultValue(property);

                                return (
                                    <li data-cy={`metatype-property-card-${encodeURIComponent(property.id)}`} key={property.id} style={{
                                        border: '1px solid var(--color-gray_light40)',
                                        borderRadius: '6px',
                                        padding: '10px',
                                        background: alreadyPresent ? 'var(--color-gray_light20)' : '#fff'
                                    }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                            <div
                                                style={{ minWidth: 0, cursor: alreadyPresent ? 'default' : 'pointer' }}
                                                onDoubleClick={() => {
                                                    if (!alreadyPresent) {
                                                        insertProperty(property);
                                                    }
                                                }}
                                            >
                                                <Typography
                                                    variant="body"
                                                    weight="bold"
                                                    style={{ display: 'block', overflowWrap: 'anywhere', wordBreak: 'break-word' }}
                                                >
                                                    {property.id}
                                                </Typography>
                                                {property.name && property.name !== property.id && (
                                                    <Typography
                                                        variant="caption"
                                                        color="textSecondary"
                                                        style={{ display: 'block', overflowWrap: 'anywhere', wordBreak: 'break-word' }}
                                                    >
                                                        {property.name}
                                                    </Typography>
                                                )}
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                                {/* Named after its property: every card's button was "Insert" (WCAG 2.4.6). */}
                                                <Button
                                                    data-cy={`metatype-property-insert-${encodeURIComponent(property.id)}`}
                                                    label={alreadyPresent ? t('editor.metatype.alreadyPresent') : t('editor.metatype.insert')}
                                                    aria-label={alreadyPresent
                                                        ? t('editor.metatype.alreadyPresentNamed', { id: property.id, interpolation: { escapeValue: false } })
                                                        : t('editor.metatype.insertNamed', { id: property.id, interpolation: { escapeValue: false } })}
                                                    variant="ghost"
                                                    disabled={alreadyPresent}
                                                    onClick={() => insertProperty(property)}
                                                />
                                            </div>
                                        </div>

                                        {property.description && (
                                            <Typography variant="caption" style={{ display: 'block', marginTop: '8px' }}>
                                                {property.description}
                                            </Typography>
                                        )}

                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '8px' }}>
                                            {property.type && (
                                                <Typography variant="caption" color="textSecondary">
                                                    {t('editor.metatype.type')}: {property.type}
                                                </Typography>
                                            )}
                                            <Typography variant="caption" color="textSecondary">
                                                {t('editor.metatype.optional')}: {property.optional ? t('editor.metatype.yes') : t('editor.metatype.no')}
                                            </Typography>
                                            {defaultValue && (
                                                <Typography variant="caption" color="textSecondary">
                                                    {t('editor.metatype.default')}: {defaultValue}
                                                </Typography>
                                            )}
                                            {Array.isArray(property.options) && property.options.length > 0 && (
                                                <Typography variant="caption" color="textSecondary">
                                                    {t('editor.metatype.values')}: {property.options.map(option => option.label || option.value).join(', ')}
                                                </Typography>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                            </ul>
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
};
