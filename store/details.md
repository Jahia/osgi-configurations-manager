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
        `ENC(...)` values decrypted, so a consumer needs no crypto code (see the **Security** tab).
    -   Decryption for viewing is authorized per file: a value is only decrypted for a user who may
        read the file it actually appears in, and only in the configuration it was encrypted for
        (see the **Security** tab).
    -   **Masked secrets**: the value of a secret is masked in the visual editor, in the raw editor
        and in the review-before-save diff, even when it is stored in clear text, with a button to
        show it (see the **Security** tab).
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

## Moving configurations between instances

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

## Technologies

-   React with TypeScript
-   Jahia Moonstone UI
-   Monaco Editor
-   React i18next
-   Jahia Javascript Modules

## Changelog

See [CHANGELOG.md](https://github.com/Jahia/osgi-configurations-manager/blob/feat/store-data/CHANGELOG.md).

## License

This project is licensed under the [MIT License](https://github.com/Jahia/osgi-configurations-manager/blob/feat/store-data/LICENSE).

## Third Party Licenses

This project includes code from [Monaco Editor](https://github.com/microsoft/monaco-editor), which is licensed under the [MIT License](https://opensource.org/licenses/MIT).

## Author

Created by **Dominique Gigon**. All code generated using vibe coding, don't blame me but the LLM 😉
