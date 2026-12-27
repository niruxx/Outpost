# Appearance and backgrounds

## Theme, accent, density and sidebar

**Settings → Appearance** changes how Outpost looks in the current browser. Everything applies immediately; there is nothing to save.

- **Theme.** Nightfall, black with a purple accent, is the default. Signal, Outpost Classic, Windows XP, Minecraft, Windows Vista / 7 and Frutiger Aero are also available.
- **Color mode.** Signal and Nightfall have light and dark versions, or follow the device. Dark is the default.
- **Accent color.** Ten accents for Nightfall and Signal; until one is picked, Nightfall is purple and Signal teal. Other themes keep their own.
- **Interface density.** Compact, Comfortable or Spacious, in every theme.
- **Reduced effects** and **Sidebar behavior.**

**Reset to defaults** restores these choices. It does not change the language or the account background below. Administrators can still assign a theme to an account.

## Instance banner artwork

Open an instance's **Configuration → Artwork**, or select the picture (**Customize banner**) in its header. Upload PNG, JPEG or still WebP artwork, preview the header and card crops, and adjust horizontal and vertical focus before saving. **Restore default** removes the custom artwork.

Images can be up to 8 MB and 16 megapixels, with dimensions from 32×16 to 8192×8192. A wide image around 1200×300 is recommended. Custom banners appear as the picture in the instance header and in the instance list, and apply to everyone with access to that instance. Editing requires configuration permission; viewing requires instance access.

Artwork is stored in the instance's `.outpost` folder and travels with full file backups and transfers. Missing or unreadable images fall back to the default illustration. Verify with `node server/test/banner-artwork.mjs` after building the server.

## Account backgrounds

Open **Settings → Appearance → Background animation** to choose a background independently of your theme.

Six custom styles are available:

| Style | Animation |
| --- | --- |
| Aurora | Drifting curtains of colored light |
| Starfield | Softly twinkling stars |
| Bubbles | Translucent rising bubbles |
| Fireflies | Warm, gently wandering lights |
| Rain | Thin diagonal rain trails |
| Waves | Overlapping waves of color |

**Use theme background** restores the selected theme’s original wallpaper. Custom styles use the current theme’s palette. The page background becomes translucent while a custom style is active; cards and controls keep their normal surfaces.

Custom styles have **Slow / Normal / Fast** speed and **Subtle / Balanced / Bold** intensity controls. Turn **Animate background** off to keep a still version. Speed and intensity apply to custom styles rather than changing the original theme artwork.

Choices save automatically to the signed-in account and are restored when signing in on another browser. Each account has its own preference. Theme/color-mode choices retain their existing browser-based behavior and administrator-assigned themes.

**Reduce effects** and the operating system’s reduced-motion preference stop background motion, even when animation is selected. Backgrounds pause while the browser tab is hidden. Picker previews animate only on hover or keyboard focus. All decorative layers ignore pointer input and are hidden from screen readers.

Verification: `npm run build` and `node server/test/appearance.mjs`. Set `OUTPOST_TEST_BROWSER_UI=1` and, if needed, `OUTPOST_TEST_BROWSER` to a Chromium-compatible executable to check the picker, real animation, reduced motion, reload persistence and account isolation in the browser.
