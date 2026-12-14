### Security

- **Encrypted values are bound to their configuration (SEC-603).** The per-file check of the
  `decrypt` operation (SEC-365) did not stop a user who may write some configuration from copying
  into it a value taken from a file hidden from them, then having it decrypted by the operation, or
  by the ConfigurationPlugin into a component that sends it to a URL of that same file. New values
  are `ENC(v3:...)` envelopes whose AES-GCM additional authenticated data is the configuration's
  identity (file name without extension, `.disabled` or case); they decrypt in that configuration
  only, on both paths.
- **One-time migration, then unbound values are refused.** At its first start the manager encrypts
  again, for their own configuration, the `ENC(v2:...)` and legacy values of every configuration
  file of `karaf/etc` (only those values change, comments and layout are kept), writes the marker
  `.osgi-config-manager.envelopes` and refuses unbound values from then on. `ENC(...)` hints on comment lines
  (the generated templates carry some) are left alone and not reported. This also ends the
  decryption of the pre-1.0.5 hard-coded-key values (the SEC-177 residue).
- **A malformed envelope no longer escapes as a `ProviderException`**: it fails like any other
  undecryptable value.
- The legacy factory form of the manager's own PID is recognised by its UUID suffix only, so the
  shipped probe `org.jahia.modules.osgiconfigmanager.probe` is not reserved for root.

### Changed

- **GraphQL: `encrypt(value, name)`** now requires the configuration file the value is for, and the
  caller must be allowed on it. `CryptoEngine.encryptString` and `decryptString` are deprecated: they
  handle unbound values only.

### Security

- **The manager's own configuration is reserved for root in every spelling (SEC-525).** The guard
  compared the file name with two `.cfg` literals, while Karaf applies
  `org.jahia.modules.osgiconfigmanager.yml` to the same PID and the manager admits `.yml`: a
  delegated administrator could rewrite the file filter and `cryptoSecret`. The file is now
  recognised by its PID whatever the extension the manager admits (`.cfg`, `.yml`, each optionally
  `.disabled`) and the case. The refusal of an `ENC(...)` passphrase covers the same spellings.
- **Factory configurations of the manager's PID are reserved too.** A file such as
  `org.jahia.modules.osgiconfigmanager-other.cfg` (or a `~other` factory PID) makes Declarative
  Services activate a second instance of the manager's configuration component, which applies its
  own `cryptoSecret` to the shared crypto engine. File and PID guards now treat `<pid>-*`, `<pid>~*`
  and `<pid>.*` as the manager's configuration.
- **A blacklist entry hides the configuration, not one spelling of its file.** An exact entry such as
  `org.jahia.bundles.api.security.cfg` left `org.jahia.bundles.api.security.yml` writable, and
  Karaf applies it to the same PID (same class as SEC-525). An exact entry now refuses every
  admitted extension, any case and the factory forms of its PID, and a wildcard entry is tried
  against every admitted extension of the requested name. The whitelist keeps exact names, since
  widening it would grant access instead of refusing it.

### Fixed

- **Switching to raw mode while a file is still loading no longer empties the editor.** The raw text
  is regenerated from the visual properties, which are empty (or the previous file's) until the load
  ends; a quick switch showed an empty editor, and saving it then wiped the file. The mode selector
  is disabled during the load (including the one that follows a save, which now starts before the
  confirmation toast), and a switch overtaken by a new load is abandoned.
- **The delivery at start no longer reverts a newer update.** A configuration holding `ENC(...)`
  values is written back only if its change count is still the one read at the start of the pass;
  one updated in between (FileInstall, an administrator, the cluster) was delivered through the
  plugin already, and writing back the older copy would have reverted it on disk and on the other
  nodes.

### Changed

- **Visual editor: a row is dragged from its handle only.** The whole row used to be draggable, so
  selecting text in a key or a value started a reorder instead. A row is now draggable only while
  the pointer is down on its handle cell (the 48 px column on the left, wider than the icon);
  keyboard reordering with Arrow Up/Down on the handle is unchanged.

### Added

- **Visual editor: filter by property name or value**, as in the former Encrypted Properties
  Manager. A search field above the table keeps the properties whose key, or value, contains the
  text (case-insensitive) and shows how many match; comments and empty lines are hidden while
  filtering, and reordering is off. Encrypted values are not searched, so the filter cannot be used
  to probe a secret.

### Fixed

- **`cryptoSecret` is applied before the first value is decrypted.** `OsgiConfigService`, which reads
  it, was a delayed component: it activated only when the admin screen was used. Until then, after a
  restart or on a cluster node nobody browsed, the ConfigurationPlugin decrypted with the node's
  generated secret and every value encrypted with `cryptoSecret` was delivered as stored
  (`[AUDIT] Could not decrypt property ...`), so the consumers' connections failed on that node only.
  The service is now immediate and the plugin holds a mandatory reference to it, so it registers
  only once the secret is in place.
- **Configurations delivered before the plugin existed are delivered again through it.** A consumer
  that starts before this bundle receives its `ENC(...)` values as stored, and Configuration Admin
  never delivers them again when the plugin appears. It is the usual order, not a race: after an
  update of this module Felix restarts its dependents in bundle id order, and a consumer installed
  earlier starts first; the same at every server restart. The consumer then used the envelope as its
  password, with no decryption error in the log. Once the plugin is registered, every configuration
  holding an envelope (the manager's own excepted) is written back with its own stored properties:
  the file content does not change, but the new change count makes Service Component Runtime fetch
  it again, through the plugin. Two lighter ways were tried on the preprod cluster and did not work:
  `Configuration.update()` without arguments (SCR ignores an unchanged change count) and disabling
  then enabling the consumer components (SCR reuses the configuration it already holds).
