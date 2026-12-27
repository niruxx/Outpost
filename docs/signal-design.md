# Signal interface

Signal is the name of Outpost's interface design: one accent color, compact tables and a phone layout of its own. It is used by every theme. The default theme is Nightfall (black and purple); the slate-and-teal theme from the design references is available as Signal. This page records how it is put together, where each older feature went, and where it differs from the design references.

## Structure

| Part | Source |
| --- | --- |
| Color, radius and chart tokens; `ui-*` component styles per theme | [index.css](../web/src/index.css) |
| Themes, accents, color mode, density | [theme.ts](../web/src/lib/theme.ts) |
| Sidebar, header, phone navigation, page header | [Layout.tsx](../web/src/components/Layout.tsx) |
| Host strip, host history chart, recent events | [HostOverview.tsx](../web/src/components/HostOverview.tsx), [HostPerformance.tsx](../web/src/components/HostPerformance.tsx), [RecentEvents.tsx](../web/src/components/RecentEvents.tsx) |
| Instance header and section tabs | [InstancePage.tsx](../web/src/pages/InstancePage.tsx) |
| Settings menu, and list-then-page behavior below 1024px | [SectionedLayout.tsx](../web/src/components/SectionedLayout.tsx) |

Rules worth keeping:

- Use tokens, never literal colors; every theme redefines them. In Signal `rounded-full` is 8px, so use `rounded-[50%]` for a true circle.
- Status always has a word next to its color.
- Chart colors were checked for color-vision separation and contrast against each theme's card color. Re-check when changing them.
- Show only measured values. A figure the host does not report is left out or shown as "—".

## Where things are

Every existing route still works, including old bookmarks.

| Feature | Location |
| --- | --- |
| Host metrics, instances | `/` (Overview); `/instances` is the list on its own |
| Widget dashboard | Dashboard |
| Instance status | Instance → Overview |
| Console, files, configuration, plugins or mods, players, backups, tasks, updates | Instance tabs |
| Operators, whitelist, Workshop, Core Keeper, proxy network, CS2, TF2, Garry's Mod, game settings, gamerules, map, World Health, World Rewind, game workflows, reliability, activity, capabilities, Wine, UPnP | Instance → More, shown under the same conditions as before |
| Force kill, pin to sidebar | Instance → More actions |
| Customize banner | The picture in the instance header |
| Panel configuration | Settings (`/configuration`); section links such as `?section=data` still work |
| Fleet, port pools, Steam accounts, modpacks, permissions inspector, antivirus | Operations |
| Per-thread CPU, swap, load, temperatures, disk I/O | Overview → Show details |

Navigation shows what an account may use. The server still authorizes every request; hiding a link is never the protection.

## Differences from the references

- **No Containers, Virtual machines or Firewall.** Outpost removed those features when it focused on game servers, so there is nothing to link to.
- **No tick rate, and no per-device disk usage.** Outpost does not measure them. Console network figures are for the whole host and are labeled so.
- **No Save button or automatic accent in Appearance.** Choices apply immediately.
- **One host picker,** in the sidebar, instead of a second copy in the header.
- **Settings and Operations** open as a list of sections on phones and small tablets; each section is its own page.

## Checks

`npm run build`, then `npm run test:ui` and the browser suites in `server/test`. They cover 320–1440px widths, every theme, keyboard focus, overflow and permission states.
