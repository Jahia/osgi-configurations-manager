package org.jahia.modules.osgiconfigmanager.admin;

import org.osgi.framework.Bundle;
import org.osgi.framework.BundleContext;
import org.osgi.framework.Constants;
import org.osgi.framework.FrameworkUtil;
import org.osgi.framework.ServiceReference;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.cm.ConfigurationAdmin;
import org.osgi.service.cm.ManagedServiceFactory;
import org.osgi.service.component.runtime.ServiceComponentRuntime;
import org.osgi.service.metatype.annotations.Designate;
import org.osgi.service.metatype.AttributeDefinition;
import org.osgi.service.metatype.MetaTypeInformation;
import org.osgi.service.metatype.MetaTypeService;
import org.osgi.service.metatype.ObjectClassDefinition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.File;
import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.*;
import java.util.function.Consumer;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Service to manage OSGi configuration files in karaf/etc
 */
// Immediate: its activation applies cryptoSecret, which the ConfigurationPlugin needs from the start.
@Component(service = OsgiConfigService.class, configurationPid = OsgiConfigService.SELF_CONFIG_PID, immediate = true)
@Designate(ocd = OsgiConfigService.Config.class)
public class OsgiConfigService {

    private static final Logger LOGGER = LoggerFactory.getLogger(OsgiConfigService.class);
    static final Set<String> SUPPORTED_CONFIG_EXTENSIONS = Set.of(".cfg", ".cfg.disabled", ".yml", ".yml.disabled");
    static final String DEFAULT_FACTORY_FILE_EXTENSION = ".cfg";
    private static final String FACTORY_IDENTIFIER_PATTERN = "^[A-Za-z0-9._-]+$";
    private static final String KEY_CREATED = "created";
    private static final String KEY_CONFIG_STATE = "configState";
    private static final String KEY_FILENAME = "filename";
    private static final String KEY_PROPERTIES = "properties";
    /** The content map's key for a file's text as written, the archive import included. */
    static final String KEY_RAW_CONTENT = "rawContent";
    private static final String CONFIG_STATE_MODULE = "MODULE";
    private static final String CONFIG_STATE_MODULE_DEFAULT = "MODULE_DEFAULT";
    private static final String CONFIG_STATE_USER = "USER";
    static final String DISABLED_SUFFIX = ".disabled";
    private static final String DEFAULT_CONFIGURATION_COMMENT = "# default configuration, can be edited";
    private static final String DEFAULT_CONFIGURATION_PREFIX = "# default configuration";
    private static final String DO_NOT_EDIT_PREFIX = "# do not edit";
    private static final String METATYPE_PID_NOT_FOUND_LOG = "Metatype PID {} not found in bundle {}";
    private static final String INVALID_FILENAME_MESSAGE = "Invalid configuration filename: ";
    private static final String ACTION_CREATE = "Create";
    private static final String ACTION_ACCESS = "Access";
    // Not a credential (Sonar java:S2068): the comment line written above a Password attribute in a
    // new file, telling the operator to keep its value encrypted.
    static final String PASSWORD_HINT_PREFIX = "# ";
    static final String PASSWORD_HINT_SUFFIX = " is a secret: keep it encrypted (ENC(...)), use the Encrypted checkbox of the visual editor";

    /**
     * The manager's own passphrase. It is what {@code ENC(...)} values are encrypted with, so it is
     * the one Password attribute that must NOT be encrypted: there would be nothing left to decrypt
     * it with, and the plugin skips this PID on purpose. Stored as {@code ENC(...)}, the literal
     * envelope would silently become the passphrase.
     */
    static final String CRYPTO_SECRET_KEY = "cryptoSecret";
    static final String PASSPHRASE_HINT_SUFFIX = " is the encryption passphrase itself: keep it in clear text here,"
            + " do NOT tick Encrypted for it (the file is protected by its permissions)";
    static final String CRYPTO_SECRET_ENCRYPTED_MESSAGE = "Save denied: " + CRYPTO_SECRET_KEY
            + " is the passphrase that ENC(...) values are encrypted with, so it cannot itself be stored as ENC(...)."
            + " Untick Encrypted for this property and save again.";
    private static final Pattern ENCRYPTED_PASSPHRASE_LINE =
            Pattern.compile("(?m)^\\s*" + CRYPTO_SECRET_KEY + "\\s*[=:]\\s*ENC\\(");
    private File karafEtcDir;
    // Filtering state lives behind ConfigFileFilter, which publishes it as ONE immutable snapshot.
    // These were five separate mutable fields assigned one by one in updateConfig, none volatile:
    // a request thread could observe the new whitelist with the old blacklist and apply the wrong
    // rule set entirely, which for a security filter means exposing a file meant to be hidden.
    private final ConfigFileFilter fileFilter = new ConfigFileFilter(SELF_CONFIG_PID);
    private MetaTypeService metaTypeService;

    static final String SELF_CONFIG_PID = "org.jahia.modules.osgiconfigmanager";
    private static final Pattern LEGACY_FACTORY_INSTANCE_OF_SELF = Pattern.compile(
            Pattern.quote(SELF_CONFIG_PID) + "\\.[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final String SELF_CONFIG = SELF_CONFIG_PID + ".cfg";

    @org.osgi.service.metatype.annotations.ObjectClassDefinition(
            name = "OSGi Configurations Manager",
            description = "Controls the visibility and editability of OSGi configuration files exposed by this module."
    )
    public @interface Config {
        @org.osgi.service.metatype.annotations.AttributeDefinition(
                name = "Blacklisted files",
                description = "Comma-separated configuration filenames to hide and block. Ignored when a white list is defined.",
                required = false
        )
        String filteredFiles() default "";

        @org.osgi.service.metatype.annotations.AttributeDefinition(
                name = "Whitelisted files",
                description = "Comma-separated configuration filenames to exclusively expose. When defined, only these files remain visible and editable.",
                required = false
        )
        String allowedFiles() default "";

        @org.osgi.service.metatype.annotations.AttributeDefinition(
                name = "Enable visual formatting controls",
                description = "Shows the visual editor controls for comments and empty lines. When disabled, the visual editor hides comments and empty lines by default.",
                required = false
        )
        boolean visualFormattingControlsEnabled() default false;

        @org.osgi.service.metatype.annotations.AttributeDefinition(
                name = "Encryption secret",
                description = "Passphrase used to derive the encryption key for NEW ENC(...) values. "
                        + "Leave empty to auto-generate and persist a per-instance random secret. "
                        + "Never uses a hardcoded default. Legacy values remain decryptable regardless.",
                required = false,
                type = org.osgi.service.metatype.annotations.AttributeType.PASSWORD
        )
        String cryptoSecret() default "";
    }

    private static final class MetatypeCollectionContext {
        private final List<Map<String, Object>> metatypes;
        private final Set<String> seenPids;
        private final String localeCode;
        private final Set<String> factoryCapablePids;

        private MetatypeCollectionContext(List<Map<String, Object>> metatypes, Set<String> seenPids,
                                          String localeCode, Set<String> factoryCapablePids) {
            this.metatypes = metatypes;
            this.seenPids = seenPids;
            this.localeCode = localeCode;
            this.factoryCapablePids = factoryCapablePids;
        }
    }

    public OsgiConfigService() {
        String etcPath = System.getProperty("karaf.etc");
        if (etcPath != null && !etcPath.isEmpty()) {
            karafEtcDir = new File(etcPath);
        } else {
            LOGGER.error("System property 'karaf.etc' not found!");
        }
    }

    @Reference(service = MetaTypeService.class, cardinality = ReferenceCardinality.OPTIONAL)
    public void setMetaTypeService(MetaTypeService metaTypeService) {
        this.metaTypeService = metaTypeService;
    }

    public void unsetMetaTypeService(MetaTypeService metaTypeService) {
        if (this.metaTypeService == metaTypeService) {
            this.metaTypeService = null;
        }
    }

    @org.osgi.service.component.annotations.Activate
    @org.osgi.service.component.annotations.Modified
    public void updateConfig(Map<String, Object> properties) {
        fileFilter.update(properties);

        if (properties != null && properties.get(CRYPTO_SECRET_KEY) != null) {
            String secret = String.valueOf(properties.get(CRYPTO_SECRET_KEY));
            if (isEncryptedValue(secret)) {
                // The plugin never processes this PID, so the literal ENC(...) envelope would become
                // the passphrase: every value would then be encrypted with a key nobody chose, and
                // the envelope itself is undecryptable (it was encrypted with the previous key).
                // Refuse it loudly and keep the generated per-instance secret.
                LOGGER.error("[AUDIT] {} in {} is stored as ENC(...). The passphrase is the key itself and cannot be"
                        + " encrypted; it is IGNORED and the generated per-instance secret is used. Store it in clear text.",
                        CRYPTO_SECRET_KEY, SELF_CONFIG);
                CryptoEngine.configureSecret(null);
            } else {
                CryptoEngine.configureSecret(secret.isEmpty() ? null : secret.toCharArray());
            }
        }

        LOGGER.info("Updated blacklist: {}", fileFilter.blacklist());
        LOGGER.info("Updated blacklist wildcard count: {}", fileFilter.blacklistWildcardCount());
        LOGGER.info("Updated whitelist: {}", fileFilter.whitelist());
        LOGGER.info("Updated whitelist wildcard count: {}", fileFilter.whitelistWildcardCount());
        LOGGER.info("Updated visual formatting controls flag: {}", fileFilter.isVisualFormattingControlsEnabled());
    }

    public Map<String, Object> getUiConfig() {
        Map<String, Object> uiConfig = new LinkedHashMap<>();
        uiConfig.put("visualFormattingControlsEnabled", fileFilter.isVisualFormattingControlsEnabled());
        return uiConfig;
    }

    /**
     * List all .cfg and .yml files (including disabled ones)
     */
    public List<Map<String, Object>> listFiles() {
        return listFiles(true);
    }

    public List<Map<String, Object>> listFiles(boolean isRootUser) {
        if (karafEtcDir == null) {
            String karafEtc = System.getProperty("karaf.etc");
            LOGGER.error("karafEtcDir is null. System property 'karaf.etc' was: {}", karafEtc);
            return Collections.emptyList();
        }
        if (!karafEtcDir.exists()) {
            LOGGER.error("karafEtcDir does not exist: {}", karafEtcDir.getAbsolutePath());
            return Collections.emptyList();
        }

        LOGGER.info("Listing configuration files from: {}", karafEtcDir.getAbsolutePath());

        File[] files = karafEtcDir.listFiles((dir, name) -> {
            String lowercaseName = name.toLowerCase();
            boolean isConfig = (lowercaseName.endsWith(".cfg") || lowercaseName.endsWith(".yml") ||
                    lowercaseName.endsWith(".cfg.disabled") || lowercaseName.endsWith(".yml.disabled"));
            return isConfig && isFilenameAllowed(name, isRootUser);
        });

        if (files == null) {
            LOGGER.warn("listFiles returned null (IO error or not a directory?)");
            return Collections.emptyList();
        }

        LOGGER.info("Found {} configuration files.", files.length);

        return Arrays.stream(files)
                .sorted(Comparator.comparing(File::getName))
                .map(f -> {
                    Map<String, Object> map = new LinkedHashMap<>();
                    map.put("name", f.getName());
                    map.put("path", f.getAbsolutePath());
                    map.put("enabled", !f.getName().endsWith(DISABLED_SUFFIX));
                    map.put("type", getFileType(f.getName()));
                    map.put(KEY_CONFIG_STATE, readConfigStateSafely(f.toPath()));
                    return map;
                })
                .collect(Collectors.toList());
    }

    /**
     * Filter the listing on file NAME or file CONTENT, case-insensitively. Matching on content
     * means reading each candidate; a file that cannot be read is skipped rather than failing the
     * whole search. An empty search is the plain listing.
     */
    public List<Map<String, Object>> searchFiles(String search, Locale locale, boolean isRootUser) {
        List<Map<String, Object>> allFiles = listFiles(isRootUser);
        if (search == null || search.isEmpty()) {
            return allFiles;
        }
        LOGGER.debug("Deep Search: Requested search for term '{}'", search);
        String lowerSearch = search.toLowerCase(Locale.ROOT);
        List<Map<String, Object>> filteredFiles = new ArrayList<>();

        for (Map<String, Object> file : allFiles) {
            String name = (String) file.get("name");
            try {
                String raw = (String) readFile(name, locale, isRootUser).get(KEY_RAW_CONTENT);
                boolean nameMatch = name.toLowerCase(Locale.ROOT).contains(lowerSearch);
                boolean contentMatch = raw != null && raw.toLowerCase(Locale.ROOT).contains(lowerSearch);
                if (nameMatch || contentMatch) {
                    filteredFiles.add(file);
                }
            } catch (Exception e) {
                LOGGER.warn("Deep Search: Failed to read file {} during search", name, e);
            }
        }
        LOGGER.debug("Deep Search: Found {} matching files", filteredFiles.size());
        return filteredFiles;
    }

    public List<Map<String, Object>> listAvailableMetatypeConfigurations(Locale locale) {
        return listAvailableMetatypeConfigurations(locale, true);
    }

    public List<Map<String, Object>> listAvailableMetatypeConfigurations(Locale locale, boolean isRootUser) {
        MetaTypeService currentMetaTypeService = this.metaTypeService;
        if (currentMetaTypeService == null) {
            return Collections.emptyList();
        }

        BundleContext bundleContext = getBundleContext();
        if (bundleContext == null) {
            return Collections.emptyList();
        }

        String localeCode = locale != null ? locale.toString() : null;
        Bundle[] bundles = bundleContext.getBundles();
        if (bundles == null) {
            return Collections.emptyList();
        }

        List<Map<String, Object>> metatypes = new ArrayList<>();
        Set<String> seenPids = new HashSet<>();
        MetatypeCollectionContext context = new MetatypeCollectionContext(
                metatypes,
                seenPids,
                localeCode,
                getManagedServiceFactoryPids(bundleContext)
        );

        forEachInspectableBundle(currentMetaTypeService, bundles, bundle -> {
            try {
                MetaTypeInformation metaTypeInformation = currentMetaTypeService.getMetaTypeInformation(bundle);
                if (metaTypeInformation != null) {
                    appendMetatypeDefinitions(context, bundle, metaTypeInformation, metaTypeInformation.getPids(), false, isRootUser);
                    appendMetatypeDefinitions(context, bundle, metaTypeInformation, metaTypeInformation.getFactoryPids(), true, isRootUser);
                }
            } catch (Exception e) {
                LOGGER.debug("Unable to inspect metatype information for bundle {}", bundle.getSymbolicName(), e);
            }
        });

        metatypes.sort(Comparator
                .comparing((Map<String, Object> definition) -> Boolean.TRUE.equals(definition.get("factory")))
                .thenComparing((Map<String, Object> definition) -> String.valueOf(definition.getOrDefault(KEY_CREATED, false)))
                .thenComparing(definition -> String.valueOf(definition.getOrDefault("name", definition.get("pid"))), String.CASE_INSENSITIVE_ORDER)
                .thenComparing(definition -> String.valueOf(definition.get("pid")), String.CASE_INSENSITIVE_ORDER));

        return metatypes;
    }

    private void appendMetatypeDefinitions(MetatypeCollectionContext context, Bundle bundle,
                                           MetaTypeInformation metaTypeInformation, String[] pids, boolean factory,
                                           boolean isRootUser) {
        if (pids == null) {
            return;
        }

        for (String pid : pids) {
            appendMetatypeDefinition(context, bundle, metaTypeInformation, pid, factory, isRootUser);
        }
    }

    private void appendMetatypeDefinition(MetatypeCollectionContext context, Bundle bundle,
                                          MetaTypeInformation metaTypeInformation, String pid, boolean factory,
                                          boolean isRootUser) {
        boolean effectiveFactory = factory || context.factoryCapablePids.contains(pid);
        if (!shouldProcessMetatypePid(context, pid, effectiveFactory)) {
            return;
        }

        String suggestedFilename = effectiveFactory ? buildFactoryFilenamePattern(pid) : pid + DEFAULT_FACTORY_FILE_EXTENSION;
        if (isBlockedSimpleMetatype(pid, suggestedFilename, effectiveFactory, isRootUser)) {
            return;
        }

        try {
            ObjectClassDefinition objectClassDefinition = metaTypeInformation.getObjectClassDefinition(pid, context.localeCode);
            if (objectClassDefinition == null) {
                return;
            }

            Map<String, Object> definition = toMetaTypeMap(pid, objectClassDefinition);
            definition.put(KEY_FILENAME, suggestedFilename);
            definition.put("bundleName", getBundleDisplayName(bundle));
            definition.put("bundleSymbolicName", bundle.getSymbolicName());
            definition.put("factory", effectiveFactory);
            if (effectiveFactory) {
                List<Map<String, Object>> instances = getFactoryInstances(pid, isRootUser);
                definition.put("instances", instances);
                definition.put("instanceCount", instances.size());
                definition.put(KEY_CREATED, !instances.isEmpty());
            } else {
                definition.put(KEY_CREATED, hasExistingConfigurationFile(pid));
            }
            context.metatypes.add(definition);
        } catch (IllegalArgumentException e) {
            LOGGER.debug(METATYPE_PID_NOT_FOUND_LOG, pid, bundle.getSymbolicName());
        } catch (Exception e) {
            LOGGER.debug("Unable to list metatype PID {} from bundle {}", pid, bundle.getSymbolicName(), e);
        }
    }

    private boolean shouldProcessMetatypePid(MetatypeCollectionContext context, String pid, boolean effectiveFactory) {
        if (pid == null || pid.isEmpty()) {
            return false;
        }

        String key = (effectiveFactory ? "factory:" : "pid:") + pid;
        return context.seenPids.add(key);
    }

    private boolean isBlockedSimpleMetatype(String pid, String suggestedFilename, boolean effectiveFactory, boolean isRootUser) {
        if (isSelfConfigurationPid(pid)) {
            return !isRootUser;
        }
        if (!fileFilter.hasActiveWhitelist()) {
            return !effectiveFactory && fileFilter.isBlacklisted(suggestedFilename);
        }
        if (effectiveFactory) {
            return !hasWhitelistedFactoryCandidate(pid);
        }
        return !isFilenameAllowed(suggestedFilename, isRootUser);
    }

    private Set<String> getManagedServiceFactoryPids(BundleContext bundleContext) {
        if (bundleContext == null) {
            return Collections.emptySet();
        }

        Set<String> pids = new HashSet<>();
        try {
            Collection<ServiceReference<ManagedServiceFactory>> references = bundleContext.getServiceReferences(ManagedServiceFactory.class, null);
            if (references == null) {
                return Collections.emptySet();
            }

            for (ServiceReference<ManagedServiceFactory> reference : references) {
                Object servicePid = reference.getProperty(Constants.SERVICE_PID);
                if (servicePid instanceof String) {
                    pids.add((String) servicePid);
                } else if (servicePid instanceof String[]) {
                    pids.addAll(Arrays.asList((String[]) servicePid));
                } else if (servicePid instanceof Collection<?>) {
                    ((Collection<?>) servicePid).stream()
                            .filter(String.class::isInstance)
                            .map(String.class::cast)
                            .forEach(pids::add);
                }
            }
        } catch (Exception e) {
            LOGGER.debug("Unable to inspect ManagedServiceFactory registrations", e);
        }

        return pids;
    }

    // Any case: the listing admits Foo.CFG and Foo.YML (isSupportedConfigFilename), and a
    // case-sensitive test read Foo.YML as no type at all, so the editor showed it empty.
    private String getFileType(String filename) {
        String lowercaseName = filename.toLowerCase(Locale.ROOT);
        if (lowercaseName.endsWith(".cfg") || lowercaseName.endsWith(".cfg" + DISABLED_SUFFIX))
            return "cfg";
        if (lowercaseName.endsWith(".yml") || lowercaseName.endsWith(".yml" + DISABLED_SUFFIX))
            return "yml";
        return "unknown";
    }

    public Map<String, Object> readFile(String filename) throws IOException {
        return readFile(filename, null, true);
    }

    public Map<String, Object> readFile(String filename, Locale locale) throws IOException {
        return readFile(filename, locale, true);
    }

    public Map<String, Object> readFile(String filename, Locale locale, boolean isRootUser) throws IOException {
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, ACTION_ACCESS);

        Path filePath = resolveConfigPath(safeFilename);
        if (!Files.exists(filePath)) {
            throw new ConfigNotFoundException("File not found: " + safeFilename);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        String type = getFileType(safeFilename);
        result.put(KEY_CONFIG_STATE, detectConfigState(filePath));

        // Always read raw content for Monaco Support
        String rawContent = Files.readString(filePath, StandardCharsets.UTF_8);
        result.put(KEY_RAW_CONTENT, rawContent);

        enrichWithMetatype(result, safeFilename, type, locale);

        if ("cfg".equals(type)) {
            result.put(KEY_PROPERTIES, ConfigFileCodec.readCfgProperties(filePath));
        } else if ("yml".equals(type)) {
            result.put(KEY_PROPERTIES, readYamlProperties(filePath));
        }
        return result;
    }

    /**
     * The bundles that use the configuration of {@code filename}: bound to it, Declarative Services
     * components taking it, ManagedService(Factory) registrations, and the Metatype provider.
     * Read-only, and behind the same authorization as {@link #readFile(String, Locale, boolean)}.
     * See {@link ConfigurationUsageLookup} for the entries' shape.
     */
    public List<Map<String, Object>> findBundleUsage(String filename, boolean isRootUser) throws IOException {
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, ACTION_ACCESS);

        Path filePath = resolveConfigPath(safeFilename);
        if (!Files.exists(filePath)) {
            throw new ConfigNotFoundException("File not found: " + safeFilename);
        }
        return bundleUsageOfName(safeFilename, isRootUser);
    }

    /**
     * {@link #findBundleUsage} for a file that may not exist yet, for the import preview of the
     * export archive: the bundles that would use the configuration this name stands for. The name
     * and the PID it resolves to are authorized as for an existing file.
     */
    List<Map<String, Object>> bundleUsageOfName(String filename, boolean isRootUser) throws IOException {
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, ACTION_ACCESS);

        BundleContext bundleContext = getBundleContext();
        if (bundleContext == null) {
            // Outside a framework the PID still comes from the name, and is still authorized.
            ensureResolvedPidAllowed(safeFilename, new ConfigurationUsageLookup(null, null, null, null)
                    .resolveTarget(safeFilename, normalizeConfigFilename(safeFilename)), isRootUser);
            return Collections.emptyList();
        }
        // Looked up per call rather than referenced: a reference would tie this component's
        // lifecycle, which carries the encryption secret, to services only this read needs.
        ServiceReference<ConfigurationAdmin> configurationAdminReference = bundleContext.getServiceReference(ConfigurationAdmin.class);
        ServiceReference<ServiceComponentRuntime> runtimeReference = bundleContext.getServiceReference(ServiceComponentRuntime.class);
        ConfigurationAdmin configurationAdmin = configurationAdminReference == null ? null
                : bundleContext.getService(configurationAdminReference);
        ServiceComponentRuntime runtime = null;
        try {
            runtime = runtimeReference == null ? null : bundleContext.getService(runtimeReference);
            ConfigurationUsageLookup lookup =
                    new ConfigurationUsageLookup(bundleContext, configurationAdmin, runtime, metaTypeService);
            ConfigurationUsageLookup.Target target = lookup.resolveTarget(safeFilename, normalizeConfigFilename(safeFilename));
            ensureResolvedPidAllowed(safeFilename, target, isRootUser);
            return lookup.find(target);
        } finally {
            // Only what was obtained: ungetService on a reference this context holds no use of is wrong.
            if (configurationAdmin != null) {
                bundleContext.ungetService(configurationAdminReference);
            }
            if (runtime != null) {
                bundleContext.ungetService(runtimeReference);
            }
        }
    }

    /**
     * The file name is authorized, but the PID it resolves to is what the lookup reports on, and the
     * two can disagree: Configuration Admin answers with the PID it loaded the file under, which the
     * name does not have to spell. (The filter now refuses by itself the factory file of a PID a
     * wildcard rule hides, {@code org.acme.secret-x.cfg} under {@code org.acme.secret.*}; this check
     * stays as the one made on the resolved PID.) The resolved PID and factory PID are refused, as
     * an unauthorized read, when the file filter would refuse their own file, the manager's own PID
     * included (root keeps that one, as for reads).
     *
     * <p>Under a white list the file itself was granted by name, and the white list stays exact on
     * purpose: the factory PID of a granted instance is not refused for being absent from it. Only
     * the manager's own PID is still checked then.
     */
    private void ensureResolvedPidAllowed(String filename, ConfigurationUsageLookup.Target target, boolean isRootUser)
            throws ConfigAccessDeniedException {
        for (String pid : new String[] {target.pid, target.factoryPid}) {
            if (pid == null) {
                continue;
            }
            String pidFile = pid + DEFAULT_FACTORY_FILE_EXTENSION;
            boolean refused = ConfigFileFilter.isConfigurationFileOf(SELF_CONFIG_PID, pidFile)
                    ? !isRootUser
                    : !fileFilter.hasActiveWhitelist() && !isFilenameAllowed(pidFile, isRootUser);
            if (refused) {
                // The message of an unauthorized read, which does not say the PID was the reason.
                throw new ConfigAccessDeniedException("Access denied: " + filename + " is blacklisted or reserved.");
            }
        }
    }

    /**
     * Seals the given files into one archive with {@code password}: each file as stored, its
     * {@code ENC(...)} values in clear beside it, and the bundles that use it. See {@link ConfigArchive}.
     * Each file is authorized as a read; the manager's own configuration is refused.
     */
    public Map<String, Object> exportArchive(List<String> names, char[] password, boolean isRootUser) throws IOException {
        return new ConfigArchive(this).export(names, password, isRootUser);
    }

    /** What importing the archive would do here, file by file, with the version comparison. Writes nothing. */
    public Map<String, Object> previewArchiveImport(String archive, char[] password, boolean isRootUser) throws IOException {
        return new ConfigArchive(this).preview(archive, password, isRootUser);
    }

    /** Writes the chosen files of the archive, each authorized as a save, its secrets encrypted for it here. */
    public Map<String, Object> importArchive(String archive, char[] password, List<String> names, boolean isRootUser) throws IOException {
        return new ConfigArchive(this).importFiles(archive, password, names, isRootUser);
    }

    private String getConfigurationPid(String filename) {
        return normalizeConfigFilename(filename);
    }

    private void enrichWithMetatype(Map<String, Object> result, String filename, String type, Locale locale) {
        if (!"cfg".equals(type) && !"yml".equals(type)) {
            return;
        }

        String pid = resolveMetatypePid(filename, locale);
        result.put("pid", pid);

        Map<String, Object> metaTypeDefinition = getMetaTypeDefinition(pid, locale);
        if (metaTypeDefinition != null) {
            result.put("metatype", metaTypeDefinition);
        }
    }


    // package-private seam for unit testing (SUPPORT-646); the logic lives in ConfigFileCodec
    Map<String, String> parseCfgLine(String line) {
        return ConfigFileCodec.parseCfgLine(line);
    }


    // package-private seam for unit testing (SUPPORT-646); the logic lives in ConfigFileCodec
    Object readYamlProperties(Path filePath) throws IOException {
        return ConfigFileCodec.readYamlProperties(filePath);
    }

    private String resolveMetatypePid(String filename, Locale locale) {
        String normalizedPid = getConfigurationPid(filename);
        if (normalizedPid == null || normalizedPid.isEmpty()) {
            return normalizedPid;
        }

        if (getMetaTypeDefinition(normalizedPid, locale) != null) {
            return normalizedPid;
        }

        String factoryPid = findFactoryPidForInstance(normalizedPid);
        return factoryPid != null ? factoryPid : normalizedPid;
    }

    private String findFactoryPidForInstance(String normalizedConfigurationName) {
        MetaTypeService currentMetaTypeService = this.metaTypeService;
        if (currentMetaTypeService == null || normalizedConfigurationName == null || normalizedConfigurationName.isEmpty()) {
            return null;
        }

        BundleContext bundleContext = getBundleContext();
        if (bundleContext == null) {
            return null;
        }

        Set<String> factoryCapablePids = getManagedServiceFactoryPids(bundleContext);
        Bundle[] bundles = bundleContext.getBundles();
        if (bundles == null) {
            return null;
        }

        String bestMatch = null;
        Set<String> seenFactoryPids = new HashSet<>();

        for (Bundle bundle : bundles) {
            if (isInspectableBundle(bundle)) {
                bestMatch = findFactoryPidForInstance(bundle, currentMetaTypeService, normalizedConfigurationName,
                        factoryCapablePids, seenFactoryPids, bestMatch);
            }
        }

        return bestMatch;
    }

    private String findFactoryPidForInstance(Bundle bundle, MetaTypeService currentMetaTypeService,
                                             String normalizedConfigurationName, Set<String> factoryCapablePids,
                                             Set<String> seenFactoryPids, String currentBestMatch) {
        try {
            MetaTypeInformation metaTypeInformation = currentMetaTypeService.getMetaTypeInformation(bundle);
            if (metaTypeInformation == null) {
                return currentBestMatch;
            }

            String bestMatch = findBestFactoryPidMatch(
                    normalizedConfigurationName,
                    metaTypeInformation.getPids(),
                    false,
                    factoryCapablePids,
                    seenFactoryPids,
                    currentBestMatch
            );
            return findBestFactoryPidMatch(
                    normalizedConfigurationName,
                    metaTypeInformation.getFactoryPids(),
                    true,
                    factoryCapablePids,
                    seenFactoryPids,
                    bestMatch
            );
        } catch (Exception e) {
            LOGGER.debug("Unable to inspect metatype information for bundle {}", bundle.getSymbolicName(), e);
            return currentBestMatch;
        }
    }

    // package-private seam for unit testing (SUPPORT-646)
    String findBestFactoryPidMatch(String normalizedConfigurationName, String[] pids,
                                           boolean declaredFactory, Set<String> factoryCapablePids, Set<String> seenFactoryPids,
                                           String currentBestMatch) {
        if (pids == null) {
            return currentBestMatch;
        }

        String bestMatch = currentBestMatch;
        for (String pid : pids) {
            if (isFactoryPidMatch(normalizedConfigurationName, pid, declaredFactory, factoryCapablePids, seenFactoryPids)
                    && (bestMatch == null || pid.length() > bestMatch.length())) {
                bestMatch = pid;
            }
        }

        return bestMatch;
    }

    private boolean isFactoryPidMatch(String normalizedConfigurationName, String pid, boolean declaredFactory,
                                      Set<String> factoryCapablePids, Set<String> seenFactoryPids) {
        if (pid == null || pid.isEmpty() || !seenFactoryPids.add(pid)) {
            return false;
        }

        boolean effectiveFactory = declaredFactory || factoryCapablePids.contains(pid);
        String prefix = pid + "-";
        return effectiveFactory
                && normalizedConfigurationName.startsWith(prefix)
                && normalizedConfigurationName.length() > prefix.length();
    }

    private boolean hasExistingConfigurationFile(String pid) {
        if (karafEtcDir == null || pid == null || pid.isEmpty()) {
            return false;
        }

        for (String candidate : getConfigurationFileCandidates(pid)) {
            if (configPathExists(candidate)) {
                return true;
            }
        }

        return false;
    }

    private String[] getConfigurationFileCandidates(String baseName) {
        return SUPPORTED_CONFIG_EXTENSIONS.stream()
                .map(baseName::concat)
                .toArray(String[]::new);
    }

    private List<Map<String, Object>> getFactoryInstances(String factoryPid, boolean isRootUser) {
        if (karafEtcDir == null || factoryPid == null || factoryPid.isEmpty()) {
            return Collections.emptyList();
        }

        String prefix = factoryPid + "-";
        File[] files = karafEtcDir.listFiles((dir, name) -> name.startsWith(prefix) && isSupportedConfigFilename(name) && isFilenameAllowed(name, isRootUser));
        if (files == null || files.length == 0) {
            return Collections.emptyList();
        }

        return Arrays.stream(files)
                .map(file -> toFactoryInstanceMap(factoryPid, file))
                .filter(Objects::nonNull)
                .sorted(Comparator
                        .comparing((Map<String, Object> instance) -> String.valueOf(instance.getOrDefault("identifier", "")), String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(instance -> String.valueOf(instance.getOrDefault(KEY_FILENAME, "")), String.CASE_INSENSITIVE_ORDER))
                .collect(Collectors.toList());
    }

    private Map<String, Object> toFactoryInstanceMap(String factoryPid, File file) {
        String identifier = extractFactoryIdentifier(factoryPid, file.getName());
        if (identifier == null || identifier.isEmpty()) {
            return null;
        }

        Map<String, Object> instance = new LinkedHashMap<>();
        instance.put("identifier", identifier);
        instance.put(KEY_FILENAME, file.getName());
        instance.put("enabled", !file.getName().endsWith(DISABLED_SUFFIX));
        instance.put("type", getFileType(file.getName()));
        return instance;
    }

    private String extractFactoryIdentifier(String factoryPid, String filename) {
        if (factoryPid == null || filename == null) {
            return null;
        }

        String normalizedName = normalizeConfigFilename(filename);
        String prefix = factoryPid + "-";
        if (!normalizedName.startsWith(prefix) || normalizedName.length() <= prefix.length()) {
            return null;
        }

        return normalizedName.substring(prefix.length());
    }

    private boolean hasExistingFactoryInstanceFile(String factoryPid, String identifier) {
        if (karafEtcDir == null || factoryPid == null || factoryPid.isEmpty() || identifier == null || identifier.isEmpty()) {
            return false;
        }

        String baseName = factoryPid + "-" + identifier;
        for (String candidate : getConfigurationFileCandidates(baseName)) {
            if (configPathExists(candidate)) {
                return true;
            }
        }

        return false;
    }

    private String getBundleDisplayName(Bundle bundle) {
        String bundleName = bundle.getHeaders().get(Constants.BUNDLE_NAME);
        if (bundleName != null && !bundleName.trim().isEmpty()) {
            return bundleName;
        }

        return bundle.getSymbolicName();
    }

    private Map<String, Object> getMetaTypeDefinition(String pid, Locale locale) {
        ObjectClassDefinition objectClassDefinition = findObjectClassDefinition(pid, locale);
        return objectClassDefinition != null ? toMetaTypeMap(pid, objectClassDefinition) : null;
    }

    BundleContext getBundleContext() {
        Bundle bundle = FrameworkUtil.getBundle(OsgiConfigService.class);
        return bundle != null ? bundle.getBundleContext() : null;
    }

    private void forEachInspectableBundle(MetaTypeService currentMetaTypeService, Bundle[] bundles, Consumer<Bundle> consumer) {
        if (currentMetaTypeService == null || bundles == null) {
            return;
        }

        for (Bundle bundle : bundles) {
            if (isInspectableBundle(bundle)) {
                consumer.accept(bundle);
            }
        }
    }

    private boolean isInspectableBundle(Bundle bundle) {
        return bundle != null && bundle.getState() >= Bundle.STARTING;
    }

    private Map<String, Object> toMetaTypeMap(String pid, ObjectClassDefinition objectClassDefinition) {
        Map<String, Object> metatype = new LinkedHashMap<>();
        metatype.put("pid", pid);
        metatype.put("name", objectClassDefinition.getName());
        metatype.put("description", objectClassDefinition.getDescription());

        List<Map<String, Object>> properties = new ArrayList<>();
        Set<String> seenAttributeIds = new LinkedHashSet<>();
        appendDistinctAttributeDefinitions(objectClassDefinition.getAttributeDefinitions(ObjectClassDefinition.REQUIRED), seenAttributeIds,
                definition -> properties.add(toAttributeDefinitionMap(definition, false)));
        appendDistinctAttributeDefinitions(objectClassDefinition.getAttributeDefinitions(ObjectClassDefinition.OPTIONAL), seenAttributeIds,
                definition -> properties.add(toAttributeDefinitionMap(definition, true)));
        metatype.put(KEY_PROPERTIES, properties);
        return metatype;
    }

    private Map<String, Object> toAttributeDefinitionMap(AttributeDefinition definition, boolean optional) {
        Map<String, Object> property = new LinkedHashMap<>();
        property.put("id", definition.getID());
        property.put("name", definition.getName());
        property.put("description", definition.getDescription());
        property.put("type", getAttributeTypeName(definition.getType()));
        property.put("cardinality", definition.getCardinality());
        property.put("optional", optional);

        String[] defaultValues = definition.getDefaultValue();
        if (defaultValues != null) {
            property.put("defaultValues", Arrays.asList(defaultValues));
        } else {
            property.put("defaultValues", Collections.emptyList());
        }

        String[] optionValues = definition.getOptionValues();
        String[] optionLabels = definition.getOptionLabels();
        List<Map<String, String>> options = new ArrayList<>();
        if (optionValues != null) {
            for (int i = 0; i < optionValues.length; i++) {
                Map<String, String> option = new LinkedHashMap<>();
                option.put("value", optionValues[i]);
                option.put("label", optionLabels != null && optionLabels.length > i ? optionLabels[i] : optionValues[i]);
                options.add(option);
            }
        }
        property.put("options", options);
        return property;
    }

    private void appendDistinctAttributeDefinitions(AttributeDefinition[] definitions, Set<String> seenAttributeIds,
                                                     Consumer<AttributeDefinition> definitionConsumer) {
        if (definitions == null) {
            return;
        }

        for (AttributeDefinition definition : definitions) {
            if (definition != null) {
                String id = definition.getID();
                if (id != null && !id.isBlank() && seenAttributeIds.add(id)) {
                    definitionConsumer.accept(definition);
                }
            }
        }
    }

    private String getAttributeTypeName(int type) {
        switch (type) {
            case AttributeDefinition.BOOLEAN:
                return "boolean";
            case AttributeDefinition.BYTE:
                return "byte";
            case AttributeDefinition.CHARACTER:
                return "character";
            case AttributeDefinition.DOUBLE:
                return "double";
            case AttributeDefinition.FLOAT:
                return "float";
            case AttributeDefinition.INTEGER:
                return "integer";
            case AttributeDefinition.LONG:
                return "long";
            case AttributeDefinition.SHORT:
                return "short";
            case AttributeDefinition.STRING:
                return "string";
            case AttributeDefinition.PASSWORD:
                return "password";
            default:
                return "string";
        }
    }

    @SuppressWarnings("unchecked")
    public void saveFile(String filename, Map<String, Object> content) throws IOException {
        saveFile(filename, content, true);
    }

    public void saveFile(String filename, Map<String, Object> content, boolean isRootUser) throws IOException {
        // A malformed payload used to reach content.containsKey(...) and throw a NullPointerException,
        // which the action maps to a generic 500 with no usable message. Fail with a clear reason.
        if (content == null) {
            throw new IOException("Save denied: content is required for " + filename);
        }

        // MAX_RAW_CONTENT_BYTES was declared but never enforced, so rawContent of any size was
        // written straight to disk. Check before touching the filesystem, so an oversized payload
        // creates nothing.
        Object rawContent = content.get(KEY_RAW_CONTENT);
        if (rawContent instanceof String
                && ((String) rawContent).getBytes(StandardCharsets.UTF_8).length > MAX_RAW_CONTENT_BYTES) {
            throw new IOException("Save denied: content exceeds the maximum allowed size of "
                    + MAX_RAW_CONTENT_BYTES + " bytes");
        }

        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, "Save");
        rejectEncryptedPassphrase(safeFilename, content);

        Path filePath = resolveConfigPath(safeFilename);

        // Auto-Backup Logic: a transient recovery copy in case the write below fails.
        // It is PURGED on success (SUPPORT-646) — a lingering .bak holds the prior (possibly
        // secret) content, is invisible in the UI and un-filterable by the allow/blacklist.
        Path backupPath = null;
        if (Files.exists(filePath)) {
            try {
                Path candidate = filePath.resolveSibling(filePath.getFileName().toString() + ".bak");
                Files.copy(filePath, candidate, StandardCopyOption.REPLACE_EXISTING);
                backupPath = candidate;
                LOGGER.debug("Created transient backup for {}: {}", safeFilename, candidate.getFileName());
            } catch (IOException e) {
                LOGGER.error("Failed to create backup for " + safeFilename, e);
            }
        }

        try {
            // Universal Raw Content Handling
            // If the frontend sends "rawContent", we trust it completely and write it to
            // disk. This allows the frontend to handle encryption, formatting, and comments.
            if (content.containsKey(KEY_RAW_CONTENT)) {
                ConfigFileCodec.writeRawContent(filePath, (String) content.get(KEY_RAW_CONTENT));
            } else {
                String type = getFileType(safeFilename);
                if ("cfg".equals(type)) {
                    ConfigFileCodec.saveCfgContent(filePath, content.get(KEY_PROPERTIES));
                } else if ("yml".equals(type)) {
                    // YML fallback if no rawContent sent (unlikely given frontend logic, but good
                    // for completeness)
                    ConfigFileCodec.saveYaml(filePath, content.get(KEY_PROPERTIES));
                }
            }
        } catch (IOException e) { // NOSONAR java:S2139 the [AUDIT] line names the recovery backup; the caller translates the rethrown error
            // Write failed: retain the backup so the operator can recover the prior content.
            LOGGER.error("[AUDIT] Save failed for {}; retained recovery backup {}", safeFilename,
                    backupPath == null ? "<none>" : backupPath.getFileName(), e);
            throw e;
        }

        // Success: purge the secret-bearing backup so it never lingers in karaf/etc.
        purgeBackup(backupPath);
    }

    private void purgeBackup(Path backupPath) {
        if (backupPath == null) {
            return;
        }
        try {
            Files.deleteIfExists(backupPath);
        } catch (IOException e) {
            LOGGER.warn("Could not purge transient backup {}", backupPath.getFileName(), e);
        }
    }

    public void toggleFileStatus(String filename) throws IOException {
        toggleFileStatus(filename, true);
    }

    public void toggleFileStatus(String filename, boolean isRootUser) throws IOException {
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, "Toggle");

        Path filePath = resolveConfigPath(safeFilename);
        if (!Files.exists(filePath)) {
            throw new ConfigNotFoundException("File not found: " + safeFilename);
        }

        String newName;
        if (safeFilename.endsWith(DISABLED_SUFFIX)) {
            newName = safeFilename.substring(0, safeFilename.length() - DISABLED_SUFFIX.length());
        } else {
            newName = safeFilename + DISABLED_SUFFIX;
        }

        Path newFilePath = resolveConfigPath(newName);
        if (Files.exists(newFilePath)) {
            throw new ConfigConflictException("Target file already exists: " + newName);
        }

        Files.move(filePath, newFilePath);
    }

    public void deleteFile(String filename) throws IOException {
        deleteFile(filename, true);
    }

    public void deleteFile(String filename, boolean isRootUser) throws IOException {
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, "Delete");

        Path filePath = resolveConfigPath(safeFilename);
        if (Files.exists(filePath)) {
            Files.delete(filePath);
        }
    }

    public void createFile(String filename) throws IOException {
        createFile(filename, true);
    }

    public void createFile(String filename, boolean isRootUser) throws IOException {
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, ACTION_CREATE);

        Path filePath = resolveConfigPath(safeFilename);
        if (Files.exists(filePath)) {
            throw new ConfigConflictException("File already exists: " + safeFilename);
        }
        Files.createFile(filePath);
    }

    public void markAsDefaultConfiguration(String filename) throws IOException {
        markAsDefaultConfiguration(filename, true);
    }

    public void markAsDefaultConfiguration(String filename, boolean isRootUser) throws IOException {
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, "Update");

        Path filePath = resolveConfigPath(safeFilename);
        if (!Files.exists(filePath)) {
            throw new ConfigNotFoundException("File not found: " + safeFilename);
        }

        String configState = detectConfigState(filePath);
        if (CONFIG_STATE_MODULE.equals(configState)) {
            throw new IOException("Module-managed configurations cannot be converted to default configuration from this tool.");
        }
        if (CONFIG_STATE_MODULE_DEFAULT.equals(configState)) {
            return;
        }

        String content = Files.readString(filePath, StandardCharsets.UTF_8);
        String updatedContent = content.isEmpty()
                ? DEFAULT_CONFIGURATION_COMMENT + '\n'
                : DEFAULT_CONFIGURATION_COMMENT + '\n' + content;
        Files.writeString(filePath, updatedContent, StandardCharsets.UTF_8);
    }

    public String createFileFromMetatype(String pid, Locale locale) throws IOException {
        return createFileFromMetatype(pid, locale, true);
    }

    public String createFileFromMetatype(String pid, Locale locale, boolean isRootUser) throws IOException {
        if (pid == null || pid.trim().isEmpty()) {
            throw new IOException("PID is required");
        }

        String trimmedPid = pid.trim();
        ensurePidAllowed(trimmedPid, isRootUser);
        ObjectClassDefinition objectClassDefinition = findObjectClassDefinition(trimmedPid, locale);
        if (objectClassDefinition == null) {
            throw new IOException("No Metatype definition found for PID: " + trimmedPid);
        }

        return createMetatypeFile(trimmedPid + DEFAULT_FACTORY_FILE_EXTENSION,
                buildCfgTemplate(trimmedPid, objectClassDefinition),
                false,
                isRootUser);
    }

    public String createFactoryFileFromMetatype(String factoryPid, String identifier, Locale locale) throws IOException {
        return createFactoryFileFromMetatype(factoryPid, identifier, locale, true);
    }

    public String createFactoryFileFromMetatype(String factoryPid, String identifier, Locale locale, boolean isRootUser) throws IOException {
        if (factoryPid == null || factoryPid.trim().isEmpty()) {
            throw new IOException("Factory PID is required");
        }
        if (identifier == null || identifier.trim().isEmpty()) {
            throw new IOException("Factory identifier is required");
        }

        String trimmedFactoryPid = factoryPid.trim();
        String trimmedIdentifier = identifier.trim();
        validateFactoryIdentifier(trimmedIdentifier);
        ensurePidAllowed(trimmedFactoryPid, isRootUser);

        String filename = trimmedFactoryPid + "-" + trimmedIdentifier + DEFAULT_FACTORY_FILE_EXTENSION;
        ObjectClassDefinition objectClassDefinition = findFactoryObjectClassDefinition(trimmedFactoryPid, locale);
        if (objectClassDefinition == null) {
            throw new IOException("No Metatype factory definition found for PID: " + trimmedFactoryPid);
        }

        ensureFactoryFileCanBeCreated(trimmedFactoryPid, trimmedIdentifier, filename, isRootUser);
        return createMetatypeFile(filename,
                buildCfgTemplate(trimmedFactoryPid, objectClassDefinition, trimmedIdentifier),
                true,
                isRootUser);
    }

    private ObjectClassDefinition findObjectClassDefinition(String pid, Locale locale) {
        return findObjectClassDefinition(pid, locale, false);
    }

    private ObjectClassDefinition findFactoryObjectClassDefinition(String factoryPid, Locale locale) {
        return findObjectClassDefinition(factoryPid, locale, true);
    }

    private ObjectClassDefinition findObjectClassDefinition(String pid, Locale locale, boolean requireFactorySupport) {
        if (!isMetatypeLookupPossible(pid)) {
            return null;
        }

        BundleContext bundleContext = getBundleContext();
        if (bundleContext == null) {
            return null;
        }

        String localeCode = locale != null ? locale.toString() : null;
        Bundle[] bundles = bundleContext.getBundles();
        if (bundles == null) {
            return null;
        }

        MetaTypeLookupContext lookupContext = createLookupContext(localeCode, bundleContext, requireFactorySupport);
        for (Bundle bundle : bundles) {
            ObjectClassDefinition objectClassDefinition = findObjectClassDefinitionInBundle(bundle, pid, lookupContext);
            if (objectClassDefinition != null) {
                return objectClassDefinition;
            }
        }

        return null;
    }

    private boolean isMetatypeLookupPossible(String pid) {
        return this.metaTypeService != null && pid != null && !pid.isEmpty();
    }

    private MetaTypeLookupContext createLookupContext(String localeCode, BundleContext bundleContext, boolean requireFactorySupport) {
        Set<String> factoryCapablePids = requireFactorySupport
                ? getManagedServiceFactoryPids(bundleContext)
                : Collections.emptySet();
        return new MetaTypeLookupContext(this.metaTypeService, localeCode, requireFactorySupport, factoryCapablePids);
    }

    private ObjectClassDefinition findObjectClassDefinitionInBundle(Bundle bundle, String pid, MetaTypeLookupContext lookupContext) {
        if (!isInspectableBundle(bundle)) {
            return null;
        }

        try {
            MetaTypeInformation metaTypeInformation = lookupContext.metaTypeService.getMetaTypeInformation(bundle);
            if (metaTypeInformation == null || !isEligibleMetatypePid(metaTypeInformation, pid,
                    lookupContext.requireFactorySupport, lookupContext.factoryCapablePids)) {
                return null;
            }

            return metaTypeInformation.getObjectClassDefinition(pid, lookupContext.localeCode);
        } catch (IllegalArgumentException e) {
            LOGGER.debug(METATYPE_PID_NOT_FOUND_LOG, pid, bundle.getSymbolicName());
        } catch (Exception e) {
            LOGGER.debug("Unable to read metatype{} for PID {} from bundle {}",
                    lookupContext.requireFactorySupport ? " factory" : "", pid, bundle.getSymbolicName(), e);
        }

        return null;
    }

    private static final class MetaTypeLookupContext {
        private final MetaTypeService metaTypeService;
        private final String localeCode;
        private final boolean requireFactorySupport;
        private final Set<String> factoryCapablePids;

        private MetaTypeLookupContext(MetaTypeService metaTypeService, String localeCode,
                                      boolean requireFactorySupport, Set<String> factoryCapablePids) {
            this.metaTypeService = metaTypeService;
            this.localeCode = localeCode;
            this.requireFactorySupport = requireFactorySupport;
            this.factoryCapablePids = factoryCapablePids;
        }
    }

    private boolean isEligibleMetatypePid(MetaTypeInformation metaTypeInformation, String pid,
                                          boolean requireFactorySupport, Set<String> factoryCapablePids) {
        if (!requireFactorySupport) {
            return true;
        }

        String[] factoryPids = metaTypeInformation.getFactoryPids();
        boolean declaredAsFactory = factoryPids != null && Arrays.stream(factoryPids).anyMatch(pid::equals);
        boolean exposedAsManagedServiceFactory = factoryCapablePids.contains(pid);
        return declaredAsFactory || exposedAsManagedServiceFactory;
    }

    private void ensureFactoryFileCanBeCreated(String factoryPid, String identifier, String filename, boolean isRootUser) throws IOException {
        ensurePidAllowed(factoryPid, isRootUser);
        ensureFilenameAllowed(filename, isRootUser, ACTION_CREATE);
        if (hasExistingFactoryInstanceFile(factoryPid, identifier)) {
            throw new ConfigConflictException("File already exists: " + filename);
        }
    }

    private String createMetatypeFile(String filename, String content, boolean allowDisabledVariant, boolean isRootUser) throws IOException {
        ensureFilenameAllowed(filename, isRootUser, ACTION_CREATE);
        if (allowDisabledVariant) {
            ensureFilenameAllowed(filename + DISABLED_SUFFIX, isRootUser, ACTION_CREATE);
        }

        Path filePath = resolveConfigPath(filename);
        if (Files.exists(filePath)) {
            throw new ConfigConflictException("File already exists: " + filename);
        }

        Files.write(filePath, content.getBytes(StandardCharsets.UTF_8));
        return filename;
    }

    // package-private seam for unit testing (SUPPORT-646)
    Path resolveConfigPath(String filename) throws IOException {
        if (karafEtcDir == null) {
            throw new IOException("karaf.etc directory is not configured");
        }

        String validatedFilename = validateFilename(filename);
        Path etcPath = karafEtcDir.toPath().toAbsolutePath().normalize();
        Path resolvedPath = etcPath.resolve(validatedFilename).normalize();
        if (!resolvedPath.startsWith(etcPath)) {
            throw new IOException(INVALID_FILENAME_MESSAGE + filename);
        }

        return resolvedPath;
    }

    // package-private seam for unit testing (SUPPORT-646)
    String validateFilename(String filename) throws IOException {
        if (filename == null || filename.isBlank()) {
            throw new IOException(INVALID_FILENAME_MESSAGE + filename);
        }

        String trimmedFilename = filename.trim();
        if (trimmedFilename.contains("/") || trimmedFilename.contains("\\") || trimmedFilename.contains("..")) {
            throw new IOException(INVALID_FILENAME_MESSAGE + filename);
        }
        // A line break took the name out of a wildcard blacklist entry ('*' stopped at it) and into
        // the logs as a line of its own. FileInstall loads no such file, so none is a configuration.
        if (trimmedFilename.chars().anyMatch(OsgiConfigService::isControlOrLineSeparator)) {
            throw new IOException(INVALID_FILENAME_MESSAGE + filename);
        }

        try {
            Path candidatePath = Path.of(trimmedFilename).normalize();
            if (candidatePath.isAbsolute() || candidatePath.getNameCount() != 1) {
                throw new IOException(INVALID_FILENAME_MESSAGE + filename);
            }
        } catch (InvalidPathException e) {
            throw new IOException(INVALID_FILENAME_MESSAGE + filename, e);
        }

        if (!isSupportedConfigFilename(trimmedFilename)) {
            throw new IOException(INVALID_FILENAME_MESSAGE + filename);
        }

        return trimmedFilename;
    }

    /** C0, DEL and C1 controls, plus the Unicode line and paragraph separators. */
    private static boolean isControlOrLineSeparator(int character) {
        return Character.isISOControl(character) || character == 0x2028 || character == 0x2029;
    }

    private boolean configPathExists(String filename) {
        try {
            return Files.exists(resolveConfigPath(filename));
        } catch (IOException e) {
            LOGGER.debug("Ignoring invalid configuration filename candidate {}", filename, e);
            return false;
        }
    }

    private String readConfigStateSafely(Path filePath) {
        try {
            return detectConfigState(filePath);
        } catch (IOException e) {
            LOGGER.debug("Unable to determine configuration state for {}", filePath, e);
            return CONFIG_STATE_USER;
        }
    }

    // package-private seam for unit testing (SUPPORT-646)
    String detectConfigState(Path filePath) throws IOException {
        try (Reader reader = Files.newBufferedReader(filePath, StandardCharsets.UTF_8);
             java.io.BufferedReader bufferedReader = new java.io.BufferedReader(reader)) {
            String line;
            while ((line = bufferedReader.readLine()) != null) {
                String normalizedLine = line.trim().toLowerCase(Locale.ROOT);
                if (normalizedLine.startsWith(DO_NOT_EDIT_PREFIX)) {
                    return CONFIG_STATE_MODULE;
                }
                if (normalizedLine.startsWith(DEFAULT_CONFIGURATION_PREFIX)) {
                    return CONFIG_STATE_MODULE_DEFAULT;
                }
            }
        }

        return CONFIG_STATE_USER;
    }

    private String buildCfgTemplate(String pid, ObjectClassDefinition objectClassDefinition) {
        return buildCfgTemplate(pid, objectClassDefinition, null);
    }

    // package-private seam for unit testing
    String buildCfgTemplate(String pid, ObjectClassDefinition objectClassDefinition, String instanceIdentifier) {
        StringBuilder builder = new StringBuilder();
        Set<String> seenAttributeIds = new LinkedHashSet<>();

        appendCommentLine(builder, objectClassDefinition.getName());
        appendCommentLine(builder, "PID: " + pid);
        if (instanceIdentifier != null && !instanceIdentifier.isBlank()) {
            appendCommentLine(builder, "Instance: " + instanceIdentifier.trim());
        }
        appendCommentLine(builder, objectClassDefinition.getDescription());

        builder.append('\n');

        appendDistinctAttributeDefinitions(objectClassDefinition.getAttributeDefinitions(ObjectClassDefinition.REQUIRED), seenAttributeIds,
                definition -> appendTemplateDefinition(pid, builder, definition));
        builder.append('\n');
        appendDistinctAttributeDefinitions(objectClassDefinition.getAttributeDefinitions(ObjectClassDefinition.OPTIONAL), seenAttributeIds,
                definition -> appendTemplateDefinition(pid, builder, definition));
        builder.append('\n');

        return builder.toString();
    }

    private void appendTemplateDefinition(String pid, StringBuilder builder, AttributeDefinition definition) {
        String defaultValue = "";
        String[] defaultValues = definition.getDefaultValue();
        if (defaultValues != null && defaultValues.length > 0) {
            defaultValue = Arrays.stream(defaultValues)
                    .filter(Objects::nonNull)
                    .collect(Collectors.joining(", "));
        }

        if (isEncryptionPassphrase(pid, definition.getID())) {
            // Declared as Password so the editor masks it, but it is the key itself: never encrypt it.
            builder.append(PASSWORD_HINT_PREFIX).append(definition.getID()).append(PASSPHRASE_HINT_SUFFIX).append('\n');
        } else if (definition.getType() == AttributeDefinition.PASSWORD) {
            // A Password attribute is a secret by declaration. The visual editor enables encryption
            // by default when the property is added from the picker; the raw editor cannot, so the
            // template says it in words.
            builder.append(PASSWORD_HINT_PREFIX).append(definition.getID()).append(PASSWORD_HINT_SUFFIX).append('\n');
        }
        builder.append("# ")
                .append(definition.getID())
                .append(" = ")
                .append(defaultValue)
                .append('\n');
    }

    private void appendCommentLine(StringBuilder builder, String text) {
        if (text == null || text.trim().isEmpty()) {
            return;
        }

        String normalizedText = text.replace("\r", "");
        for (String line : normalizedText.split("\n")) {
            if (line.trim().isEmpty()) {
                continue;
            }
            builder.append("# ").append(line.trim()).append('\n');
        }
    }

    private String buildFactoryFilenamePattern(String factoryPid) {
        return factoryPid + "-<id>" + DEFAULT_FACTORY_FILE_EXTENSION;
    }

    // package-private seam for unit testing (SUPPORT-646)
    void validateFactoryIdentifier(String identifier) throws IOException {
        if (identifier.startsWith(".")) {
            throw new IOException("Factory identifier cannot start with '.'");
        }
        if (identifier.contains("/") || identifier.contains("\\") || identifier.contains(":")) {
            throw new IOException("Factory identifier contains invalid path characters");
        }
        if (!identifier.matches(FACTORY_IDENTIFIER_PATTERN)) {
            throw new IOException("Factory identifier must contain only letters, numbers, '.', '_' or '-'");
        }
    }

    static boolean isSupportedConfigFilename(String filename) {
        String lowercaseName = filename.toLowerCase(Locale.ROOT);
        return SUPPORTED_CONFIG_EXTENSIONS.stream().anyMatch(lowercaseName::endsWith);
    }







    // package-private seam for unit testing (SUPPORT-646)
    void ensurePidAllowed(String pid, boolean isRootUser) throws IOException {
        if (isSelfConfigurationPid(pid) && !isRootUser) {
            throw new ConfigAccessDeniedException("Access denied: " + pid + " is reserved for the root user.");
        }
    }

    private void ensureFilenameAllowed(String filename, boolean isRootUser, String action) throws IOException {
        if (!isFilenameAllowed(filename, isRootUser)) {
            String reason = fileFilter.hasActiveWhitelist()
                    ? "is not permitted by the active white list."
                    : "is blacklisted or reserved.";
            throw new ConfigAccessDeniedException(action + " denied: " + filename + " " + reason);
        }
    }

    boolean isFilenameAllowed(String filename, boolean isRootUser) {
        return fileFilter.isFilenameAllowed(filename, isRootUser);
    }

    /** {@link #ensureFilenameAllowed}, for the export archive, which authorizes each file as a read or a save does. */
    void ensureArchiveFileAllowed(String filename, boolean isRootUser, String action) throws IOException {
        ensureFilenameAllowed(filename, isRootUser, action);
    }

    /**
     * The Metatype describing a file's configuration on this instance, singleton or factory, or null.
     * For the export archive's import preview: the keys the target knows and its Password attributes.
     */
    ObjectClassDefinition metatypeForFile(String filename) {
        String pid = resolveMetatypePid(filename, Locale.ENGLISH);
        if (pid == null || pid.isEmpty()) {
            return null;
        }
        ObjectClassDefinition definition = findObjectClassDefinition(pid, Locale.ENGLISH);
        return definition != null ? definition : findFactoryObjectClassDefinition(pid, Locale.ENGLISH);
    }

    boolean hasWhitelistedFactoryCandidate(String factoryPid) {
        return fileFilter.hasWhitelistedFactoryCandidate(factoryPid);
    }

    // package-private seam for unit testing (SUPPORT-646)
    boolean isSelfConfigurationPid(String pid) {
        // The singleton PID and its factory instances: <pid>~<name> (Felix ConfigAdmin R7) or
        // <pid>.<uuid> (older naming). A factory configuration of this PID would activate another
        // instance of this component, and with it another cryptoSecret (SEC-525 variant).
        // The <pid>.<uuid> form only: org.jahia.modules.osgiconfigmanager.probe is another PID.
        return pid != null && (SELF_CONFIG_PID.equals(pid) || pid.startsWith(SELF_CONFIG_PID + "~")
                || LEGACY_FACTORY_INSTANCE_OF_SELF.matcher(pid).matches());
    }

    /** True for the manager's own {@code cryptoSecret}: a Password attribute that must stay in clear text. */
    boolean isEncryptionPassphrase(String pid, String attributeId) {
        return isSelfConfigurationPid(pid) && CRYPTO_SECRET_KEY.equals(attributeId);
    }

    private static boolean isEncryptedValue(Object value) {
        return value instanceof String && ((String) value).startsWith("ENC(");
    }

    /**
     * Refuses to write the manager's own configuration when its {@code cryptoSecret} is wrapped in
     * {@code ENC(...)}. Checked before anything touches the disk, so a refused save leaves the file
     * (or its absence) exactly as it was.
     */
    private void rejectEncryptedPassphrase(String safeFilename, Map<String, Object> content) throws IOException {
        if (!ConfigFileFilter.isConfigurationFileOf(SELF_CONFIG_PID, safeFilename)) {
            return;
        }

        boolean encrypted = false;
        Object rawContent = content.get(KEY_RAW_CONTENT);
        if (rawContent instanceof String) {
            encrypted = ENCRYPTED_PASSPHRASE_LINE.matcher((String) rawContent).find();
        }

        Object properties = content.get(KEY_PROPERTIES);
        if (properties instanceof Map) {
            encrypted |= isEncryptedValue(((Map<?, ?>) properties).get(CRYPTO_SECRET_KEY));
        } else if (properties instanceof List) {
            for (Object entry : (List<?>) properties) {
                if (entry instanceof Map && CRYPTO_SECRET_KEY.equals(((Map<?, ?>) entry).get("key"))) {
                    encrypted |= isEncryptedValue(((Map<?, ?>) entry).get("value"));
                }
            }
        }

        if (encrypted) {
            throw new IOException(CRYPTO_SECRET_ENCRYPTED_MESSAGE);
        }
    }


    @SuppressWarnings("unchecked")

    // SUPPORT-646: an upper bound on client-supplied raw content — a config file has no legitimate
    // reason to exceed this, and the cap prevents an unbounded write into karaf/etc.
    static final int MAX_RAW_CONTENT_BYTES = 5 * 1024 * 1024;

    // The extensions in any case, as the listing admits them; the PID keeps its own case.
    private String normalizeConfigFilename(String filename) {
        String normalizedName = stripSuffixIgnoreCase(filename, DISABLED_SUFFIX);
        for (String extension : new String[] {".cfg", ".yml"}) {
            String stripped = stripSuffixIgnoreCase(normalizedName, extension);
            if (!stripped.equals(normalizedName)) {
                return stripped;
            }
        }
        return normalizedName;
    }

    private static String stripSuffixIgnoreCase(String value, String suffix) {
        return value.regionMatches(true, value.length() - suffix.length(), suffix, 0, suffix.length())
                ? value.substring(0, value.length() - suffix.length())
                : value;
    }

    /**
     * Encrypts a value for the configuration file {@code filename} (SEC-603): the envelope is bound
     * to that configuration and does not decrypt anywhere else. The caller must be allowed on the
     * file, as for reading it.
     */
    public String encryptForFile(String value, String filename, boolean isRootUser) throws IOException {
        if (value == null) {
            return null;
        }
        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, ACTION_ACCESS);
        return "ENC(" + CryptoEngine.encryptBound(value, EnvelopeBinding.ofFile(safeFilename)) + ")";
    }

    /**
     * Decrypt a value that is known to belong to a given configuration file.
     *
     * <p>Decrypting anything handed to it would make the action that
     * exposes it a decryption oracle: a caller holding an {@code ENC(...)} string obtained anywhere
     * else — a backup, a git history, a log, a screenshot — could have it decrypted regardless of
     * whether they are allowed to see the file it came from. The blacklist/whitelist only gates
     * reading files, not decrypting values.
     *
     * <p>This binds the two together. It runs the same authorization path as
     * {@link #readFile(String, java.util.Locale, boolean)} and then requires the ciphertext to
     * actually appear in that file, so a caller can only decrypt what they could already read.
     *
     * <p>SEC-603: that alone was not enough, since the caller may also write such a file and copy
     * into it a value taken from a file hidden from them. The value must also have been made for
     * this configuration: a v3 envelope is bound to it, and an unbound (v2, legacy) one is refused
     * once the migration to v3 has run.
     */
    public String decryptForFile(String filename, String value, boolean isRootUser) throws IOException {
        if (value == null) {
            return null;
        }

        String safeFilename = validateFilename(filename);
        ensureFilenameAllowed(safeFilename, isRootUser, ACTION_ACCESS);

        Path filePath = resolveConfigPath(safeFilename);
        if (!Files.exists(filePath)) {
            throw new ConfigNotFoundException("File not found: " + safeFilename);
        }

        String rawContent = Files.readString(filePath, StandardCharsets.UTF_8);
        if (!rawContent.contains(value)) {
            throw new IOException("Encrypted value does not belong to " + safeFilename);
        }

        return decrypt(value, EnvelopeBinding.ofFile(safeFilename));
    }

    /** Test seam: a value encrypted for {@code filename}, without the authorization of {@link #encryptForFile}. */
    String encrypt(String value, String filename) {
        return "ENC(" + CryptoEngine.encryptBound(value, EnvelopeBinding.ofFile(filename)) + ")";
    }

    /** Test seam: decrypts a value found in {@code filename}, degrading like {@link #decryptForFile}. */
    String decryptIn(String value, String filename) {
        return decrypt(value, EnvelopeBinding.ofFile(filename));
    }

    private String decrypt(String value, String binding) {
        if (value == null)
            return null;
        if (value.startsWith("ENC(") && value.endsWith(")")) {
            String cipherText = value.substring(4, value.length() - 1);
            try {
                return CryptoEngine.decryptBound(cipherText, binding);
            } catch (IllegalStateException e) {
                // Decryption is a READ operation, so degrade gracefully: hand back the value
                // untouched instead of failing the request. The SUPPORT-646 hardening made
                // CryptoEngine.decryptString() throw on an undecryptable payload, which is right
                // for the engine but turned this call site into an opaque 500 — a v2 value
                // encrypted with another instance's secret (a config copied between
                // environments) is undecryptable here by design, not a server fault.
                // Encryption stays fail-closed: a secret must never be persisted in clear.
                LOGGER.warn("Could not decrypt configuration value, returning it unchanged", e);
                return value;
            }
        }
        return value;
    }
}
