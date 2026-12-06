import React from 'react';
import {
    Typography,
    Button,
    Input,
    Close,
    Modal,
    ModalBody,
    ModalFooter,
    ModalHeader,
    Tab,
    TabItem
} from '@jahia/moonstone';
import {useTranslation} from 'react-i18next';
import {VISUALLY_HIDDEN_STYLE} from './AppChrome';
import type {ModalConfig} from '../hooks/osgiTypes';

const BODY_STACK_STYLE: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--spacing-large)'
};

const SECTION_STYLE: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--spacing-small)'
};

const LIST_STYLE: React.CSSProperties = {
    maxHeight: '320px',
    overflow: 'auto',
    border: '1px solid var(--color-gray_light40)',
    borderRadius: 'var(--border-radius-default)',
    background: 'var(--color-gray_light_plain20)',
    display: 'flex',
    flexDirection: 'column'
};

const FACTORY_LIST_STYLE: React.CSSProperties = {
    ...LIST_STYLE,
    maxHeight: '220px'
};

const INSTANCES_LIST_STYLE: React.CSSProperties = {
    maxHeight: '140px',
    overflow: 'auto',
    border: '1px solid var(--color-gray_light40)',
    borderRadius: 'var(--border-radius-default)',
    background: 'var(--color-gray_light_plain20)'
};

const PLAIN_LIST_STYLE: React.CSSProperties = {
    listStyle: 'none',
    margin: 0,
    padding: 0
};

const FILTER_COUNT_DELAY_MS = 400;

const FACTORY_DETAILS_STYLE: React.CSSProperties = {
    border: '1px solid var(--color-gray_light40)',
    borderRadius: 'var(--border-radius-default)',
    padding: 'var(--spacing-medium)',
    background: 'var(--color-white)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--spacing-medium)'
};

// Rendered after the footer (see the Modal below), so absolutely placed over the header.
const CLOSE_BUTTON_STYLE: React.CSSProperties = {
    position: 'absolute',
    top: 'var(--spacing-medium)',
    right: 'var(--spacing-medium)',
    zIndex: 1
};

// danger_dark, as danger was 3.68:1 (WCAG 1.4.3).
const FIELD_ERROR_STYLE: React.CSSProperties = {
    color: 'var(--color-danger_dark)'
};

const EMPTY_LIST_ITEM_STYLE: React.CSSProperties = {
    padding: 'var(--spacing-medium)'
};

// The selected card has a bar on its left edge, not only a tint (WCAG 1.4.11: 8.3:1); a border,
// not a box-shadow, so that it survives forced colours.
const getSelectableCardStyle = (isSelected: boolean): React.CSSProperties => ({
    padding: 'var(--spacing-medium)',
    paddingLeft: 'calc(var(--spacing-medium) - 4px)',
    borderBottom: '1px solid var(--color-gray_light40)',
    borderLeft: `4px solid ${isSelected ? 'var(--color-accent_dark_contrast)' : 'transparent'}`,
    background: isSelected ? 'var(--color-accent_light_plain20)' : 'transparent',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'flex-start',
    gap: 'var(--spacing-small)'
});

const OPTION_TEXT_STYLE: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: 0
};

const EXISTING_INSTANCE_STYLE: React.CSSProperties = {
    padding: '10px 12px',
    borderBottom: '1px solid var(--color-gray_light40)',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
};

// A native radio, not a clickable div: the options were unreachable by keyboard and their
// selection was conveyed by a background colour only (WCAG 2.1.1, 4.1.2). The label keeps
// the whole card clickable; the texts are spans because a label only holds phrasing content.
interface CreateOptionCardProps {
    dataCy: string;
    name: string;
    value: string;
    isSelected: boolean;
    onSelect: () => void;
    title: React.ReactNode;
    subtitle?: React.ReactNode;
    meta?: React.ReactNode;
    description?: React.ReactNode;
}

const CreateOptionCard = ({dataCy, name, value, isSelected, onSelect, title, subtitle, meta, description}: CreateOptionCardProps) => (
    <label data-cy={dataCy} className="osgi-create-option" style={getSelectableCardStyle(isSelected)}>
        <input
            type="radio"
            name={name}
            value={value}
            checked={isSelected}
            onChange={onSelect}
            style={{accentColor: 'var(--color-accent_dark)'}}
        />
        <span style={OPTION_TEXT_STYLE}>
            <Typography component="span" variant="body" weight="bold" style={{wordBreak: 'break-word'}}>
                {title}
            </Typography>
            {subtitle && (
                <Typography component="span" variant="caption" color="textSecondary" style={{wordBreak: 'break-word'}}>
                    {subtitle}
                </Typography>
            )}
            {meta && (
                <Typography component="span" variant="caption" color="textSecondary">
                    {meta}
                </Typography>
            )}
            {description && (
                // gray_dark is opaque (12.9:1); the 20/40/60 variants are alpha and fail 4.5:1.
                <Typography component="span" variant="caption" style={{color: 'var(--color-gray_dark)'}}>
                    {description}
                </Typography>
            )}
        </span>
    </label>
);

export const ModalDialog = ({config, onClose}: {config: ModalConfig | null; onClose: () => void}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    const [promptValue, setPromptValue] = React.useState(config?.defaultValue || '');
    const [manualFilename, setManualFilename] = React.useState('');
    const [filterValue, setFilterValue] = React.useState('');
    const [selectedPid, setSelectedPid] = React.useState('');
    const [selectedFactoryPid, setSelectedFactoryPid] = React.useState('');
    const [factoryIdentifier, setFactoryIdentifier] = React.useState('');
    const [activeCreateTab, setActiveCreateTab] = React.useState('manual');
    // A failed create keeps the dialog open with what was typed: {message, field}, field being
    // 'filename' or 'identifier' when the error is about one field.
    const [submitError, setSubmitError] = React.useState<{message?: string; field?: string} | null>(null);
    const [isSubmitting, setIsSubmitting] = React.useState(false);
    const submittingRef = React.useRef(false);
    const configRef = React.useRef(config);
    configRef.current = config;

    // Moonstone's Modal gave the focus to <body> on close, Escape included (WCAG 2.4.3). The opener is
    // read while rendering, before the Modal's own effects move the focus into it, and kept across a
    // dialog that replaces another one (Overwrite -> Rename).
    const returnFocusRef = React.useRef<HTMLElement | null>(null);
    if (config && !returnFocusRef.current && typeof document !== 'undefined') {
        returnFocusRef.current = document.activeElement as HTMLElement | null;
    }
    // Set when the dialog is confirmed with a returnFocus: a row delete sends the focus to the row
    // that remains, where the opener now belongs to another row. Cancel keeps the opener.
    const confirmedReturnFocusRef = React.useRef<(() => HTMLElement | null) | null>(null);
    const isOpen = Boolean(config);
    React.useEffect(() => {
        if (isOpen) {
            return;
        }
        const opener = returnFocusRef.current;
        returnFocusRef.current = null;
        const resolveTarget = confirmedReturnFocusRef.current;
        confirmedReturnFocusRef.current = null;
        // On the next frame: closed by Enter in a field, the same key press would otherwise
        // activate the opener once it has the focus, and open the dialog again. Only if nothing
        // else took the focus meanwhile (the file list, after a deletion).
        window.requestAnimationFrame(() => {
            const target = resolveTarget?.();
            if (target && (!document.activeElement || document.activeElement === document.body)) {
                target.focus();
                return;
            }
            if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function'
                && (!document.activeElement || document.activeElement === document.body)) {
                opener.focus();
            }
        });
    }, [isOpen]);
    const metatypeGroupLabelId = React.useId();
    const titleId = React.useId();
    const messageId = React.useId();
    const manualInputId = React.useId();
    const manualHintId = React.useId();
    const manualErrorId = React.useId();
    const promptInputId = React.useId();
    const promptErrorId = React.useId();
    const filterInputId = React.useId();
    const factoryIdentifierId = React.useId();
    const factoryIdentifierErrorId = React.useId();
    const factoryGroupLabelId = React.useId();
    const tabIdPrefix = React.useId();
    const tabPanelId = React.useId();
    const existingInstancesLabelId = React.useId();
    // What the Configuration or Factory filter left, said a moment after the last key (WCAG 4.1.3).
    // Empty when the filter is, and when the tab changes, so that the new tab's count is said again.
    const [settledFilter, setSettledFilter] = React.useState<string | null>(null);

    React.useEffect(() => {
        setPromptValue(config?.defaultValue || '');
        setManualFilename('');
        setFilterValue('');
        setSelectedPid('');
        setSelectedFactoryPid('');
        setFactoryIdentifier('');
        setActiveCreateTab('manual');
        setSubmitError(null);
        setIsSubmitting(false);
        submittingRef.current = false;
    }, [config]);

    // A field error moves the focus to the field, which reads it through aria-describedby.
    React.useEffect(() => {
        const fieldId = {
            filename: config?.type === 'prompt' ? promptInputId : manualInputId,
            identifier: factoryIdentifierId
        }[submitError?.field];
        if (fieldId) {
            document.getElementById(fieldId)?.focus();
        }
    }, [submitError]); // eslint-disable-line react-hooks/exhaustive-deps

    const filteredMetatypes = React.useMemo(() => {
        if (!Array.isArray(config?.availableMetatypes)) {
            return [];
        }

        const search = filterValue.trim().toLowerCase();
        if (!search) {
            return config.availableMetatypes;
        }

        return config.availableMetatypes.filter(definition => {
            const haystack = [
                definition.name,
                definition.pid,
                definition.description,
                definition.bundleName,
                definition.bundleSymbolicName
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            return haystack.includes(search);
        });
    }, [config?.availableMetatypes, filterValue]);

    const availableMetatypes = React.useMemo(() => (
        filteredMetatypes.filter(definition => !definition.factory && !definition.created)
    ), [filteredMetatypes]);

    const availableFactoryMetatypes = React.useMemo(() => (
        filteredMetatypes.filter(definition => definition.factory)
    ), [filteredMetatypes]);

    const selectedMetatype = React.useMemo(() => {
        if (!selectedPid || !Array.isArray(config?.availableMetatypes)) {
            return null;
        }

        return config.availableMetatypes.find(definition => definition.pid === selectedPid) || null;
    }, [config?.availableMetatypes, selectedPid]);

    const selectedFactoryMetatype = React.useMemo(() => {
        if (!selectedFactoryPid || !Array.isArray(config?.availableMetatypes)) {
            return null;
        }

        return config.availableMetatypes.find(definition => definition.pid === selectedFactoryPid && definition.factory) || null;
    }, [config?.availableMetatypes, selectedFactoryPid]);

    const factorySuggestedFilename = React.useMemo(() => {
        if (!selectedFactoryMetatype) {
            return '';
        }

        const trimmedIdentifier = factoryIdentifier.trim();
        if (!trimmedIdentifier) {
            return selectedFactoryMetatype.filename || '';
        }

        return `${selectedFactoryMetatype.pid}-${trimmedIdentifier}.cfg`;
    }, [factoryIdentifier, selectedFactoryMetatype]);

    const isFactoryIdentifierTaken = React.useMemo(() => {
        if (!selectedFactoryMetatype || !factoryIdentifier.trim()) {
            return false;
        }

        const expectedFilename = `${selectedFactoryMetatype.pid}-${factoryIdentifier.trim()}.cfg`.toLowerCase();
        return (selectedFactoryMetatype.instances || []).some(instance => instance.filename?.toLowerCase() === expectedFilename);
    }, [factoryIdentifier, selectedFactoryMetatype]);

    const createTabs = React.useMemo(() => ([
        {id: 'manual', label: t('modal.create.tabs.manual')},
        {id: 'configuration', label: t('modal.create.tabs.configuration')},
        {id: 'factory', label: t('modal.create.tabs.factory')}
    ]), [t]);

    const filterKey = `${activeCreateTab}|${filterValue}`;
    React.useEffect(() => {
        setSettledFilter(null);
        if (!filterValue.trim() || activeCreateTab === 'manual') {
            return undefined;
        }
        const timer = window.setTimeout(() => setSettledFilter(filterKey), FILTER_COUNT_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [filterKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const shownOptionCount = activeCreateTab === 'factory' ? availableFactoryMetatypes.length : availableMetatypes.length;
    let filterCountText = '';
    if (settledFilter === filterKey) {
        filterCountText = activeCreateTab === 'factory'
            ? t('modal.create.factoryCount', {count: shownOptionCount})
            : t('modal.create.configurationCount', {count: shownOptionCount});
    }

    if (!config) {
        return null;
    }

    const isCreateConfig = config.type === 'createConfig';
    const isWarning = config.type === 'confirm' && config.severity === 'warning';
    const hasPromptInput = config.type === 'prompt';
    const showModalMessage = Boolean(config.message);

    // Which field shows the error: the filename field exists in a prompt and in the Manual tab, the
    // identifier field in the Factory tab once a factory is chosen. Any other error is shown below.
    const hasFieldError = field => submitError?.field === field && (
        field === 'filename' ? (hasPromptInput || (isCreateConfig && activeCreateTab === 'manual'))
            : (isCreateConfig && activeCreateTab === 'factory' && Boolean(selectedFactoryMetatype))
    );
    const isFieldErrorShown = hasFieldError('filename') || hasFieldError('identifier');

    const isConfirmDisabled = isCreateConfig ? (
        (activeCreateTab === 'manual' && !manualFilename.trim()) ||
        (activeCreateTab === 'configuration' && !selectedMetatype) ||
        (activeCreateTab === 'factory' && (!selectedFactoryMetatype || !factoryIdentifier.trim() || isFactoryIdentifierTaken))
    ) : false;

    const handleConfirm = async () => {
        if (submittingRef.current || isConfirmDisabled) {
            return;
        }

        let confirmPayload;

        if (config.type === 'prompt') {
            confirmPayload = promptValue;
        } else if (config.type === 'createConfig') {
            if (activeCreateTab === 'configuration' && selectedMetatype) {
                confirmPayload = {
                    mode: 'metatype',
                    pid: selectedMetatype.pid
                };
            } else if (activeCreateTab === 'factory' && selectedFactoryMetatype && factoryIdentifier.trim()) {
                confirmPayload = {
                    mode: 'factory',
                    pid: selectedFactoryMetatype.pid,
                    instanceIdentifier: factoryIdentifier.trim()
                };
            } else if (activeCreateTab === 'manual') {
                confirmPayload = {
                    mode: 'manual',
                    filename: manualFilename.trim()
                };
            }
        }

        if (config.awaitConfirm && config.onConfirm) {
            // Close only once the action succeeded: an error is shown here, next to what was typed,
            // rather than after the dialog and its content are gone (WCAG 3.3.1, 3.3.7).
            submittingRef.current = true;
            setIsSubmitting(true);
            setSubmitError(null);
            let result;
            try {
                result = await config.onConfirm(confirmPayload);
            } catch (error) {
                result = {ok: false, message: error?.message || String(error)};
            }
            if (configRef.current !== config) {
                // Closed meanwhile: the error can only be reported elsewhere.
                if (result && !result.ok) {
                    config.onUnshownError?.(result.message);
                }
                return;
            }
            submittingRef.current = false;
            setIsSubmitting(false);
            if (result && !result.ok) {
                setSubmitError({message: result.message, field: result.field});
                return;
            }
            onClose();
            return;
        }

        confirmedReturnFocusRef.current = config.returnFocus || null;
        onClose();

        if (!config.onConfirm) {
            return;
        }

        if (config.deferConfirm === false) {
            config.onConfirm(confirmPayload);
            return;
        }

        window.setTimeout(() => {
            config.onConfirm(confirmPayload);
        }, 0);
    };

    return (
        <Modal
            data-cy="modal-dialog"
            // Moonstone points aria-labelledby at the dialog itself, which named it with its whole
            // content (every option of the Create list included): name it by its title, and
            // describe it by its message (WCAG 4.1.2).
            aria-labelledby={titleId}
            aria-describedby={showModalMessage ? messageId : undefined}
            // A destructive confirmation interrupts: alertdialog, not dialog (WCAG 4.1.2).
            role={isWarning ? 'alertdialog' : undefined}
            isOpen
            size={isCreateConfig ? 'large' : 'medium'}
            onOpenChange={isOpen => {
                if (!isOpen) {
                    onClose();
                }
            }}
        >
            <>
                <div style={{position: 'relative'}}>
                    <ModalHeader title={<span id={titleId}>{config.title}</span>}>
                        {showModalMessage ? <span id={messageId}>{config.message}</span> : null}
                    </ModalHeader>
                </div>

                <ModalBody>
                    <div style={BODY_STACK_STYLE}>
                        {hasPromptInput && (
                            <div style={SECTION_STYLE}>
                                <Input
                                    data-cy="modal-prompt-input"
                                    id={promptInputId}
                                    // The question is the dialog's message (or title): the placeholder
                                    // "Type here..." was the field's only name (WCAG 4.1.2).
                                    aria-labelledby={showModalMessage ? messageId : titleId}
                                    aria-invalid={hasFieldError('filename') || undefined}
                                    aria-describedby={hasFieldError('filename') ? promptErrorId : undefined}
                                    autoFocus
                                    value={promptValue}
                                    variant="outlined"
                                    onChange={event => {
                                        setPromptValue(event.target.value);
                                        setSubmitError(null);
                                    }}
                                    onKeyDown={event => {
                                        if (event.key === 'Enter') {
                                            event.preventDefault();
                                            handleConfirm();
                                        }
                                    }}
                                />
                                {hasFieldError('filename') && (
                                    <Typography id={promptErrorId} data-cy="modal-prompt-error" variant="caption" style={FIELD_ERROR_STYLE}>
                                        {submitError.message}
                                    </Typography>
                                )}
                            </div>
                        )}

                        {isCreateConfig && (
                            <>
                                <div style={SECTION_STYLE}>
                                    {/* Named, and each tab tied to the panel it shows; only the active panel is
                                        rendered, so only its tab points to it (WCAG 4.1.2). */}
                                    <Tab aria-label={t('modal.create.tabsLabel')}>
                                        {createTabs.map(tab => (
                                            <TabItem
                                                key={tab.id}
                                                id={`${tabIdPrefix}-${tab.id}`}
                                                aria-controls={activeCreateTab === tab.id ? tabPanelId : undefined}
                                                data-cy={`modal-create-tab-${tab.id}`}
                                                isSelected={activeCreateTab === tab.id}
                                                label={tab.label}
                                                onClick={() => {
                                                    setActiveCreateTab(tab.id);
                                                    setSubmitError(null);
                                                }}
                                            />
                                        ))}
                                    </Tab>
                                </div>

                                <div role="tabpanel" id={tabPanelId} aria-labelledby={`${tabIdPrefix}-${activeCreateTab}`} style={BODY_STACK_STYLE}>
                                {activeCreateTab === 'manual' && (
                                    <div style={SECTION_STYLE}>
                                        <Typography component="label" htmlFor={manualInputId} variant="subheading" weight="bold">
                                            {t('modal.create.manualLabel')} {t('modal.create.required')}
                                        </Typography>
                                        {/* The allowed extensions were stated only in the error after Create. */}
                                        <Typography id={manualHintId} variant="caption" style={{color: 'var(--color-gray_dark)'}}>
                                            {t('modal.create.manualHint')}
                                        </Typography>
                                        <Input
                                            data-cy="modal-create-manual-input"
                                            id={manualInputId}
                                            aria-invalid={hasFieldError('filename') || undefined}
                                            aria-describedby={hasFieldError('filename') ? `${manualHintId} ${manualErrorId}` : manualHintId}
                                            aria-required="true"
                                            autoFocus
                                            value={manualFilename}
                                            variant="outlined"
                                            onChange={event => {
                                                setManualFilename(event.target.value);
                                                setSubmitError(null);
                                            }}
                                            onKeyDown={event => {
                                                if (event.key === 'Enter') {
                                                    event.preventDefault();
                                                    handleConfirm();
                                                }
                                            }}
                                            placeholder={t('modal.create.manualPlaceholder')}
                                        />
                                        {hasFieldError('filename') && (
                                            <Typography id={manualErrorId} data-cy="modal-create-manual-error" variant="caption" style={FIELD_ERROR_STYLE}>
                                                {submitError.message}
                                            </Typography>
                                        )}
                                    </div>
                                )}

                                {(activeCreateTab === 'configuration' || activeCreateTab === 'factory') && (
                                    <div style={SECTION_STYLE}>
                                        <Typography component="label" htmlFor={filterInputId} variant="subheading" weight="bold">
                                            {t('modal.create.filterLabel')}
                                        </Typography>
                                        <Input
                                            data-cy="modal-create-filter-input"
                                            id={filterInputId}
                                            value={filterValue}
                                            variant="outlined"
                                            onChange={event => setFilterValue(event.target.value)}
                                            placeholder={t('modal.create.filterPlaceholder')}
                                        />
                                        {/* Mounted empty: "no results" mounted together with its text, and the
                                            count was never said. */}
                                        <div role="status" data-cy="modal-create-filter-count" style={VISUALLY_HIDDEN_STYLE}>{filterCountText}</div>
                                    </div>
                                )}

                                {/* role="radiogroup", not <fieldset>: Jahia's administration stylesheet gives every
                                    fieldset an !important padding and border that inline styles cannot undo. */}
                                {activeCreateTab === 'configuration' && (
                                    <div role="radiogroup" aria-labelledby={metatypeGroupLabelId} aria-required="true" style={SECTION_STYLE}>
                                        <Typography id={metatypeGroupLabelId} variant="subheading" weight="bold">
                                            {t('modal.create.templateLabel')} {t('modal.create.required')}
                                        </Typography>

                                        <div style={LIST_STYLE}>
                                            {availableMetatypes.length === 0 && (
                                                <div style={EMPTY_LIST_ITEM_STYLE}>
                                                    <Typography variant="caption" color="textSecondary">
                                                        {t('modal.create.emptyMetatypes')}
                                                    </Typography>
                                                </div>
                                            )}

                                            {availableMetatypes.map(definition => (
                                                <CreateOptionCard
                                                    key={definition.pid}
                                                    dataCy={`modal-create-metatype-option-${encodeURIComponent(definition.pid)}`}
                                                    name="osgi-create-metatype"
                                                    value={definition.pid}
                                                    description={definition.description}
                                                    isSelected={selectedPid === definition.pid}
                                                    meta={definition.bundleName ? `${t('modal.create.bundle')}: ${definition.bundleName}` : null}
                                                    subtitle={definition.pid}
                                                    title={definition.name || definition.pid}
                                                    // The Manual tab keeps what was typed there (WCAG 3.3.7).
                                                    onSelect={() => setSelectedPid(definition.pid)}
                                                />
                                            ))}
                                        </div>

                                        {selectedMetatype && (
                                            <Typography variant="caption" color="textSecondary">
                                                {t('modal.create.suggestedFilename')}: {selectedMetatype.filename}
                                            </Typography>
                                        )}
                                    </div>
                                )}

                                {activeCreateTab === 'factory' && (
                                    <div role="radiogroup" aria-labelledby={factoryGroupLabelId} aria-required="true" style={SECTION_STYLE}>
                                        <Typography id={factoryGroupLabelId} variant="subheading" weight="bold">
                                            {t('modal.create.factoryLabel')} {t('modal.create.required')}
                                        </Typography>

                                        <div style={FACTORY_LIST_STYLE}>
                                            {availableFactoryMetatypes.length === 0 && (
                                                <div style={EMPTY_LIST_ITEM_STYLE}>
                                                    <Typography variant="caption" color="textSecondary">
                                                        {t('modal.create.emptyFactories')}
                                                    </Typography>
                                                </div>
                                            )}

                                            {availableFactoryMetatypes.map(definition => (
                                                <CreateOptionCard
                                                    key={`factory-${definition.pid}`}
                                                    dataCy={`modal-create-factory-option-${encodeURIComponent(definition.pid)}`}
                                                    name="osgi-create-factory"
                                                    value={definition.pid}
                                                    description={definition.description}
                                                    isSelected={selectedFactoryPid === definition.pid}
                                                    meta={definition.bundleName ? `${t('modal.create.bundle')}: ${definition.bundleName}` : t('modal.create.instanceCount', {count: definition.instanceCount || 0})}
                                                    subtitle={definition.pid}
                                                    title={definition.name || definition.pid}
                                                    onSelect={() => setSelectedFactoryPid(definition.pid)}
                                                />
                                            ))}
                                        </div>

                                        {selectedFactoryMetatype && (
                                            <div style={FACTORY_DETAILS_STYLE}>
                                                <Typography variant="caption" color="textSecondary">
                                                    {t('modal.create.factoryPattern')}: {selectedFactoryMetatype.filename}
                                                </Typography>

                                                <div style={SECTION_STYLE}>
                                                    <Typography component="label" htmlFor={factoryIdentifierId} variant="body" weight="bold">
                                                        {t('modal.create.factoryIdentifierLabel')} {t('modal.create.required')}
                                                    </Typography>
                                                    <Input
                                                        data-cy="modal-create-factory-identifier-input"
                                                        id={factoryIdentifierId}
                                                        aria-invalid={isFactoryIdentifierTaken || hasFieldError('identifier') || undefined}
                                                        aria-describedby={isFactoryIdentifierTaken || hasFieldError('identifier') ? factoryIdentifierErrorId : undefined}
                                                        aria-required="true"
                                                        // No autoFocus: it mounts when a factory radio is chosen, and took
                                                        // the focus out of the radio group at the first arrow key (3.2.2).
                                                        value={factoryIdentifier}
                                                        variant="outlined"
                                                        onChange={event => {
                                                            setFactoryIdentifier(event.target.value);
                                                            setSubmitError(null);
                                                        }}
                                                        placeholder={t('modal.create.factoryIdentifierPlaceholder')}
                                                    />
                                                    {factorySuggestedFilename && (
                                                        <Typography variant="caption" color="textSecondary">
                                                            {t('modal.create.suggestedFilename')}: {factorySuggestedFilename}
                                                        </Typography>
                                                    )}
                                                    {/* Announced and tied to the field; danger_dark, as danger was
                                                        3.68:1 (WCAG 1.4.3, 3.3.1, 4.1.3). */}
                                                    <div role="alert">
                                                        {(isFactoryIdentifierTaken || hasFieldError('identifier')) && (
                                                            <Typography id={factoryIdentifierErrorId} variant="caption" style={FIELD_ERROR_STYLE}>
                                                                {isFactoryIdentifierTaken ? t('modal.create.factoryIdentifierExists') : submitError.message}
                                                            </Typography>
                                                        )}
                                                    </div>
                                                </div>

                                                <div style={SECTION_STYLE}>
                                                    <Typography id={existingInstancesLabelId} variant="body" weight="bold">
                                                        {t('modal.create.existingInstances')}
                                                    </Typography>
                                                    {(selectedFactoryMetatype.instances || []).length === 0 && (
                                                        <Typography variant="caption" color="textSecondary">
                                                            {t('modal.create.emptyInstances')}
                                                        </Typography>
                                                    )}
                                                    {(selectedFactoryMetatype.instances || []).length > 0 && (
                                                        // Focusable and named, so the keyboard can scroll it (WCAG 2.1.1);
                                                        // a list, role="list" as list-style none drops it in Safari.
                                                        <div
                                                            className="osgi-scroll-region"
                                                            role="region"
                                                            aria-labelledby={existingInstancesLabelId}
                                                            tabIndex={0}
                                                            style={INSTANCES_LIST_STYLE}
                                                        >
                                                            <ul role="list" style={PLAIN_LIST_STYLE}>
                                                            {(selectedFactoryMetatype.instances || []).map(instance => (
                                                                <li
                                                                    key={instance.filename}
                                                                    data-cy={`modal-create-existing-instance-${encodeURIComponent(instance.filename)}`}
                                                                    style={EXISTING_INSTANCE_STYLE}
                                                                >
                                                                    <Typography variant="body" weight="bold" style={{wordBreak: 'break-word'}}>
                                                                        {instance.identifier}
                                                                    </Typography>
                                                                    <Typography variant="caption" color="textSecondary" style={{wordBreak: 'break-word'}}>
                                                                        {instance.filename}
                                                                    </Typography>
                                                                </li>
                                                            ))}
                                                            </ul>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                                </div>
                            </>
                        )}
                    </div>

                    {/* An error that is not about one field (e.g. the server refused the template).
                        Mounted empty, so that it is announced when it fills; outside the stack, whose
                        gap would otherwise leave room for it in every dialog. */}
                    <div role="alert" data-cy="modal-submit-error">
                        {submitError && !isFieldErrorShown && (
                            <Typography variant="caption" style={{...FIELD_ERROR_STYLE, marginTop: 'var(--spacing-medium)'}}>
                                {submitError.message}
                            </Typography>
                        )}
                    </div>
                </ModalBody>

                <ModalFooter>
                    {config.cancelLabel !== null && (
                        <div data-cy="modal-cancel-button">
                            <Button
                                color={config.confirmLabel === null ? 'accent' : 'default'}
                                label={config.cancelLabel || t('modal.cancel')}
                                size="big"
                                variant={config.confirmLabel === null ? 'default' : 'ghost'}
                                onClick={onClose}
                            />
                        </div>
                    )}
                    {/* The import conflict's Rename: the dialog had stopped drawing this third choice. */}
                    {config.otherLabel && config.onOther && (
                        <div data-cy="modal-other-button">
                            <Button
                                label={config.otherLabel}
                                size="big"
                                variant="outlined"
                                onClick={() => {
                                    onClose();
                                    config.onOther();
                                }}
                            />
                        </div>
                    )}
                    {config.confirmLabel !== null && (
                        <div data-cy="modal-confirm-button">
                            {/* While the action runs, aria-disabled rather than disabled: a disabled button
                                would drop the focus to <body>. */}
                            <Button
                                color={isWarning ? 'danger' : 'accent'}
                                isDisabled={isConfirmDisabled}
                                aria-disabled={isSubmitting || undefined}
                                label={config.confirmLabel || t('modal.ok')}
                                size="big"
                                onClick={handleConfirm}
                            />
                        </div>
                    )}
                </ModalFooter>

                {/* Last in the DOM, still drawn top right: the dialog gives the focus to its first
                    control, which was this X, so a confirmation opened on Close rather than on Cancel
                    (WCAG 2.4.3). Named Close, as Cancel is the footer's (WCAG 2.4.6, 3.2.4). */}
                <div style={CLOSE_BUTTON_STYLE} data-cy="modal-close-button">
                    <Button
                        aria-label={t('modal.close')}
                        icon={<Close/>}
                        size="small"
                        variant="ghost"
                        onClick={onClose}
                    />
                </div>
            </>
        </Modal>
    );
};
