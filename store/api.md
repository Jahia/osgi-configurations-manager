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

## Export and import archives

The API operations are the mutations `exportArchive(names, password)`,
`previewArchiveImport(archive, password)` and `importArchive(archive, password, names)`, under
`osgiConfigManager`, with the archive as base64.
