# Changelog

All notable changes to the OSGi Configurations Manager module are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **Every dialog of the module is a Moonstone dialog** (#223). **Review Changes** and the
  **Add Property** search were drawn by the module itself, inside the page; they now open like the
  other dialogs, over the whole page, so nothing of the page can show above them. They keep their
  title as name, open on their content, send the focus back to what opened them, and make the
  page behind them unreachable from the keyboard. The footer buttons read in the order they are
  shown (Cancel, then the action), and the Close button is larger.
- **The Add Property search is easier to use with a screen reader.** The field has a visible
  label and a visible hint, each property is announced by its name, the number of matches is said
  once the typing stops, and the button says whether it adds a Metatype property or a custom one.
  Choosing a property puts the focus on its value.
- **SonarQube analyses the whole module** (#224), the JavaScript and TypeScript of the interface
  as well as the Java, on the project key the build uses, and on every pull request and push to
  `main` (`ci.yml`). The issues it reported are fixed or, where the code is deliberate (an
  accessibility role, an audit log line), justified next to it. Among them, four regular
  expressions that a crafted input could make run for seconds — in the secret masking, the error
  messages and the properties grammar of the raw editor — now run in linear time, with the same
  results.
- **Updated dependencies.** The raw editor moves to Monaco 0.58, which no longer loads remote images
  in the texts it displays, such as a hover. The build tools move to releases that fix known
  vulnerabilities (`tar` 8, `semver`, `postcss-selector-parser`) and to Node.js 22.24.0.

### Fixed

- **The menu entry of the module has an icon** in the server administration.
- **A refused file name or export password is announced.** Validated with Enter, the error was
  shown under the field but not said by screen readers.
- **Add Property says when a Metatype property is already in the file**, whatever the case it is
  typed in, instead of offering to add it again.
- **Confirmation and prompt dialogs are announced as dialogs.** Only the destructive confirmations
  had a role; the others were announced as plain content.
- **After a confirmed row deletion, the focus goes to the row that remains**, not back to the
  delete button of another row.
- **A value preview no longer stays over a dialog.** The preview of a long or revealed value, shown
  while the pointer rests on it, closes when the focus moves, as when a dialog opens from the
  keyboard.

- **The "Used by" line shows component names and versions as they are.** A name containing `&` or
  `/`, such as `a.B&C/D`, showed as `a.B&amp;C&#x2F;D`: i18next escaped it for HTML and React
  escaped it again.

## [1.3.0] - 2026-11-17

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

## [1.2.1] - 2026-09-29

### Added

- **Secrets stored in clear text are masked, in every view.** The Felix web console masks a
  Password attribute; the manager showed it in clear unless it was encrypted, and the raw editor and
  the review-before-save diff showed every value. A property is now a secret when its Metatype
  attribute is Password or, for a text attribute or a property without Metatype, when its name
  looks like one (`password`, `passwd`, `passphrase`, `secret`, `token`, `credential`, `apikey`,
  `privatekey`). The visual editor shows it as a password field with the eye, and its filter no
  longer searches it; the raw editor draws it as dots, text untouched, with **Show secrets (n)** in
  its toolbar; the diff masks both sides, with **Show secrets**. This is also the case of the
  manager's own `cryptoSecret`, which must stay in clear text. Masking is a display matter: the
  file and **Download** keep the value as stored.

## [1.2.0] - 2026-09-28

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

## [1.1.0] - 2026-09-23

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

## [1.0.6] - 2026-09-22

### Security

- **The action refuses to run on a system session or for the guest user (SEC-138).** A request
  carrying a valid Jahia `form-token` is promoted to a system action, which skips the action's
  declared requirements (authenticated user, `admin` permission) and passes it a system JCR session.
  On that session the `canManageOsgiConfigurations` check always succeeds. So an anonymous caller
  could get past every authorization gate, and 1.0.5's Content-Type and `X-Requested-With` checks
  did not help, because the attacker sets those headers itself. The action now answers 403, with an
  `[AUDIT] Rejected osgiConfigManager …` line, whenever its session is a system session or the caller
  is `guest`. It does this before reading or writing anything, for GET and POST alike.

  **Am I impacted by the change?** Only if something calls `*.osgiConfigManager.do` with a
  `form-token`, or anonymously. The admin UI does neither, and no upgrade step is needed.

### Documentation

- **Cluster note**: the generated secret file is node-local while `.cfg` files are replicated, so
  `cryptoSecret` must be set in the manager's configuration before the first value is encrypted on a
  cluster.

- **The `.cfg` multiline rules are documented** in a new README section. 1.0.5 made the visual
  editor write valid continuations, but nothing told a reader what it writes or why — which
  matters because raw mode applies none of it. The section covers the trailing `\`, the
  alignment, the `\#` / `\!` escaping that keeps Karaf from dropping a line, and the fact that a
  continued line is read back joined by a single space rather than as several lines.

## [1.0.5] - 2026-09-07

This entry covers the full-review and hardening campaign, plus the multiline `.cfg` fixes that came
out of running it on a live instance. The pull-request numbers are the merged changes that carry
each item.

### Security

- **Fail-closed encryption.** `CryptoEngine.encryptString` throws on a crypto error instead of
  returning its input, which previously risked persisting a secret in clear. The `decrypt` read path
  degrades gracefully — it logs and hands the value back untouched — so a value encrypted on another
  instance (a config copied between environments) no longer turns the whole request into a 500.
- **Decryption bound to its file** (#90). `decrypt` used to accept any ciphertext from any caller.
  `decryptForFile` now walks the same authorization path as `readFile` and additionally requires the
  value to actually occur in that file's raw content, so a permitted user cannot use the endpoint as
  an oracle for a value they cannot read.
- **Preference keys restricted to an allowlist** (#88). The stored-preference endpoint validated key
  names by shape (a regex), which admitted unintended keys. `PreferenceKeys.isAllowed` replaces it
  with an explicit list.
- **CSRF: `X-Requested-With` required on every mutating POST** (#93). Complements the existing
  `application/json` media-type requirement as defence in depth.
- **Filename filtering hardened** (#97). Blacklist matching is case-insensitive, so a blacklisted
  name cannot be slipped through by changing its case.
- Zero open Dependabot alerts, down from 13 at the start of the campaign.

### Fixed

- **A multiline value written from the visual `.cfg` editor is no longer destroyed** (#115). The
  editor deliberately allows newlines in a value, but the value was serialized verbatim — which a
  `.cfg` cannot express. The continued line, having no `=` separator, was read back as a comment and
  the next save prefixed it with `# `, silently losing the tail of the value. Every continued line
  now carries its trailing `\`.
- **Continued lines are lined up under the start of the value** (#115), and the separator is written
  as `name = value` whatever the file used. The visual editor has no "format" button, so saving is
  the only moment this layout can be applied. It is cosmetic: a properties reader discards a
  continuation line's leading whitespace.
- **A `#` opening a continued line is escaped** (#115). Karaf reads a `.cfg` with
  `org.apache.felix.utils.properties`, which treats `#` or `!` as a comment marker whenever it is
  the first non-whitespace character of a line — including mid-continuation — and discards that
  whole line. Indenting does not protect it; escaping does. Note this differs from
  `java.util.Properties`, which keeps the line in every such case.
- **Wildcard filter patterns are matched case-insensitively** (#104), closing the other half of the
  SUPPORT-646 bypass: exact names were already case-insensitive, so `filteredFiles = org.apache.*`
  still let `ORG.APACHE.felix.cfg` through on a case-insensitive filesystem.

### Added

- **Cypress end-to-end suite** (#38, #76, #83, #87, #91) — 18 spec files, 42 cases, covering the app shell, the
  configuration lifecycle, both editors, authorization, path traversal, the encryption round-trip,
  download, deep search, mark-as-default, YAML validation, CFG property operations and the
  diff-cancel path. The suite was never run before this campaign; it is now green end to end.
- **A CI workflow** (#35, #79) running Jest and `mvn verify` on JDK 17, and a **weekly e2e workflow**
  (#83, #94, #96) running the Cypress suite against the public `jahia/jahia-ee` image.
- **Review-before-save diff modal** — saving shows the raw diff and requires confirmation.
- **Keyboard-accessible CFG row reordering** (#84) and **accessible modal dialogs** (#89).
- **Typed HTTP outcomes** (#100): not-found, conflict and access-denied map to 404, 409 and 403
  instead of collapsing into a generic 500.
- **Java and frontend test suites** (#87, #91, #99) — 144 Java tests and 106 Jest tests, up from 8.
  #99 closed two real gaps the salvaged tests exposed: a missing null-content guard and a missing
  raw-content size limit on save.

### Changed

- **`OsgiConfigAction.doExecute` decomposed** (#40) from 228 lines (cognitive complexity 73) into
  named per-action handlers, clearing the SonarQube quality gate. Responses, status codes, audit
  logging, permission checks and JSON ordering are unchanged.
- **`OsgiConfigService` split by responsibility** — `UserPreferenceService` (#95),
  `ConfigFileFilter` (#97) and `ConfigFileCodec` (#98) — taking the class from 1580 to 1380 lines.
  `ConfigFileFilter` also replaced five mutable, non-volatile fields with one immutable snapshot
  published behind `volatile`, so a single filtering call can no longer observe a half-applied
  configuration change.
- **Crypto tree traversal unified** (#92). Four duplicated recursions had diverged — two of them
  swallowed errors and one dropped `_order` — and are now one `cryptoTree` module.
- **File-level actions extracted** into `useFileActions` (#101), taking `useOsgiConfigs` from 916 to
  683 lines. The unsaved-changes guarding stays in `index.jsx`, which wraps these handlers.
- **Build moved to JDK 17** (#79) with Java 11 still the target, unblocking two dependency bumps
  (#80), and the frontend moved to TypeScript 6 (#81).
- **Licensing reconciled on MIT.** `pom.xml` carried Jahia's dual GPL/JSEL header, inherited from
  the module archetype, while `LICENSE` and the README declared MIT — and no pom in the chain
  declared a licence at all, so consumers had no machine-readable answer. MIT is authoritative: the
  header is aligned, `<licenses>` now declares MIT, and `tests/package.json` no longer points at a
  `LICENSE.txt` that does not exist. A test asserts all five declarations agree.
- **Dependabot reconfigured** (#35, #60, #75) onto the four real ecosystems, with minor/patch and
  major grouped separately per ecosystem so lockfile rewrites stop invalidating each other.

### Notes

- `monaco-editor` is deliberately held at the 0.52 line (#60). Version 0.53 dropped
  `./esm/vs/editor/editor.worker.js` from its exports map, but `monaco-worker-manager` — pulled in by
  `monaco-yaml`, whose latest release has not adapted — still imports that exact path, so the webpack
  build fails. Remove the `ignore` entry in `.github/dependabot.yml` once `monaco-yaml` catches up.
- The hardcoded obfuscation key in `CryptoEngine` is retained intentionally: it mirrors Jahia core's
  `org.jahia.misc.CryptoEngine`, and changing it would break already-encrypted configuration values.
- `ConfigFileFilter`'s snapshot guarantees consistency *within* a single filtering call. Two
  successive calls may legitimately observe different configurations; that is by design, not a race.
