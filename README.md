# EXOTIC

A premium, ad-free, offline-first music player that installs on any phone, with no app store and no account.

**Live app:** https://suhasveges.github.io/exotic-player/

## Features
- **Your library, offline:** import MP3, FLAC, M4A/AAC, WAV. Title, artist, album, track number, genre and cover art are read from the file's tags (own parser, no dependencies) and can be edited.
- **Legal free downloads:** search the Internet Archive for public-domain and Creative Commons music, then download with progress, cancel, retry and duplicate detection. Every track keeps its license link.
- **Real player:** queue, shuffle, repeat one/all, seek, favorites, playlists (create, rename, cover, reorder, remove). Lock-screen and headphone controls via the Media Session API, and resume where you left off after a restart.
- **Liquid-glass design:** dark-first, translucent blurred surfaces, an ambient glow taken from the current album art, five accent themes, OLED black mode, and reduced-motion support.
- **Private by design:** no accounts, analytics or ads. Music never leaves the device.

## Install on your phone
- **iPhone:** open the link in Safari → Share → **Add to Home Screen**.
- **Android:** open in Chrome → ⋮ → **Install app**.

## Architecture
| Module | Job |
|---|---|
| `js/db.js` | IndexedDB storage: tracks, audio blobs, artwork, playlists, settings (atomic writes) |
| `js/meta.js` | Tag reader (ID3v2/v1, FLAC Vorbis, MP4 atoms), artwork compression, file hashing |
| `js/player.js` | Playback engine: one `<audio>` element, queue/shuffle/repeat, Media Session, persisted state |
| `js/sources.js` | Pluggable source providers (Internet Archive first) + download manager |
| `js/app.js` | UI: views, sheets, routing |
| `sw.js` | Service worker: caches the app shell so EXOTIC opens with no network |

**Why a PWA and not a native app?** It's free to install on iPhone and Android (a native iOS app needs a $99/yr Apple developer account), updates instantly, and covers offline storage, background audio and lock-screen controls with standard web APIs. Zero dependencies and no build step.

**Legal:** EXOTIC never scrapes streaming services or bypasses DRM. Downloads come only from sources whose license allows them.

## Develop
```bash
python3 -m http.server 8765   # run in this folder, then open http://localhost:8765
```
When you change a file, bump `CACHE` in `sw.js` so installed copies update.
