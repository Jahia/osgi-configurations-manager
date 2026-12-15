OSGi Configurations Manager lets a Jahia administrator manage the OSGi configuration files of a
server (`.cfg`, `.yml`) from Jahia Administration. It gives a user-friendly way to view, edit,
create and delete these files, without access to the `karaf/etc` folder.

## Main features

- **File management**: list, create, delete, enable or disable configuration files, and search
  them by name or by content.
- **Visual editor** for `.cfg` files: add, modify, delete and reorder properties, with multiline
  values.
- **Raw editor**: an integrated Monaco Editor for YAML and Properties files, with syntax
  highlighting and validation.
- **Metatype assistance**: property picker, completion, hover documentation, and creation of a
  configuration or a factory instance from a PID that OSGi Metatype exposes.
- **Encryption**: encrypt a property from the editor. Modules receive their `ENC(...)` values
  decrypted, so a consumer needs no crypto code.
- **Masked secrets** and **review before save**: secrets are masked on screen, and a save shows
  the diff of what it writes and asks for a confirmation.
- **Export and import** between instances, in an archive protected by a password.
- **File filtering**: hide files with a black list, or expose only an explicit white list.
- **Audit logging**: every sensitive action (save, delete, toggle) is logged with the username.
- **Configuration state**: the manager distinguishes module-managed, module-default and
  user-managed configurations, and lists the bundles that use a configuration.

The interface uses the Jahia Moonstone design system, targets WCAG 2.2 AA, and is translated in
English, French, German, Italian, Spanish and Portuguese.

## Requirements

- Jahia 8.2.2.3 or later in the 8.2 line
- jcontent 3.5.0 or later
- graphql-dxm-provider, in the version that Jahia ships

The module is licensed under the MIT License.
