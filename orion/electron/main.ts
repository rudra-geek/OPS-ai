import { app, BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron';
import { exec } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let petWindow: BrowserWindow | null = null;

function getPreloadPath(): string {
  return path.join(__dirname, 'preload.cjs');
}

function getIconPath(): string {
  return process.env.VITE_DEV_SERVER_URL
    ? path.join(__dirname, '../public/icon.ico')
    : path.join(__dirname, '../dist/icon.ico');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'OPSai',
    icon: getIconPath(),
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: getPreloadPath(),
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('minimize', () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.showInactive();
      petWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createPetWindow() {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.focus();
    return;
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  petWindow = new BrowserWindow({
    width: 100,
    height: 100,
    x: Math.max(20, width - 130),
    y: Math.max(20, height - 130),
    title: 'OPSai Pet',
    icon: getIconPath(),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: getPreloadPath(),
    },
  });

  petWindow.setAlwaysOnTop(true, 'screen-saver');
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  petWindow.on('minimize', () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.restore();
      petWindow.showInactive();
      petWindow.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    const base = process.env.VITE_DEV_SERVER_URL.replace(/\/$/, '');
    petWindow.loadURL(`${base}/?mode=pet`);
  } else {
    petWindow.loadFile(path.join(__dirname, '../dist/index.html'), {
      query: { mode: 'pet' },
    });
  }

  petWindow.on('closed', () => {
    petWindow = null;
  });
}

ipcMain.handle('opsai:launch-pet', () => {
  createPetWindow();
  return { ok: true };
});

ipcMain.handle('opsai:close-pet', () => {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.close();
  }
  return { ok: true };
});

ipcMain.on('opsai:move-pet', (_event, dx: number, dy: number) => {
  if (petWindow && !petWindow.isDestroyed()) {
    const [x, y] = petWindow.getPosition();
    petWindow.setPosition(Math.round(x + dx), Math.round(y + dy));
  }
});

ipcMain.handle('opsai:resize-pet', (_event, width: number, height: number) => {
  if (petWindow && !petWindow.isDestroyed()) {
    const [x, y] = petWindow.getPosition();
    const [, oldH] = petWindow.getSize();
    const newY = Math.max(10, y + (oldH - height));
    petWindow.setBounds({ x, y: newY, width, height });
  }
  return { ok: true };
});

ipcMain.handle('opsai:capture-screen', async () => {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 960, height: 540 },
    });
    const primary = sources[0];
    if (!primary) {
      return { ok: false, error: 'No screen source found' };
    }
    const jpegBuf = primary.thumbnail.toJPEG(75);
    return {
      ok: true,
      name: primary.name,
      dataUrl: `data:image/jpeg;base64,${jpegBuf.toString('base64')}`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Screen capture failed',
    };
  }
});

ipcMain.handle('opsai:run-command', async (_event, command: string) => {
  const trimmed = (command || '').trim();
  if (!trimmed) {
    return { ok: false, output: 'Empty command' };
  }
  return new Promise((resolve) => {
    exec(trimmed, { timeout: 15000, maxBuffer: 1024 * 512 }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        exitCode: error && typeof error.code === 'number' ? error.code : 0,
        output: (stdout || stderr || (error ? error.message : 'Done')).trim(),
      });
    });
  });
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
