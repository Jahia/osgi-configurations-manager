import { print } from '@0no-co/graphql.web';
import { graphql, type ResultOf, type TadaDocumentNode, type VariablesOf } from 'gql.tada';

// Sent on every GraphQL call. /modules/graphql is not CSRF-safe on its own, so the server refuses
// a mutation that lacks X-Requested-With or an application/json body: a browser cannot send either
// cross-origin without a CORS preflight, which is never granted.
const JSON_POST_HEADERS = { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' };

interface OsgiFile {
    name: string;
    configState?: OsgiConfigState;
    [key: string]: any;
}

export interface OsgiMetatypeOption {
    label: string;
    value: string;
}

export interface OsgiMetatypeProperty {
    id: string;
    name?: string;
    description?: string;
    type?: string;
    cardinality?: number;
    optional?: boolean;
    defaultValues?: string[];
    options?: OsgiMetatypeOption[];
}

export interface OsgiMetatypeDefinition {
    pid: string;
    name?: string;
    description?: string;
    properties: OsgiMetatypeProperty[];
}

export interface OsgiAvailableMetatypeDefinition extends OsgiMetatypeDefinition {
    filename: string;
    bundleName?: string;
    bundleSymbolicName?: string;
    created?: boolean;
    factory?: boolean;
    instanceCount?: number;
    instances?: Array<{
        identifier: string;
        filename: string;
        enabled?: boolean;
        type?: string;
    }>;
}

interface OsgiFileData {
    rawContent?: string;
    properties?: any;
    pid?: string;
    metatype?: OsgiMetatypeDefinition;
    configState?: OsgiConfigState;
}

export type OsgiConfigState = 'MODULE' | 'MODULE_DEFAULT' | 'USER';

export type OsgiUsageKind = 'BOUND' | 'COMPONENT' | 'MANAGED_SERVICE' | 'MANAGED_SERVICE_FACTORY' | 'METATYPE';

export interface OsgiBundleUsage {
    symbolicName: string;
    name: string;
    version: string;
    usages: Array<{
        kind: OsgiUsageKind;
        detail?: string | null;
        states: string[];
    }>;
}

/** What an export answers: the sealed archive (base64) and the files whose values stay encrypted in it. */
export interface OsgiArchiveExport {
    archive: string;
    fileName: string;
    files: number;
    warnings: { name: string; undecryptable: number }[];
}

export type OsgiVersionComparison = 'SAME' | 'OLDER' | 'NEWER' | 'DIFFERENT' | 'ABSENT' | 'UNKNOWN';

/** One bundle of a file, as recorded in the archive and found on this instance. */
export interface OsgiArchiveBundleComparison {
    symbolicName: string;
    name?: string | null;
    archiveVersion: string;
    targetVersion?: string;
    targetActive?: boolean;
    comparison: OsgiVersionComparison;
    otherVersions: string[];
}

export type OsgiArchiveRefusal = 'INVALID_NAME' | 'MANAGER_CONFIGURATION' | 'NOT_PERMITTED';

/** What importing one file of the archive would do here. */
export interface OsgiArchiveFilePreview {
    name: string;
    allowed: boolean;
    refusal?: OsgiArchiveRefusal;
    action?: 'CREATE' | 'OVERWRITE';
    sameConfiguration?: string[];
    secrets?: number;
    undecryptable?: number;
    /** USERS: the bundles that use it; METATYPE: none does, the one describing it; NONE: no bundle; UNKNOWN: not recorded. */
    reference?: 'USERS' | 'METATYPE' | 'NONE' | 'UNKNOWN';
    bundles?: OsgiArchiveBundleComparison[];
    unknownKeys?: string[];
    metatypeChecked?: boolean;
    clearSecrets?: string[];
}

export interface OsgiArchivePreview {
    exportedAt?: string | null;
    jahia: { archiveVersion?: string | null; targetVersion?: string | null; comparison: OsgiVersionComparison };
    files: OsgiArchiveFilePreview[];
}

export interface OsgiArchiveImportResult {
    imported: string[];
    failed: { name: string; error: string }[];
}

export interface OsgiUiConfig {
    visualFormattingControlsEnabled?: boolean;
}

interface OsgiServiceResponse {
    files?: OsgiFile[];
    data?: OsgiFileData;
    metatypes?: OsgiAvailableMetatypeDefinition[];
    uiConfig?: OsgiUiConfig;
    error?: string;
    encryptedValue?: string;
    decryptedValue?: string;
    status?: string;
    value?: string;
    filename?: string;
}

const graphqlUrl = (window.contextJsParameters ? window.contextJsParameters.contextPath : '') + '/modules/graphql';

/** An error the server reported, with the machine-readable code it carried in extensions.code. */
export class OsgiServiceError extends Error {
    code?: string;

    constructor(message: string, code?: string) {
        super(message);
        this.name = 'OsgiServiceError';
        this.code = code;
    }
}

const GET_FILES = graphql(`query OsgiFiles {
    osgiConfigManager { files { name path enabled type configState } uiConfig { visualFormattingControlsEnabled } }
}`);

const SEARCH_FILES = graphql(`query OsgiSearchFiles($search: String) {
    osgiConfigManager { files(search: $search) { name path enabled type configState } uiConfig { visualFormattingControlsEnabled } }
}`);

const GET_UI_CONFIG = graphql(`query OsgiUiConfig {
    osgiConfigManager { uiConfig { visualFormattingControlsEnabled } }
}`);

const READ_FILE = graphql(`query OsgiReadFile($name: String!) {
    osgiConfigManager { file(name: $name) { configState rawContent pid properties metatype } }
}`);

const GET_BUNDLE_USAGE = graphql(`query OsgiBundleUsage($name: String!) {
    osgiConfigManager { bundleUsage(name: $name) }
}`);

const GET_AVAILABLE_METATYPES = graphql(`query OsgiAvailableMetatypes {
    osgiConfigManager { availableMetatypes }
}`);

const GET_PREFERENCE = graphql(`query OsgiPreference($key: String!) {
    osgiConfigManager { preference(key: $key) }
}`);

const EXPORT_ARCHIVE = graphql(`mutation OsgiExportArchive($names: [String!]!, $password: String!) {
    osgiConfigManager { exportArchive(names: $names, password: $password) }
}`);

const PREVIEW_ARCHIVE_IMPORT = graphql(`mutation OsgiPreviewArchiveImport($archive: String!, $password: String!) {
    osgiConfigManager { previewArchiveImport(archive: $archive, password: $password) }
}`);

const IMPORT_ARCHIVE = graphql(`mutation OsgiImportArchive($archive: String!, $password: String!, $names: [String!]!) {
    osgiConfigManager { importArchive(archive: $archive, password: $password, names: $names) }
}`);

const SAVE = graphql(`mutation OsgiSave($name: String!, $rawContent: String!) {
    osgiConfigManager { save(name: $name, rawContent: $rawContent) }
}`);

const TOGGLE = graphql(`mutation OsgiToggle($name: String!) {
    osgiConfigManager { toggle(name: $name) }
}`);

const MARK_AS_DEFAULT = graphql(`mutation OsgiMarkAsDefault($name: String!) {
    osgiConfigManager { markAsDefault(name: $name) }
}`);

const DELETE = graphql(`mutation OsgiDelete($name: String!) {
    osgiConfigManager { delete(name: $name) }
}`);

const CREATE = graphql(`mutation OsgiCreate($name: String!) {
    osgiConfigManager { create(name: $name) }
}`);

const CREATE_FROM_METATYPE = graphql(`mutation OsgiCreateFromMetatype($pid: String!, $instanceIdentifier: String) {
    osgiConfigManager { createFromMetatype(pid: $pid, instanceIdentifier: $instanceIdentifier) }
}`);

const DECRYPT = graphql(`mutation OsgiDecrypt($name: String!, $value: String!) {
    osgiConfigManager { decrypt(name: $name, value: $value) }
}`);

const ENCRYPT = graphql(`mutation OsgiEncrypt($value: String!, $name: String!) {
    osgiConfigManager { encrypt(value: $value, name: $name) }
}`);

const SET_PREFERENCE = graphql(`mutation OsgiSetPreference($key: String!, $value: String) {
    osgiConfigManager { setPreference(key: $key, value: $value) }
}`);

type Namespace<D extends TadaDocumentNode<any, any>> = NonNullable<ResultOf<D>['osgiConfigManager']>;

// Every call, query or mutation, is a JSON POST carrying X-Requested-With: the server refuses a
// mutation without both, and sending the same headers on queries keeps one code path.
const request = async <D extends TadaDocumentNode<{ osgiConfigManager: unknown }, any>>(
    document: D,
    // A document with a required variable needs its variables.
    ...[variables]: {} extends VariablesOf<D> ? [variables?: VariablesOf<D>] : [variables: VariablesOf<D>]
): Promise<Namespace<D>> => {
    const res = await fetch(graphqlUrl, {
        method: 'POST',
        headers: JSON_POST_HEADERS,
        body: JSON.stringify({ query: print(document), variables: variables ?? {} })
    });
    let body: any = null;
    try {
        body = await res.json();
    } catch {
        // Not a GraphQL answer at all (a proxy error page, for instance): fall through to the status.
    }
    const firstError = body?.errors?.[0];
    if (firstError) {
        throw new OsgiServiceError(firstError.message, firstError.extensions?.code);
    }
    if (!res.ok || !body?.data) {
        throw new OsgiServiceError(res.statusText || `HTTP ${res.status}`);
    }
    return body.data.osgiConfigManager;
};

const parseJson = (value: string | null | undefined) => (value == null ? undefined : JSON.parse(value));

/** Drop the keys the server returned as null, as the old endpoint simply left them out. */
const withoutNulls = <T extends object>(value: T): T =>
    Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined)) as T;

export const osgiService = {
    getAll: async (search: string = '', deep: boolean = false): Promise<OsgiServiceResponse> => {
        const result = deep && search
            ? await request(SEARCH_FILES, { search })
            : await request(GET_FILES);
        return { files: result.files as OsgiFile[] | undefined, uiConfig: result.uiConfig as OsgiUiConfig | undefined };
    },

    /** The interface options alone, without the file list. */
    getUiConfig: async (): Promise<OsgiUiConfig | undefined> => {
        const { uiConfig } = await request(GET_UI_CONFIG);
        return uiConfig as OsgiUiConfig | undefined;
    },

    read: async (filename: string): Promise<OsgiServiceResponse> => {
        const { file } = await request(READ_FILE, { name: filename });
        if (!file) {
            throw new OsgiServiceError(`File not found: ${filename}`, 'NOT_FOUND');
        }
        return {
            data: withoutNulls({
                ...file,
                properties: parseJson(file.properties),
                metatype: parseJson(file.metatype)
            }) as OsgiFileData
        };
    },

    // Read-only: which bundles use the configuration of this file, behind the same access check as read.
    getBundleUsage: async (filename: string): Promise<OsgiBundleUsage[]> => {
        // A JSON string, not GraphQL types: the module's API scope names its types, and an upgrade
        // does not rewrite that file, so a new type would be refused on existing instances.
        const { bundleUsage } = await request(GET_BUNDLE_USAGE, { name: filename });
        return parseJson(bundleUsage) ?? [];
    },

    /** Seals the files into one archive with the password. The password never leaves this request. */
    exportArchive: async (names: string[], password: string): Promise<OsgiArchiveExport> => {
        const { exportArchive } = await request(EXPORT_ARCHIVE, { names, password });
        return parseJson(exportArchive);
    },

    /** What importing the archive would do here. Writes nothing. */
    previewArchiveImport: async (archive: string, password: string): Promise<OsgiArchivePreview> => {
        const { previewArchiveImport } = await request(PREVIEW_ARCHIVE_IMPORT, { archive, password });
        return parseJson(previewArchiveImport);
    },

    importArchive: async (archive: string, password: string, names: string[]): Promise<OsgiArchiveImportResult> => {
        const { importArchive } = await request(IMPORT_ARCHIVE, { archive, password, names });
        return parseJson(importArchive);
    },

    getAvailableMetatypes: async (): Promise<OsgiServiceResponse> => {
        const { availableMetatypes } = await request(GET_AVAILABLE_METATYPES);
        return { metatypes: parseJson(availableMetatypes) ?? [] };
    },

    save: async (payload: { action?: 'save'; filename: string; rawContent: string }): Promise<OsgiServiceResponse> => {
        await request(SAVE, { name: payload.filename, rawContent: payload.rawContent });
        return { status: 'saved' };
    },

    toggle: async (filename: string): Promise<OsgiServiceResponse> => {
        await request(TOGGLE, { name: filename });
        return { status: 'toggled' };
    },

    markAsDefault: async (filename: string): Promise<OsgiServiceResponse> => {
        await request(MARK_AS_DEFAULT, { name: filename });
        return { status: 'updated' };
    },

    delete: async (filename: string): Promise<OsgiServiceResponse> => {
        await request(DELETE, { name: filename });
        return { status: 'deleted' };
    },

    create: async (filename: string): Promise<OsgiServiceResponse> => {
        await request(CREATE, { name: filename });
        return { status: 'created' };
    },

    createFromMetatype: async (pid: string, instanceIdentifier?: string): Promise<OsgiServiceResponse> => {
        const result = await request(CREATE_FROM_METATYPE, { pid, instanceIdentifier });
        return { status: 'created', filename: result.createFromMetatype as string | undefined };
    },

    // filename is required: the server only decrypts a value that really belongs to a file the
    // caller may read, so it cannot be used as a decryption oracle for ciphertext found elsewhere.
    decrypt: async (value: string, filename: string): Promise<OsgiServiceResponse> => {
        const result = await request(DECRYPT, { value, name: filename });
        return { decryptedValue: result.decrypt as string | undefined };
    },

    // The envelope is bound to the configuration file it is made for (SEC-603): pass that file.
    encrypt: async (value: string, filename: string): Promise<OsgiServiceResponse> => {
        const result = await request(ENCRYPT, { value, name: filename });
        return { encryptedValue: result.encrypt as string | undefined };
    },

    getPreference: async (key: string): Promise<OsgiServiceResponse> => {
        const { preference } = await request(GET_PREFERENCE, { key });
        return preference == null ? {} : { value: preference };
    },

    setPreference: async (key: string, value: string): Promise<OsgiServiceResponse> => {
        const result = await request(SET_PREFERENCE, { key, value });
        // Only report success when something was actually stored: with no user node it is a no-op.
        return result.setPreference ? { status: 'preferenceSaved' } : {};
    }
};
