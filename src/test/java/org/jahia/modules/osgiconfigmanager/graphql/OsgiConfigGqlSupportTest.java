package org.jahia.modules.osgiconfigmanager.graphql;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.jahia.modules.osgiconfigmanager.admin.ConfigAccessDeniedException;
import org.jahia.modules.osgiconfigmanager.admin.ConfigConflictException;
import org.jahia.modules.osgiconfigmanager.admin.ConfigNotFoundException;
import org.jahia.services.content.JCRNodeWrapper;
import org.jahia.services.content.JCRSessionFactory;
import org.jahia.services.content.JCRSessionWrapper;
import org.jahia.services.usermanager.JahiaUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import javax.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.Locale;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The security core of the GraphQL API: who may call it, which request shapes a mutation accepts,
 * and what an error is allowed to tell the client.
 */
class OsgiConfigGqlSupportTest {

    private JCRSessionFactory factory;
    private JCRSessionWrapper session;
    private JCRNodeWrapper rootNode;
    private JCRNodeWrapper systemSite;
    private JahiaUser user;

    @BeforeEach
    void setUp() throws Exception {
        factory = mock(JCRSessionFactory.class);
        session = mock(JCRSessionWrapper.class);
        rootNode = mock(JCRNodeWrapper.class);
        systemSite = mock(JCRNodeWrapper.class);
        user = mock(JahiaUser.class);

        lenient().when(user.getName()).thenReturn("alice");
        lenient().when(factory.getCurrentUser()).thenReturn(user);
        lenient().when(factory.getCurrentUserSession()).thenReturn(session);
        lenient().when(session.getNode("/")).thenReturn(rootNode);
        lenient().when(session.getNode("/sites/systemsite")).thenReturn(systemSite);
        lenient().when(rootNode.hasPermission("canManageOsgiConfigurations")).thenReturn(true);
        lenient().when(systemSite.hasPermission("admin")).thenReturn(true);
    }

    private static String code(OsgiConfigGqlException e) {
        return (String) e.getExtensions().get("code");
    }

    // ---- authorize ----

    @Test
    @DisplayName("authorize returns the caller when both Action-era permissions are granted")
    void authorize_withBothPermissions_returnsCaller() {
        GqlCaller caller = OsgiConfigGqlSupport.authorize(factory, Locale.FRENCH);

        assertSame(user, caller.getUser());
        assertSame(session, caller.getSession());
        assertEquals(Locale.FRENCH, caller.getLocale());
        assertFalse(caller.isRoot());
    }

    @Test
    @DisplayName("authorize flags root so the root-only self-configuration PID stays reachable")
    void authorize_root_isRoot() {
        when(user.getName()).thenReturn("root");

        assertTrue(OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH).isRoot());
    }

    @Test
    @DisplayName("authorize refuses the guest user")
    void authorize_guest_isForbidden() {
        when(user.getName()).thenReturn("guest");

        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH));
        assertEquals("FORBIDDEN", code(e));
    }

    @Test
    @DisplayName("authorize refuses a request with no current user")
    void authorize_noUser_isForbidden() {
        when(factory.getCurrentUser()).thenReturn(null);

        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH));
        assertEquals("FORBIDDEN", code(e));
    }

    @Test
    @DisplayName("SEC-138: authorize refuses a system session even though it reports every permission")
    void authorize_systemSession_isForbidden() {
        when(session.isSystem()).thenReturn(true);

        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH));
        assertEquals("FORBIDDEN", code(e));
    }

    @Test
    @DisplayName("authorize refuses a caller without canManageOsgiConfigurations")
    void authorize_withoutManagePermission_isForbidden() {
        when(rootNode.hasPermission("canManageOsgiConfigurations")).thenReturn(false);

        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH));
        assertEquals("FORBIDDEN", code(e));
    }

    @Test
    @DisplayName("authorize keeps the Action's admin requirement on systemsite")
    void authorize_withoutAdminOnSystemSite_isForbidden() {
        when(systemSite.hasPermission("admin")).thenReturn(false);

        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH));
        assertEquals("FORBIDDEN", code(e));
    }

    @Test
    @DisplayName("authorize fails closed when the repository cannot be read")
    void authorize_repositoryError_isForbidden() throws Exception {
        when(factory.getCurrentUserSession()).thenThrow(new javax.jcr.RepositoryException("down"));

        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH));
        assertEquals("FORBIDDEN", code(e));
    }

    // ---- requireCsrfSafe ----

    private HttpServletRequest request(String requestedWith, String contentType) {
        HttpServletRequest req = mock(HttpServletRequest.class);
        lenient().when(req.getHeader("X-Requested-With")).thenReturn(requestedWith);
        lenient().when(req.getContentType()).thenReturn(contentType);
        return req;
    }

    @Test
    @DisplayName("a JSON mutation carrying X-Requested-With is accepted")
    void csrf_jsonWithHeader_passes() {
        HttpServletRequest json = request("XMLHttpRequest", "application/json; charset=UTF-8");
        assertDoesNotThrow(() -> OsgiConfigGqlSupport.requireCsrfSafe(json));
    }

    @Test
    @DisplayName("a mutation without X-Requested-With is refused")
    void csrf_missingHeader_isForbidden() {
        HttpServletRequest withoutHeader = request(null, "application/json");
        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.requireCsrfSafe(withoutHeader));
        assertEquals("FORBIDDEN", code(e));
    }

    @Test
    @DisplayName("CORS-simple media types are refused, including one that merely contains application/json")
    void csrf_simpleMediaTypes_areRefused() {
        for (String contentType : new String[]{"text/plain", "text/plain;application/json",
                "multipart/form-data; boundary=x", "application/x-www-form-urlencoded", null}) {
            HttpServletRequest simple = request("XMLHttpRequest", contentType);
            OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                    () -> OsgiConfigGqlSupport.requireCsrfSafe(simple), String.valueOf(contentType));
            assertEquals("UNSUPPORTED_MEDIA_TYPE", code(e), String.valueOf(contentType));
        }
    }

    @Test
    @DisplayName("a mutation with no HTTP request behind it is refused")
    void csrf_noRequest_isForbidden() {
        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.requireCsrfSafe(null));
        assertEquals("FORBIDDEN", code(e));
    }

    // ---- translate ----

    @Test
    @DisplayName("typed service exceptions keep their meaning as an error code")
    void translate_typedExceptions_mapToCodes() {
        assertEquals("NOT_FOUND", code(OsgiConfigGqlSupport.translate(new ConfigNotFoundException("x"))));
        assertEquals("CONFLICT", code(OsgiConfigGqlSupport.translate(new ConfigConflictException("x"))));
        assertEquals("FORBIDDEN", code(OsgiConfigGqlSupport.translate(new ConfigAccessDeniedException("x"))));
        assertEquals("BAD_REQUEST", code(OsgiConfigGqlSupport.translate(new IOException("too big"))));
    }

    @Test
    @DisplayName("a refused name cannot forge a log line: the logged reason carries no line break")
    void translate_loggedReason_hasNoLineBreak() {
        Logger supportLogger = (Logger) LoggerFactory.getLogger(OsgiConfigGqlSupport.class);
        ListAppender<ILoggingEvent> audit = new ListAppender<>();
        audit.start();
        supportLogger.addAppender(audit);
        try {
            OsgiConfigGqlSupport.translate(new ConfigAccessDeniedException(
                    "Access denied: a.cfg\n[AUDIT] User: root | Action: SAVE is blacklisted or reserved."));
            OsgiConfigGqlSupport.translate(new IOException("Invalid filename: a\r\n[AUDIT] User: root\u2028.cfg"));
        } finally {
            supportLogger.detachAppender(audit);
        }

        assertEquals(2, audit.list.size());
        for (ILoggingEvent event : audit.list) {
            String line = event.getFormattedMessage();
            assertFalse(line.matches("(?s).*[\\p{Cc}\u2028\u2029].*"), line);
            assertTrue(line.startsWith("[AUDIT] "), line);
        }
    }

    @Test
    @DisplayName("a controlled error keeps its reason but never an absolute server path")
    void translate_controlledError_stripsPaths() {
        OsgiConfigGqlException e = OsgiConfigGqlSupport.translate(
                new ConfigNotFoundException("File not found: /opt/jahia/karaf/etc/x.cfg"));

        assertEquals("File not found: <path>", e.getMessage());
    }

    @Test
    @DisplayName("an unexpected error is reported generically")
    void translate_unexpectedError_isGeneric() {
        OsgiConfigGqlException e = OsgiConfigGqlSupport.translate(
                new IllegalStateException("secret detail at /opt/jahia/data"));

        assertEquals("INTERNAL", code(e));
        assertFalse(e.getMessage().contains("secret"));
    }

    @Test
    @DisplayName("authorize fails closed on an unexpected runtime error")
    void authorize_runtimeError_isForbidden() throws Exception {
        when(session.getNode("/")).thenThrow(new IllegalStateException("boom at /opt/jahia"));

        OsgiConfigGqlException e = assertThrows(OsgiConfigGqlException.class,
                () -> OsgiConfigGqlSupport.authorize(factory, Locale.ENGLISH));
        assertEquals("FORBIDDEN", code(e));
    }

    @Test
    @DisplayName("a JSON serialisation failure is internal, not a BAD_REQUEST echoing Jackson's detail")
    void translate_jsonFailure_isInternal() {
        OsgiConfigGqlException e = OsgiConfigGqlSupport.translate(
                new com.fasterxml.jackson.core.JsonGenerationException("secret value 42", (com.fasterxml.jackson.core.JsonGenerator) null));

        assertEquals("INTERNAL", code(e));
        assertFalse(e.getMessage().contains("secret"));
    }

    @Test
    @DisplayName("paths with non-ASCII segments are stripped too")
    void sanitizePath_nonAscii() {
        assertEquals("cannot read <path>", OsgiConfigGqlSupport.sanitizePath("cannot read /opt/jahiä/etc/x.cfg"));
    }

    @Test
    @DisplayName("the possessive path pattern replaces exactly what the former greedy one did")
    void sanitizePath_sameAsGreedyPattern() {
        // The pattern before Sonar java:S5998, kept here as the reference.
        Pattern greedy = Pattern.compile("(?:/[^/\\s\"'<>]+){2,}|[A-Za-z]:\\\\[^\\s\"]+");
        String[] messages = {
                "File not found: /opt/jahia/karaf/etc/x.cfg",
                "cannot read /opt/jahiä/etc/x.cfg",
                "single /segment stays",
                "two /a/b and one /c and three /d/e/f",
                "trailing slash /opt/jahia/ then text",
                "double slash //opt//jahia and /a//b",
                "quoted '/opt/jahia/x.cfg' and \"/srv/data/y.yml\" and </tmp/a/b>",
                "windows C:\\jahia\\etc\\x.cfg and d:\\data",
                "a relative path etc/x.cfg and a URL http://host/a/b",
                "/",
                "//",
                "",
                "mixed /a/b\tC:\\x\n/c/d"
        };
        for (String message : messages) {
            assertEquals(greedy.matcher(message).replaceAll("<path>"), OsgiConfigGqlSupport.sanitizePath(message), message);
        }
    }

    @Test
    @DisplayName("a path of many segments is sanitised without overflowing the stack")
    void sanitizePath_longPath() {
        String path = "/a".repeat(100_000);
        assertEquals("at <path> end", OsgiConfigGqlSupport.sanitizePath("at " + path + " end"));
    }

    @Test
    @DisplayName("audit strips line breaks so a caller-chosen name cannot forge an [AUDIT] line")
    void auditValue_stripsControlCharacters() {
        assertEquals("a.cfg_[AUDIT] User: root", OsgiConfigGqlSupport.auditValue("a.cfg\n[AUDIT] User: root"));
        assertEquals("x__y", OsgiConfigGqlSupport.auditValue("x\r\ty"), "one replacement per control character");
        assertEquals(null, OsgiConfigGqlSupport.auditValue(null));
    }
}
