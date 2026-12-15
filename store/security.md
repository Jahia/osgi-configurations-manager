## Encryption at a glance

- A property can be encrypted from the editor. It is stored in the `.cfg` or `.yml` file as `ENC(...)`.
- An OSGi `ConfigurationPlugin` hands modules their `ENC(...)` values decrypted, so a consumer needs no crypto code.
- An encrypted value is bound to the configuration it was encrypted for, and to the secret of the instance.
- The value of a secret is masked in the editors and in the review-before-save diff, even when it is stored in clear text.
- Every sensitive action (save, delete, toggle) is logged with the username of the performer.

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
this query (see the **API** tab):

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

## Portability between instances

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

## Encrypted values belong to their configuration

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
