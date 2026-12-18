import React, {useEffect, useId, useState} from 'react';
import PropTypes from 'prop-types';
import {Typography} from '@jahia/moonstone';
import {useTranslation} from 'react-i18next';
import {osgiService} from '../api/osgiService';
import {CHROME_TOKENS} from './AppChrome';

const KIND_KEYS = {
    BOUND: 'bundleUsage.kind.bound',
    COMPONENT: 'bundleUsage.kind.component',
    MANAGED_SERVICE: 'bundleUsage.kind.managedService',
    MANAGED_SERVICE_FACTORY: 'bundleUsage.kind.managedServiceFactory',
    METATYPE: 'bundleUsage.kind.metatype'
};

const STATE_KEYS = {
    ACTIVE: 'bundleUsage.state.active',
    SATISFIED: 'bundleUsage.state.satisfied',
    UNSATISFIED_REFERENCE: 'bundleUsage.state.unsatisfiedReference',
    UNSATISFIED_CONFIGURATION: 'bundleUsage.state.unsatisfiedConfiguration',
    FAILED_ACTIVATION: 'bundleUsage.state.failedActivation',
    DISABLED: 'bundleUsage.state.disabled'
};

// Long symbolic names and versions wrap rather than clip (WCAG 1.4.10).
const TEXT_STYLE = {color: CHROME_TOKENS.subtleTextColor, overflowWrap: 'anywhere'};
const LIST_STYLE = {margin: '4px 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '2px'};

// React escapes the text it renders: i18next escaping on top turned a component name such as
// a.B&C/D into a.B&amp;C&#x2F;D on screen.
const RAW = {escapeValue: false};

const describeUsage = (t, usage) => {
    const kind = t(KIND_KEYS[usage.kind] || 'bundleUsage.kind.other');
    if (usage.kind !== 'COMPONENT') {
        return kind;
    }
    const states = (usage.states || []).map(state => t(STATE_KEYS[state] || 'bundleUsage.state.unknown')).join(', ');
    return states
        ? t('bundleUsage.componentWithStates', {kind, name: usage.detail, states, interpolation: RAW})
        : t('bundleUsage.componentNamed', {kind, name: usage.detail, interpolation: RAW});
};

/**
 * Which bundles use the open configuration, with their version and how they use it. Read-only.
 * Loaded once the file itself has loaded, so it follows a reload (Refresh, or after a save).
 */
export const BundleUsage = ({fileName, isLoadingFile = false}) => {
    const {t} = useTranslation('osgi-configurations-manager');
    const labelId = useId();
    // Idle at mount, so that the status region exists, empty, before its first text: a live
    // region mounted together with its text is not announced reliably (WCAG 4.1.3).
    const [state, setState] = useState({status: 'idle', bundles: []});

    useEffect(() => {
        if (!fileName) {
            return undefined;
        }
        setState({status: 'loading', bundles: []});
        if (isLoadingFile) {
            return undefined;
        }
        let current = true;
        osgiService.getBundleUsage(fileName)
            .then(bundles => current && setState({status: 'loaded', bundles}))
            .catch(() => current && setState({status: 'error', bundles: []}));
        return () => {
            current = false;
        };
    }, [fileName, isLoadingFile]);

    const {status, bundles} = state;
    let message = null;
    if (status === 'loading') {
        message = t('bundleUsage.loading');
    } else if (status === 'error') {
        message = t('bundleUsage.error');
    } else if (status === 'loaded' && bundles.length === 0) {
        message = t('bundleUsage.empty');
    }

    return (
        // role="group", not a <fieldset>: Jahia's administration stylesheet gives every fieldset an
        // !important padding and border that inline styles cannot undo.
        <div data-cy="bundle-usage" role="group" aria-labelledby={labelId} style={{marginTop: '8px', minWidth: 0}} /* NOSONAR: see above */>
            <Typography id={labelId} variant="caption" weight="bold" style={{color: CHROME_TOKENS.strongTextColor}}>
                {t('bundleUsage.title')}
            </Typography>
            {/* Always mounted, so that the outcome is announced when it arrives; a div, as
                Moonstone's Typography renders nothing while empty, and not an <output>, which
                ModuleModal's [role="status"] selector would not keep out of inert. */}
            <div data-cy="bundle-usage-status" role="status" /* NOSONAR: see above */>
                {message && (
                    <Typography variant="caption" style={TEXT_STYLE}>{message}</Typography>
                )}
            </div>
            {status === 'loaded' && bundles.length > 0 && (
                <ul data-cy="bundle-usage-list" style={LIST_STYLE}>
                    {bundles.map(bundle => (
                        <li key={`${bundle.symbolicName}/${bundle.version}`} data-cy="bundle-usage-item">
                            <Typography variant="caption" style={TEXT_STYLE}>
                                <strong style={{color: CHROME_TOKENS.strongTextColor}}>{bundle.name}</strong>
                                {bundle.name !== bundle.symbolicName && ` (${bundle.symbolicName})`}
                                {' '}{t('bundleUsage.version', {version: bundle.version, interpolation: RAW})}
                                {' — '}{bundle.usages.map(usage => describeUsage(t, usage)).join(', ')}
                            </Typography>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

BundleUsage.propTypes = {
    // The open configuration file; nothing is loaded without one.
    fileName: PropTypes.string,
    // The file itself is still loading: the usage waits for it.
    isLoadingFile: PropTypes.bool
};
