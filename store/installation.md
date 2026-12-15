## Prerequisites

- **Jahia 8.2.2.3 or later** in the 8.2 line. The test suite is run on 8.2.2.3 and 8.2.3.2.
- **jcontent 3.5.0 or later.** Jahia 8.2.2.x ships jcontent 3.2.0, so upgrade jcontent first
  (from the Jahia store). jcontent 3.5.0 to 3.8.x only need Jahia 8.2.1. The module declares
  this dependency, so Jahia does not start it while an older jcontent is installed: the user
  interface needs the Moonstone library a recent jcontent provides.
- **graphql-dxm-provider.** The version Jahia ships is enough: 3.7.0 on 8.2.2.3 is tested.
- The **default** module of Jahia.

## Install the module

Deploy the JAR file of the module (`osgi-configurations-manager-<version>.jar`) to your Jahia
instance.

To build the JAR from the sources, with Java 17:

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 17)
mvn clean install
```

The build writes the JAR file to `target/`.

Once the module is started, open **Jahia Administration** > **Server** >
**OSGi Configurations Manager**.

## Configure before first use

The module works without configuration. Check these points before you use it.

### On a cluster, set `cryptoSecret` before encrypting anything

New values are encrypted with a per-instance secret. It is either set by the operator as
`cryptoSecret` in the configuration of the module, or generated on first use and stored in
`karaf/etc/.osgi-config-manager.secret`. The generated secret file stays local to its node, so
each node would derive a different key. Jahia replicates the `.cfg` of the module to every node,
so a `cryptoSecret` set there reaches every node. `cryptoSecret` stays in clear text in that file:
protect the file with its permissions. The **Security** tab gives the details.

### Choose the files the manager exposes

To hide files from the manager, or to expose an explicit list only, create or edit
`org.jahia.modules.osgiconfigmanager.cfg` in the `karaf/etc` folder:

```properties
# Comma-separated list of filenames or wildcard patterns to hide from the manager
filteredFiles = my-secret-config.cfg, another-file.yml, org.apache.*, jmx.*
```

Only the `root` user sees and edits this configuration. The **Details** tab describes
`filteredFiles`, `allowedFiles` and `visualFormattingControlsEnabled`.

### Upgrading from 1.1.x or earlier

At its first start, the manager binds the values encrypted before 1.2.0 to their configuration.
Modules that decrypt by themselves with `CryptoEngine.decryptString` stop working after that:
move them to the `ConfigurationPlugin` before upgrading. The **Security** tab gives the details.
