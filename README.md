# OSGi Configurations Manager

A Jahia module to manage OSGi configurations directly from the Jahia Administration interface. This tool provides a user-friendly way to view, edit, create, and delete OSGi configuration files (`.cfg`, `.yml`).

## Features

-   **File Management**:
    -   View list of all OSGi configuration files.
    -   Create new configuration files.
    -   Delete existing configuration files.
    -   Enable/Disable configurations (renaming to/from `.disabled`).
    -   **Advanced Search**: Filter configurations by name or perform a **Deep Search** looking into the file content.
    -   **File Filtering**:
        -   Blacklist specific files from the UI.
        -   Optionally switch to a white list and expose only an explicit subset of configuration files.
        -   When a white list is defined, it takes precedence over the black list.
        -   The manager's own configuration file is only visible and editable for the `root` user.

-   **Export and import between instances**: see [Moving configurations between instances](#moving-configurations-between-instances).

-   **Configuration Editing**:
    -   **Visual Editor**: Structured view for `.cfg` files.
        -   Supports adding, modifying, and deleting properties.
        -   Drag-and-drop reordering of properties and comments, with a keyboard-accessible
            handle (focus a row's handle and use the arrow keys).
        -   Multiline text support with adaptive hover overlay for long values. A `.cfg` cannot
            hold a raw line break inside a value, so on save the editor writes the continuations
            the format needs — see [Multiline values](#multiline-values) for the rules it applies
            and what to do when editing the same file by hand in raw mode.
        -   **Comment and Empty Line Controls**:
            -   Hidden by default to keep the visual editor focused on editable properties.
            -   Can be re-enabled through the OSGi module configuration with `visualFormattingControlsEnabled=true`.
            -   When enabled, comment and empty-line visibility preferences are persisted per user.
        -   **Metatype assistance for `.cfg`**:
            -   `Add Property` opens a searchable Metatype-aware picker when metadata is available.
            -   The same field can also create a custom property not declared in Metatype.
            -   Property hovers expose descriptions, type, optionality, defaults and allowed values.
    -   **Raw Editor**: Integrated **Monaco Editor** for advanced raw YAML or Properties editing with syntax highlighting and validation.
        -   **Metatype assistance for `.cfg`**:
            -   Show available properties, descriptions, defaults and allowed values.
            -   Add properties from a dedicated side panel.
            -   Hover documentation and completion on keys and values.
            -   Light warning when a property is not declared in the PID Metatype.
        -   **Metatype assistance for `.yml`**:
            -   Same side panel and hover support when a Metatype can be resolved.
            -   Root-level completion and validation for YAML keys and simple values.
            -   First version intentionally limited to top-level YAML assistance.

 -   **Metatype-aware Creation Flows**:
    -   Create a configuration file from a PID exposed by OSGi Metatype when no file exists yet.
    -   Generated files are prefilled with commented default values and Metatype context.
    -   Create factory configuration instances with an explicit identifier.
    -   Display existing factory instances to avoid naming collisions.
    -   Use a tabbed creation dialog for:
        -   manual file creation
        -   creation from a simple PID
        -   creation of a factory instance

-   **Security & Traceability**:
    -   **Encryption**: Support for encrypted values using a custom CryptoEngine.
    -   Toggle encryption on properties directly from the UI. Properties declared as `Password` in
        Metatype are inserted with encryption already enabled.
    -   **Transparent decryption for consumers**: an OSGi `ConfigurationPlugin` hands modules their
        `ENC(...)` values decrypted, so a consumer needs no crypto code (see *Consuming encrypted
        values from your module*).
    -   Decryption for viewing is authorized per file: a value is only decrypted for a user who may
        read the file it actually appears in, and only in the configuration it was encrypted for
        (see *Encrypted values belong to their configuration* below).
    -   **Masked secrets**: the value of a secret is masked in the visual editor, in the raw editor
        and in the review-before-save diff, even when it is stored in clear text, with a button to
        show it (see *Masked secrets* below).
    -   **Review before save**: saving shows the raw diff of what is about to be written and requires
        an explicit confirmation.
    -   Saves are capped at 5 MiB of raw content.
    -   **Audit Logging**: Every sensitive action (save, delete, toggle) is logged with the username of the performer for security auditing.
    -   **Safe Disable Flow**: Disabling a configuration now shows a warning dialog before renaming to `.disabled`.
    -   **Jahia Configuration State Awareness**:
        -   Distinguish `MODULE`, `MODULE_DEFAULT`, and `USER` configurations in the UI.
        -   Show a dedicated warning when editing module-managed files whose changes may be overwritten.
        -   Allow marking eligible user-managed files as `MODULE_DEFAULT` directly from the UI.
        -   **Used by**: the open configuration lists the bundles that use it, with their version
            and how (Configuration Admin binding, Declarative Services components and their state,
            ManagedService or ManagedServiceFactory, Metatype). Factory instances are matched on
            their factory PID.

-   **User Experience**:
    -   Built with **Jahia Moonstone** design system for a native look and feel.
    -   **Internationalization (i18n)**: Fully translated in English 🇬🇧, French 🇫🇷, German 🇩🇪, Italian 🇮🇹, Spanish 🇪🇸, and Portuguese 🇵🇹.
    -   Responsive layout with sticky headers and optimized scrolling.
    -   Unsaved changes protection (confirmation modals) across file switching, create, import, refresh, disable and mark-as-default flows.
    -   **Accessibility**: the interface targets WCAG 2.2 AA. Every action works from the keyboard
        with a visible focus, dialogs move the focus in and give it back on close, and status
        changes are announced to screen readers. A few limits come from Moonstone components
        themselves.

## Configuration

You can filter the files exposed by the manager by creating/editing `org.jahia.modules.osgiconfigmanager.cfg` in your `karaf/etc` folder.

When the module ships a default configuration, place it in your module project under `src/main/resources/META-INF/configurations/org.jahia.modules.osgiconfigmanager.cfg`.

This configuration is:

-   exposed through OSGi Metatype
-   only visible to the `root` user
-   only creatable/editable by the `root` user when it does not exist yet

### Blacklist example

```properties
# default configuration, can be edited
# Comma-separated list of filenames or wildcard patterns to hide from the manager
filteredFiles = my-secret-config.cfg, another-file.yml, org.apache.*, jmx.*
```

### White list example

```properties
# Comma-separated list of filenames or wildcard patterns to expose in the manager
allowedFiles = org.apache.felix.eventadmin.impl.EventAdmin.cfg, org.apache.karaf.features.cfg, org.jahia.*
```

### Visual formatting controls

```properties
# Optional: re-enable comment and empty-line controls in the visual .cfg editor
visualFormattingControlsEnabled = true
```

A `filteredFiles` entry hides the **configuration**, not one spelling of its file name. Karaf applies
`<pid>.cfg` and `<pid>.yml` to the same PID, so an exact entry such as `my-secret-config.cfg` also
hides `my-secret-config.yml`, their `.disabled` copies, any upper/lower-case variant, and the factory
files of the same PID (`my-secret-config-<name>.cfg`, `my-secret-config~<name>.yml`). A wildcard entry
is tried against every admitted extension, and also hides the factory files of the configurations it
matches: `org.acme.secret.*` hides `org.acme.secret-<name>.cfg` as well as `org.acme.secret.cfg`.
`allowedFiles` entries, on the contrary, match the exact name only: a white list grants access, so it
is not widened.

A file name cannot contain a control character such as a line break.

The manager's own configuration, `org.jahia.modules.osgiconfigmanager`, is reserved for `root` in the
same way, whatever its extension, case or factory form.

When `allowedFiles` is defined:

-   only the listed files are visible in the manager
-   only the listed files can be read, edited, uploaded, created or toggled through the tool
-   `filteredFiles` becomes effectively obsolete for the UI because the white list takes precedence

## Multiline values

A `.cfg` value cannot span raw lines: every continued line has to end with a backslash, or the
line that follows is read as a separate entry. The visual editor lets you press Enter inside a
value and handles this for you on save.

Typing this in the value field:

```
first
second
third
```

writes this to the file:

```properties
my.key = first \
         second \
         third
```

Three rules are applied, and they matter if you also edit the file by hand:

-   **A trailing `\` closes every continued line.** Without it the next line has no `=`
    separator, so it comes back as a comment — and the following save prefixes it with `# `,
    losing that part of the value.
-   **Continued lines are lined up under the start of the value.** This is cosmetic only: a
    properties reader discards a continuation line's leading whitespace, so what Karaf reads is
    unchanged.
-   **A `#` or `!` opening a continued line is escaped as `\#` or `\!`.** Those characters mark
    a comment wherever they are the first non-whitespace character of a line, *including* inside a
    continuation, and Karaf's reader drops the whole line. Indenting does not protect them.

> [!NOTE]
> Editing in **raw** mode leaves the text exactly as you type it — the editor applies none of the
> above there. If you write a multiline value by hand, add the trailing `\` yourself, and escape a
> leading `#` or `!`.

Note also what the format cannot express: because leading whitespace is discarded, a continued
line joins the previous one separated by a single space. `my.key` above is read as
`first second third`, not as three lines.

## Consuming encrypted values from your module

When you encrypt a property in the UI, it is stored in the `.cfg` or `.yml` file as `ENC(...)`.
**Your module does not decrypt it.** The manager registers an OSGi `ConfigurationPlugin` that
Configuration Admin consults right before delivering a configuration to its component, and that
plugin replaces every `ENC(...)` value by its plaintext in the delivered copy. The file on disk
keeps the envelope; your `@Activate` receives the secret in clear.

### What a consumer looks like

```java
package org.my.module;

import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Modified;
import org.osgi.service.metatype.annotations.AttributeDefinition;
import org.osgi.service.metatype.annotations.AttributeType;
import org.osgi.service.metatype.annotations.Designate;
import org.osgi.service.metatype.annotations.ObjectClassDefinition;

@Component(service = MyService.class, immediate = true, configurationPid = "org.my.config")
@Designate(ocd = MyService.Config.class)
public class MyService {

    @ObjectClassDefinition(name = "My service")
    public @interface Config {
        @AttributeDefinition(name = "API secret", type = AttributeType.PASSWORD,
                description = "Encrypt this value with the OSGi Configurations Manager.")
        String apiSecret();
    }

    private String apiSecret;

    @Activate
    @Modified
    public void update(Config config) {
        this.apiSecret = config.apiSecret(); // already decrypted
    }
}
```

Two things the consumer must do:

- **Declare the dependency** in its manifest, `Jahia-Depends: osgi-configurations-manager`, so that
  Jahia installs and refreshes the consumer with the manager. It does not guarantee the start order
  (see *When the manager starts* below).
- **Receive the configuration through Declarative Services** (or a `ManagedService`). A direct
  `ConfigurationAdmin.getConfiguration(pid).getProperties()` returns the stored properties and
  bypasses plugins.

Declare secrets with `AttributeType.PASSWORD`. The manager then writes a hint next to them in a
file created from the PID, and the visual editor's property picker inserts them with encryption
already enabled.

### When the manager starts

Configuration Admin calls the plugin only when it delivers a configuration. A consumer that starts
before the manager receives its `ENC(...)` values as stored, and no error is logged, because nothing
tried to decrypt them. This is the usual case, not a rare race: when the manager is updated, Jahia
restarts the modules that depend on it in bundle order, and a consumer installed before the manager
starts first. A server restart does the same.

So once its plugin is registered, the manager delivers again every configuration that holds an
`ENC(...)` value (its own excepted). It writes each one back with its own stored properties. The
content of the file does not change, but Configuration Admin counts a new version, and the consumer
receives the configuration again, decrypted this time. What you will notice:

- the log line `[AUDIT] Delivered again N configuration(s) holding ENC(...) values ...` on every
  node, each time the manager starts;
- the modification date of the encrypted `.cfg` files changes at that moment, with an unchanged
  content;
- a configuration that changed while the manager was reading it is left as it is, with the log line
  `Configuration <pid> changed while being delivered again; left as is`. That newer version already
  went through the plugin.

To check a deployment, look for the `[AUDIT] Delivered again` line after the manager started, then
for the consumer's own activation log line after it.

### When a value cannot be decrypted

The plugin leaves the `ENC(...)` value exactly as stored and logs an error naming the PID and the
key. The component starts with an unusable secret, its connection fails, and the log says why. The
usual causes:

- a `.cfg` copied from another instance, whose secret differs: re-enter the value on the target
  instance, or give both instances the same `cryptoSecret`;
- a value copied from another configuration file: it is bound to the configuration it was
  encrypted for (see *Encrypted values belong to their configuration*), so re-enter it in this one;
- an unbound value (`ENC(v2:...)` or older) written after the instance migrated to bound values:
  re-enter it in the manager.

### Checking that it works on an instance

The module ships a probe consumer under the PID `org.jahia.modules.osgiconfigmanager.probe`. Create
that file from the manager (`New` > from PID), enter any value for `probe.secret`, save, then run
this query (see "Calling the API directly" below):

```graphql
query { osgiConfigManager { pluginProbe } }
```

The answer says, key by key, whether the probe received `plaintext` or an `encrypted` envelope. No
value is ever returned. Delete the probe file afterwards.

### Legacy consumers (before 1.1.0)

Modules written against earlier versions decrypt by themselves with
`org.jahia.modules.osgiconfigmanager.admin.CryptoEngine.decryptString`, which throws
`IllegalStateException` on an undecryptable value. The package stays exported, but that method
(deprecated, like `encryptString`) handles unbound values only, so it stops working once the
instance has migrated to bound values (see below). Move such modules to the plugin before
upgrading: they then receive their values decrypted, whatever the envelope.

### Portability between instances

New values are encrypted with a **per-instance** secret, either operator-provided through the
module's own OSGi configuration (`cryptoSecret`), or generated on first use and persisted in
`karaf/etc/.osgi-config-manager.secret`. A `.cfg` copied from one instance to another therefore
cannot be decrypted on arrival. The manager shows such a value still wrapped in `ENC(...)` rather
than failing the page, and the plugin delivers it as stored.

> [!IMPORTANT]
> **On a cluster, set `cryptoSecret` before encrypting anything.** Jahia replicates `.cfg` edits to
> every node, but the generated secret file is not a `.cfg` and stays node-local, so each node
> would otherwise derive a different key and a value encrypted on one node would be unreadable on
> the others. The manager's own `.cfg` is replicated like any other, so a `cryptoSecret` set there
> reaches every node.

> [!NOTE]
> **Removing `cryptoSecret` takes effect at the next restart only.** The manager applies the
> passphrase when its configuration is delivered. If you delete the key from the file, the former
> passphrase stays in use until the manager restarts; after that, the generated per-instance secret
> is used, and values encrypted with the former passphrase can no longer be decrypted. Re-enter them.

> [!WARNING]
> **`cryptoSecret` stays in clear text.** It is the passphrase the `ENC(...)` values are encrypted
> with, so it is the one secret that cannot be encrypted: there would be nothing left to decrypt it
> with. The attribute is declared as Password so the editor masks it, but the picker inserts it with
> *Encrypted* unticked, the generated template says so, and a save of
> `org.jahia.modules.osgiconfigmanager.cfg` with `cryptoSecret = ENC(...)` is refused. Should such a
> value reach the file anyway (edited by hand, copied from elsewhere), the manager logs an `[AUDIT]`
> error, ignores it and keeps the generated per-instance secret. Protect the file with its
> permissions, as for any other Karaf configuration holding credentials.

### Moving configurations between instances

**Export** seals several configuration files into one archive (`.ocmx`) protected by a password
of at least 12 characters. **Import** accepts that archive as well as a single `.cfg` or `.yml`.

- **Secrets travel under the archive's password.** Each file keeps its text as stored, and the
  archive lists every `ENC(...)` value of it with the value in clear. On import, each of those
  values is encrypted again with the target's own secret and bound to the target file, so it
  decrypts there although the two instances have different secrets. The whole archive is sealed
  with AES-256-GCM under a key derived from the password (PBKDF2-HMAC-SHA256): without the
  password it reveals nothing, and a changed byte makes it unreadable. Treat the password like the
  secrets it protects.
- **What is not carried.** The manager's own configuration is never exported nor imported: it
  holds `cryptoSecret`. A value the exporting instance cannot decrypt (copied from another
  instance, for example) is exported as it is, with a warning; it will not decrypt on the target
  either. A secret stored in clear stays in clear, and the import names it so you can encrypt it.
- **The import shows what it will do before writing anything.** After the password, a preview
  lists each file: new or replacing a file of the same name, other files of the same
  configuration already there, and why a file cannot be imported (its name, or your rights: an
  import writes each file as a save would). Nothing is written until you choose the files and
  confirm.
- **Versions.** The archive records the Jahia version and, for each file, the bundles that use its
  configuration with their versions (or, when none does, the bundle describing it). The preview
  compares them with the target: same version, older, newer, or no bundle of that name using the
  configuration there, plus the other versions installed. Only a bundle the target itself ties to
  the configuration is compared: the preview does not tell the version of any bundle an archive
  names. When the versions differ and the target describes the configuration, it
  also lists the keys that description does not declare. These notes inform: none of them blocks
  the import.
- **Limits.** 500 files per archive, 5 MiB per file, 32 MiB per archive and 64 MiB of content
  once expanded. Export applies the same limits as import, so an archive that was exported can be
  imported; larger selections go in several archives.
- **Only import an archive you trust.** Its password protects its content; it does not say who
  made it. Anyone can build an archive with a password of their choice, and the preview lists the
  files without showing their content. Importing one writes configuration as its author chose.

The API operations are the mutations `exportArchive(names, password)`,
`previewArchiveImport(archive, password)` and `importArchive(archive, password, names)`, under
`osgiConfigManager`, with the archive as base64.

### Encrypted values belong to their configuration

Since 1.2.0 an encrypted value is bound to the configuration it was encrypted for. Its envelope,
`ENC(v3:...)`, carries the configuration's identity (the file name without its extension,
`.disabled` suffix or case) as authenticated data. The value decrypts in that configuration only:

- copied into another configuration file, it is neither decrypted by the manager nor delivered
  decrypted to the component that reads that file. The manager logs
  `[AUDIT] Decryption failed for a stored value of ...` and hands it over as stored;
- disabling, re-enabling, or switching the file between `.cfg` and `.yml` keeps it readable;
- a configuration saved under another name needs its secrets entered again.

This closes a decryption oracle (SEC-603): a user who may write some configuration could copy into
it a value taken from a file hidden from them, from a backup, an export or a log, and have it
decrypted, either by the `decrypt` operation or by a component that sends the secret to a URL of that
same file.

**Upgrading from 1.1.x or earlier.** Values written before 1.2.0 (`ENC(v2:...)`, and the pre-1.0.5 format) are
not bound. At its first start, the manager binds them once and for all: each configuration file of
`karaf/etc` gets its `ENC(...)` values encrypted again for its own configuration. Only those values
change; comments, order and layout are kept, and an `ENC(...)` on a comment line (the generated
templates carry such hints) is left alone. The manager then writes the marker
`karaf/etc/.osgi-config-manager.envelopes` and logs
`[AUDIT] Encrypted values bound to their configuration (v3): ...`. From then on, an unbound value is
refused wherever it appears (`[AUDIT] Refused an unbound (v2 or legacy) encrypted value`): enter it
again in the manager. A value that does not decrypt with the instance's secret (a file copied from
another instance) is left as it was. On a cluster, every node binds the files it holds; Jahia
replicates the rewritten files.

Modules that call `CryptoEngine.encryptString` or `decryptString` themselves (before 1.1.0) keep
working until the migration only: those methods handle unbound values, and are deprecated.

## Masked secrets

Many modules cannot read `ENC(...)` values: they do not depend on this manager, or read their
configuration without Configuration Admin. Their secrets stay in clear text, and the editor masks
them, as the Felix web console does for a Password attribute.

A property is a secret when its Metatype attribute is declared as `Password`, or, for a text
attribute or a property without Metatype, when its name contains `password`, `passwd`,
`passphrase`, `secret`, `token`, `credential`, `apikey` (or `api.key`, `api_key`) or
`privatekey`. The Felix console only knows `password`. A Boolean or a number is never a secret,
whatever its name.

-   **Visual editor**: the value is shown as a password field, with the eye to show it. The filter
    does not search the value of a secret.
-   **Raw editor**: the value is drawn as dots, in `.cfg` and `.yml` files (continued lines and YAML
    block scalars included). The text itself is untouched: the cursor, the selection, a copy and the
    save work on the real value. **Show secrets (n)** in the toolbar shows them until another file
    is opened.
-   **Review before save**: both sides of the diff are masked, so a changed secret shows as changed
    without being displayed. **Show secrets** shows them.

`ENC(...)` values are ciphertext and stay visible in the raw editor.

Masking keeps a secret off the screen, a screen share and a screenshot. It does not protect the
stored value: the file holds it in clear text, and **Download** gives the file as it is. Only
`ENC(...)` protects the stored value, for a module that reads it through Configuration Admin while
this manager runs.

## Requirements

- **Jahia 8.2.2.3 or later** in the 8.2 line. The suite is run on 8.2.2.3 and 8.2.3.2.
- **jcontent 3.5.0 or later.** Jahia 8.2.2.x ships jcontent 3.2.0, so upgrade jcontent first
  (from the Jahia store); jcontent 3.5.0 to 3.8.x only need Jahia 8.2.1. The module declares
  this dependency, so Jahia does not start it while an older jcontent is installed: the user
  interface needs the Moonstone library a recent jcontent provides, and an older one crashed it
  (React error #130).
- **graphql-dxm-provider**, the version Jahia ships is enough: 3.7.0 on 8.2.2.3 is tested.
- **app-shell 4.0 or later.** Vite builds the user interface as an app-shell 4 remote. The module
  declares this dependency, so Jahia does not start it while an older app-shell is installed.

## Installation

1.  Build the module:
    ```bash
    export JAVA_HOME=$(/usr/libexec/java_home -v 17)
    mvn clean install
    ```
2.  Run the Cypress end-to-end tests from the `tests` directory when needed. Both wrappers need a
    Jahia EE licence; point `JAHIA_LICENSE_FILE` at yours, since the built-in default is a path that
    only exists on the original author's machine. See [tests/README.md](tests/README.md) for the
    full set of options.
    ```bash
    cd tests
    ./run-e2e-docker.sh
    ```
    or, to run Cypress locally against a locally exposed Jahia on `localhost:8080`:
    ```bash
    cd tests
    ./run-e2e-local.sh
    ```
3.  Optionally run the same Maven + Sonar validation used during development:
    ```bash
    export JAVA_HOME=$(/usr/libexec/java_home -v 17)
    mvn clean install sonar:sonar
    ```
4.  Deploy the generated JAR file from `target/` (`osgi-configurations-manager-<version>.jar`) to
    your Jahia instance.

## Calling the API directly

Since 1.1.0 the module is driven through Jahia's GraphQL endpoint, `/modules/graphql`, under one
namespace: `Query.osgiConfigManager` and `Mutation.osgiConfigManager`. (The earlier
`…/systemsite.osgiConfigManager.do` Action is gone.) Every call needs a user holding
`canManageOsgiConfigurations` **and** `admin` on `/sites/systemsite`.

| Query | Returns |
|---|---|
| `files(search: String)` | `[OsgiConfigFile]`: `name`, `path` (absolute), `enabled`, `type`, `configState`. A `search` filters on name or content. |
| `uiConfig` | `visualFormattingControlsEnabled` |
| `file(name: String!)` | `configState`, `rawContent`, `pid`, and `properties` / `metatype` as JSON strings, in file order |
| `availableMetatypes` | a JSON array of the metatype definitions a file can be created from |
| `bundleUsage(name: String!)` | a JSON array of the bundles using the file's configuration: `symbolicName`, `name`, `version`, and `usages`, each a `kind` (`BOUND`, `COMPONENT`, `MANAGED_SERVICE`, `MANAGED_SERVICE_FACTORY`, `METATYPE`), a `detail` (component name or PID) and, for a component, its `states`. Same access rule as `file` |
| `preference(key: String!)` | one of the caller's stored UI preferences |
| `pluginProbe` | what the decryption probe received, by shape only, as a JSON object |

| Mutation | Returns |
|---|---|
| `save(name: String!, rawContent: String!)`, `toggle(name)`, `delete(name)`, `markAsDefault(name)`, `create(name)` | `true` |
| `createFromMetatype(pid: String!, instanceIdentifier: String)` | the created file name |
| `encrypt(value: String!, name: String!)` | the `ENC(...)` value, bound to the configuration file `name` (the caller must be allowed on it) |
| `decrypt(name: String!, value: String!)` | the plaintext; the value must occur in the named file and have been encrypted for it |
| `setPreference(key: String!, value: String)` | `false` when there was nowhere to store it |

A mutation must carry both of the following, or it is refused before anything is read or written:

-   an `X-Requested-With` header (any value), or it fails with `FORBIDDEN`
-   an `application/json` content type, compared on its parsed media type, or it fails with
    `UNSUPPORTED_MEDIA_TYPE` (`text/plain;application/json` is `text/plain`)

Both are CSRF defences: `/modules/graphql` is not CSRF-safe on its own, and a browser cannot send
either one cross-origin without a preflight. Failures come back as HTTP 200 with the outcome in
`errors[0].extensions.code`: `NOT_FOUND`, `CONFLICT` (for example creating a file that exists),
`FORBIDDEN`, `BAD_REQUEST` (a rejected value, such as an invalid name or a ciphertext from another
file), `UNSUPPORTED_MEDIA_TYPE` or `INTERNAL`. Messages never contain server paths.

Jahia's security filter applies the module's `osgi-configurations-manager` scope by itself only to
same-origin calls, i.e. the admin UI. A script calling from elsewhere must authenticate with a
[personal API token](https://academy.jahia.com/documentation/jahia/8.2/developer/authentication/personal-api-tokens)
that carries that scope, created for a user who holds the two permissions above:

```bash
curl -H "Authorization: APIToken $TOKEN" -H 'Content-Type: application/json' -H 'X-Requested-With: curl' \
  -d '{"query":"mutation($n: String!, $c: String!) { osgiConfigManager { save(name: $n, rawContent: $c) } }",
       "variables":{"n":"org.acme.cfg","c":"key = value\n"}}' \
  https://jahia.example.com/modules/graphql
```

## Usage

1.  Navigate to **Jahia Administration** > **Server** > **OSGi Configurations Manager**.
2.  Use the global header actions to **New**, **Import**, **Export** or **Refresh** the configuration list. **Import** takes a `.cfg` or `.yml` file, or an `.ocmx` archive made by **Export**.
3.  Select a configuration file from the sidebar to edit it.
4.  Use **New** to:
    - create a file manually,
    - create a file from an available Metatype PID,
    - or create a new factory instance from a factory PID.
5.  Use the file toolbar to disable/enable a configuration, mark it as default, download it, delete it, or switch between **Visual Edit** and **Raw Edit**.
6.  For `.cfg` and supported `.yml` files, switch to the raw editor to access Metatype-powered completion, hover documentation and property insertion.
7.  In the visual `.cfg` editor, use the dedicated `Add Property` dialog to pick Metatype-backed properties or create a custom one.
8.  If `visualFormattingControlsEnabled=true` is configured, the visual `.cfg` editor also exposes comment and empty-line controls in the footer.
9.  Use the file-state badges in the sidebar and editor header to quickly identify whether a configuration is:
    - module-managed (`MODULE`)
    - a module default whose local changes are preserved (`MODULE_DEFAULT`)
    - or instance-managed (`USER`)

## Metatype-backed Editing

When the selected file can be matched to an OSGi Metatype definition, the raw editor can use that metadata to improve editing:

-   property discovery through the **Add Property** button
-   inline completion on keys and values
-   tooltip documentation on hover
-   default values and allowed values surfaced in the side panel
-   warnings for unknown keys without blocking save

This works best for `.cfg` files and for `.yml` files whose filename can still be matched to a PID or factory PID.

The visual `.cfg` editor also consumes the same Metatype metadata when available:

-   searchable property picker instead of a free-text-only prompt
-   inline hover documentation on known property names
-   support for both Metatype-backed properties and custom free-form properties

## Metatype-backed Creation

The creation dialog can query the live OSGi runtime and list:

-   simple PID configurations that exist in Metatype but do not yet have a file
-   factory PID configurations, with their existing instances

Creating from Metatype generates a `.cfg` file with:

-   the PID header
-   the optional factory instance identifier
-   commented properties filled with default values when they exist

This makes it possible to bootstrap a valid configuration from the contract declared by the bundle instead of starting from an empty file.

## Technologies

-   React with TypeScript
-   Jahia Moonstone UI
-   Monaco Editor
-   React i18next
-   Jahia Javascript Modules

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

This project is licensed under the [MIT License](LICENSE).

## Third Party Licenses

This project includes code from [Monaco Editor](https://github.com/microsoft/monaco-editor), which is licensed under the [MIT License](https://opensource.org/licenses/MIT).

## Author

Created by **Dominique Gigon**. All code generated using vibe coding, don't blame me but the LLM 😉
