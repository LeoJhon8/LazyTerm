# Frontend design guidelines

> [简体中文](../../spec/frontend-design.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Workspaces](./workspace.md) · [Platforms](./platform.md) · [UI impact](./change-impact.md#link-10)

[Principles](#ui-01) · [Themes and color](#ui-02) · [Typography and dimensions](#ui-03) · [Brand and icons](#ui-04) · [Components](#ui-05) · [Desktop workspace](#ui-06) · [Dialogs and forms](#ui-07) · [Mobile](#ui-08) · [States and feedback](#ui-09) · [Keyboard and copy](#ui-10) · [Acceptance scenarios](#acceptance-scenarios)

## UI-01

For candidate interactions, first record applicable UI clauses and proposed differences in the requirement SPEC under [CORE-07](../../../SPEC_EN.md#core-07). Review them under UI-09. The product clause edit order below applies to production work.

**Keep room for terminals and remote desktops.** The title bar, tabs and sidebars identify the session. Panes show where input goes. Toolbars keep actions close to their targets. Keep desktop controls compact and touch controls easy to hit. Use alignment, spacing and thin dividers to express hierarchy. Group related content on one surface. Avoid a card per row, duplicate borders and large blocks of emphasis color.

For changes to themes, control appearance, layout or interaction states, first record the scope and observable outcome in the Chinese design chapter, then update this mirror. For a new feature entry point, start with the owning chapter and reuse the applicable design clauses. If shared design changes too, revise this chapter before implementation. [CORE-01](../../../SPEC_EN.md#shared-constraints) and the feature chapters govern action availability, data changes and recovery.

| Design question | Where to implement it |
| --- | --- |
| Adding controls, forms or interactions, or changing styles | Identify what the user can do, determine the states and feedback under [UI-09](#ui-09), then trace equivalent implementations under [LINK-10](./change-impact.md#link-10). Include shared components, native elements and custom controls |
| Shared colors, spacing, type sizes and radii | Define semantic variables and Tailwind mappings in [tokens.css](../../../src/styles/tokens.css). Import them through [index.css](../../../src/index.css) |
| Repeated use of a control | Extend the existing component or variant in [ui](../../../src/components/ui/). Combine classes with [cn](../../../src/lib/utils.ts). Check that new named font sizes and ring widths survive merging with color classes |
| Layout, container queries or states specific to one module | Compose shared controls in the owning component. Reuse the corresponding stylesheet under [styles](../../../src/styles/) and scope selectors to that module |

For example, add a setting using the group's existing `SettingsSection` and `settings-row`. Reuse its dividers, description wrapping and selection styling. Extract a shared control variant when several modules need the same new appearance.

## UI-02

**Choose color by purpose.** Pair surfaces with their foregrounds. Components reference semantic classes or CSS variables. Themes supply the color values. User-selected colors, terminal palettes and remote pixels have their own sources.

| Purpose | Usage |
| --- | --- |
| Canvas, content, floating surfaces | `bg-background text-foreground`, `bg-card text-card-foreground`, `bg-popover text-popover-foreground`. Use `--panel` and `--panel-strong` for sidebars and tool areas |
| Boundaries | `--border` separates content, `--input` defines input edges, `--workspace-edge` and `--shell-divider` separate workspace and frame |
| Actions and secondary information | Pair `primary` with `primary-foreground` for the main action. Use `secondary` for supporting actions, `muted-foreground` for explanatory text, `bg-list-hover` for list rows and `ring` for focus. Buttons and menus retain their variants |
| Persistent selection | Current objects, views, modes and values share the `--list-selected` tint and a short primary marker on the left under [UI-09](#ui-09) |
| Outcomes and risk | Use `success` for success, `warning` for warnings and `error-foreground` for error text. Pair `destructive` and `destructive-foreground` for destructive actions. Keep `--transfer*` for transfer notices. Reinforce state with icons and text |

- [App.tsx](../../../src/App.tsx) handles system, light, dark and custom modes. A custom background luminance of 0.42 or less selects a dark base. Clear previous overrides when switching. The default light primary is `#00747b` and the desktop dark primary is `#8bd5b7`. These values serve as theme references only.
- Desktop dark overrides live on `:root.dark:has(.desktop-frame)` so dialogs and menus portaled to `body` also match. Mobile uses its own dark base and shares `--mobile-*` across the shell, dialogs and overlays. Cover these surfaces and custom themes when adding a color.
- Handle background image opacity, UI opacity and blur independently. The `clear` mode disables panel and terminal blur. Keep overlays readable with `.floating-surface`. Lowering parent `opacity` also fades its text and buttons.
- [Terminal themes](../../../src/config/themes.ts) control xterm foreground, background, cursor, selection and ANSI colors separately. Preserve the user's terminal palette across UI theme changes.

## UI-03

**Use one type and dimension scale.** Measurements use CSS pixels at a 16px root size. Prefer named classes and respect user font weights and terminal font settings.

| Type class | Size / line height | Typical use |
| --- | --- | --- |
| `text-3xs`, `text-2xs` | 10, 11 / component-specific | Small markers, compact keycaps and labels |
| `text-xs` | 12 / 18 | Supporting text and small buttons |
| `text-ui` | 13 / 20 | Lists, tabs and settings group titles |
| `text-sm` | 14 / 22 | Body text, regular buttons and desktop forms |
| `text-base` | 16 / 24 | Dialog titles and narrow-screen inputs |
| `text-welcome` | 19.2 / 28.8 | Welcome heading |

- **Fonts.** Use `--font-sans` for UI (Inter, Noto Sans SC and system fallbacks) and `--font-mono` for commands and keys (Geist Mono, Cascadia Code and fallbacks). Normal, medium and bold default to 400, 475 and 550. Medium is the rounded mean of normal and bold. `font-semibold` and `font-bold` share the bold weight.
- **Spacing.** `--spacing` is 0.25rem. Allow 4–8 between an icon and a short label, 12 between field groups and 16, 20 or 24 for panel padding. Half steps suit compact areas. Align labels, field starts and actions before tuning local spacing.
- **Radii.** Use `rounded-xs` at 2 for thin indicators and terminal selections, `sm` at 4 for small controls, `md` at 7 for regular controls, `lg` at 9 for groups and menus, and `xl` at 12 for dialogs and the workspace. `2xl` through `4xl` alias `xl`. Circles and switch tracks use `full`.

## UI-04

Use `LazyTerm Prototype` for the [desktop prototype](./prototype.md#proto-01) window title, regular title bar, immersive hover bar and About page. Retain the existing logo. Other apps keep `LazyTerm`.

**Keep branding and icons consistent.** Reuse [AppLogo](../../../src/components/layout/AppLogo.tsx) variants. The in-app mark uses [LazyTerm.svg](../../../src-tauri/icons/LazyTerm.svg) as a mask with `currentColor`. If loading fails, it falls back to PNG and then `LT`. `DialogTitle` and `AlertDialogTitle` already include the mark. Render it once.

Logo dimensions include the transparent margins of the square source. Preserve its proportions. The default title bar logo is 28, compact 20, About and dialog 24, welcome 120 and connecting `min(108px, 32vh)`. The last two are capped at 80% width. Brand spacing is 8. See [brand.css](../../../src/styles/brand.css).

Use `lucide-react` for actions. Regular button icons are 16 and compact icons 14. Keep stroke weights consistent within shell control groups. Reuse [connection-type-options.tsx](../../../src/components/dialogs/connection-type-options.tsx) for protocol icons. Local and Telnet use `shell`, SSH, RDP and VNC use `remote`, and serial uses `device`. The visible or accessible name must identify the protocol on its own.

## UI-05

**Choose the component and variant before sizing.** Emphasize one primary action per group. Name the target of destructive actions and preserve existing confirmation rules.

| Scenario | Components and constraints |
| --- | --- |
| Submit, cancel, tools, delete | [Button](../../../src/components/ui/button-variants.ts) defaults to the primary action. Use `outline` for cancel, `secondary` for supporting actions, `ghost` for quiet toolbar controls, `destructive` for risky operations and `link` for link-style actions |
| Button sizing | Regular height 40, `sm` 32 and `lg` 44. Square targets for `icon`, `icon-sm` and `icon-xs` are 40, 28 and 24. See [UI-08](#ui-08) for touch layouts |
| Forms | Associate `Label` with the control. `Input` and the `Select` trigger default to height 40 and horizontal padding 12. Use `Textarea` with minimum height 96 for multiple lines and `PathInput` for paths. Reserve placeholder text for examples and hints |
| Selection and navigation | Use `Switch` for binary settings, `Checkbox` for independent choices, `Select` or a settings choice group for exclusive options, and `Tabs` for sibling views. Mode buttons use the `choice` variant of `Button` with `aria-pressed`. Both `TabsTrigger` and `choice` include [UI-09](#ui-09) selection feedback |
| Local actions | Use `DropdownMenu` for button menus, `ContextMenu` for contextual actions and `HoverTooltip` for additional hints. Give long lists a `ScrollArea` or reuse the module's scroll container. Avoid nested scrolling on the same axis |

## UI-06

**Keep the desktop layout stable.** [WORK-05](./workspace.md#work-05) governs region visibility and view modes. [WORK-03](./workspace.md#work-03) governs the input target.

- The [desktop shell](../../../src/styles/desktop-shell.css) defaults to a 42px title bar and a 6px workspace inset. Tabs are 40px high and 72–180px wide. Draw the [UI-09](#ui-09) selection tint and marker inside the inset area of the active tab. Keep the full tab clickable and draggable. Preserve the pinned divider and drop indicators independently and keep text stable during dragging.
- The [session tree](../../../src/components/modules/SessionTreeRow.tsx) conveys depth with indentation, disclosure arrows and folder icons. Omit vertical hierarchy guides. Saved sessions and background session children share persistent selection under [WORK-01](./workspace.md#work-01) and [UI-09](#ui-09) on desktop and mobile. Keep the short marker at the left edge at every depth. Preserve row height, indentation and the monospace child label. Use `Agent` or `tmux` at the right of background session rows and drag previews. Keep `LazyTerm Agent` in full descriptions and accessible names. Keep focus outlines and drop indicators independent.
- [Split panes](../../../src/styles/terminal.css) show focus through edges and headers. Keep pane actions visible when the pane is focused or hovered, or when an action has keyboard focus. Selection and focus must leave surrounding geometry stable.
- Allow content columns and scroll areas to shrink with `min-w-0`, `min-h-0` or `minmax(0, 1fr)`. Contain overflow in the owning region. Sidebar, split and dialog changes must keep terminal dimensions and native window position, visibility and masking in sync. See [DESK-01](./remote-desktop.md#desk-01).

## UI-07

For shared connection fields, review New Connection, Quick Connect and Edit together under [WORK-01](./workspace.md#work-01) and [LINK-01](./change-impact.md#link-01). Check order, visibility, disabled states, errors and wrapping at narrow widths. Editing omits the type sidebar. Preserve the action labels and submission outcomes of each entry point.

**Desktop connection form submission.** All three entry points use the same conditions for the following protocols. When a condition fails, disable the primary button and block the submit handler. Keep the dialog open without saving or launching. See [CONN-01](./connections.md#conn-01) for network port bounds.

| Protocol | Conditions for enabling the primary action and accepting submission |
| --- | --- |
| RDP | Nonempty host and username, valid network port |
| VNC, Telnet | Nonempty host and valid network port |
| Serial | Nonempty device name, including manual input |

Use `ConnectionFormLayout` with `onSubmit` for these forms. Clicking the primary button and native Enter submission from a single-line input use the same path. Each submission performs the current action once. Leave Enter to the IME, suggestion list or dropdown when it handles the key. Cancel and serial port refresh do not submit.

**Dialogs, connection forms and settings.** [Dialog and AlertDialog](../../../src/components/ui/dialog-shared.tsx) share overlay, surface and title styling. Standard dialogs are centered with `max-w-lg`, `rounded-xl`, `p-6` and `gap-5`. Height is capped at `100dvh - 16px` with internal scrolling. Use `AlertDialog` for explicit decisions. `DialogContent` blocks outside-click dismissal by default. Settings explicitly enables it. Preserve cancel, back and focus restoration for each entry point. See [CORE-05](../../../SPEC_EN.md#shared-constraints) for queue ordering.

| Area | Layout |
| --- | --- |
| [Connection dialog](../../../src/components/dialogs/connection-dialog-layout.tsx) | Desktop creation and Quick Connect use width 704. Editing removes the 164-wide protocol sidebar for a width of 540. Height is 688. Leave at least 24 total clearance on each axis. Switching protocols keeps the frame stable. Fields scroll independently with a reserved scrollbar gutter. Cancel precedes the main action at bottom right, each at least 80 wide |
| [Connection types](../../../src/components/dialogs/ConnectionTypeList.tsx) | Use **viewport** width. Below 430 show two columns, from 430 to below 560 show three, and from 560 show a single left column. Mobile supports SSH only. See [WORK-01](./workspace.md#work-01) for entry points and ordering |
| [Connection fields](../../../src/styles/connection-dialog.css) | Host takes remaining space. Port uses `minmax(6rem, 24%)` and tabular numbers. When the `connection-fields` **container** is 300 or narrower, stack host and port and other paired fields in reading order |
| [Settings navigation](../../../src/components/settings/SettingsDialog.tsx) | Desktop width 95vw capped at 1000, height 85vh. From `md` use 80vh and a left navigation column of 192. Narrower desktop windows use horizontal scrolling. Mobile uses a directory, detail view and back action |
| [Settings content](../../../src/styles/settings.css) | Group rows with [SettingsSection](../../../src/components/settings/SettingsSection.tsx). Minimum row height is 52. Wrap descriptions and keep switches to the right. Use the `settings-content` **container** width. At ≤ 440 direct child comboboxes fill their row. At ≥ 520 form labels align right in a 120-wide column. At ≥ 680 the credentials list takes 200 on the left. Each layout stacks below its respective threshold |

**SSH background mode (UI-07, UI-09).** Group tmux and LazyTerm Agent in a compact segmented radio control in the tab dialog. Size each option to its label with a height of 32 on desktop and at least 44 on mobile. Wrap when necessary. Show versions, status and guidance outside the control. On desktop and Android, list LazyTerm Agent first and select it by default in both the tab dialog and tree creation dialog. Keep tmux for tmux-only clients. Add no probes on tree creation. Make the whole option clickable. Preserve native radio navigation, focus, selection and disabled feedback. Separate status from the name, avoid repeated provider names in versions and distinguish checking, unavailable and failed states. Never imply availability before detection. Show the remote Agent executable version beside the selector or indicate an unknown version. Suggest an update only for a newer bundled version. Include the bundled version and warn about downgrades in confirmation.

- Share one compact creation row and scrollable resume list. Place the radio and required or optional name field side by side, wrapping when needed. Preserve occupancy, rename and tag actions. Show status and actions for the selected provider only. Allow retry on failure and creation when the list is empty. Keep connection lifetime, disconnect recovery, reconnect impact and resource risks visible. Follow [SSH-03](./connections.md#ssh-03) and [SSH-05](./connections.md#ssh-05) for probe timing, confirmation and failures. Describe the current session when already attached. Check narrow screens, long errors, both themes, Chinese and English wrapping and access to actions during scrolling.

## UI-08

**Use the platform and visible viewport on mobile.** [Platform detection](../../../src/lib/platform.ts) chooses the shell. A narrow desktop window keeps desktop capabilities while adapting layout. See [PLAT-01](./platform.md#plat-01) and [PLAT-02](./platform.md#plat-02) for platform capabilities and background behavior.

- The [mobile shell](../../../src/styles/mobile-shell.css) uses `--mobile-app-viewport-height` with a `100dvh` fallback and safe-area insets. The regular layout has a header of at least 48, a 44-high tab bar, a flexible workspace, an optional 44-high key row and bottom navigation items of at least 56. Hiding the keys releases the row.
- Connection action buttons, settings choice buttons and settings comboboxes are at least 44 high on mobile. Minimum terminal key width is 42 for regular keys and 58 for wide keys. Draw gaps with pseudo-elements. Hold, slide-out and repeat use the full button bounds. Use `--mobile-pressed` for press feedback and provide touch access to essential actions.
- Android hides the header and bottom navigation while the IME is open, retaining compact settings access. Landscape also hides the header and sets the navigation item minimum height and key bar height to 40. On iOS, constrain dialogs to the visible viewport and safe area. Regular inputs and textareas use at least 16px type. Preserve xterm's own IME positioning and sizing.

## UI-09

**Trace every interaction by action and state.** Start from the user action. Describe the target, trigger, duration and outcome on completion or cancellation. New entry points reuse the applicable feedback. When feedback changes, follow [LINK-10](./change-impact.md#link-10) to find every equivalent action. Use the table to catch omissions. The same rule covers unlisted interactions. Review only supported actions and preserve existing behavior and business conditions when styling them.

**Manage visual feedback and layout separately for every basic interaction.**

- **Share feedback.** Equivalent actions in the same state share background, text, icons, borders, shadows, markers, opacity and transitions. Implement them in [UI-05](#ui-05) components or shared styles. Shared colors and dimensions follow [UI-02](#ui-02) and [UI-03](#ui-03). Sharing a color token alone is insufficient.
- **Preserve layout.** Pages arrange controls and supply actual state. Keep existing row height, indentation, padding, gaps and arrangement when aligning feedback. State changes must leave content in place.
- **Justify variants.** A page, container, component name or existing override alone cannot justify adding or omitting feedback. Only explicit requirements, functional meaning, accessibility or platform capabilities can justify a difference. First record its reason, scope and effect in the owning SPEC, then implement it as a shared variant.

**Shared state styles.** Define these in [tokens.css](../../../src/styles/tokens.css). Follow [LINK-10](./change-impact.md#link-10) through shared components, native controls, handwritten CSS and the prototype.

| State | Shared rule | Differences to preserve |
| --- | --- | --- |
| List row hover | Use `hover:bg-list-hover` or `var(--color-list-hover)`, a 6% foreground tint over transparency. Reuse it for equivalent focus-within backgrounds | Selection, loading and drop feedback take precedence. Menu highlights, tool buttons, option cards and touch presses retain their variants |
| Keyboard focus | `ring-focus ring-ring` and `outline-focus outline-ring` share `--ring-width-focus` and `--ring`. Use 1px in light and desktop dark themes and 2px in mobile dark themes | Preserve inset placement and offsets. Suppress duplicate inner rings when a composite field indicates group focus. Keep drop borders and decorative rings separate |
| Errors | Use `text-error-foreground` for validation, operation and connection failure messages and error icons. Use red 700 in light themes and red 300 in dark themes | Preserve destructive actions, risk warnings and required markers. Keep tinted error surfaces and borders without coloring retry buttons |
| Disabled | Controls, menu items and associated labels use `opacity-disabled` or `var(--opacity-disabled)` at 50%. Apply opacity once per visual layer | Preserve disabled conditions, read-only behavior, hints and event handling. Drag previews, decorative icons and secondary text are independent |

| Action and state | Appearance and feedback | On exit or when states overlap |
| --- | --- | --- |
| Enter, browse, hover | Convey action hierarchy at rest. Use the variant's hover color on hover-capable devices. Account for keyboard focus and touch access to inline actions | Restore the underlying state on pointer exit. Hover preserves selection, errors and focus |
| Click, tap, hold, activate by keyboard | Show press feedback on the actual target. Follow [UI-08](#ui-08) for touch. Distinguish holding from toggling | Clear transient feedback on release, cancellation or loss of capture. Preserve actual toggle results |
| Move focus, type, edit, validate | Indicate focus under [UI-10](#ui-10). Show group focus on a composite field's container while keeping internal buttons identifiable. Explain errors near the field | Keep errors visible during focus. Clear them after validation succeeds. Blur alone does not imply success |
| Select, check, toggle | See persistent selection below. Keep checkmarks for multiple selection and position for switches. Distinguish the current tab from a keyboard candidate | Keep the current value visible when focus or the pointer moves. Temporary highlights preserve the chosen value |
| Expand, collapse, open overlays, inspect hints | Keep arrows and triggers consistent with content visibility. Show menu highlight and selection together. Keep actions accessible independently of hints | Clear expanded and temporary highlights on close. Restore focus as specified and check overlays portaled to `body` |
| Disabled and read-only | Reduce emphasis and suppress actionable hover or press feedback for disabled controls. Keep read-only content legible and preserve supported focus, selection and copying | Preserve the value while disabled. On reactivation reflect the current value, focus and validation |
| Scroll, drag, reorder, resize | Distinguish scroll regions, drag sources, drop targets, insertion points and resize handles. Give drag feedback priority over ordinary hover | Clear indicators on target exit, completion or cancellation. Reflect the actual position and selection |
| Submit, load, show progress, cancel, retry | Show busy state, progress or results near the target. Distinguish empty, success, warning and failure states from destructive actions. See the feedback table below | Preserve concurrency and cancellation rules. End the corresponding feedback on completion, failure or cancellation. Stale results must not overwrite the current operation |

**Overlapping states.** For combinations that can occur, check availability, current value, focus location and transient feedback independently. For example, an outline shows focus while a tint and marker show the selected row. Ending one state removes only its own feedback without hiding other states or shifting the layout.

**Persistent selection.** When users still need to identify the chosen object, view, mode or value in a group after the pointer or focus moves away, the selection persists. Evaluate each group independently. Multiple groups can have a selection at once. Every presentation of that state uses the [shared selection style](../../../src/styles/selection.css), including active tabs, navigation, mode selectors and their menus. This applies equally to horizontal, vertical, icon-only and compact layouts.

- Apply `selectable-row` to the item. Use the attribute that reflects the actual choice or map it to `data-selected`. Mark the main label and icon with `selection-label` and `selection-icon` as needed. For inset surfaces, align the marker to the visible left edge while preserving the hit area.
- Apply the style in shared components so future consumers inherit it. Select and menu options keep the chosen value marked as keyboard focus moves. Mark each selected item in a multi-selection and retain checkmarks and radio indicators.
- Use a subtle primary tint, a stronger foreground title and a primary icon. Place one short primary marker at the left edge, 2px wide with 25% clearance above and below and a `--radius-xs` radius. Keep it out of flow and pointer targeting. Preserve selection on hover and remove it on deselection. Avoid full-height dark borders and inset shadows tracing the left corners.
- Keyboard candidates, input focus, editing, loading, dragging, momentary presses and independent switches each have their own feedback. An `active` or `checked` attribute alone does not imply selection. Visual changes read existing choices and preserve the conditions for selecting, clearing and submitting them.

**Results and notifications.**

| Situation | Feedback and duration |
| --- | --- |
| Empty, loading, failed | Distinguish these states within the module. Place field errors by the affected input and expose existing correction or retry actions. Allow long technical details to expand without obscuring primary actions |
| Connecting and reconnecting | Follow [CONN-02](./connections.md#conn-02) and [CONN-03](./connections.md#conn-03). Show status and available actions for the right session. [ConnectionLogo](../../../src/components/layout/ConnectionLogo.tsx) illustrates the phase. Neither a completed animation nor a retained frame signals success |
| Global notifications | [Toast](../../../src/components/ui/toast.tsx) shows up to five at once. Info and success use `status` and close after 4.5 seconds, or 6 seconds with files. Hover or focus pauses the timer. Errors use `alert` and stay until dismissed |

Regular button color, dialog and toast transitions take 150ms. Respect `prefers-reduced-motion` by reducing movement and scaling and keeping the welcome and connection marks still. Icons, text and control state must still convey the outcome without motion. See [PLAT-02](./platform.md#plat-02) for [welcome page](../../../src/components/layout/WelcomePage.tsx) replay on Android resume.

**Shared components provide complete feedback by default.** Choose a shared variant that expresses the action. Callers supply the actual state and layout. Native controls and custom views reuse the same feedback. Map each business state to its label, color, icon and motion in one place. Compact views may hide text if the accessible name and full hint remain available.

| Action | Feedback and boundaries |
| --- | --- |
| Locate and operate controls | Native actions use the theme focus outline. Composite search fields show one outer ring. Tool buttons share a hover tint and show a press on the enabled target until release. Draw keycaps and inset surfaces within their visible bounds. Dim associated labels and values when disabled and suppress hover on disabled sliders |
| Cancel and delete | Form cancellation uses `outline`. Destructive menu items retain their color at rest, on hover and during keyboard highlighting. Inline delete icons emphasize danger during interaction, standalone destructive actions keep that emphasis and final destructive confirmations retain a solid fill |
| Identify connection phase | Follow [CONN-02](./connections.md#conn-02). Connected uses success, disconnected and reconnecting use warning, failure uses error, connecting and authenticating use primary, idle and closing use muted. Preserve tab aggregation order across splits and use each focused pane's own phase |
| Read, refresh and show results | Show loading, empty and error feedback based on existing requests. Refresh stays visible with a populated field. Preserve result types and use the error foreground for failures in panels, updates and task details. Keep cancellation and normal progress distinct from errors. Never infer state from translated text. Preserve defaults, submission, concurrency, retry and cleanup |
| Expand and inspect | Reflect the actual expansion state. Native summaries share hover and focus feedback. Provide full hints for truncated labels and follow [UI-10](#ui-10) for icon buttons |
| Scroll, sort and resize | Where panels hide scrollbars, show shared edge hints on main lists and independent scroll regions according to remaining content. Use 20% opacity for a source with a separate preview and 55% for an item moving directly. Avoid stacking disabled opacity. Preserve insertion and drop targets. Resize handles share hover and drag emphasis and outlines while retaining orientation and hit areas. Suppress unnecessary movement, scaling and looping under reduced motion |

**Combined states.** Check hover while disabled, focus on destructive items, disabled drag sources, refreshing populated fields, overflow with hidden scrollbars, and simultaneous hover and keyboard focus. Track changes to click targets, timers, pointer capture or focus flow separately under CORE-01.

**Ending and resuming interactions**

- Track hover and focus inside each timed toast independently. Resume the remaining time only when both have left. Moving focus between its controls keeps the countdown paused. Errors still require manual dismissal.
- Sidebar and split handles capture the initiating primary pointer and ignore other pointers. End the drag on release, cancellation, lost capture, window blur or unmount. Keep the last valid size and restore the previous cursor and text selection. Preserve axes, hit areas and limits.
- On desktop, connection types, session tree rows including background session entries, pinned and regular tabs, the bottom quick command bar and rows in the quick command manager share a mouse cursor. Keep the arrow on hover, press and click. Show a curled hand only when a drag starts. Use a 24px canvas, a white hand about 17px across, a dark 1.5px outline and no shadow. Fall back to the system `grabbing` cursor if the image fails to load. Keep the hand over gaps, forms, backdrops and split targets inside the window. Restore the underlying cursor on release, cancellation, window blur or unmount.
- Preserve mouse activation distances of 6px for connection types and the quick command manager, 5px for tree rows and 8px for tabs and the bottom quick command bar. Keyboard, touch and pen input leave the mouse cursor alone. Mobile key sorting, file drops and resizing do not use the sorting cursor.
- Desktop sortable items share a six-dot grip on the right. Hide it by default, show it at 45% opacity on hover and keep it fully visible on keyboard focus or touch screens. Hide grip icons in the list and preview during sorting, then restore them. Keep row height, indentation and columns stable. For connection types and the quick command manager, hold for 200ms on touch screens to drag. Moving more than 5px before activation allows scrolling.
- The [shared drag preview](../../../src/components/ui/SortableList.tsx) keeps the original size with an opaque surface, fine outline and floating shadow. Show the source at 20% opacity. Avoid scaling, rotation and duplicate selection markers. The preview accepts neither focus nor pointer input. Use horizontal insertion lines for vertical lists, vertical lines for horizontal strips and inset outlines for grid cells and folder targets. For the session tree and tabs, offset the pointer preview by one row below, or above when space runs out. Keep hit testing at the original pointer coordinates. Use 150ms ease-out for shifting, settling and keyboard preview movement. Disable transitions under reduced motion. Pointer previews follow immediately. Clear the preview and indicators on completion or cancellation.
- The [mobile terminal key bar editor](../../../src/components/terminal/MobileTerminalKeyBarEditorDialog.tsx) retains the left six-dot grip, 6px activation distance, keyboard sorting and independent remove button on the right. Hide grip icons while sorting. Show only the key label in the shared preview and outline the grid destination. Preserve wrapping for keys of different widths. Save valid changes immediately. Cancellation, missing targets and unchanged positions do not write settings.
- Desktop split and SFTP targets share a light tint, 2px inset outline, medium corners and an opaque icon and label. Keep the background sharp and let pointer events pass through. Preserve the four half-pane targets and icon-only hints in narrow areas. Handle splits under [WORK-03](./workspace.md#work-03). Show the upload list hint only over an eligible SFTP sidebar and clear it on exit or release. Preserve upload and conflict handling under [SFTP-02](./sftp.md#sftp-02).
- The bottom quick command bar preserves the command font size and supports whole-item dragging in bar and panel modes. See [TERM-02](./terminal.md#term-02) for click and menu actions. Preserve tree and tab drop rules from [WORK-01](./workspace.md#work-01) and [WORK-03](./workspace.md#work-03). Omit grips on root nodes, prioritize loading icons and retain mobile tree handle targets. Keep desktop tab grips clear of close buttons and preserve the mobile tab layout. Retain indentation, pinned and regular tab groups, split targets and mobile in-bar sorting limits.
- In the quick command manager, drag from the command content, timestamp, row whitespace or grip. Clicking the content still opens the editor. The checkbox, edit and delete buttons operate independently without initiating a drag. Preserve keyboard sorting and the grip's focus outline. See [TERM-02](./terminal.md#term-02) for order changes and cancellation.

## UI-10

Only the desktop window with keyboard focus handles [view shortcuts](./workspace.md#work-05). They never reserve system-wide hotkeys. Active menus, dialogs and IME composition retain their input. Keys consumed by view switching must not reach the terminal or trigger browser defaults.

**Keyboard and copy.** Preserve component semantics, Tab order and `focus-visible` indicators. Keep `ring-focus ring-ring` on inputs and the relevant focus outlines on lists and tabs. Route keys to the active menu or dialog and restore focus through the existing path when it closes. Prevent those keys from reaching the terminal. See [TERM-01](./terminal.md#term-01) for terminal input.

- Supply localized `aria-label` or `sr-only` names for icon-only controls. Hide decorative graphics from assistive technology. Hover hints are supplementary. Errors, selection and connection phases need cues beyond hue.
- Use `useI18n` for copy and specific verbs such as “Connect” and “Save changes” for actions. Follow [CORE-04](../../../SPEC_EN.md#shared-constraints) when renaming or changing meaning. Update keys, every caller and all translations, then remove obsolete keys.
- Wrap long explanations. When truncating a tab, path or host on one line, keep the full text accessible. Reserve space for close, submit, switches and status icons. Respect sensitive data boundaries in hints and error details.

## Acceptance scenarios

Select the rows affected by the change. Report the clause IDs, findings and any remaining manual checks. Follow the [project verification rules](../../../AGENTS.md#验证约定).

| Change | Observable result |
| --- | --- |
| Basic interactions · UI-05, UI-09, UI-10 | Trace each action to equivalent controls and check resting, triggered, ongoing, exit and cancellation states. Cover keyboard, pointer and touch as applicable, including hover on selection, focus on invalid input and recovery after busy states. Align feedback for equivalent actions and explain intentional differences |
| Shared state styles · UI-02, UI-09 | Unselected rows share a hover tint. Selected rows keep selection visible. Rings and outlines follow theme widths without duplicate rings on composite fields. Validation and operation errors share the error foreground while destructive actions retain their styling. Disabled controls dim once and recover on reactivation |
| Theme or shared control · UI-02 through UI-05 | Primary actions, disabled text and focus remain distinguishable in light, desktop dark, mobile dark and custom themes. A menu portaled to `body` matches the theme. Switching back to system mode clears old overrides |
| Persistent selection · UI-02, UI-06, UI-09 | Trace equivalent choices across light, dark and custom themes and touch entry points. Each selected item has one short centered marker at the left edge. Unselected items have none. Preserve height, indentation and content positions. Hover and focus leave the marker visible. Nested session rows have no hierarchy guides or dark edges along the left corners |
| Workspace · UI-06, UI-10 | Long titles leave tab closing accessible. Input follows the focused split pane. Opening the sidebar does not redirect input to another session. Native remote windows stay behind dialogs |
| Connections and settings · UI-07 | At viewport width 559 → 560 the protocol list becomes a sidebar. At field container width 301 → 300 paired fields stack. At settings content width 519 → 520 labels move into a left column. Actions remain reachable after scrolling |
| Mobile and interaction · UI-08 through UI-10 | Editing and back remain available after keyboard appearance or rotation. Long translations leave actions visible. Connection failure remains clear with reduced motion. The key that closes a dialog never reaches the terminal |
