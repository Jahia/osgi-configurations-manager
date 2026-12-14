### Added

- **Export and import several configurations at once, secrets included.** **Export** seals the
  chosen files into one `.ocmx` archive protected by a password (AES-256-GCM, key derived with
  PBKDF2-HMAC-SHA256). The encrypted values are in it in clear under that password, and **Import**
  encrypts them again with the target's secret, bound to the target file, so they decrypt on an
  instance with another secret. The import first shows what it would do, file by file: new file
  or replacement, refusals (an import writes each file as a save would), secrets left in clear,
  values the source could not decrypt. An `ENC(...)` on a comment line, such as the templates'
  "keep it encrypted (ENC(...))" hint, is not a value: it is copied as written, never reported. It also compares the Jahia version and, per file, the
  versions of the bundles that use the configuration (or the one describing it) with the target,
  and lists keys the target's version does not declare. These notes never block. The manager's
  own configuration is never exported nor imported. API: `exportArchive`, `previewArchiveImport`,
  `importArchive`. An archive is read as untrusted input: each listed secret is taken once, names
  are normalized and the same file twice is refused, only bundles the target ties to a file are
  compared, and export applies the size limits of import.

- **The open configuration shows which bundles use it.** Under the file name, a "Used by" line
  lists each bundle with its version and how it uses the configuration: the bundle Configuration
  Admin bound it to, the Declarative Services components that take it (with their state: active,
  missing a service, failed to start...), the ManagedService or ManagedServiceFactory registered
  for it, and the bundle declaring its Metatype. A factory instance (`<pid>-<name>`,
  `<pid>~<name>`) is matched on its factory PID. When no bundle is detected, the line says so without claiming
  that none uses it: a bundle can still read a configuration in ways the manager cannot see. The list
  is read-only and follows the same access rule as reading the file; the API field is
  `bundleUsage(name)`. Before, the Module and Default badges only reflected the file's leading
  comment and never named a module.

### Changed

- **The module installs on Jahia 8.2.2.3 and later.** It required 8.2.3.2 only because it was
  built against that release; nothing in it needs 8.2.3. It is now built against 8.2.2.3, so the
  build fails if the code starts using a newer API, and the Cypress suite passes on 8.2.2.3 and
  8.2.3.2. jcontent 3.5.0 or later is still required: Jahia 8.2.2.x ships 3.2.0, so upgrade
  jcontent first. See Requirements in the README.

- **The raw editor runs on Monaco 0.57** (from 0.52, held since #60). `monaco-yaml` 5.5.1, still
  its latest release, depends on `monaco-worker-manager` 2.0.1, which no longer works with Monaco
  0.55+: its worker imports a path the new exports map does not resolve, which failed the build,
  and it calls `monaco.editor.createWebWorker` with options that call no longer takes, which would
  have silently dropped YAML validation, hover and completion. The module now carries a corrected
  copy of that package (`src/javascript/vendor/monaco-worker-manager`), and webpack resolves the
  package to it. The `monaco-editor` hold in `.github/dependabot.yml` is lifted. `tsconfig.json`
  now excludes the build output, which since this version contains the TypeScript compiler and
  made every second build fail. The editor keeps taking keyboard input through its hidden textarea
  (`editContext: false`), as up to 0.52, rather than the experimental EditContext API Monaco now
  uses in Chromium.

### Fixed

- **A wildcard blacklist entry hides the factory files of the configurations it matches.** With
  `filteredFiles = org.acme.secret.*`, `org.acme.secret.cfg` was refused but
  `org.acme.secret-x.cfg` and `org.acme.secret~x.cfg` were not, and Karaf reads those as factory
  configurations of `org.acme.secret`. A delegated administrator could therefore create a
  configuration of a PID the rule was written to hide, and give a component of that PID a second
  instance with values of their choice (same class as SEC-525). Only exact entries covered the
  factory forms. A wildcard entry is now also tried on the factory PID of the requested name, the
  part before its first `-` or `~`, under every admitted extension. `allowedFiles` is unchanged
  and still matches exact names. A rule such as `jmx.*` now also hides `jmx-<name>.cfg`, the
  factory files of the PID `jmx`.
- **A file name can no longer contain a control character.** A name with a line break passed a
  wildcard blacklist entry, because `*` stopped at the line break: with `filteredFiles =
  org.apache.*`, a delegated administrator could create
  `org.apache.felix.eventadmin.impl.EventAdmin-x<line break>y.cfg`. Karaf does not load such a
  file, so the effect was an oddly named file in `karaf/etc` and forged lines in the log, where a
  refused name was written as received. Control characters and Unicode line separators are now refused in every file name,
  blacklist wildcards match across line breaks, and the reason of a refused request is logged
  with its control characters replaced.
- **Notifications no longer replace each other, and an error is heard while a dialog is open.**
  A notification replaced the one before it, so a save's confirmation could vanish under the
  warning that followed it. Up to three now stay on screen, each with its own Close button, and an
  error or a warning is the last to go. Their announcements no longer cut each other short. While
  a dialog was open, screen readers did not read an error notification at all; they now do, and
  the error that opens the manual Create dialog also appears in that dialog. Errors have an icon of
  their own instead of the warning icon in another colour (WCAG 1.4.1, 4.1.3). When the
  notifications would cover the element that has the keyboard focus, they move to another corner
  (WCAG 2.4.11).
- **Save and Cancel keep the keyboard focus, and a save shows that it is running (WCAG 2.4.3,
  4.1.3).** After a confirmed save or a cancel, the focused button became disabled and the focus
  fell back to the top of the page. Save and Cancel now stay reachable when there is nothing to
  save, and are announced as unavailable. While a save runs, the header shows "Saving…", and Save
  and Cancel cannot start a second save or a reload. A load that lasts more than a second is
  announced, and reloading the file list (Refresh, search in content) now shows a loading line.
  The loading labels showed their keys (`app.loadingFiles`) and are now translated.
- **Text and icons are easier to read (WCAG 1.4.3, 1.4.11).** Several elements were too pale:
  - the selected file;
  - Save, the Delete button and Add Property;
  - the dialogs' confirm buttons;
  - the file path under the file name;
  - the banners' and notifications' icons;
  - the enabled/disabled mark beside each file.

  They now use darker shades of the same colours. The enabled/disabled mark becomes a filled
  green dot for an enabled file and a hollow grey ring for a disabled one, so it no longer
  depends on colour, and it stays visible in Windows high-contrast mode, as does the selected
  file. Decorative icons are hidden
  from screen readers.
- **Animations stop when the system asks for reduced motion (WCAG 2.3.3).** The review dialog no
  longer slides in, fields no longer fade, the loading spinner stands still and lists jump instead
  of scrolling smoothly when the system setting "reduce motion" is on.
- **The visual editor refuses a blank or duplicate key, next to the key itself (WCAG 3.3.1).** A
  row whose key was cleared was saved as ` = value` with no warning, and duplicate keys were
  reported only in a dialog that said nothing about where they were. Save now stops before the
  review dialog. Each faulty key is outlined and marked as invalid, with the reason underneath; a
  duplicate names the other entries that use it. The first faulty key gets the focus, the filter is
  cleared if it hides one of them, and a notification says how many keys to fix. Keys are compared
  regardless of case, as Configuration Admin does: `Foo` and `foo` saved without error and then
  failed to apply.
- **The visual editor says what a value expects (WCAG 3.3.2).** Under the value of a Metatype
  attribute, a line states its format: `true or false`, a whole number, a number, one character,
  or the allowed values. A required value with no default is marked with an asterisk, explained
  above the table, and announced as required.
- **The focus stays in the table after a row is deleted (WCAG 2.4.3).** After the confirmation, the
  focus went to the Delete button of whichever row took the deleted one's place, or was lost for
  the last row. It now goes to the next row's first field, or the previous one's, and the deletion
  is announced. The confirmation also named a comment "Add Comment"; it now says "comment 3".
- **The visual editor's selected row is shown by more than its colour, and Add says where it
  inserts (WCAG 1.3.1, 1.4.1).** A bar marks the selected row, in forced colours too, and the Add
  buttons say after which row the new line goes. A selected row hidden by the filter no longer
  decides where the line goes, and adding while filtering clears the filter, so the new line is
  in view.
- **An empty table says why (WCAG 3.3.2).** The visual editor shows "This file has no entries", "No
  property matches the filter", or which toggle shows the hidden comments and empty lines.
- **Long values are no longer cut by text spacing or zoom (WCAG 1.4.12).** The visual editor's
  fields grew only when their text changed; they now follow their content.
- **The raw editor refuses a duplicate key in a .cfg file.** It was only a warning, so the file
  saved and the second value replaced the first on reload. Save is now unavailable, and the
  header lists the line and the line where the key first appears. Keys are compared regardless of
  case, as in the visual editor.
- **Unavailable buttons look unavailable again on older Jahia 8.2.** The Moonstone library served
  by Jahia 8.2.3 marks a button's colour with classes rather than attributes, so an unavailable
  Save showed in blue, and Save, Delete and Add Property kept their low-contrast colours. Both
  forms are now matched.
- **The raw editor says which file it edits, and what its buttons did (WCAG 2.4.6, 4.1.3).** Its
  name includes the file name. Encrypt and Decrypt say they act on the value of the cursor's line,
  Encrypt explains why it did nothing on a line without a value or with an encrypted one, and
  both announce the line they changed, never the value. Inserting a property announces its line.
- **The available-properties panel is a proper disclosure (WCAG 2.4.3, 4.1.2).** Add Property
  says whether the panel is open and closes it too. Opening it moves the focus to its search
  field, whose result count is announced, and Hide brings the focus back to Add Property. Each
  card's button is named after its property. In a narrow window the panel goes under the editor
  instead of squeezing it (WCAG 1.4.10).
- **The raw editor no longer opens suggestions on its own.** A new empty line, or a space in YAML,
  opened the property list, and the next Enter inserted a property instead of a new line. Typing
  a letter or Ctrl+Space still suggests. Ctrl+click on a URL no longer opens a new window.
- **Confirmations open on Cancel, and their X is named Close (WCAG 2.4.3, 2.4.6).** The dialogs
  gave the focus to their first control, the X, which was also named Cancel like the footer
  button. The X now comes last in the reading order, still drawn top right, and a destructive
  confirmation is announced as an alert dialog. The review dialog opens on the changes rather
  than on Show secrets.
- **The Create dialog says what it needs and keeps what was typed (WCAG 3.3.2, 3.3.7, 4.1.2).**
  The filename, the template, the factory and the instance identifier are marked as required.
  The tabs are named and tied to their panel, and the filter's result count is announced.
  Choosing a template or a factory no longer clears the name typed in Manual, and choosing a
  factory no longer pulls the focus out of the list. The existing instances can be scrolled by
  keyboard.
- **Lists are lists, and deleting a row shows a trash can (WCAG 1.3.1, 3.2.4).** The existing
  instances, the property picker and the raw editor's property cards are announced as lists with
  their size. A row's delete button used the X that closes dialogs.
- **The arrow keys no longer ask to discard unsaved changes at every press (WCAG 3.2.2, 2.4.7).**
  The arrows, Home and End still open the file they reach, to page through the configurations.
  With unsaved changes they now only move a ring through the list, and Enter or Space opens the
  file it is on; a hint for screen readers says so. The row the keyboard is on shows its whole
  name, on two lines if needed. Clicking the preview of a cut name no longer takes the focus out
  of the list, which left the arrow keys doing nothing.
- **Long names can be read in full (WCAG 1.4.13, 1.4.10).** The open file's name and path wrap
  instead of being cut. In the file list, the preview of a cut name stays open while the pointer
  moves onto it, a click on it opens the file, and Escape closes it. The path takes a row of its
  own across the header, and the raw editor's property panel, when it sits under the editor in a
  narrow window, keeps room for its properties.
- **The page has a structure to navigate by (WCAG 1.3.1, 4.1.2, 4.1.3).** The file list and the
  editor are regions with a heading each, and the open file's name is a heading. The header's
  buttons are no longer announced as a toolbar they did not behave like. Filtering the list
  announces how many files match, and says so on screen when none does.
- **Unsaved changes are shown, and leaving the page asks first.** An "Unsaved Changes" label
  appears beside the open file's name, the file is marked with an asterisk in the list, and the
  change is announced once. Reloading or closing the page with unsaved changes now asks for
  confirmation; moving to another page of the Jahia administration still does not.
- **Mark as Default says why it is unavailable (WCAG 4.1.2, 3.3.2).** It was disabled with no
  reason and could not be reached by keyboard. It now stays reachable, and its tooltip and its
  description say that the file is already a module default, or that only a local configuration
  can be marked as default.
- **Labels and messages say what they do (WCAG 2.4.6, 3.3.2, 3.2.4).** The header's Cancel, which
  reverts the file, is now Discard Changes, the word Cancel being kept for closing dialogs. One verb,
  Import, replaces Upload in the tooltip, the notification and the rename dialog, and the menu
  entry has the page's own name. The raw editor's Add Property, which opens the list of available
  properties, is named after that list; its Hide button says what it hides. Toggle Comments and
  Toggle Empty Lines are Show Comments and Show Empty Lines, on or off. In **New**, the tabs are
  Empty File, From Metatype and Factory Instance, and "Created file" reads "File to create". The
  visual editor's Security column is Encrypted. Deleting a file says that it cannot be undone and
  suggests downloading it first; deleting a property asks with a Delete button rather than OK; the
  error dialogs close with Close. A failed save says that the changes are still in the editor, a
  failed import is reported as an import, and enabling or disabling a file says which it did.
- **Known limitation:** secrets in the raw editor are masked on screen only. Monaco has no way to
  hide them from screen readers, which still read them; the Show secrets tooltip now says so.

- **A configuration whose extension is in upper case opens in the right editor.** The file list
  shows `Foo.CFG` and `Foo.YML`, but the interface and the server read the extension in lower case
  only. `Foo.CFG` opened in an old tree editor that showed the parser's internal structure, and
  `Foo.YML` opened empty. They now open in the visual and raw editors like any other file. The
  old tree editor, reached only that way and without keyboard access or field names, is removed.
- **YAML errors are underlined again when another module also ships Monaco.** The manager took
  its YAML worker from `window.MonacoEnvironment`, which it sets only when no other module did.
  When another module bundling Monaco set it first, the raw editor used that module's worker, and
  after the move to Monaco 0.57 the two no longer matched: invalid YAML was neither underlined nor
  blocked Save, and the console logged `Missing requestHandler or method: doValidation`. The YAML
  worker now always comes from this module.
- **New labels no longer show as their keys behind a CDN.** Jahia fetches the translations from
  `javascript/locales/<lng>.json`, the same URL in every version, while the JavaScript file names
  carry a hash. After the 1.2.1 upgrade, a CDN kept serving the 1.2.0 file to the new interface,
  and the raw editor's button read `editor.button.showSecrets`. The interface now also loads the
  translations built with it (the user's language and English), as hashed chunks, over the ones
  Jahia fetched.
- **Save, Cancel and Delete stay on screen in a narrow window (WCAG 1.4.10).** A long file path
  widened the whole administration page to about 1,060 px, so below about 1,420 px of window width
  (with Jahia's navigation open) the file actions and the editor's Value column were cut off with
  no way to scroll to them. The manager now takes the width it is given, stacks the file list above
  the editor when there is no room for both, and scrolls the visual editor's table sideways inside
  its own area.
- **Templates and factories can be chosen with the keyboard (WCAG 2.1.1, 4.1.2).** In **New**, the
  **Configuration** and **Factory** choices were clickable areas that Tab never reached, so a
  configuration could only be created from a Metatype with a mouse. They are now radio buttons in
  a named group, and their description is readable (it was drawn at 1.45:1 contrast).
- **Screen readers announce the notifications (WCAG 4.1.3).** The message shown after a save,
  delete, creation, import or toggle is now placed in a status region that exists before it
  appears, and errors in an alert region; it was mounted together with its text, which screen
  readers do not announce.
- **The encryption checkbox of each visual-editor row has a name (WCAG 4.1.2):** "Encrypt the
  value of `<key>`", where a screen reader said only "checkbox".
- **The file list is one Tab stop, and says which file is open (WCAG 2.1.1, 2.4.7, 4.1.2,
  1.3.1).** Every file was a separate Tab stop that Enter did not open, so reaching the editor took
  one Tab per file. The list is now a single stop: the arrow keys, Home and End open a file, a
  focus outline shows when the list has the keyboard, and screen readers hear the open file as
  selected, along with whether each file is disabled and where it comes from (shown before only by
  colour and an icon). The filter field and the **Search in content** switch now have names.
- **The keyboard can leave the raw editor (WCAG 2.1.2).** Tab indents in the raw editor, and the
  only way out was Monaco's Ctrl+M (Ctrl+Shift+M on macOS), which nothing mentioned. The toolbar
  now has a **Tab leaves the editor** toggle, kept in step with that shortcut, and the editor's
  name tells screen reader users the shortcut.
- **The Visual Edit / Raw Edit choice works from the keyboard (WCAG 2.1.1, 4.1.2).** It was a
  menu that Enter opened but the arrow keys and Enter could not use, so the mode could only be
  changed with a mouse. It is now two buttons, the current one marked as pressed.
- **The visual editor can be used without a mouse or sight (WCAG 1.3.1, 1.4.3, 1.4.11, 2.1.1,
  2.4.3, 2.4.7, 2.5.7, 4.1.2, 4.1.3).**
  - Every field is named after its row ("Value of `db.url`"); before, it was "Value" forty times,
    and the comment field had no name.
  - The columns are real headers, the rows are no longer Tab stops, and the focused field shows an
    outline.
  - Moving an entry with the arrow keys keeps the focus on it, skips hidden comments and empty
    lines, and is announced; a second key press used to move its neighbour back.
  - **Move up** and **Move down** buttons reorder in one click, where a drag was the only way with
    a pointer.
  - A property's Metatype documentation opens from the keyboard.
  - The comment text, the field borders and the empty-line label are readable: they were 2.35:1,
    1.14:1 and 2.26:1.
  - The **Toggle comments** and **Toggle empty lines** buttons say whether they are on, and the
    number of properties matching the filter is announced.
- **The dialogs keep the keyboard inside them, and give it back (WCAG 2.1.1, 2.4.3, 4.1.2).**
  - In the review before saving and the **Add Property** picker, Tab was blocked behind the
    dialog: the Moonstone version Jahia serves did not pass on the reference the focus trap
    relied on. The focus now goes into the dialog, Tab cycles through it, the page behind is
    inert, and closing returns the focus to the button that opened it.
  - Their close icons are buttons with a name, where they were mouse-only.
  - After a file is deleted, the focus goes to the file list instead of the top of the page.
- **The review before saving shows what changed without relying on colour (WCAG 1.3.1, 1.4.1,
  1.4.3, 1.4.10).** Each added or removed line starts with + or − and is read as "Added" or
  "Removed"; the changes can be scrolled from the keyboard; the Save button is readable (5.2:1,
  was 2.9:1); and the dialog scrolls when zoomed in.
- **The dialogs and their fields have names (WCAG 1.3.1, 3.3.1, 4.1.2, 4.1.3).**
  - A dialog is named by its title and described by its message, not by its whole content.
  - The fields of **New** are tied to their visible labels, and the answer field of a question is
    named by the question.
  - "An instance with this name already exists" and "This property already exists" are announced
    and tied to their field. Enter on an existing property name no longer closes the picker
    without a word.
  - The picker announces how many properties match, and its options read their type and default.
  - The delete confirmation's button reads **Delete**, not **OK**.
- **Save says why it is refused (WCAG 3.3.1, 4.1.2, 4.1.3).** With errors in the raw editor,
  Save was silently disabled, and a disabled button cannot be reached to hear why. It now stays
  focusable and is described by a reason shown under it, "Save is unavailable until these errors
  are fixed", with the first five errors and their line. The reason is announced once the content
  has stayed invalid for a moment, not at every keystroke.
- **Importing no longer overwrites a configuration without asking (WCAG 3.3.4).**
  - The check read the file list as shown, which holds only the matches while **Search in
    content** is on, so an existing configuration was replaced without a question. It now asks
    the server.
  - It compared one spelling of the file name. Importing `foo.yml` over `foo.cfg`, or `Foo.cfg`,
    now asks too, and the question names every file that will be overwritten or deleted.
  - **Rename** was never drawn in that question, and a name typed after it was not checked again.
    Both are fixed.
- **New keeps what was typed when the file cannot be created (WCAG 3.3.1, 3.3.2, 3.3.7).**
  - The dialog closed before the name was checked. A wrong extension or a server error replaced it
    with another dialog, and the name had to be typed again. The dialog now stays open, shows the
    error under the field and moves the focus there.
  - The allowed extensions are stated under the field before Create, and Enter in it creates.
  - The selected template or factory is marked by a bar, where a colour Moonstone does not define
    left it unmarked, and the focused one by a ring (WCAG 1.4.11, 2.4.7). The tabs are readable:
    3.95:1 and 2.89:1 before.
- **Closing a dialog gives the focus back to the button that opened it (WCAG 2.4.3).** It went to
  the top of the page, Escape included.
- **Error and warning notifications stay until they are closed (WCAG 2.2.1).** They vanished after
  6 seconds, though they are often the only report of a failed save, delete or import. Every
  notification has a close button, and its timer stops while the pointer or the focus is on it.
  The same message twice in a row is announced twice.
- **A file that fails to load, or is managed by a module, is announced (WCAG 4.1.3).** These
  banners appeared with the file and screen readers said nothing. Their text also says
  "Error" or "Warning", which only their colour told apart.
- **The Metatype property filter of the raw editor has a visible label** (WCAG 1.3.1, 4.1.2).
- **The focus can be seen everywhere, whole (WCAG 1.4.11, 2.4.7, 2.5.8).** Found by walking every
  screen with the keyboard and looking at screenshots.
  - Moonstone draws its focus ring in a light blue, 1.74:1 on white. The module's buttons, tabs,
    checkboxes, switch and fields now use the dark blue, 5.2:1.
  - In the visual editor, the table cells cut every ring, as did the edges of the editor at the
    filter and the footer buttons. The rings are whole now.
  - The raw editor showed only its caret when it had the focus. It is now framed.
  - A password value was a field drawn inside another field, with no ring of its own. It is one
    field now, and its eye button is centred on it.
  - Move up, Move down, Delete and the eye were 16px targets overlapping each other. They are 24px.
  - At 1440px, the Security column and the row buttons were scrolled out of view. The table fits.
  - The overlay that shows a revealed secret no longer covers the next row once the focus moves,
    and Escape closes it.
- **Every action control has a tooltip.** The drag handle, Move up/down, Delete, the encryption
  checkbox, the eye, Visual / Raw Edit, Search in content and the raw editor's toolbar show
  Moonstone's tooltip, on hover and on keyboard focus, where they had a slow grey browser one or
  none. A tooltip no longer replaces a control's own description, such as why Save is refused.
- **Changing the manager's own settings shows without a reload.** Saving
  `org.jahia.modules.osgiconfigmanager.cfg` writes the file, and the server applies it only once
  Felix FileInstall notices the change: about ten seconds later on macOS, where Java polls for file
  changes. A reload meanwhile still showed the old setting, so turning on the visual formatting
  controls took several reloads. After such a save the page now asks for the setting every second,
  for up to twenty seconds, until the server reports the value the file sets.
