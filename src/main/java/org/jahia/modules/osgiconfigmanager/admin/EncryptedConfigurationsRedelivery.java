package org.jahia.modules.osgiconfigmanager.admin;

import org.osgi.framework.InvalidSyntaxException;
import org.osgi.service.cm.Configuration;
import org.osgi.service.cm.ConfigurationAdmin;
import org.osgi.service.cm.ConfigurationPlugin;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.util.Collections;
import java.util.Dictionary;

/**
 * Delivers again, through the decryption plugin, every configuration holding {@code ENC(...)}
 * values, once the plugin is registered.
 *
 * <p>Configuration Admin consults plugins at delivery time only, and Service Component Runtime
 * keeps what it received. A consumer bundle that starts before this one receives its values as
 * stored, and nothing delivers them again when the plugin appears. That is the ordinary case, not
 * an accident: when this bundle is updated, Felix refreshes its dependents and starts them again in
 * bundle id order, and a consumer installed before the manager starts first; the same holds at
 * every restart of the server. The consumer then connects with the {@code ENC(...)} string as its
 * password, and no decryption error is logged because no decryption was attempted.
 *
 * <p>Two lighter ways were tried on a cluster and do not work: {@code Configuration.update()}
 * without arguments leaves the change count as it is, and SCR ignores it; disabling and enabling
 * the consumer components reuses the configuration SCR already holds. What works is what an
 * administrator does when saving the file: an update. Each configuration is written back with its
 * own stored properties, envelopes included, so the file content does not change, while the new
 * change count makes SCR fetch it again, through the plugin.
 */
@Component(immediate = true)
public class EncryptedConfigurationsRedelivery {

    private static final Logger LOGGER = LoggerFactory.getLogger(EncryptedConfigurationsRedelivery.class);

    /** Only for the ordering: this component activates once the plugin is registered. */
    @Reference(target = "(component.name=org.jahia.modules.osgiconfigmanager.admin.EncryptedValuesConfigurationPlugin)")
    private ConfigurationPlugin plugin;

    @Reference
    private ConfigurationAdmin configurationAdmin;

    @Activate
    void activate() {
        // First bind the unbound values to their configuration (once per instance, SEC-603). The
        // rewritten files reach their consumers through FileInstall, so they are not written back
        // below: that would put the old copy back.
        String etc = System.getProperty("karaf.etc");
        EnvelopeMigration.Result migration = EnvelopeMigration.runOnce(
                etc == null || etc.isEmpty() ? null : java.nio.file.Paths.get(etc), OsgiConfigService.SELF_CONFIG_PID);
        int redelivered = redeliver(configurationAdmin, migration.rewrittenFiles);
        if (redelivered > 0) {
            LOGGER.info("[AUDIT] Delivered again {} configuration(s) holding ENC(...) values (stored values unchanged),"
                    + " so their consumers read them decrypted now that the plugin is registered", redelivered);
        }
    }

    /**
     * Writes back, unchanged, each configuration holding an envelope, the manager's own excepted.
     * Returns the number delivered again.
     */
    static int redeliver(ConfigurationAdmin configurationAdmin) {
        return redeliver(configurationAdmin, Collections.emptySet());
    }

    /** As {@link #redeliver(ConfigurationAdmin)}, leaving out the configurations read from {@code skippedFiles}. */
    static int redeliver(ConfigurationAdmin configurationAdmin, java.util.Set<String> skippedFiles) {
        Configuration[] configurations;
        try {
            configurations = configurationAdmin.listConfigurations(null);
        } catch (Exception e) {
            LOGGER.error("Could not list the configurations holding ENC(...) values", e);
            return 0;
        }
        if (configurations == null) {
            return 0;
        }
        int redelivered = 0;
        for (Configuration configuration : configurations) {
            if (redeliverOne(configurationAdmin, configuration, skippedFiles)) {
                redelivered++;
            }
        }
        return redelivered;
    }

    /** Writes back one configuration if it holds an envelope; whether it did. */
    private static boolean redeliverOne(ConfigurationAdmin configurationAdmin, Configuration configuration,
                                        java.util.Set<String> skippedFiles) {
        String pid = configuration.getPid();
        long changeCount = configuration.getChangeCount();
        Dictionary<String, Object> properties = configuration.getProperties();
        if (OsgiConfigService.SELF_CONFIG_PID.equals(pid) || !holdsEnvelope(properties)) {
            return false;
        }
        Object file = properties.get(EnvelopeBinding.FILEINSTALL_FILENAME);
        if (file != null && skippedFiles.contains(fileNameOf(String.valueOf(file)))) {
            return false;
        }
        try {
            // Changed since it was read (FileInstall, an administrator, the cluster): that
            // update was delivered through the plugin already, and writing back the copy read
            // above would revert it, on disk and on the other nodes.
            if (changedSince(configurationAdmin, pid, changeCount)) {
                LOGGER.info("Configuration {} changed while being delivered again; left as is", pid);
                return false;
            }
            // The stored properties themselves (the plugin does not touch getProperties()),
            // felix.fileinstall.filename included so the configuration stays bound to its file.
            configuration.update(properties);
            return true;
        } catch (Exception e) {
            LOGGER.error("Could not deliver configuration {} again through the decryption plugin", pid, e);
            return false;
        }
    }

    private static String fileNameOf(String path) {
        int slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
        return slash >= 0 ? path.substring(slash + 1) : path;
    }

    /** Whether the configuration's change count moved, read again from Configuration Admin. */
    static boolean changedSince(ConfigurationAdmin configurationAdmin, String pid, long changeCount)
            throws IOException, InvalidSyntaxException {
        Configuration[] current = configurationAdmin.listConfigurations("(service.pid=" + escapeFilterValue(pid) + ")");
        return current == null || current.length == 0 || current[0].getChangeCount() != changeCount;
    }

    /** RFC 1960 escaping of a filter value. */
    static String escapeFilterValue(String value) {
        StringBuilder out = new StringBuilder(value.length());
        for (char c : value.toCharArray()) {
            if (c == '\\' || c == '*' || c == '(' || c == ')') {
                out.append('\\');
            }
            out.append(c);
        }
        return out.toString();
    }

    static boolean holdsEnvelope(Dictionary<String, Object> properties) {
        if (properties == null) {
            return false;
        }
        for (Object value : Collections.list(properties.elements())) {
            if (value instanceof String && EncryptedValuesConfigurationPlugin.isEnvelope((String) value)) {
                return true;
            }
            if (value instanceof String[]) {
                for (String element : (String[]) value) {
                    if (EncryptedValuesConfigurationPlugin.isEnvelope(element)) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
}
