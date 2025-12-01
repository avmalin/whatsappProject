# README

WhatsApp Group Media Downloader - Electron + Puppeteer

Features:
- Electron GUI (Windows)
- Uses Puppeteer to open WhatsApp Web (visible) and reuses session folder
- Reads list of groups automatically and shows selectable list
- Options to choose which media types to download (Images, Videos, GIFs, Audio, Documents)
- Progress reporting and local saving into `Downloads/WhatsAppMedia/<Group Name>/`

## Quick start (development)

1. Ensure Node.js 18+ is installed.
2. Unzip this project folder and run:

```bash
npm install
npm run start
```

3. App opens. Click "Open WhatsApp Web" and scan QR. After session loads, click "Refresh groups" to fetch groups, select one and select media types, then click "Download".

## Build EXE (optional)

This project contains a minimal electron-builder config. To produce a Windows exe:

```bash
npm run dist
```

The produced installer/EXE will be in `dist/`.

---
