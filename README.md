# BP Logbook

Live site: https://peterkuo.github.io/bp-logbook/ · [Public directory](https://peterkuo.github.io/webApps/)

An oversized, zero-clutter offline blood pressure logbook designed for older adults and caregivers. No sign-in, no ads, and 100% local storage with zero uploads.

## Features

- **Monitor-aligned 3-row entry**: Stacks Systolic (SYS), Diastolic (DIA), and optional Pulse top-to-bottom like a home digital blood pressure monitor, with oversized keypad buttons and ±1 steppers.
- **Automatic morning / evening period**: Defaults to Morning (04:00–15:59) or Evening (16:00–03:59) and can be switched with one tap.
- **Gentle guardrails**: Blocks out-of-range extra-digit typos, offers one-tap swapping if SYS and DIA were entered backwards, and displays a calm, neutral resting reminder (never alarming red alerts) when readings are elevated.
- **For Doctor (14-Day View)**: One-tap switch to a high-contrast 14-day table with morning and evening averages, designed for handing your phone directly to a physician.
- **Offline export & backup**: Renders a clean 14-day PNG summary chart via HTML5 Canvas and supports JSON backup/restore.

## Platforms & Home Screen

Works in modern browsers on iPhone, iPad, Android, and desktop computers.

- **iPhone / iPad**: Open in Safari → Share → Add to Home Screen → Add. (Recommended on iOS so Safari does not purge local site data after 7 days of inactivity.)
- **Android**: Open in Chrome → ⋮ menu → Install or Add to Home screen.
- **Single-file offline HTML**: Press `Ctrl+S`, `⌘S`, or **? → Download offline HTML**.

## Privacy & Page Views

All blood pressure readings stay strictly in your device’s browser storage. On the official GitHub Pages URL, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/bp-logbook/` with no personal parameters, URL queries, or health data.

## Development

Use Node.js 22.15+ or 24+ and Git from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## Author and License

Written by TaiOne. [MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
