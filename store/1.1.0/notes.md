### Added

- **Consumers receive decrypted values without any crypto code.** The module now registers an
  OSGi `ConfigurationPlugin` (`EncryptedValuesConfigurationPlugin`) that Configuration Admin
  consults before delivering a configuration to its component, and that replaces every `ENC(...)`
  string (or string-array element) by its plaintext in the delivered copy. The file on disk is not
  modified. A value that cannot be decrypted is delivered as stored and an `[AUDIT]` error names the
  PID and the key, so a component still starts and the log says why its secret is unusable. The
  manager's own configuration is never processed. Consumers declare
  `Jahia-Depends: osgi-configurations-manager` and receive their configuration through Declarative
  Services; the README section *Consuming encrypted values from your module* replaces the previous
  `decryptIfNeeded` recipe, which keeps working.
- **A decryption probe** under the PID `org.jahia.modules.osgiconfigmanager.probe`
  (`ConfigurationPolicy.REQUIRE`) and a `pluginProbe` GraphQL query (under `osgiConfigManager`)
  that reports, key by key, whether the probe received `plaintext` or an `encrypted` envelope. Values are never returned. It exists so
  an operator can prove on a given instance that the plugin applies to DS components.
- **Metatype `Password` attributes are treated as secrets.** A `.cfg` created from a PID carries a
  hint line next to each Password attribute, and the visual editor's property picker inserts such a
  property with encryption already enabled, so the value typed next is written as `ENC(...)` on save
  unless the user unticks the box.

### Changed

- **The module's API moved from the `osgiConfigManager.do` Action to GraphQL.** The admin app now
  calls `/modules/graphql`, under one namespace, `Query.osgiConfigManager` and
  `Mutation.osgiConfigManager`, with every former action nested under it (see "Calling the API
  directly" in the README). The Action's request path was the one SEC-138 went through: a valid
  `form-token` made Render promote it to a system action on a system session.
- **Access is decided once, in the namespace field, on the caller's own session.** Guest and system
  sessions are refused; `canManageOsgiConfigurations` on `/` and `admin` on `/sites/systemsite`,
  the Action's two requirements, are both kept.
- **Mutations keep their CSRF defences.** `/modules/graphql` is not CSRF-safe on its own, so a
  mutation without `X-Requested-With`, or whose parsed media type is not `application/json`, is
  refused before anything is read or written.
- **Errors carry a code instead of an HTTP status.** They come back as HTTP 200 with
  `errors[0].extensions.code` set to `NOT_FOUND`, `CONFLICT`, `FORBIDDEN`, `BAD_REQUEST`,
  `UNSUPPORTED_MEDIA_TYPE` or `INTERNAL`. Messages are still stripped of server paths.
- The module now depends on `graphql-dxm-provider`, which every Jahia 8.2 ships, and ships a
  security-filter scope, `karaf/etc/org.jahia.bundles.api.authorization-osgi-configurations-manager.yml`.
  Jahia denies every API no scope grants, so this grants the `osgiConfigManager` namespace and the
  module's own types, and nothing else, to privileged users on same-origin requests. The module's
  own permission checks still apply on top of it.

### Removed

- **`/cms/render/*/sites/systemsite.osgiConfigManager.do`**, together with the CSRFGuard whitelist
  (`org.jahia.modules.jahiacsrfguard-osgi-configurations-manager.cfg`) that exempted it.

  **Am I impacted?** Only if you call that URL yourself: a script, a CI job or another module. The
  admin UI is updated with the module and needs nothing. If you do, move each call to the
  corresponding field and check `errors[0].extensions.code` instead of the HTTP status:

  | Old request | GraphQL |
  |---|---|
  | `GET …do` / `?search=` | `query { osgiConfigManager { files(search:) { … } uiConfig { … } } }` |
  | `GET …do?filename=` | `file(name:)` |
  | `GET …do?action=availableMetatypes` | `availableMetatypes` |
  | `GET …do?action=getPreference&key=` | `preference(key:)` |
  | `GET …do?action=pluginProbe` | `pluginProbe` (a JSON string) |
  | `POST {action: save / toggle / delete / markAsDefault / create, filename}` | `mutation { osgiConfigManager { save(name:, rawContent:) … } }` |
  | `POST {action: createFromMetatype, pid, instanceIdentifier}` | `createFromMetatype(pid:, instanceIdentifier:)` |
  | `POST {action: encrypt / decrypt, value, filename}` | `encrypt(value:)`, `decrypt(name:, value:)` |
  | `POST {action: setPreference, key, value}` | `setPreference(key:, value:)` |

  Keep sending `X-Requested-With` and `Content-Type: application/json` on mutations. A deployed
  `karaf/etc/org.jahia.modules.jahiacsrfguard-osgi-configurations-manager.cfg` left over from an
  earlier version is harmless (the URL it whitelists no longer exists) and can be deleted.

### Fixed

- **The manager's own `cryptoSecret` can no longer be encrypted.** It is declared as Password so
  the editor masks it, and the Password default of this release would have inserted it with
  *Encrypted* ticked; stored as `ENC(...)`, the literal envelope silently became the passphrase
  (the plugin skips the manager's PID on purpose), so every later value was encrypted with a key
  nobody chose and the envelope itself was unreadable. The picker now inserts `cryptoSecret` in
  clear text, the generated template says why, a save of `org.jahia.modules.osgiconfigmanager.cfg`
  carrying `cryptoSecret = ENC(...)` is refused before anything touches the disk, and a value that
  reaches the file anyway is ignored with an `[AUDIT]` error in favour of the generated
  per-instance secret.
- **A secret survives the raw/visual round trip.** Switching a `.cfg` to raw mode re-encrypted every
  in-memory plaintext, and a fresh IV made the resulting `ENC(...)` differ from the one on disk.
  Since 1.0.5 decryption is bound to the file the value comes from, so switching back to visual
  mode could not decrypt that new ciphertext and the eye button showed the stored envelope instead
  of the secret (the server logged `Encrypted value does not belong to <file>`). A decrypted leaf
  now keeps the ciphertext it came from and writes it back unchanged while its plaintext is
  unchanged, and the page remembers every ciphertext/plaintext pair it has produced, so a value
  encrypted in the visual editor and not saved yet, or produced by the raw editor's *Encrypt*
  button, stays readable across mode switches and through the raw editor's *Decrypt* button
  without a server round trip. Both buttons now say when they do nothing: no `ENC(...)` on the
  current line, or a value the server refuses or cannot decrypt. Loading a file or switching to
  visual mode warns how many values stayed encrypted (not in the saved file, or encrypted with
  another secret) instead of silently showing their envelope.
### Fixed (development)

- **`jest --coverage` ran again.** The global `minimatch` 3.1.4 resolution was forced onto consumers
  that need 9.x/10.x, so every suite failed under coverage. It is now pinned per consumer, each on a
  patched release of its own major.
- `coverage/` is no longer tracked, and the Cypress project lints clean.
