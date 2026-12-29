---
name: Dividend Tracker
description: Your holdings, their value and each one's next dividend, from the previous trading day's close.
colors:
  page: "#f9f9f9"
  surface: "#ffffff"
  ink: "#191919"
  ink-muted: "#666666"
  gridline: "#e7e7e7"
  axis: "#c2c2c2"
  hairline: "rgba(11, 11, 11, 0.1)"
  wash: "rgba(11, 11, 11, 0.05)"
  ledger-blue: "#257de0"
  alert-red: "#dc3c3d"
  page-dark: "#0b0b0b"
  surface-dark: "#191919"
  ink-dark: "#efefef"
  ink-muted-dark: "#9c9c9c"
  gridline-dark: "#303030"
  axis-dark: "#474747"
  hairline-dark: "rgba(255, 255, 255, 0.1)"
  wash-dark: "rgba(255, 255, 255, 0.06)"
  ledger-blue-dark: "#338ced"
  series-1: "#257de0"
  series-2: "#f47230"
  series-3: "#00b894"
  series-4: "#f2a600"
  series-5: "#ee7fac"
  series-1-dark: "#338ced"
  series-2-dark: "#e76624"
  series-3-dark: "#00a888"
  series-4-dark: "#d28e05"
  series-5-dark: "#e24d8b"
typography:
  headline:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "24px"
    fontWeight: 600
  title:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "16px"
    fontWeight: 600
  body:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "14px"
    fontWeight: 400
  body-prose:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "13px"
    fontWeight: 400
  caption:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "12px"
    fontWeight: 400
  numeric:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "13px"
    fontWeight: 400
    fontFeature: "\"tnum\""
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  full: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "40px"
components:
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "20px 20px 12px"
  select:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "32px"
  picker-field:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "4px 8px"
    height: "40px"
  chip:
    backgroundColor: "{colors.wash}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "0 4px 0 10px"
    height: "28px"
  segmented:
    backgroundColor: "{colors.wash}"
    rounded: "{rounded.md}"
    padding: "2px"
  segmented-option:
    textColor: "{colors.ink-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "4px 12px"
  segmented-option-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
  offer-toggle:
    rounded: "{rounded.md}"
    padding: "4px 8px 8px"
  offer-toggle-active:
    backgroundColor: "{colors.wash}"
  tag:
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "1px 8px"
  email-entry:
    rounded: "{rounded.md}"
    padding: "12px 14px"
  tooltip:
    backgroundColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 10px"
  link-button:
    textColor: "{colors.ledger-blue}"
    typography: "{typography.label}"
---

# Design System: Dividend Tracker

> **Copied from Past Discounts on 2026-12-25**, with the site. The four portfolio sites share one look, "The Price Ledger", so this file keeps Past Discounts' full system as the family's reference: the tokens, rules and shared components apply here as written, and the components marked *(Dividend Calculator)* are this site's own. Sections about Past Discounts' dashboard (the company picker, the line chart, store pages) describe the other site. The portfolio site's design, being shaped now, becomes the family's reference when it ships.

## Overview

**Creative North Star: "The Price Ledger"**

A quiet, exact record of what stores offered. The page is gray paper and thin rules, and the only real color on it is the data: one line per store, each in its own hue. Everything else (filters, picker, tags, footer) is drawn in neutrals so it reads as the ledger's margins, not its entries. Restraint here isn't timidity: a shopper deciding "buy now or wait?" needs to compare lines, and anything that competes with the lines costs them that.

The system is calm and neutral. It uses the device's own system font, a 4/8px spacing rhythm, softly rounded containers and hairline borders. Depth is almost absent: surfaces sit flat on the page, and only things that float above content (the company list, the chart tooltip) cast a shadow. Light and dark mode follow the visitor's system setting, with a matching set of every color.

Controls are quiet and familiar: a native select, a native checkbox, a combobox with removable chips, a two-option segmented toggle. They use patterns visitors already know, with thin borders and soft fills, so nothing needs learning and nothing pulls the eye from the chart.

**Key Characteristics:**
- Neutral gray canvas; color belongs to the data
- System font, small sizes (12–16px for nearly everything, 24px page title)
- Hairline borders and tonal fills instead of shadows
- Pill shapes for chips and tags, 8–12px corners for fields and cards
- Tabular figures wherever numbers line up
- Full light and dark sets, chosen by the system

## Colors

A near-colorless neutral system with one blue accent and five categorical line colors that exist only for the data.

### Primary
- **Ledger Blue** (light / dark tokens `ledger-blue`, `ledger-blue-dark`): the single interface accent. Focus rings, checkbox fill, links, and the "Show more" link button. It's the same blue as line color 1, so it never introduces a hue the chart doesn't already use.

### Neutral
- **Ledger Paper** (`page`, `page-dark`): the page background behind everything.
- **Card White** (`surface`, `surface-dark`): cards, fields, the picker's list, tooltips, and the sticky table header.
- **Ink** (`ink`, `ink-dark`): primary text and values.
- **Pencil Gray** (`ink-muted`, `ink-muted-dark`): secondary text: subtitles, notes, axis labels, metadata, tags, table row labels.
- **Rule Line** (`gridline`, `gridline-dark`): chart gridlines, table row dividers, and separators inside the week details panel.
- **Axis Gray** (`axis`, `axis-dark`): chart axis lines and the hover cursor.
- **Hairline** (`hairline`, `hairline-dark`): 1px borders on cards, fields, emails, tags and the footer rule. Translucent, so it works on any neutral.
- **Wash** (`wash`, `wash-dark`): soft fills for hover, chips, the segmented control's track, a selected table row, and highlighted words in an excerpt.

### Status
- **Alert Red** (`alert-red`): error messages only ("Couldn't load data"). It has no dark-mode variant yet.

### Data
- **Series 1–5** (`series-1`…`series-5`, with `-dark` variants): blue, orange, green, amber, pink. One per selected store, in that order. They're slots 1–5 of a palette checked for color-blind readability: adjacent pairs stay distinguishable in both modes.

### Named Rules
**The Ink-Only Chrome Rule.** Interface chrome is drawn in neutrals. Ledger Blue is the only accent, and it marks interaction (focus, links, checked state), never decoration.

**The Sticky Slot Rule.** A store keeps its series color while it's selected. A newly added store takes the first free slot, so removing one never recolors the others.

**The Matched Pair Rule.** Every color token has a dark counterpart, and new colors are added as a pair.

## Typography

**Body Font:** the system UI font (`system-ui, -apple-system, "Segoe UI", sans-serif`)

**Character:** whatever the visitor's device uses for its own interface: San Francisco, Segoe UI, Roboto. It reads as a tool, not a publication, and costs nothing to load.

### Hierarchy
- **Headline** (600, 24px): the page title ("Past Discounts", "About", "Privacy"). One per page. The owner's name in the portfolio header is 16px and isn't a heading.
- **Title** (600, 16px): card titles. The prose pages' section headings are 17px; a store's name in week details is 15px.
- **Body** (400, 14px): the dashboard's default text: filter labels, picker input and options, empty and error messages, email subjects (500).
- **Body Prose** (400, 15px, line-height 1.6): About and Privacy, at a measure of 680px (about 75 characters).
- **Label** (400, 13px): card notes, chips, the segmented toggle, the legend, tooltips, deals and excerpts, the table, the footer.
- **Caption** (400, 12px): axis ticks, email metadata, tags, option counts, "more deals" notes.

### Named Rules
**The Tabular Figures Rule.** Numbers that line up use tabular figures (`font-variant-numeric: tabular-nums`): the table and the tooltip's values.

**The Small Type Rule.** Hierarchy comes from weight (600 vs 400) and color (Ink vs Pencil Gray), not from size jumps. Apart from the page title, sizes stay between 12 and 17px. Three exceptions, all numbers that are the answer on their surface: the values in **Biggest offers this week** and the store page's three figures are 24px/600 tabular (decided 2026-12-06); on this site, the quarter's total in **Upcoming dividends** (2026-12-28).

## Layout

**On this site** a page is the byline, then a column 1120px wide at most, starting at the window's left edge, with 24px side padding and 40px above (64px below): the header, the Upcoming dividends card, the holdings card. (Inside Past Discounts' portfolio shell, until 2026-12-25, the same column sat right of a 220px Projects menu.) Past Discounts' dashboard stacks its header, a wrapping filter row, the chart card and the week details panel the same way.

Spacing steps are 4, 8, 12, 16, 24 and 40px. Elements inside a row are 6–8px apart, rows 12–16px, sections 24px. The chart is a fixed 380px tall at every width, and the table scrolls inside a 420px frame with a sticky header. The filter row wraps instead of switching layouts at breakpoints; the picker grows from 520px toward 760px.

## Elevation & Depth

Flat by default. Cards, fields and emails sit on the page with a hairline border and no shadow. Depth comes from tone instead: Card White on Ledger Paper, and Wash fills for hover and selection. Shadows appear only on layers that float above content.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12)`): the company picker's dropdown list.
- **Hover Card** (`box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12)`): the chart tooltip.
- **Pressed Key** (`box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12)`): the selected option in the segmented toggle.

### Named Rules
**The Flat Page Rule.** Anything that's part of the page is flat. A shadow means "this is floating over the page", and nothing else gets one.

## Motion

Short, and only where something changes. The page is complete without it. No library, no bounce, nothing on scroll.

- **Bars rise** (500ms, `cubic-bezier(0.16, 1, 0.3, 1)`), as on Past Discounts: a new bar slides up from behind the baseline at full size, with its amount on top. Stretching it would squash the dashes and the corners. All bars take the same time, never one after another.
- **Under reduced motion** the bars appear in place.

## Shapes

Soft, consistent corners that get rounder as things get smaller and more touchable: 12px for cards, 8px for fields, emails, the tooltip and the dropdown, 6px for small buttons and list options, and fully round pills for chips, tags and the chip's remove button. Borders are always 1px hairlines. A category tag that was guessed from the store (not named in the offer) switches its border from solid to **dashed**. That's the only place line style carries meaning.

## Components

### Company picker (signature)
A combobox inside a field-styled box (Card White, hairline border, 8px corners, at least 40px tall). Selected stores sit inside it as **chips**: Wash pills, 28px tall, 13px text, with a round × that darkens to Ink on hover. The focus ring (2px Ledger Blue) wraps the whole field. The suggestion list floats 4px below with the Float shadow. Options have 6px corners, a Wash highlight for the active one, and a Pencil Gray count on the right.

### Line chart (signature)
2px lines, one per store, in its series color. Each week is a 4px-radius dot ringed in the card's surface color, which grows to 5px when hovered. A missing week leaves a gap, never a connecting line. Horizontal gridlines only, in Rule Line; y-axis ticks at 0, 25, 50, 75 and 100%; one x-axis tick per month; no tick marks. A thin Pencil Gray rule marks the selected week. The legend appears only with two or more stores: a 16×2px swatch and the store's name in Pencil Gray.

### Segmented toggle
A Wash track with 2px padding and 8px corners. The options are 13px Pencil Gray. The selected one becomes Card White with Ink text and the Pressed Key shadow.

### Offer toggle (Biggest offers this week)
Each tile's number and bar are one button that adds the store to the chart or takes it off; only the store's name above it opens the store page. No border at rest, so the tile reads as a figure, not a control. Wash fill on hover (pointer devices only) and when charted, plus a hairline inset when charted, with 8px corners and a fill that reaches 8px past the text so the number stays lined up with the name. The store's line-color swatch by its name confirms it's on the chart. When 5 stores are charted, the others turn Pencil Gray with a not-allowed cursor and stay focusable, and a screen reader hears why.

### Cards / Containers
- **Corner Style:** 12px
- **Background:** Card White
- **Shadow Strategy:** none (see Elevation & Depth)
- **Border:** 1px Hairline
- **Internal Padding:** 20px, 12px at the bottom

### Inputs / Fields
- **Style:** native select and checkbox. The select is 32px tall with 8px corners and a hairline border; the checkbox is 16px and takes its fill from `accent-color`.
- **Focus:** a 2px Ledger Blue outline, inset 1px. Shown for keyboard focus only (`:focus-visible`), so a mouse click on the chart leaves no box.

### Tags
Pencil Gray 12px text in a hairline pill. Scope tags (Sitewide, Sale items, Select items) and category tags (Apparel, Home…) look the same. A guessed category's border is dashed.

### Email entry (week details)
A hairline-bordered block, 8px corners, 12–14px padding. A caption row shows the time and a Ledger Blue link, then the subject (14px, 500), then the deals: each a tag row and the excerpt in Pencil Gray. The words of the discount in the excerpt are highlighted in a Wash box with Ink text, weight 600.

### Navigation
**Byline** (`web/app/layout.tsx`, `site.module.css`): one 13px Pencil Gray line across the top, "A project by Carl Castillo · Portfolio ↗", over a hairline, 24px from the left. "Portfolio" is Ink and underlines on hover; it leads to the portfolio site. Neutrals only, so the page's own colors are the only color on it. A "Skip to content" link, hidden until keyboard focus, comes first. It replaced the portfolio shell's header and Projects menu when the site moved to its own address (2026-12-25).

The footer is one 13px Pencil Gray paragraph under a hairline rule, at a 75ch measure.

### Store figures
A ledger row under the store's name and its one-line note, not a set of stat cards: a hairline rule above, then three figures in equal columns (one column under 520px). Each is a 13px Pencil Gray label, a 24px/600 tabular value (an exception to the Small Type Rule), and a 12px Pencil Gray note of a few words ("flat · up to 85%", "every week"). Other offers uses the same row with 17px values.

### One-line rows (best weeks, dollar amounts)
Rows divided by Rule Line hairlines, at least 44px tall: a 15px/600 tabular value ("up to" before it in 13px Pencil Gray), a 6px Wash track with a series-color bar (best weeks only), "Week of Feb 23" in Pencil Gray, then the subject cut to one line (or, for dollar amounts, the sentence with the amount highlighted as in week details). A best-week row is a disclosure button with a drawn chevron that turns 90° (no turn under reduced motion) and opens the email in place. Under 640px the bar hides and the text wraps to a second line.

### Method disclosure
"How these are counted": a hairline-bordered `<details>` at the bottom of the store page, closed by default, its summary in Ink and its notes in 13px Pencil Gray at a 75ch measure. Method notes live here instead of under each card, whose notes stay under about 10 words.

### Sortable table (every store)
The table style above, at full page height (the page scrolls, not the table; it scrolls sideways on a phone). Each heading is a button in the heading's own color; the sorted one turns Ink and gets a drawn 8px triangle, and its `th` carries `aria-sort`. The triangle sits on the outer side of the label (before it in right-aligned number columns), so labels line up with their values. Store names are Ink, unlike the Pencil Gray week labels of the weekly table, because here they're what you scan. Missing values are a dash and always sort last.

### Ladder ("How often it reached each level")
A static list: each level is a row with its label, an 8px bar on a Wash track, a tabular Pencil Gray count ("47 of 49", "every week", "never"), and a **typical** tag (the Tags style) on the row the typical week sits on. Levels with the same count show once, at the highest. The bar is the store's series color, the one place series color appears outside the chart besides the best-week bars, because it is data.

### Upcoming dividends (Dividend Tracker)
A quarter's income as three monthly bars, beside all of its payments. The left side stays put: the quarter's total (24px/600), then the key and the quarters (Segmented toggle, Q1–Q4) on one line, then the bars. The right side is as tall as the left and scrolls on its own.

- **Bars:** series color 1 only, at most 32px wide with 4px top corners, on a Rule Line baseline in a 208px plot (180px under 760px). Announced is solid at the bottom; estimated is a 15% tint with a dashed 1.5px outline on top of it, 2px apart. A payment never shrinks below 3px. Each bar carries its amount in whole dollars (12px Pencil Gray; 14px/600 Ink for the month clicked), so there's no axis, grid or tooltip.
- **Selecting:** the whole column is the button, with 8px corners and a Wash fill on hover and once clicked. It brings that month to the top of the list; nothing is selected at the start. A month that's over has a dimmed label and can't be selected.
- **Payments:** a 14px/600 heading per month with its total, which sticks to the top while its rows scroll under it. One-line rows on Rule Line hairlines: the day in a 32 × 28px Wash tile, the ticker, "announced" or the dashed **estimated** tag at 12px, and the amount at 14px/600. Below 760px the list goes under the bars, at most 360px tall.

### Holdings table (Dividend Calculator)
The sortable table pattern above: one row per ticker, numbers right-aligned in tabular figures, and a totals row in the footer. Gain/loss is signed text in Ink (a real minus sign), never red or green. An estimated next payout carries an **estimated** tag in the Tags style with a dashed border. Notes a sighted reader gets from a tooltip (an estimate's basis, a missing price) are also in the row as screen-reader text. Under 640px the ticker column sticks while the table scrolls sideways.

### Account tabs (Dividend Tracker)
Between the status line and the chart: the Job Tracker's tabs, 14px Pencil Gray over a hairline, the open one Ink, weight 600, with a 2px Ink underline. No color per account. **All accounts** comes first once there are two. When they don't fit, the tabs scroll sideways and the open one stays in view.

Signed in, **Add account** (Ink, 600) follows the tabs, and **Rename** and **Remove** sit at the far end in the table's quiet button style; under 640px all three go on a line below. Naming an account opens one 36px field on its own line under the tabs, with a filled **Add** or **Save** and a quiet **Cancel**. Removing asks on the same line: "Remove Roth IRA and its 12 holdings?" **Remove** / **Keep**. At 5 accounts, a Pencil Gray note takes Add account's place. No modals, and no × on a tab.

### Holdings editing (Dividend Calculator, signed in)
**Add holding** sits in the Holdings card between the note and the table: three fields in a row that wraps (Ticker 128px, uppercase as you type; Shares and Avg cost 136px, right-aligned, tabular), each with a 13px Pencil Gray label above, then the one filled button on the page: **Add holding**, Ink fill with Card White text, 36px, 8px corners. Fields are 36px with a 1px Pencil Gray border and 8px corners; a wrong one gets a 2px Ink border and its message under it in 12px Ink, weight 500. No red anywhere: the message carries the meaning.

On each row, **Edit** and **Remove** are quiet text buttons in Pencil Gray that take a Wash fill and Ink on hover, like the menu's links. The row being edited or removed gets a Wash tint; editing turns its avg cost and shares into 30px fields with **Save** (Ink, 600) and **Cancel**, and removing asks in the row: "Remove KO?" **Remove** / **Keep**. A problem with the edit, or a failed save, shows on a Wash line under the row. No modals.

### Sign-in (Dividend Calculator)
`/sign-in`: the page header, then one card (Card White, hairline, 12px corners, 24px padding, at most 440px wide) holding the one action and a note. **Sign in with Google** is a link styled like a field: Card White, a 1px Pencil Gray border (a hairline is too faint for a lone control), 8px corners, 40px tall, 14px/500 Ink, a Wash fill on hover. A failed sign-in shows its message above the button in Ink, weight 500, on a Wash tint with a hairline border and 8px corners (`role="alert"`), not red. "See the sample portfolio" sits under the card as an underlined Ink link.

On the tracker, **Sign in** and **Sign out** are actions inside the status line's sentence: Ink, weight 500, underlined in Pencil Gray (Ink on hover), with the usual focus ring. Sign out is a form button styled the same way.

## Do's and Don'ts

### Do:
- **Do** keep chrome neutral and let the five series colors be the only saturated color on the dashboard.
- **Do** give every new color a dark-mode counterpart.
- **Do** use hairline borders and Wash fills for structure and state. Add a shadow only to something that floats.
- **Do** use tabular figures for any column or list of numbers.
- **Do** keep the table view equal to the chart. It's the accessible alternative, because four of the five light-mode line colors are under 3:1 against white (orange 2.9, green 2.5, amber 2.1, pink 2.5).
- **Do** use a dashed border, not color, to mark something as a guess.

### Don't:
- **Don't** add new accent colors or color-code UI elements. A second hue in the chrome competes with the data.
- **Don't** recolor a store's line when the selection changes.
- **Don't** connect a line across weeks with no data. A gap is information.
- **Don't** set body text below 12px or headings above 24px.
- **Don't** use Ledger Blue or Alert Red for small text on light backgrounds until the contrast gaps below are fixed.

### Known contrast gaps (measured 2026-12-05, against WCAG 2.2 AA's 4.5:1 for text)
- Ledger Blue as text in light mode: 4.1:1 on Card White, 3.9:1 on Ledger Paper. It's used for links and "Show more".
- Alert Red as text: 4.4:1 on Card White, and 4.0:1 on dark Card White, because it has no dark variant.
- Pencil Gray passes in both modes (5.5–7.2:1), and Ink passes easily.
