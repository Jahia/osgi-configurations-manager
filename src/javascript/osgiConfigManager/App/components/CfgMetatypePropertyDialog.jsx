import React from 'react';
import PropTypes from 'prop-types';
import { Button, Input, Typography } from '@jahia/moonstone';
import { useTranslation } from 'react-i18next';
import { ModuleModal, useReturnFocus, useSettledText } from './ModuleModal';
import { VISUALLY_HIDDEN_STYLE } from './AppChrome';
import { buildPropertyDocumentation, findExactMetatypePropertyMatch, formatDefaultValue, getLocalizedTypeLabel, getPropertyLabel, matchesMetatypePropertyQuery } from '../utils/metatypeUtils';

const renderDocumentation = (property, t) => {
    const description = buildPropertyDocumentation(property, t, {includeHeader: false})
        .replaceAll('**', '')
        .replaceAll('`', '');

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <Typography variant="body" weight="bold" style={{ color: '#fff' }}>
                {getPropertyLabel(property)}
            </Typography>
            <Typography variant="caption" style={{ color: '#d7e2e8', wordBreak: 'break-word' }}>
                {property.id}
            </Typography>
            <Typography variant="caption" style={{ whiteSpace: 'pre-wrap', color: '#f1f5f7' }}>
                {description}
            </Typography>
        </div>
    );
};

const LIST_STYLE = {
    border: '1px solid #ececec',
    borderRadius: '6px',
    background: '#fafafa',
    overflow: 'auto',
    maxHeight: '360px',
    display: 'flex',
    flexDirection: 'column',
    listStyle: 'none',
    margin: 0,
    padding: 0
};

const OPTION_STYLE = {
    padding: '12px 16px',
    borderBottom: '1px solid #ececec',
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    // reset the button chrome so the row keeps its original look
    background: 'none',
    border: 'none',
    borderRadius: 0,
    width: '100%',
    textAlign: 'left',
    font: 'inherit',
    color: 'inherit'
};

const HINT_STYLE = {color: '#595959'};

export const CfgMetatypePropertyDialog = ({
    open,
    properties,
    existingKeys,
    onClose,
    onSelectMetatypeProperty,
    onCreateCustomProperty
}) => {
    const { t } = useTranslation('osgi-configurations-manager');
    const titleId = React.useId();
    const descriptionId = React.useId();
    const searchId = React.useId();
    const searchLabelId = React.useId();
    const hintId = React.useId();
    const existsId = React.useId();
    const knownId = React.useId();
    const optionIdPrefix = React.useId();
    const countId = React.useId();

    // A pick moves the focus to the new row (CfgEditor): the module does not send it back to Add
    // Property. Moonstone's own focus return still passes by it for a moment, which this cannot
    // turn off (the Modal does not pass returnFocus on).
    const returnFocus = useReturnFocus(open);
    const [query, setQuery] = React.useState('');
    // Counts are said once the user has typed, clearing the field included.
    const [hasTyped, setHasTyped] = React.useState(false);

    React.useEffect(() => {
        if (open) {
            setQuery('');
            setHasTyped(false);
        }
    }, [open]);

    const trimmedQuery = query.trim();
    const normalizedQuery = trimmedQuery.toLowerCase();
    const exactMatch = React.useMemo(() => findExactMetatypePropertyMatch(properties, trimmedQuery), [properties, trimmedQuery]);

    const filteredProperties = React.useMemo(() => {
        if (!Array.isArray(properties)) {
            return [];
        }

        if (!normalizedQuery) {
            return properties;
        }

        return properties.filter(property => matchesMetatypePropertyQuery(property, normalizedQuery));
    }, [normalizedQuery, properties]);

    // The key the button would add: the Metatype property the text names (its id, its name, any
    // case), or the text itself. Checked on that key, so the error and the button agree.
    const resolvedKey = exactMatch ? exactMatch.id : trimmedQuery;
    const customAlreadyExists = Boolean(trimmedQuery) && existingKeys.has(resolvedKey);
    const showKnownHint = Boolean(exactMatch) && !customAlreadyExists;
    // The key is chosen here: the i18next Jahia shares may predate the _one suffix, and then
    // printed "1 matching properties".
    const countText = t(filteredProperties.length === 1 ? 'editor.metatype.cfgPicker.countOne' : 'editor.metatype.cfgPicker.count', { count: filteredProperties.length });
    const settledCount = useSettledText(countText, open && hasTyped);

    const pickProperty = property => {
        returnFocus.skipReturn();
        onSelectMetatypeProperty(property);
        onClose();
    };

    // Enter in the field and the button do the same thing.
    const submitQuery = () => {
        if (!trimmedQuery || customAlreadyExists) {
            // Stay open: closing added nothing and said nothing.
            return;
        }
        if (exactMatch) {
            pickProperty(exactMatch);
        } else {
            returnFocus.skipReturn();
            onCreateCustomProperty(trimmedQuery);
            onClose();
        }
    };

    const describedBy = [hintId, customAlreadyExists && existsId, showKnownHint && knownId].filter(Boolean).join(' ');

    return (
        <ModuleModal
            dataCy="cfg-metatype-property-dialog"
            closeDataCy="cfg-metatype-property-close"
            title={t('editor.metatype.cfgPicker.title')}
            titleId={titleId}
            description={t('editor.metatype.cfgPicker.description')}
            descriptionId={descriptionId}
            width={760}
            isOpen={open}
            onClose={onClose}
            footer={(
                <div data-cy="cfg-metatype-property-cancel">
                    <Button label={t('modal.cancel')} size="big" variant="ghost" onClick={onClose} />
                </div>
            )}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
                {/* The first control of the dialog, so it opens here. A visible label: the
                    placeholder was the field's only one, gone at the first key (WCAG 3.3.2). */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <Typography component="label" htmlFor={searchId} id={searchLabelId} variant="subheading" weight="bold">
                        {t('editor.metatype.cfgPicker.searchLabel')}
                    </Typography>
                    <Input
                        id={searchId}
                        data-cy="cfg-metatype-property-search"
                        aria-describedby={describedBy}
                        aria-invalid={customAlreadyExists || undefined}
                        value={query}
                        onChange={event => {
                            setQuery(event.target.value);
                            setHasTyped(true);
                        }}
                        onKeyDown={event => {
                            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                // Not passed on: the same Enter would activate Add Property again.
                                event.preventDefault();
                                submitQuery();
                            }
                        }}
                        placeholder={t('editor.metatype.cfgPicker.searchPlaceholder')}
                        // Property ids: no browser history over the results, no capital letter added.
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        variant="outlined" // NOSONAR: only the Input variants text and search are deprecated; the Moonstone Jahia serves may default to another one
                    />
                    <Typography id={hintId} variant="caption" style={HINT_STYLE}>
                        {t('editor.metatype.cfgPicker.customDescription')}
                    </Typography>
                    {/* Next to the field it is about, and mounted before its text, so it is
                        announced (WCAG 3.3.1, 4.1.3). A div with role="status", not an <output>:
                        ModuleModal keeps [role="status"] out of inert, and an <output> holds
                        phrasing content only. */}
                    <div role="status" /* NOSONAR: see above */>
                        {customAlreadyExists && (
                            <Typography id={existsId} variant="caption" style={{ color: 'var(--color-danger_dark)' }}>
                                <span aria-hidden="true">⚠ </span>{t('editor.metatype.cfgPicker.customAlreadyExists')}
                            </Typography>
                        )}
                        {showKnownHint && (
                            <Typography id={knownId} variant="caption" style={{ color: '#005f8f' }}>
                                {t('editor.metatype.cfgPicker.knownProperty', { id: exactMatch?.id })}
                            </Typography>
                        )}
                    </div>
                </div>

                {/* The number of matches, said a moment after the last key (WCAG 4.1.3). */}
                <Typography id={countId} aria-hidden="true" data-cy="cfg-metatype-property-count" variant="caption" style={{ color: 'var(--color-gray_dark)' }}>
                    {countText}
                </Typography>
                <div role="status" style={VISUALLY_HIDDEN_STYLE} /* NOSONAR: not an <output>, as above */>{settledCount}</div>

                {/* A list, so its size and each option's position are said (WCAG 1.3.1); role="list"
                    as list-style none drops it in Safari. Named by the count above it, "12
                    matching properties": a name can come from hidden text. */}
                <ul role="list" aria-labelledby={countId} style={LIST_STYLE} /* NOSONAR: see above */>
                    {filteredProperties.map((property, index) => {
                        const defaultValue = formatDefaultValue(property);
                        const optionId = `${optionIdPrefix}-${index}`;
                        return (
                            <li key={property.id}>
                                {/* Named by the property id, described by the rest: a Tab read a
                                    whole paragraph before options could be told apart. */}
                                <button
                                    type="button"
                                    data-cy={`cfg-metatype-property-option-${encodeURIComponent(property.id)}`}
                                    aria-labelledby={`${optionId}-name`}
                                    aria-describedby={`${optionId}-details`}
                                    onClick={() => pickProperty(property)}
                                    style={OPTION_STYLE}
                                >
                                    <Typography id={`${optionId}-name`} component="span" variant="body" weight="bold" style={{ wordBreak: 'break-word' }}>
                                        {property.id}
                                    </Typography>
                                    <span id={`${optionId}-details`} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                        <span style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                                            {property.type && (
                                                <Typography component="span" variant="caption" color="textSecondary">
                                                    {t('editor.metatype.type')}: {getLocalizedTypeLabel(property.type, t)}
                                                </Typography>
                                            )}
                                            {property.type && defaultValue && (
                                                // Flex items with a gap are read glued together.
                                                <span style={VISUALLY_HIDDEN_STYLE}>, </span>
                                            )}
                                            {defaultValue && (
                                                <Typography component="span" variant="caption" color="textSecondary">
                                                    {t('editor.metatype.default')}: {defaultValue}
                                                </Typography>
                                            )}
                                        </span>
                                        {property.description && (
                                            <Typography component="span" variant="caption" style={{ color: '#555' }}>
                                                {property.description}
                                            </Typography>
                                        )}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>

                {/* Only once there is something to add: empty, the heading stood over nothing. */}
                {trimmedQuery && (
                    <div style={{
                        borderTop: '1px solid #ececec',
                        paddingTop: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                    }}>
                        {/* h5: the dialog's title is Moonstone's h4. Over a custom property only. */}
                        {!exactMatch && (
                            <Typography component="h5" variant="subheading" weight="bold" style={{margin: 0}}>{t('editor.metatype.cfgPicker.customTitle')}</Typography>
                        )}
                        <div style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
                            <Button
                                data-cy="cfg-metatype-property-custom-create"
                                // Says what it adds: a Metatype property with its default, or a custom one.
                                label={exactMatch
                                    ? t('editor.metatype.cfgPicker.metatypeAction', { name: exactMatch.id })
                                    : t('editor.metatype.cfgPicker.customAction', { name: trimmedQuery })}
                                onClick={submitQuery}
                                isDisabled={customAlreadyExists}
                                variant="outlined"
                            />
                        </div>
                    </div>
                )}
            </div>
        </ModuleModal>
    );
};

const PROPERTY_SHAPE = PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
    type: PropTypes.string,
    description: PropTypes.string
});

CfgMetatypePropertyDialog.propTypes = {
    open: PropTypes.bool.isRequired,
    // The Metatype properties offered.
    properties: PropTypes.arrayOf(PROPERTY_SHAPE),
    // The keys the file already has.
    existingKeys: PropTypes.instanceOf(Set).isRequired,
    onClose: PropTypes.func.isRequired,
    onSelectMetatypeProperty: PropTypes.func.isRequired,
    onCreateCustomProperty: PropTypes.func.isRequired
};

export const CfgMetatypeInfoTooltip = ({ property }) => {
    const { t } = useTranslation('osgi-configurations-manager');

    if (!property) {
        return null;
    }

    return renderDocumentation(property, t);
};

CfgMetatypeInfoTooltip.propTypes = {
    property: PROPERTY_SHAPE
};
