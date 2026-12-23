import React from 'react';
import PropTypes from 'prop-types';
import {
    Typography,
    Button,
    Input,
    Tab,
    TabItem
} from '@jahia/moonstone';
import {useTranslation} from 'react-i18next';
import {VISUALLY_HIDDEN_STYLE} from './AppChrome';
import {ModuleModal, useReturnFocus} from './ModuleModal';

const BODY_STACK_STYLE = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--spacing-large)'
};

const SECTION_STYLE = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--spacing-small)'
};

const LIST_STYLE = {
    maxHeight: '320px',
    overflow: 'auto',
    border: '1px solid var(--color-gray_light40)',
    borderRadius: 'var(--border-radius-default)',
    background: 'var(--color-gray_light_plain20)',
    display: 'flex',
    flexDirection: 'column'
};

const FACTORY_LIST_STYLE = {
    ...LIST_STYLE,
    maxHeight: '220px'
};

const INSTANCES_LIST_STYLE = {
    maxHeight: '140px',
    overflow: 'auto',
    border: '1px solid var(--color-gray_light40)',
    borderRadius: 'var(--border-radius-default)',
    background: 'var(--color-gray_light_plain20)'
};

const PLAIN_LIST_STYLE = {
    listStyle: 'none',
    margin: 0,
    padding: 0
};

const FILTER_COUNT_DELAY_MS = 400;

const FACTORY_DETAILS_STYLE = {
    border: '1px solid var(--color-gray_light40)',
    borderRadius: 'var(--border-radius-default)',
    padding: 'var(--spacing-medium)',
    background: 'var(--color-white)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--spacing-medium)'
};

// danger_dark, as danger was 3.68:1 (WCAG 1.4.3).
const FIELD_ERROR_STYLE = {
    color: 'var(--color-danger_dark)'
};

const EMPTY_LIST_ITEM_STYLE = {
    padding: 'var(--spacing-medium)'
};

// The selected card has a bar on its left edge, not only a tint (WCAG 1.4.11: 8.3:1); a border,
// not a box-shadow, so that it survives forced colours.
const getSelectableCardStyle = isSelected => ({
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

const OPTION_TEXT_STYLE = {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    minWidth: 0
};

const EXISTING_INSTANCE_STYLE = {
    padding: '10px 12px',
    borderBottom: '1px solid var(--color-gray_light40)',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
};

const METATYPE_SHAPE = PropTypes.shape({
    pid: PropTypes.string.isRequired,
    name: PropTypes.string,
    description: PropTypes.string,
    filename: PropTypes.string,
    bundleName: PropTypes.string,
    bundleSymbolicName: PropTypes.string,
    created: PropTypes.bool,
    factory: PropTypes.bool,
    instanceCount: PropTypes.number,
    instances: PropTypes.arrayOf(PropTypes.shape({
        identifier: PropTypes.string,
        filename: PropTypes.string
    }))
});

// Enter in a field confirms the dialog, as its button would.
const confirmOnEnter = onEnter => event => {
    if (event.key === 'Enter') {
        event.preventDefault();
        onEnter();
    }
};

// A native radio, not a clickable div: the options were unreachable by keyboard and their
// selection was conveyed by a background colour only (WCAG 2.1.1, 4.1.2). The label keeps
// the whole card clickable; the texts are spans because a label only holds phrasing content.
const CreateOptionCard = ({dataCy, name, value, isSelected, onSelect, title, subtitle, meta, description}) => (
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

CreateOptionCard.propTypes = {
    dataCy: PropTypes.string,
    name: PropTypes.string.isRequired,
    value: PropTypes.string.isRequired,
    isSelected: PropTypes.bool.isRequired,
    onSelect: PropTypes.func.isRequired,
    title: PropTypes.node.isRequired,
    subtitle: PropTypes.node,
    meta: PropTypes.node,
    description: PropTypes.node
};

const matchesFilter = (definition, search) => [
    definition.name,
    definition.pid,
    definition.description,
    definition.bundleName,
    definition.bundleSymbolicName
]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(search);

const findMetatype = (metatypes, pid, isMatch = () => true) => {
    if (!pid || !Array.isArray(metatypes)) {
        return null;
    }
    return metatypes.find(definition => definition.pid === pid && isMatch(definition)) || null;
};

const isFactory = definition => definition.factory;

/**
 * What the Create dialog's tabs hold, and what follows from it. Reset when the dialog shows
 * another configuration.
 */
const useCreateConfigState = (config, t) => {
    const [manualFilename, setManualFilename] = React.useState('');
    const [filterValue, setFilterValue] = React.useState('');
    const [selectedPid, setSelectedPid] = React.useState('');
    const [selectedFactoryPid, setSelectedFactoryPid] = React.useState('');
    const [factoryIdentifier, setFactoryIdentifier] = React.useState('');
    const [activeTab, setActiveTab] = React.useState('manual');
    // What the Configuration or Factory filter left, said a moment after the last key (WCAG 4.1.3).
    // Empty when the filter is, and when the tab changes, so that the new tab's count is said again.
    const [settledFilter, setSettledFilter] = React.useState(null);

    React.useEffect(() => {
        setManualFilename('');
        setFilterValue('');
        setSelectedPid('');
        setSelectedFactoryPid('');
        setFactoryIdentifier('');
        setActiveTab('manual');
    }, [config]);

    const metatypes = config?.availableMetatypes;
    const filteredMetatypes = React.useMemo(() => {
        if (!Array.isArray(metatypes)) {
            return [];
        }
        const search = filterValue.trim().toLowerCase();
        if (!search) {
            return metatypes;
        }
        return metatypes.filter(definition => matchesFilter(definition, search));
    }, [metatypes, filterValue]);

    const availableMetatypes = React.useMemo(() => (
        filteredMetatypes.filter(definition => !definition.factory && !definition.created)
    ), [filteredMetatypes]);

    const availableFactoryMetatypes = React.useMemo(() => (
        filteredMetatypes.filter(isFactory)
    ), [filteredMetatypes]);

    const selectedMetatype = React.useMemo(() => findMetatype(metatypes, selectedPid), [metatypes, selectedPid]);
    const selectedFactoryMetatype = React.useMemo(
        () => findMetatype(metatypes, selectedFactoryPid, isFactory),
        [metatypes, selectedFactoryPid]
    );

    const trimmedIdentifier = factoryIdentifier.trim();
    let factorySuggestedFilename = '';
    let isFactoryIdentifierTaken = false;
    if (selectedFactoryMetatype && trimmedIdentifier) {
        factorySuggestedFilename = `${selectedFactoryMetatype.pid}-${trimmedIdentifier}.cfg`;
        const expectedFilename = factorySuggestedFilename.toLowerCase();
        isFactoryIdentifierTaken = (selectedFactoryMetatype.instances || [])
            .some(instance => instance.filename?.toLowerCase() === expectedFilename);
    } else if (selectedFactoryMetatype) {
        factorySuggestedFilename = selectedFactoryMetatype.filename || '';
    }

    const filterKey = `${activeTab}|${filterValue}`;
    React.useEffect(() => {
        setSettledFilter(null);
        if (!filterValue.trim() || activeTab === 'manual') {
            return undefined;
        }
        const timer = globalThis.setTimeout(() => setSettledFilter(filterKey), FILTER_COUNT_DELAY_MS);
        return () => globalThis.clearTimeout(timer);
    }, [filterKey]); // eslint-disable-line react-hooks/exhaustive-deps
    let filterCountText = '';
    if (settledFilter === filterKey) {
        filterCountText = activeTab === 'factory'
            ? t('modal.create.factoryCount', {count: availableFactoryMetatypes.length})
            : t('modal.create.configurationCount', {count: availableMetatypes.length});
    }

    return {
        activeTab,
        setActiveTab,
        manualFilename,
        setManualFilename,
        filterValue,
        setFilterValue,
        filterCountText,
        selectedPid,
        setSelectedPid,
        selectedFactoryPid,
        setSelectedFactoryPid,
        factoryIdentifier: trimmedIdentifier,
        rawFactoryIdentifier: factoryIdentifier,
        setFactoryIdentifier,
        availableMetatypes,
        availableFactoryMetatypes,
        selectedMetatype,
        selectedFactoryMetatype,
        factorySuggestedFilename,
        isFactoryIdentifierTaken
    };
};

// Whether the current tab of the Create dialog misses what Create needs.
const isCreateIncomplete = create => {
    switch (create.activeTab) {
        case 'manual':
            return !create.manualFilename.trim();
        case 'configuration':
            return !create.selectedMetatype;
        case 'factory':
            return !create.selectedFactoryMetatype || !create.factoryIdentifier || create.isFactoryIdentifierTaken;
        default:
            return false;
    }
};

// What onConfirm receives: the prompt's text, or what the Create dialog's current tab describes.
const buildConfirmPayload = (config, promptValue, create) => {
    if (config.type === 'prompt') {
        return promptValue;
    }
    if (config.type !== 'createConfig') {
        return undefined;
    }
    if (create.activeTab === 'configuration' && create.selectedMetatype) {
        return {mode: 'metatype', pid: create.selectedMetatype.pid};
    }
    if (create.activeTab === 'factory' && create.selectedFactoryMetatype && create.factoryIdentifier) {
        return {mode: 'factory', pid: create.selectedFactoryMetatype.pid, instanceIdentifier: create.factoryIdentifier};
    }
    if (create.activeTab === 'manual') {
        return {mode: 'manual', filename: create.manualFilename.trim()};
    }
    return undefined;
};

// Which field shows the error: the filename field exists in a prompt and in the Manual tab, the
// identifier field in the Factory tab once a factory is chosen. Any other error is shown below.
const getFieldErrors = (submitError, config, create) => {
    const isCreateConfig = config.type === 'createConfig';
    const filename = submitError?.field === 'filename'
        && (config.type === 'prompt' || (isCreateConfig && create.activeTab === 'manual'));
    const identifier = submitError?.field === 'identifier'
        && isCreateConfig && create.activeTab === 'factory' && Boolean(create.selectedFactoryMetatype);
    return {filename, identifier, any: filename || identifier};
};

// A destructive confirmation interrupts: alertdialog, not dialog (WCAG 4.1.2).
const isWarningDialog = config => config.type === 'warning' || (config.type === 'confirm' && config.severity === 'warning');

const ModalDialogFooter = ({config, isWarning, isConfirmDisabled, isSubmitting, onClose, onConfirm}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    const hasConfirm = config.confirmLabel !== null;
    return (
        <>
            {config.cancelLabel !== null && (
                <div data-cy="modal-cancel-button">
                    <Button
                        color={hasConfirm ? 'default' : 'accent'}
                        label={config.cancelLabel || t('modal.cancel')}
                        size="big"
                        variant={hasConfirm ? 'ghost' : 'default'}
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
            {hasConfirm && (
                <div data-cy="modal-confirm-button">
                    {/* While the action runs, aria-disabled rather than disabled: a disabled button
                        would drop the focus to <body>. */}
                    <Button
                        color={isWarning ? 'danger' : 'accent'}
                        isDisabled={isConfirmDisabled}
                        aria-disabled={isSubmitting || undefined}
                        label={config.confirmLabel || t('modal.ok')}
                        size="big"
                        onClick={onConfirm}
                    />
                </div>
            )}
        </>
    );
};

ModalDialogFooter.propTypes = {
    config: PropTypes.shape({
        cancelLabel: PropTypes.string,
        confirmLabel: PropTypes.string,
        otherLabel: PropTypes.string,
        onOther: PropTypes.func
    }).isRequired,
    isWarning: PropTypes.bool.isRequired,
    isConfirmDisabled: PropTypes.bool.isRequired,
    isSubmitting: PropTypes.bool.isRequired,
    onClose: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired
};

const PromptField = ({inputId, errorId, labelledBy, value, hasError, errorMessage, onChange, onEnter}) => (
    <div style={SECTION_STYLE}>
        <Input
            data-cy="modal-prompt-input"
            id={inputId}
            // The question is the dialog's message (or title): the placeholder
            // "Type here..." was the field's only name (WCAG 4.1.2).
            aria-labelledby={labelledBy}
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            autoFocus
            value={value}
            variant="outlined" // NOSONAR: only 'text' and 'search' are deprecated; the Moonstone Jahia serves may default to another variant
            onChange={event => onChange(event.target.value)}
            onKeyDown={confirmOnEnter(onEnter)}
        />
        {/* Mounted before its text: Enter in the field left the focus where it was, so the
            error was shown but not said (WCAG 4.1.3). */}
        <div role="alert">
            {hasError && (
                <Typography id={errorId} data-cy="modal-prompt-error" variant="caption" style={FIELD_ERROR_STYLE}>
                    {errorMessage}
                </Typography>
            )}
        </div>
    </div>
);

PromptField.propTypes = {
    inputId: PropTypes.string.isRequired,
    errorId: PropTypes.string.isRequired,
    labelledBy: PropTypes.string.isRequired,
    value: PropTypes.string.isRequired,
    hasError: PropTypes.bool.isRequired,
    errorMessage: PropTypes.node,
    onChange: PropTypes.func.isRequired,
    onEnter: PropTypes.func.isRequired
};

const ManualTab = ({inputId, hintId, errorId, value, hasError, errorMessage, onChange, onEnter}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    return (
        <div style={SECTION_STYLE}>
            <Typography component="label" htmlFor={inputId} variant="subheading" weight="bold">
                {t('modal.create.manualLabel')} {t('modal.create.required')}
            </Typography>
            {/* The allowed extensions were stated only in the error after Create. */}
            <Typography id={hintId} variant="caption" style={{color: 'var(--color-gray_dark)'}}>
                {t('modal.create.manualHint')}
            </Typography>
            <Input
                data-cy="modal-create-manual-input"
                id={inputId}
                aria-invalid={hasError || undefined}
                aria-describedby={hasError ? `${hintId} ${errorId}` : hintId}
                aria-required="true"
                autoFocus
                value={value}
                variant="outlined" // NOSONAR: only 'text' and 'search' are deprecated; the Moonstone Jahia serves may default to another variant
                onChange={event => onChange(event.target.value)}
                onKeyDown={confirmOnEnter(onEnter)}
                placeholder={t('modal.create.manualPlaceholder')}
            />
            {/* Mounted before its text: Enter in the field left the focus where it was, so the
                error was shown but not said (WCAG 4.1.3). */}
            <div role="alert">
                {hasError && (
                    <Typography id={errorId} data-cy="modal-create-manual-error" variant="caption" style={FIELD_ERROR_STYLE}>
                        {errorMessage}
                    </Typography>
                )}
            </div>
        </div>
    );
};

ManualTab.propTypes = {
    inputId: PropTypes.string.isRequired,
    hintId: PropTypes.string.isRequired,
    errorId: PropTypes.string.isRequired,
    value: PropTypes.string.isRequired,
    hasError: PropTypes.bool.isRequired,
    errorMessage: PropTypes.node,
    onChange: PropTypes.func.isRequired,
    onEnter: PropTypes.func.isRequired
};

const FilterField = ({inputId, value, countText, onChange}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    return (
        <div style={SECTION_STYLE}>
            <Typography component="label" htmlFor={inputId} variant="subheading" weight="bold">
                {t('modal.create.filterLabel')}
            </Typography>
            <Input
                data-cy="modal-create-filter-input"
                id={inputId}
                value={value}
                variant="outlined" // NOSONAR: only 'text' and 'search' are deprecated; the Moonstone Jahia serves may default to another variant
                onChange={event => onChange(event.target.value)}
                placeholder={t('modal.create.filterPlaceholder')}
            />
            {/* Mounted empty: "no results" mounted together with its text, and the count was never
                said. A div with role="status", not an <output>: ModuleModal keeps [role="status"]
                out of inert, and an <output> holds phrasing content only. */}
            <div role="status" data-cy="modal-create-filter-count" style={VISUALLY_HIDDEN_STYLE} /* NOSONAR: see above */>{countText}</div>
        </div>
    );
};

FilterField.propTypes = {
    inputId: PropTypes.string.isRequired,
    value: PropTypes.string.isRequired,
    countText: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired
};

const EmptyListItem = ({text}) => (
    <div style={EMPTY_LIST_ITEM_STYLE}>
        <Typography variant="caption" color="textSecondary">
            {text}
        </Typography>
    </div>
);

EmptyListItem.propTypes = {
    text: PropTypes.node.isRequired
};

// role="radiogroup", not <fieldset>: Jahia's administration stylesheet gives every fieldset an
// !important padding and border that inline styles cannot undo.
const ConfigurationTab = ({groupLabelId, options, selectedPid, selectedMetatype, onSelect}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    return (
        <div role="radiogroup" aria-labelledby={groupLabelId} aria-required="true" style={SECTION_STYLE}>
            <Typography id={groupLabelId} variant="subheading" weight="bold">
                {t('modal.create.templateLabel')} {t('modal.create.required')}
            </Typography>

            <div style={LIST_STYLE}>
                {options.length === 0 && <EmptyListItem text={t('modal.create.emptyMetatypes')}/>}

                {options.map(definition => (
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
                        onSelect={() => onSelect(definition.pid)}
                    />
                ))}
            </div>

            {selectedMetatype && (
                <Typography variant="caption" color="textSecondary">
                    {t('modal.create.suggestedFilename')}: {selectedMetatype.filename}
                </Typography>
            )}
        </div>
    );
};

ConfigurationTab.propTypes = {
    groupLabelId: PropTypes.string.isRequired,
    options: PropTypes.arrayOf(METATYPE_SHAPE).isRequired,
    selectedPid: PropTypes.string.isRequired,
    selectedMetatype: METATYPE_SHAPE,
    onSelect: PropTypes.func.isRequired
};

const ExistingInstances = ({labelId, instances}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    return (
        <div style={SECTION_STYLE}>
            <Typography id={labelId} variant="body" weight="bold">
                {t('modal.create.existingInstances')}
            </Typography>
            {instances.length === 0 && (
                <Typography variant="caption" color="textSecondary">
                    {t('modal.create.emptyInstances')}
                </Typography>
            )}
            {instances.length > 0 && (
                // Focusable and named, so the keyboard can scroll it (WCAG 2.1.1): a <section> would
                // be the same region, but its default styles are Jahia's to change. A list,
                // role="list" as list-style none drops it in Safari.
                <div // NOSONAR: a named scroll region, see above
                    className="osgi-scroll-region"
                    role="region"
                    aria-labelledby={labelId}
                    tabIndex={0} // NOSONAR: a scrollable region must take the focus to scroll by keyboard (WCAG 2.1.1)
                    style={INSTANCES_LIST_STYLE}
                >
                    <ul role="list" style={PLAIN_LIST_STYLE} /* NOSONAR: list-style none drops the implicit role in Safari */>
                        {instances.map(instance => (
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
    );
};

ExistingInstances.propTypes = {
    labelId: PropTypes.string.isRequired,
    instances: PropTypes.arrayOf(PropTypes.shape({
        identifier: PropTypes.string,
        filename: PropTypes.string.isRequired
    })).isRequired
};

const FactoryDetails = ({factory, ids, identifier, suggestedFilename, isTaken, hasServerError, errorMessage, onIdentifierChange}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    const hasError = isTaken || hasServerError;
    return (
        <div style={FACTORY_DETAILS_STYLE}>
            <Typography variant="caption" color="textSecondary">
                {t('modal.create.factoryPattern')}: {factory.filename}
            </Typography>

            <div style={SECTION_STYLE}>
                <Typography component="label" htmlFor={ids.identifier} variant="body" weight="bold">
                    {t('modal.create.factoryIdentifierLabel')} {t('modal.create.required')}
                </Typography>
                <Input
                    data-cy="modal-create-factory-identifier-input"
                    id={ids.identifier}
                    aria-invalid={hasError || undefined}
                    aria-describedby={hasError ? ids.identifierError : undefined}
                    aria-required="true"
                    // No autoFocus: it mounts when a factory radio is chosen, and took
                    // the focus out of the radio group at the first arrow key (3.2.2).
                    value={identifier}
                    variant="outlined" // NOSONAR: only 'text' and 'search' are deprecated; the Moonstone Jahia serves may default to another variant
                    onChange={event => onIdentifierChange(event.target.value)}
                    placeholder={t('modal.create.factoryIdentifierPlaceholder')}
                />
                {suggestedFilename && (
                    <Typography variant="caption" color="textSecondary">
                        {t('modal.create.suggestedFilename')}: {suggestedFilename}
                    </Typography>
                )}
                {/* Announced and tied to the field; danger_dark, as danger was
                    3.68:1 (WCAG 1.4.3, 3.3.1, 4.1.3). */}
                <div role="alert">
                    {hasError && (
                        <Typography id={ids.identifierError} variant="caption" style={FIELD_ERROR_STYLE}>
                            {isTaken ? t('modal.create.factoryIdentifierExists') : errorMessage}
                        </Typography>
                    )}
                </div>
            </div>

            <ExistingInstances labelId={ids.existingInstancesLabel} instances={factory.instances || []}/>
        </div>
    );
};

FactoryDetails.propTypes = {
    factory: METATYPE_SHAPE.isRequired,
    ids: PropTypes.shape({
        identifier: PropTypes.string.isRequired,
        identifierError: PropTypes.string.isRequired,
        existingInstancesLabel: PropTypes.string.isRequired
    }).isRequired,
    identifier: PropTypes.string.isRequired,
    suggestedFilename: PropTypes.string.isRequired,
    isTaken: PropTypes.bool.isRequired,
    hasServerError: PropTypes.bool.isRequired,
    errorMessage: PropTypes.node,
    onIdentifierChange: PropTypes.func.isRequired
};

const FactoryTab = ({groupLabelId, options, selectedPid, onSelect, children}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    return (
        <div role="radiogroup" aria-labelledby={groupLabelId} aria-required="true" style={SECTION_STYLE}>
            <Typography id={groupLabelId} variant="subheading" weight="bold">
                {t('modal.create.factoryLabel')} {t('modal.create.required')}
            </Typography>

            <div style={FACTORY_LIST_STYLE}>
                {options.length === 0 && <EmptyListItem text={t('modal.create.emptyFactories')}/>}

                {options.map(definition => (
                    <CreateOptionCard
                        key={`factory-${definition.pid}`}
                        dataCy={`modal-create-factory-option-${encodeURIComponent(definition.pid)}`}
                        name="osgi-create-factory"
                        value={definition.pid}
                        description={definition.description}
                        isSelected={selectedPid === definition.pid}
                        meta={definition.bundleName ? `${t('modal.create.bundle')}: ${definition.bundleName}` : t('modal.create.instanceCount', {count: definition.instanceCount || 0})}
                        subtitle={definition.pid}
                        title={definition.name || definition.pid}
                        onSelect={() => onSelect(definition.pid)}
                    />
                ))}
            </div>

            {children}
        </div>
    );
};

FactoryTab.propTypes = {
    groupLabelId: PropTypes.string.isRequired,
    options: PropTypes.arrayOf(METATYPE_SHAPE).isRequired,
    selectedPid: PropTypes.string.isRequired,
    onSelect: PropTypes.func.isRequired,
    // The chosen factory's details.
    children: PropTypes.node
};

const CreateConfigBody = ({create, ids, fieldErrors, errorMessage, onEdit, onEnter}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    const createTabs = React.useMemo(() => ([
        {id: 'manual', label: t('modal.create.tabs.manual')},
        {id: 'configuration', label: t('modal.create.tabs.configuration')},
        {id: 'factory', label: t('modal.create.tabs.factory')}
    ]), [t]);
    const {activeTab} = create;
    const editing = setter => value => {
        setter(value);
        onEdit();
    };
    return (
        <>
            <div style={SECTION_STYLE}>
                {/* Named, and each tab tied to the panel it shows; only the active panel is
                    rendered, so only its tab points to it (WCAG 4.1.2). */}
                <Tab aria-label={t('modal.create.tabsLabel')}>
                    {createTabs.map(tab => (
                        <TabItem
                            key={tab.id}
                            id={`${ids.tabPrefix}-${tab.id}`}
                            aria-controls={activeTab === tab.id ? ids.tabPanel : undefined}
                            data-cy={`modal-create-tab-${tab.id}`}
                            isSelected={activeTab === tab.id}
                            label={tab.label}
                            onClick={() => editing(create.setActiveTab)(tab.id)}
                        />
                    ))}
                </Tab>
            </div>

            <div role="tabpanel" id={ids.tabPanel} aria-labelledby={`${ids.tabPrefix}-${activeTab}`} style={BODY_STACK_STYLE}>
                {activeTab === 'manual' && (
                    <ManualTab
                        inputId={ids.manualInput}
                        hintId={ids.manualHint}
                        errorId={ids.manualError}
                        value={create.manualFilename}
                        hasError={fieldErrors.filename}
                        errorMessage={errorMessage}
                        onChange={editing(create.setManualFilename)}
                        onEnter={onEnter}
                    />
                )}

                {activeTab !== 'manual' && (
                    <FilterField
                        inputId={ids.filterInput}
                        value={create.filterValue}
                        countText={create.filterCountText}
                        onChange={create.setFilterValue}
                    />
                )}

                {activeTab === 'configuration' && (
                    <ConfigurationTab
                        groupLabelId={ids.metatypeGroupLabel}
                        options={create.availableMetatypes}
                        selectedPid={create.selectedPid}
                        selectedMetatype={create.selectedMetatype}
                        onSelect={create.setSelectedPid}
                    />
                )}

                {activeTab === 'factory' && (
                    <FactoryTab
                        groupLabelId={ids.factoryGroupLabel}
                        options={create.availableFactoryMetatypes}
                        selectedPid={create.selectedFactoryPid}
                        onSelect={create.setSelectedFactoryPid}
                    >
                        {create.selectedFactoryMetatype && (
                            <FactoryDetails
                                factory={create.selectedFactoryMetatype}
                                ids={{
                                    identifier: ids.factoryIdentifier,
                                    identifierError: ids.factoryIdentifierError,
                                    existingInstancesLabel: ids.existingInstancesLabel
                                }}
                                identifier={create.rawFactoryIdentifier}
                                suggestedFilename={create.factorySuggestedFilename}
                                isTaken={create.isFactoryIdentifierTaken}
                                hasServerError={fieldErrors.identifier}
                                errorMessage={errorMessage}
                                onIdentifierChange={editing(create.setFactoryIdentifier)}
                            />
                        )}
                    </FactoryTab>
                )}
            </div>
        </>
    );
};

CreateConfigBody.propTypes = {
    // What useCreateConfigState returns.
    create: PropTypes.shape({
        activeTab: PropTypes.oneOf(['manual', 'configuration', 'factory']).isRequired,
        setActiveTab: PropTypes.func.isRequired,
        manualFilename: PropTypes.string.isRequired,
        setManualFilename: PropTypes.func.isRequired,
        filterValue: PropTypes.string.isRequired,
        setFilterValue: PropTypes.func.isRequired,
        filterCountText: PropTypes.string.isRequired,
        selectedPid: PropTypes.string.isRequired,
        setSelectedPid: PropTypes.func.isRequired,
        selectedFactoryPid: PropTypes.string.isRequired,
        setSelectedFactoryPid: PropTypes.func.isRequired,
        rawFactoryIdentifier: PropTypes.string.isRequired,
        setFactoryIdentifier: PropTypes.func.isRequired,
        availableMetatypes: PropTypes.arrayOf(METATYPE_SHAPE).isRequired,
        availableFactoryMetatypes: PropTypes.arrayOf(METATYPE_SHAPE).isRequired,
        selectedMetatype: METATYPE_SHAPE,
        selectedFactoryMetatype: METATYPE_SHAPE,
        factorySuggestedFilename: PropTypes.string.isRequired,
        isFactoryIdentifierTaken: PropTypes.bool.isRequired
    }).isRequired,
    ids: PropTypes.objectOf(PropTypes.string).isRequired,
    // Which field shows the server's error (see getFieldErrors).
    fieldErrors: PropTypes.shape({
        filename: PropTypes.bool.isRequired,
        identifier: PropTypes.bool.isRequired
    }).isRequired,
    errorMessage: PropTypes.node,
    onEdit: PropTypes.func.isRequired,
    onEnter: PropTypes.func.isRequired
};

export const ModalDialog = ({config, onClose}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    const [promptValue, setPromptValue] = React.useState(config?.defaultValue || '');
    // A failed create keeps the dialog open with what was typed: {message, field}, field being
    // 'filename' or 'identifier' when the error is about one field.
    const [submitError, setSubmitError] = React.useState(null);
    const [isSubmitting, setIsSubmitting] = React.useState(false);
    const submittingRef = React.useRef(false);
    const configRef = React.useRef(config);
    configRef.current = config;
    const create = useCreateConfigState(config, t);

    // The focus goes back to the opener on close, or, after a confirmation with a returnFocus, to
    // the element it names: a row delete sends the focus to the row that remains, where the opener
    // now belongs to another row. Cancel keeps the opener. See useReturnFocus.
    const isOpen = Boolean(config);
    const returnFocus = useReturnFocus(isOpen);
    const ids = {
        metatypeGroupLabel: React.useId(),
        title: React.useId(),
        message: React.useId(),
        manualInput: React.useId(),
        manualHint: React.useId(),
        manualError: React.useId(),
        promptInput: React.useId(),
        promptError: React.useId(),
        filterInput: React.useId(),
        factoryIdentifier: React.useId(),
        factoryIdentifierError: React.useId(),
        factoryGroupLabel: React.useId(),
        tabPrefix: React.useId(),
        tabPanel: React.useId(),
        existingInstancesLabel: React.useId()
    };

    React.useEffect(() => {
        setPromptValue(config?.defaultValue || '');
        setSubmitError(null);
        setIsSubmitting(false);
        submittingRef.current = false;
    }, [config]);

    // A field error moves the focus to the field, which reads it through aria-describedby.
    React.useEffect(() => {
        const fieldId = {
            filename: config?.type === 'prompt' ? ids.promptInput : ids.manualInput,
            identifier: ids.factoryIdentifier
        }[submitError?.field];
        if (fieldId) {
            document.getElementById(fieldId)?.focus();
        }
    }, [submitError]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!config) {
        return null;
    }

    const isCreateConfig = config.type === 'createConfig';
    const isWarning = isWarningDialog(config);
    const showModalMessage = Boolean(config.message);
    const fieldErrors = getFieldErrors(submitError, config, create);
    const isConfirmDisabled = isCreateConfig && isCreateIncomplete(create);

    // Close only once the action succeeded: an error is shown here, next to what was typed,
    // rather than after the dialog and its content are gone (WCAG 3.3.1, 3.3.7).
    const confirmAndWait = async confirmPayload => {
        submittingRef.current = true;
        setIsSubmitting(true);
        setSubmitError(null);
        let result;
        try {
            result = await config.onConfirm(confirmPayload);
        } catch (error) {
            result = {ok: false, message: error?.message || String(error)};
        }
        const isFailure = Boolean(result) && !result.ok;
        if (configRef.current !== config) {
            // Closed meanwhile: the error can only be reported elsewhere.
            if (isFailure) {
                config.onUnshownError?.(result.message);
            }
            return;
        }
        submittingRef.current = false;
        setIsSubmitting(false);
        if (isFailure) {
            setSubmitError({message: result.message, field: result.field});
            return;
        }
        onClose();
    };

    const handleConfirm = async () => {
        if (submittingRef.current || isConfirmDisabled) {
            return;
        }

        const confirmPayload = buildConfirmPayload(config, promptValue, create);

        if (config.awaitConfirm && config.onConfirm) {
            await confirmAndWait(confirmPayload);
            return;
        }

        returnFocus.setResolveTarget(config.returnFocus || null);
        onClose();

        if (!config.onConfirm) {
            return;
        }

        if (config.deferConfirm === false) {
            config.onConfirm(confirmPayload);
            return;
        }

        globalThis.setTimeout(() => {
            config.onConfirm(confirmPayload);
        }, 0);
    };

    const clearSubmitError = () => setSubmitError(null);

    return (
        <ModuleModal
            dataCy="modal-dialog"
            closeDataCy="modal-close-button"
            title={config.title}
            titleId={ids.title}
            // Described by its message (WCAG 4.1.2).
            description={showModalMessage ? config.message : null}
            descriptionId={ids.message}
            role={isWarning ? 'alertdialog' : 'dialog'}
            width={isCreateConfig ? 600 : 450}
            onClose={onClose}
            footer={(
                <ModalDialogFooter
                    config={config}
                    isWarning={isWarning}
                    isConfirmDisabled={isConfirmDisabled}
                    isSubmitting={isSubmitting}
                    onClose={onClose}
                    onConfirm={handleConfirm}
                />
            )}
        >
            <div style={BODY_STACK_STYLE}>
                {config.type === 'prompt' && (
                    <PromptField
                        inputId={ids.promptInput}
                        errorId={ids.promptError}
                        labelledBy={showModalMessage ? ids.message : ids.title}
                        value={promptValue}
                        hasError={fieldErrors.filename}
                        errorMessage={submitError?.message}
                        onChange={value => {
                            setPromptValue(value);
                            clearSubmitError();
                        }}
                        onEnter={handleConfirm}
                    />
                )}

                {isCreateConfig && (
                    <CreateConfigBody
                        create={create}
                        ids={ids}
                        fieldErrors={fieldErrors}
                        errorMessage={submitError?.message}
                        onEdit={clearSubmitError}
                        onEnter={handleConfirm}
                    />
                )}
            </div>

            {/* An error that is not about one field (e.g. the server refused the template).
                Mounted empty, so that it is announced when it fills; outside the stack, whose
                gap would otherwise leave room for it in every dialog. */}
            <div role="alert" data-cy="modal-submit-error">
                {submitError && !fieldErrors.any && (
                    <Typography variant="caption" style={{...FIELD_ERROR_STYLE, marginTop: 'var(--spacing-medium)'}}>
                        {submitError.message}
                    </Typography>
                )}
            </div>
        </ModuleModal>
    );
};

ModalDialog.propTypes = {
    // The dialog shown, or null when none is (see ModalConfig in hooks/osgiTypes.ts).
    config: PropTypes.shape({
        type: PropTypes.oneOf(['confirm', 'prompt', 'alert', 'createConfig', 'warning']).isRequired,
        severity: PropTypes.oneOf(['warning', 'info', 'error']),
        title: PropTypes.node,
        message: PropTypes.node,
        defaultValue: PropTypes.string,
        availableMetatypes: PropTypes.arrayOf(METATYPE_SHAPE),
        // null drops the button.
        confirmLabel: PropTypes.string,
        cancelLabel: PropTypes.string,
        otherLabel: PropTypes.string,
        deferConfirm: PropTypes.bool,
        awaitConfirm: PropTypes.bool,
        onUnshownError: PropTypes.func,
        onConfirm: PropTypes.func,
        onOther: PropTypes.func,
        returnFocus: PropTypes.func
    }),
    onClose: PropTypes.func.isRequired
};
