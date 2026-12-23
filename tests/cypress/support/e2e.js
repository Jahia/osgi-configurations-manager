// ***********************************************************
// This example support/index.js is processed and
// loaded automatically before your test files.
//
// This is a great place to put global configuration and
// behavior that modifies Cypress.
//
// You can change the location of this file or turn off
// automatically serving support files with the
// 'supportFile' configuration option.
//
// You can read more here:
// https://on.cypress.io/configuration
// ***********************************************************

// Import commands.js using ES2015 syntax:

import './commands';
import addContext from 'mochawesome/addContext';
import {jsErrorsLogger} from '@jahia/cypress';

// Enable and attach JS Errors Logger
jsErrorsLogger.enable();
// Define allowed JS warnings to ignore them in the logs
jsErrorsLogger.setAllowedJsWarnings([
    'Unsatisfied version',
    'No satisfying version',
    // Jahia 8.2.2.x: its own admin UI bundles (app-shell, jahia-administration, jahia-dashboard,
    // jahia-ui-root, jcontent) each declare a GraphQL fragment named SiteInfo, and graphql-tag warns
    // on every page. The module declares no such fragment.
    'fragment with name SiteInfo already exists',
    // Jahia 8.2.2.9 (jcontent 3.6.2): the same duplicate for AllowedChildNodeType, on every page.
    // 8.2.3.2, which e2e.yml runs, no longer warns. The module declares no such fragment either.
    'fragment with name AllowedChildNodeType already exists'
]);

// eslint-disable-next-line @typescript-eslint/no-var-requires
require('cypress-terminal-report/src/installLogsCollector')();
// eslint-disable-next-line @typescript-eslint/no-var-requires
require('@jahia/cypress/dist/support/registerSupport').registerSupport();

Cypress.on('uncaught:exception', () => {
    // Returning false here prevents Cypress from
    // failing the test
    return false;
});
if (Cypress.browser.family === 'chromium') {
    Cypress.automation('remote:debugger:protocol', {
        command: 'Network.enable',
        params: {}
    });
    Cypress.automation('remote:debugger:protocol', {
        command: 'Network.setCacheDisabled',
        params: {cacheDisabled: true}
    });
}

Cypress.on('test:after:run', (test, runnable) => {
    let videoName = Cypress.spec.relative;
    videoName = videoName.replace('/.cy.*', '').replace('cypress/e2e/', '');
    const videoUrl = 'videos/' + videoName + '.mp4';
    addContext({test}, videoUrl);
    if (test.state === 'failed') {
        const screenshot = `screenshots/${Cypress.spec.relative.replace('cypress/e2e/', '')}/${runnable.parent.title} -- ${test.title} (failed).png`;
        addContext({test}, screenshot);
    }
});
