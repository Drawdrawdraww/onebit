# OneBit

**One button. Limitless possibilities.**

OneBit is a pocket game console and robot companion built around a single button and a 1.3″ OLED, designed, engineered, 3D printed and coded from a sketch.

This repository holds its interactive product page: **https://drawdrawdraww.github.io/onebit/**

Scroll through it to see the line-drawn 3D model explode into its parts and go back together step by step, the over-the-air updates from GitHub, the 3D LINK connection to a phone by QR code, and the three games on the OLED and on the phone. A switch in the header changes between light and dark.

## What's inside

| Path | What it is |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The page and its scroll animation (three.js) |
| `assets/onebit.glb` | The web model of OneBit |
| `assets/oled/` | OLED screens recorded from the real firmware (faces, menu, games, OTA, 3D LINK) |
| `assets/phone/` | The phone games through 3D LINK, recorded in HIGH graphics |
| `vendor/` | three.js r170 |

No build step: GitHub Pages serves the files as they are.

## License

© 2026 OneBit. All rights reserved. See [LICENSE](LICENSE). This is not an open-source project; the three.js files in `vendor/` keep their own MIT license.
