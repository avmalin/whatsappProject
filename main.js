const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs-extra');
const puppeteer = require('puppeteer');

let mainWindow;
let browser; // puppeteer browser
const USER_DATA_DIR = path.join(app.getPath('userData'), 'puppeteer_profile');

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile('index.html');
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});

// IPC handlers
ipcMain.handle('open-whatsapp', async () => {
  // Launch puppeteer with a persistent profile so the QR stays logged in between runs
  if (browser) {
    return { ok: true, message: 'Already running' };
  }

  browser = await puppeteer.launch({
    headless: false,
    userDataDir: USER_DATA_DIR,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox'
    ]
  });

  const pages = await browser.pages();
  const page = pages[0] || await browser.newPage();
  await page.goto('https://web.whatsapp.com');

  // Wait until the QR is scanned / UI loaded. We'll check for presence of the chat list element.
  await page.waitForSelector('._1ays2', { timeout: 0 }).catch(() => {});

  // Save the page id in global so other handlers can use it
  global.__whatsapp_page = page;

  return { ok: true };
});

ipcMain.handle('get-groups', async () => {
  const page = global.__whatsapp_page;
  if (!page) return { ok: false, message: 'WhatsApp not open' };

  // Evaluate DOM and extract group titles
  const groups = await page.evaluate(() => {
    const list = [];
    // chat list items have title attribute on span
    document.querySelectorAll('span[title]').forEach(s => {
      const title = s.getAttribute('title');
      if (title) list.push(title);
    });
    // deduplicate preserving order
    return Array.from(new Set(list));
  });

  return { ok: true, groups };
});

ipcMain.handle('download-media', async (event, { groupName, options }) => {
  const page = global.__whatsapp_page;
  if (!page) return { ok: false, message: 'WhatsApp not open' };

  // Click the group in the left pane
  const clicked = await page.evaluate(async (groupName) => {
    const el = Array.from(document.querySelectorAll('span[title]')).find(s => s.getAttribute('title') === groupName);
    if (!el) return false;
    el.click();
    return true;
  }, groupName);

  if (!clicked) return { ok: false, message: 'Group not found in UI' };

  // Wait for messages to load
  await page.waitForTimeout(1200);

  // Scroll up to load history
  for (let i = 0; i < 50; i++) {
    await page.evaluate(() => {
      const container = document.querySelector('div.copyable-area');
      if (container) container.scrollTop = 0;
    });
    await page.waitForTimeout(400);
  }

  // Collect media elements depending on options
  const mediaUrls = await page.evaluate((options) => {
    const results = [];

    // images
    if (options.images) {
      document.querySelectorAll('img').forEach(img => {
        const src = img.getAttribute('src');
        if (src && (src.startsWith('blob:') || src.startsWith('data:') || src.startsWith('https://'))) {
          results.push({ url: src, type: 'image' });
        }
      });
    }

    // videos
    if (options.videos) {
      document.querySelectorAll('video').forEach(v => {
        const src = v.getAttribute('src') || v.querySelector('source')?.getAttribute('src');
        if (src) results.push({ url: src, type: 'video' });
      });
    }

    // audio and documents (links)
    if (options.audio || options.documents) {
      document.querySelectorAll('a').forEach(a => {
        const href = a.getAttribute('href');
        if (!href) return;
        if (options.documents && href.includes('/download')) results.push({ url: href, type: 'document' });
        if (options.audio && href.includes('media') && href.match(/\.(mp3|m4a|ogg)/)) results.push({ url: href, type: 'audio' });
      });
    }

    // dedupe by url
    const uniq = [];
    const seen = new Set();
    for (const r of results) {
      if (!seen.has(r.url)) { seen.add(r.url); uniq.push(r); }
    }
    return uniq;
  }, options);

  // Prepare folder
  const base = path.join(app.getPath('downloads'), 'WhatsAppMedia');
  const groupDir = path.join(base, sanitizeFilename(groupName));
  await fs.ensureDir(groupDir);

  // Download each url. For blob: and data: we fetch in page context then transfer buffer
  let counter = 1;
  for (const m of mediaUrls) {
    try {
      if (m.url.startsWith('blob:') || m.url.startsWith('data:')) {
        const bufferArray = await page.evaluate(async (u) => {
          const res = await fetch(u);
          const ab = await res.arrayBuffer();
          return Array.from(new Uint8Array(ab));
        }, m.url);
        const buf = Buffer.from(bufferArray);
        const ext = m.type === 'image' ? '.jpg' : m.type === 'video' ? '.mp4' : '.bin';
        const filename = path.join(groupDir, `${String(counter).padStart(4,'0')}${ext}`);
        await fs.writeFile(filename, buf);
      } else if (m.url.startsWith('https://') || m.url.startsWith('http://')) {
        const view = await page.goto(m.url, { timeout: 0, waitUntil: 'networkidle2' });
        const buf = await view.buffer();
        const ext = path.extname(new URL(m.url).pathname) || (m.type === 'image' ? '.jpg' : '.mp4');
        const filename = path.join(groupDir, `${String(counter).padStart(4,'0')}${ext}`);
        await fs.writeFile(filename, buf);
      } else {
        // fallback: try fetching via page
        const bufferArray = await page.evaluate(async (u) => {
          const res = await fetch(u);
          const ab = await res.arrayBuffer();
          return Array.from(new Uint8Array(ab));
        }, m.url);
        await fs.writeFile(path.join(groupDir, `${String(counter).padStart(4,'0')}.bin`), Buffer.from(bufferArray));
      }

      counter++;
      // send progress update
      mainWindow.webContents.send('download-progress', { current: counter - 1, total: mediaUrls.length });
    } catch (e) {
      console.error('Failed to download', m.url, e.message);
    }
  }

  return { ok: true, count: counter - 1, folder: groupDir };
});

function sanitizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, '_');
}

// Clean up on exit
app.on('before-quit', async () => {
  try { if (browser) await browser.close(); } catch(e) {}
});
