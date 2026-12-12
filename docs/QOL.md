# NPC Creator quality of life

Tracking the 115 requested improvements. A check means implemented and verified. An open item may have partial support. Browser simulation, native gameplay and code coverage are separate checks.

## Workspace

- [x] 001 Collapse individual panels
- [x] 002 Reorder panels by dragging
- [x] 003 Resize panels with splitters
- [x] 004 Focus mode
- [x] 005 Named layouts
- [x] 006 Dark, light, StarMade, high contrast and custom themes
- [x] 007 Three density settings
- [x] 008 Separate UI, Blockly and Lua font sizes
- [x] 009 Synchronized detached Lua or simulator
- [x] 010 Project, save, compilation, diagnostics, blocks and memory status

## Navigation

- [x] 011 Blockly minimap
- [x] 012 Navigation history
- [x] 013 Project entity and block favorites
- [x] 014 Named bookmarks
- [x] 015 Dialogue tabs
- [x] 016 Remember zoom, position and selection per dialogue
- [x] 017 Clickable parent breadcrumbs
- [x] 018 Cycle reference sites
- [x] 019 Command palette and qualified search
- [x] 020 Fit selection or branch

## Blockly

- [x] 021 Search names, descriptions, aliases and functions
- [x] 022 Favorite blocks
- [x] 023 Recent blocks
- [x] 024 Connection-aware suggestions
- [x] 025 Insert preserving chains
- [x] 026 Replace retaining compatible fields and sockets
- [x] 027 Multi-select operations
- [x] 028 Align and distribute
- [x] 029 Named colored collapsible zones
- [x] 030 Portable reusable fragments

## Story

- [x] 031 Interactive graph
- [x] 032 Automatic graph layout
- [x] 033 Inline editing
- [x] 034 Create replies and targets
- [x] 035 Bubble preview
- [x] 036 Highlight paths to a node
- [x] 037 Isolate a branch
- [x] 038 Classify cycles and returns
- [x] 039 Reading time and long lines
- [x] 040 Author-only notes

## Content

- [x] 041 NPC role wizard
- [x] 042 Profession templates
- [x] 043 Quest wizard
- [x] 044 Clone NPC and handle references
- [x] 045 Clone quest with new identities
- [x] 046 Dependency map
- [x] 047 Quest timeline
- [x] 048 Reward presets
- [x] 049 Personality and vocabulary notes
- [x] 050 Scenario library and rebinding

## Catalogues

- [x] 051 Local icons in item picker
- [x] 052 Multilingual search
- [x] 053 Categories
- [x] 054 Open picker from numeric item fields
- [x] 055 Physical and economic properties
- [x] 056 Quantity and price calculator with volume
- [x] 057 Favorite items
- [x] 058 Compare catalogue versions
- [x] 059 Invalid item references project-wide
- [x] 060 Mod conflicts and ID collisions

## Diagnostics

- [x] 061 Plain language explanations
- [x] 062 Preview quick fixes
- [x] 063 Inline error markers
- [x] 064 F8 and Shift+F8 navigation
- [x] 065 Severity levels
- [x] 066 Unused definitions
- [x] 067 Unreachable branches
- [x] 068 Contradictory conditions
- [x] 069 Transaction risks
- [x] 070 Preflight report

## Simulation

- [x] 071 StarMade dialogue presentation
- [x] 072 Start at selection with initial state
- [x] 073 Breakpoints
- [x] 074 Watches
- [x] 075 Replay backwards
- [x] 076 Player profiles
- [x] 077 Action deltas
- [x] 078 Generate nominal, boundary and error cases
- [x] 079 Narrative branch coverage
- [x] 080 Batch reports

## Projects

- [x] 081 Home with recents, examples, templates and backups
- [x] 082 Thumbnails
- [x] 083 Named annotated checkpoints
- [x] 084 Timeline
- [x] 085 Version comparison
- [x] 086 Selective restore
- [x] 087 Trash and reference recovery
- [x] 088 Server, world and campaign folders
- [x] 089 Directory autosave
- [x] 090 Storage management

## Publication

- [x] 091 Translation grid
- [x] 092 CSV exchange
- [x] 093 Stale translation markers
- [x] 094 Glossary
- [x] 095 Bulk replace preview
- [x] 096 Lua and Blockly source mapping
- [x] 097 Offline HSQLDB progression export reader
- [x] 098 Game log diagnostics
- [x] 099 Deployment wizard and report
- [x] 100 Optional controlled StarMade-Admin integration

## Local game data

- [x] 101 Import authorized installation folder
- [x] 102 Compare vanilla and custom configurations
- [x] 103 Shop by category
- [x] 104 Recipe profitability
- [x] 105 Collection quests from recipes
- [x] 106 Obsolescence after updates
- [x] 107 Server profiles
- [x] 108 Actual volume simulation
- [x] 109 Blueprint selection
- [x] 110 Activation block viewer
- [x] 111 3D coordinate picker
- [x] 112 Verify sequence targets
- [x] 113 Authorized save fixtures
- [x] 114 Structure scenarios
- [x] 115 Project-server compatibility report

## Ribbon verification, 2026-12-12

The browser tests check all five command groups in English, French, German,
Spanish, Russian and Japanese at viewport widths of 320, 768 and 1280 pixels.
They exercise keyboard insertion, panel focus, ribbon collapse, toolbox
visibility, project recovery and Lua stability across view changes.

| Scope | Passed | Lines and branches per file |
| --- | ---: | --- |
| Authoring modules and tests | 168 | 100% |
| Offline builder and tests | 8 | 100% |
| Distribution qualification driver | 2 | 100% |
| Chromium drivers for authoring, campaign inspector, catalogue, layout, offline editor, projects, services, simulation and texts | 24 | 100% |

The checks use c8 with `--per-file --100`. The browser percentage measures
the Node drivers. The authoring suite measures the editor modules separately.
These figures do not certify the entire release or native gameplay.

The follow-up divider check reran the authoring, layout, offline build and
distribution suites. Chromium verified pointer capture, independent scrollbar
and splitter hit areas, keyboard steps, double-click reset, saved widths and
matching native and Blockly thumb colours in dark and light modes.

The minimap check reran the authoring, layout, offline build and distribution
suites. Chromium selected a choice on the expanded canvas, checked its label,
zoomed the map independently, moved the viewport and verified unchanged Lua.

The project tree check reran 165 authoring tests, seven Chromium scenarios
(authoring and layout), eight offline build tests and two distribution checks.
Each scope passed the per-file c8 gate. Chromium checked rendered SVG geometry,
row height, expansion, keyboard navigation and entity counts on 128 nodes,
plus selection stability and retained controls on 1,000 nodes.

The block styling check passed the per-file c8 gate for 167 authoring tests,
37 entry-point tests, eight offline build tests, two distribution checks and
the layout driver. Chromium verified all 105 NPC block symbols, the 17 menu
icons and their matching category markers, plus the compact minimap bounds.
The HTTPS preview was checked in dark, light and high contrast modes and at
390, 920, 1120 and 1600 CSS pixels without horizontal sidebar overflow.

## Illustrated manual verification, 2026-12-12

The authoring suite passed 168 tests. The browser check covered 33 chapters
and 105 NPC entries in each of six languages. Chromium decoded 15 partial
screenshots per language, opened the zoom dialog, checked focus restoration
and confirmed that browsing did not change the saved draft or Lua. A second
scenario edited the kiosk, entered its first submenu, returned to the choices
and downloaded project JSON and Lua. This exercises the isolated simulator.

The per-file c8 gate passed for the authoring modules and tests, manual,
editor, authoring and layout browser drivers, the offline build and archive
checks, and the screenshot generator run on a separate local copy. The
generator captures a fresh example in Chromium. Screenshot pixels depend on
fonts and the browser build. The checked-in images are the build inputs.

## File, examples and status bar, 2026-12-12

The File tab uses SVG symbols for import, export, clear, the example selector,
load and copy. The status bar places the project and save indicator on the
left, generation in the center and diagnostics, blocks and available heap
statistics on the right. At narrower widths the groups wrap onto two or
three rows. Full values remain available on hover.

The [project examples](EXAMPLES.md#editor-projects-with-recorded-scenarios)
are shared between File and Project home. The project suite checks editable
Blockly projections for all 162 dialogues and admission in all six languages.
The offline browser recipe checks the file actions, replays all 33 scenarios
and measures the status strip at 1600, 960 and 390 pixels. The installed
engine checks run separately through `npm run test:examples:native`.
