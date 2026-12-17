# Design: FlowForge

> FlowForge's UI is built on the **UX4G Design System**, following its contract (`E:\Jaypal\UX4G\Design.md`) and skill (`E:\Jaypal\UX4G\SKILL.md`).
> Class and token names below were **verified against the shipped package `ux4g-web-components@3.4.0`** (styles/ux4g.css + README), not inferred from docs.
> UX sources: `Documentation/03-UX-Research-Personas-Flows-IA` (personas, flows, IA, status system).

---

## 1. Design principles

| # | Principle | In practice |
|---|---|---|
| 1 | **Speak the officer's language** | "Workflow", "Step", "Rule", "Checks", "Test run", "Go live". Never "BPMN", "DMN", "gateway" in the main UI |
| 2 | **Show, then ask** | AI proposes; the user sees the diagram and the change before anything is saved as final |
| 3 | **Every change is visible and undoable** | "Changes" tab diff for each version; one-click undo |
| 4 | **Problems explained in plain words** | Checks say what is wrong and what to do; clicking one selects the step |
| 5 | **Safe by default** | Nothing goes live without passing checks, a test run and a different approver |
| 6 | **Approver-ready** | One review pack: what changed, checks, test results; decision in ≤ 10 min |
| 7 | **Bilingual by design** | Gujarati and English side by side; Noto Sans covers both scripts |
| 8 | **Accessible for every officer** | WCAG 2.1 AA, keyboard-first, 44×44 px targets, colour never the only signal |

## 2. Delivery

- **npm `ux4g-web-components@3.4.0`** (Node project → contract §0.6 option 2). No CDN mixing.
- Angular setup: `ux4g-web-components/styles.css` is the first entry of `styles` in `angular.json`
  (then the bpmn-js CSS, `theme.css`, `app.css`), and `src/main.ts` starts with
  ```ts
  import 'ux4g-web-components/design-system';   // runtime: Modal, Tab, Drawer, Tooltip, Accordion, Alert, Dropdown
  ```
- Shared UX4G pieces live in `src/app/shared/` (alert, tags, breadcrumb, textarea, loading, decision form, diagram, navbar).
  Where a UX4G element is the component itself (alert, tag), the Angular host element carries the UX4G classes.
- `index.html`: `<html lang="en" data-theme="light">`. `data-theme` is **required** (no fallback theme). Gujarati screens set `lang="gu"` on the relevant container.
- Class composition rule: **always base + variant + size**, e.g. `ux4g-btn ux4g-btn-primary ux4g-btn-m`, correct under every UX4G composition model.

## 3. Colour palette

**Theme: FlowForge brand on UX4G**: approved 17 Dec 2026. Tokens: [`frontend/src/theme.css`](frontend/src/theme.css).

### Brand story: why these colours

FlowForge turns a government order into a living process. The palette draws on India's national colours as *inspiration* (not a copy of the flag, which the Flag Code reserves) and on what each colour does in a workflow product:

| Role | Name | Anchor | Meaning | Used for |
|---|---|---|---|---|
| **Primary** | **Chakra Navy** | `#25459C` | The navy of the Ashoka Chakra: a **wheel**, the original symbol of continuous, rule-bound movement, which is exactly what a workflow is. Navy/blue is also the most widely trusted colour for government and enterprise systems: stability, accountability, calm. | Primary buttons, navigation, links, focus ring, selected step, brand text |
| **Secondary** | **Kesari Saffron** | `#A85D00` (text) · `#F99417` (accent) | Saffron stands for courage and energy, here the **"forge"**: the moment a rule becomes a working service. Warm and Indian, it gives the product its own identity next to standard government blue. | Logo mark, hero highlights, "Go live" celebration, key callouts. **Brand accent only** |
| **Tertiary** | **Sutra Violet** | `#8557BF` | *Sutra* = thread / rule. Violet signals intelligence and imagination, and keeps continuity with UX4G's own default violet. | Everything **AI-assisted**: "AI draft" tag, assistant messages, suggested changes |
| Status | UX4G Success / Warning / Error / Info | unchanged | Functional colours stay national-standard so every UX4G service reads the same. Success green also completes the tricolour story: **green = growth = Live**. | Checks, test results, workflow status, alerts |

### Ramps (override full 50–950: dark theme uses step 300, light uses 600/700/800 + 50–300 tints)

| Step | Chakra Navy | Kesari Saffron | Sutra Violet |
|---|---|---|---|
| 50 | `#EDF1FC` | `#FFF5EA` | `#F5F0FB` |
| 100 | `#CED9F8` | `#FFEBD4` | `#E6DAF5` |
| 200 | `#A8BCF1` | `#FFD9AC` | `#D4C0ED` |
| 300 | `#839FE9` | `#FFBE6F` | `#C0A5E3` |
| 400 | `#6183DF` | `#F99417` | `#AB8BD6` |
| 500 | `#4168D3` | `#D27502` | `#9871CA` |
| 600 | `#25459C` | `#A85D00` | `#8557BF` |
| 700 | `#1B3785` | `#7E4600` | `#6F3DAF` |
| 800 | `#132B6C` | `#4F2B00` | `#572F8C` |
| 900 | `#0D1F51` | `#271600` | `#42226B` |
| 950 | `#081537` | `#0F0800` | `#2F174F` |

Built by matching **UX4G's default luminance at every step** with FlowForge hues, so contrast behaves like the tested UX4G defaults.

### Verified contrast (WCAG 2.1 AA)

| Check | Chakra Navy | Kesari Saffron | Sutra Violet | Need |
|---|---|---|---|---|
| 600 as text on page `#FAFAFA` | 8.35 ✅ | 4.76 ✅ | 4.89 ✅ | 4.5 |
| White text on 600 (button) | 8.71 ✅ | 4.96 ✅ | 5.11 ✅ | 4.5 |
| White on 700 (hover) | 10.87 ✅ | 7.60 ✅ | 7.09 ✅ | 4.5 |
| 700 text on 50 tint | 9.62 ✅ | 7.06 ✅ | 6.33 ✅ | 4.5 |
| Dark theme: 300 on `#171717` | 6.92 ✅ | 10.97 ✅ | 8.31 ✅ | 4.5 |
| Dark button: `#171717` on 300 | 6.92 ✅ | 10.97 ✅ | 8.31 ✅ | 4.5 |

### Colour usage rules

1. **One primary action per view** in Chakra Navy (`ux4g-btn-primary`). Everything else outline/text.
2. **Saffron is never a status.** Its hue is close to UX4G Warning (33° vs 27°), so saffron appears only on brand elements (logo, hero, go-live moment) and never on checks, alerts or tags. Saffron text uses step 600+ only; 400/500 are for non-text accents on white.
3. **Violet means "AI made this".** Always paired with the `auto_awesome` icon and the words "AI draft"/"Suggested". Once a human accepts it, it takes normal neutral styling.
4. **Status = colour + icon + label**, using UX4G status tokens only (§ status system below).
5. Never hard-code these hex values in components. Use UX4G classes/tokens; `theme.css` is the only place they appear.
6. Check Light **and** Dark for every new screen.

```css
/* frontend/src/theme.css (excerpt) — confirmed UX4G tokens only, set once at :root */
:root {
  --ux4g-color-primary-600:   #25459C !important;  /* Chakra Navy */
  --ux4g-color-secondary-600: #A85D00 !important;  /* Kesari Saffron */
  --ux4g-color-tertiary-600:  #8557BF !important;  /* Sutra Violet */
  /* … full 50–950 ramps in the file … */
}
```

### Semantic tokens in use (values after FlowForge theme)

| Purpose | Token / class | Light | Dark |
|---|---|---|---|
| Page background | `Background/Neutral/Default` | `#FAFAFA` | `#171717` |
| Cards, panels | `Background/Neutral/Elevated` · `--ux4g-bg-neutral-elevated` | `#FFFFFF` | `#0A0A0A` |
| Secondary surface | `Background/Neutral/Soft` · `--ux4g-bg-neutral-soft` | `#F5F5F5` | `#262626` |
| Brand / primary action | `Background/Brand/Primary/Strong` | `#25459C` | `#839FE9` |
| Body text | `Text/Neutral/Primary` · `ux4g-text-neutral-primary` | `#171717` | `#FAFAFA` |
| Secondary text | `Text/Neutral/Secondary` · `ux4g-text-neutral-secondary` | `#404040` | `#E5E5E5` |
| Hints (default bg only) | `Text/Neutral/Tertiary` · `ux4g-text-neutral-tertiary` | `#737373` | `#D9D9D9` |
| Focus ring | `Focus/Outline` | `#25459C` | `#839FE9` |
| Success / Error / Warning / Info text | `ux4g-text-success` / `-error` / `-warning` / `-info` | `#00522C` / `#8A1A16` / `#AD4E00` / `#006D75` | `#80DA88` / `#FFB3AE` / `#FFC973` / `#91E8E0` |

Contrast cautions from the contract (§9): do **not** put `Text/Neutral/Tertiary` on `Soft` (4.35:1 fails); use `Elevated`, not `Soft`/`Subtle`, to separate surfaces in Dark.

### Workflow status system (colour + icon + label, never colour alone)

| Status | Tag classes | Icon (Material) |
|---|---|---|
| Draft | `ux4g-tag ux4g-tag-tonal-neutral ux4g-tag-s` | `edit_note` |
| Checked | `ux4g-tag ux4g-tag-outline-info ux4g-tag-s` | `fact_check` |
| Tested | `ux4g-tag ux4g-tag-outline-success ux4g-tag-s` | `science` |
| Pending approval | `ux4g-tag ux4g-tag-filled-warning ux4g-tag-s` | `hourglass_top` |
| Returned | `ux4g-tag ux4g-tag-filled-error ux4g-tag-s` | `undo` |
| Live | `ux4g-tag ux4g-tag-filled-success ux4g-tag-s` | `check_circle` |
| Replaced / Retired | `ux4g-tag ux4g-tag-outline-neutral ux4g-tag-s` | `history` / `archive` |

## 4. Typography

Noto Sans only (`--ux4g-font-family-base`; covers Gujarati). Bind by class, never raw sizes.

| Use | Class |
|---|---|
| Page title (h1) | `ux4g-heading-l-strong` |
| Section heading (h2) | `ux4g-heading-s-strong` |
| Card / panel title (not in outline) | `ux4g-title-s-strong` *(Title scale per contract §4)* |
| Body | `ux4g-body-m-default` |
| Secondary / table text | `ux4g-body-s-default` |
| Labels, meta | `ux4g-label-m-default` |
| Hero (landing only) | `ux4g-heading-xl-strong` |

Rule: **Heading** for page structure (h1–h6), **Title** for bounded surfaces (card, modal, panel).

## 5. Spacing, radius, elevation

- Spacing utilities by **role**, not value: `ux4g-gap-*` between siblings, `ux4g-p-*` inside containers, `ux4g-m-*` between sections. Never assume `space-N` = N px.
- Radius: `ux4g-radius-m` for cards/panels, `ux4g-radius-full` for pills (already in Tag).
- Elevation: `ux4g-shadow-l1` cards, `ux4g-shadow-l3` drawers/modals (pair shadows; theme-aware).
- Grid: `ux4g-container` / `ux4g-row` / `ux4g-col-*`; breakpoints per contract §8 (portrait tablet = Mobile grid).

## 6. UI components: plan per screen

All names verified in 3.4.0.

| Component | Classes (base + variant + size) | Where |
|---|---|---|
| Navbar | `ux4g-navbar` › `ux4g-navbar-wrap` › `ux4g-navbar-logo`, `ux4g-navbar-links`, `ux4g-navbar-right` | App shell, all screens |
| Breadcrumb | `ux4g-breadcrumb` › `ux4g-breadcrumb-list` › `ux4g-breadcrumb-item` / `-link` | Studio, Review: "Workflows › Trade Licence › v3" |
| Button: primary | `ux4g-btn ux4g-btn-primary ux4g-btn-m` | New workflow, Generate, Send for approval, Approve |
| Button: secondary | `ux4g-btn ux4g-btn-outline-primary ux4g-btn-m` | Run test, Undo, Cancel |
| Button: tertiary | `ux4g-btn ux4g-btn-text-primary ux4g-btn-s` | Inline actions, "View changes" |
| Button: destructive | `ux4g-btn ux4g-btn-outline-danger ux4g-btn-m` | Return with remarks, Retire |
| Icon button | `ux4g-icon-btn ux4g-icon-btn-text-primary ux4g-icon-btn-m` | Zoom/fit, close, sign out (with `aria-label`) |
| Card | `ux4g-card ux4g-card-outline` › `ux4g-card-header` / `-title` / `-body` / `-footer` | Dashboard tiles, review pack sections |
| Table | `ux4g-table ux4g-table-m ux4g-table-zebra-rows` | Workflow list, test-run cases, audit log |
| Tag | see §3 status system | Status everywhere |
| Textarea | `ux4g-textarea-container` › `ux4g-textarea ux4g-textarea-l` + `-helper` / `-counter` | "Describe your process", chat input, remarks |
| Input | `ux4g-input-container` › `ux4g-input ux4g-input-m` + `ux4g-input-helper` | Forms, search |
| Select | `ux4g-select ux4g-select-m` | Language (English / ગુજરાતી), role pickers |
| Tabs | `ux4g-tab ux4g-tab-underline ux4g-tab-m` › `ux4g-tab-list` / `-item` / `-panel` | Studio: Diagram · Forms · Rules · Changes |
| Alert | `ux4g-alert ux4g-alert-error|warning|info|success` | AI unavailable, checks summary, deploy result |
| Status Pipeline | `ux4g-status-pipeline` (+ `-step`, `-completed`, `-step-pending`) | Lifecycle header: Draft → Checked → Tested → Approval → Live |
| SLA badge | `ux4g-sla-badge ux4g-sla-badge-pill` | Task inbox time limit |
| Stepper | `ux4g-stepper` | "New workflow" wizard (Describe → Review → Save) |
| Drawer | `ux4g-drawer ux4g-drawer-right` | Step inspector on narrow screens |
| Modal | `ux4g-modal` › `ux4g-modal-box` / `-body` / `-actions` | Confirm approve / go live |
| Empty State | `ux4g-empty-state` › `-icon` / `-content` | No workflows, empty inbox |
| Spinner | `ux4g-spinner ux4g-spinner-m` | Generating (with "Drafting your workflow… ~10 s") |
| Text link | `ux4g-text-link ux4g-text-link-m` | In-text navigation |
| Divider | `ux4g-divider-horizontal` | Panel sections |
| Footer | `ux4g-footer` | Landing / sign-in |

### Gaps: no UX4G equivalent (custom, minimal, documented)

| Need | Why custom | Constraint |
|---|---|---|
| BPMN canvas | bpmn-js renders SVG; UX4G has no diagram component | Container only; colours via UX4G tokens (`var(--ux4g-…)`) |
| Studio 3-pane layout (Conversation · Canvas · Checks) | App-specific layout | CSS grid using UX4G spacing tokens; collapses to tabs on Mobile |
| Diff highlighting (added / changed / removed steps) | No diff component | Use status tokens (success / warning / error) + icons `+ ~ −` |
| Chat bubbles | No chat component | `ux4g-card` for bubbles if acceptable; otherwise minimal CSS on tokens |
| Chip | Listed in contract but **absent in 3.4.0** (`ux4g-chip*` = 0 matches) | Use Tag instead |
| Accessibility Bar | Listed in contract §12 but not found by grep in 3.4.0 | Re-check README before relying on it |
| Skip link | `ux4g-sr-only` exists but has no focusable variant | `.ff-skip-link` in `app.css`: off-screen until focused, padding tokens only; styled as `ux4g-btn-primary` |
| "AI draft" marker | No tertiary Tag variant in 3.4.0 | `ux4g-tag-tonal-neutral` + `ux4g-text-tertiary` icon (violet = AI, §3) |

## 7. Accessibility checklist

- WCAG 2.1 AA; 44×44 px targets; visible `Focus/Outline` on every control; no per-variant focus colours.
- Status = colour + icon + text. Disabled = `aria-disabled` + reason text.
- Diagram: every step also listed in an accessible "Steps" list; keyboard select from Checks.
- Inputs: avoid relying on `Control/Border/Default` alone (1.21:1 fails 1.4.11): known UX4G debt; keep labels + helper text visible.
- Test in Light **and** Dark, Mobile/Tablet/Desktop modes, keyboard-only, 200 % zoom.

## 8. Frontend compliance review (17 Dec 2026)

**Result: compliant (rebuilt 17 Dec).** The placeholder UI was replaced; all 11 findings of the first review are fixed.

| # | First-review finding | Fixed by |
|---|---|---|
| 1 | Package not installed | `ux4g-web-components@3.4.0` (exact); `main.tsx` imports `styles.css` + `design-system`, then `theme.css`, then `app.css` |
| 2 | No `data-theme` | `<html data-theme data-mode>` (see gap G-1) |
| 3 | Hard-coded hex | `styles.css` deleted. Only hex left is the logo SVG asset |
| 4 | Segoe UI | UX4G Noto Sans (bundled fonts) |
| 5–7 | Custom button, nav, table, pill, alert, card | `ux4g-btn-*`, `ux4g-navbar`, `ux4g-table`, `ux4g-tag-*`, `ux4g-context-alert`, `ux4g-card`, plus breadcrumb, tab, textarea, form-select, spinner, empty-state, status-pipeline, icon-btn, dropdown/list (mobile nav) |
| 8 | Raw px spacing | `ux4g-gap-*`, `ux4g-p*-*`, `ux4g-radius-*`; one fixed canvas height in `app.css` (documented gap) |
| 9 | Colour-only status, glyph logo | `StatusTag`: tag + Material icon + label; SVG logo in brand colours |
| 10 | Disabled without reason | "Run test" / "Send for approval": `aria-disabled` + visible reason linked by `aria-describedby` |
| 11 | No dark / responsive check | Checked light + dark, 375 px mobile + desktop in the browser preview |

**Class check (Angular, 17 Dec):** all 161 `ux4g-*` classes in `src/app/**` and `src/index.html` were grepped against the shipped `ux4g.css`: 0 unknown (the spinner variant name matches the stylesheet's `[class*=spinner-][class*=-split]` attribute selectors).

### Package vs documentation gaps found while building (report upstream)

| # | Gap | What we did |
|---|---|---|
| G-1 | Docs say dark theme = `data-theme="dark"`; 3.4.0 CSS only switches dark tokens on `[data-mode=dark]` / `.dark` | Set both attributes (`src/theme-mode.ts`) |
| G-2 | Alert docs show toast markup only; no inline example | Used the grid areas in shipped CSS: `ux4g-context-alert ux4g-alert-{kind}` › `ux4g-alert-icon` / `-title` / `-message` |
| G-3 | Runtime rewrites `.ux4g-textarea-counter` `textContent` on `input` | Angular binds `[textContent]` from the value, so it is set again on every change |
| G-4 | Dropdown runtime cancels clicks on `.ux4g-list-item-row` (treats as selection), so plain links inside the mobile nav menu don't navigate | `routerLink` navigates in code; the menu closes on route change via the runtime's own toggle |
| G-5 | `ux4g-navbar-logo` applies `brightness(0) invert(1)` in dark mode (meant for one-colour emblems) | Not used on the full-colour FlowForge mark |
| G-6 | README names `ux4g-spinner-primary-full`, `ux4g-input-md`, `ux4g-tab-md`; CSS uses `-s/-m/-l` sizes | Trusted stylesheet + web.ux4g.gov.in contracts |

### Diagram (bpmn-js) notes
- Colours read from UX4G semantic tokens at render, so the diagram follows light/dark.
- Mouse wheel scrolls the page (bpmn-js wheel-pan disabled; it trapped page scroll). Zoom out / fit / zoom in are `ux4g-icon-btn` buttons; drag to pan.
- Loaded lazily (`@defer` + dynamic import, own ~200 kB chunk) so the list page stays light.
- Text alternative: the Steps tab lists every step, role, and time limit.

### Dev-only preview
`npm run preview` builds the real app with `preview/dev-stub.ts` swapped in for `src/dev-stub.ts` (angular.json `fileReplacements`, preview configuration only). The stub answers the API from fixtures, with no sign-in. Choose the role with `?as=owner|approver|clerk|applicant`; the lifecycle (test → submit → approve → live) can be walked through. Production builds contain no stub (checked: no fixture strings in `dist/`).

### Layout notes (Angular build)
- A 12-column grid with `ux4g-gap-m` (36 px) needs 11 × 36 = 396 px of gaps: wider than a 375 px phone. 12-column grids use `ux4g-gap-xs`.
- `ul` is reset by UX4G, `ol` is not (shows numbers): use `ul` for visual lists.
- Never give a component an input named `id`: Angular also writes it on the host, so the label points at the wrapper (found on the chat field).
