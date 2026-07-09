const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { StateMachine } = require('./state-machine');
const { registerIpcHandlers } = require('./ipc-handlers');
const { registerSettingsHandlers } = require('./ipc-settings');
const { registerReportsHandlers } = require('./ipc-reports');
const { registerChatHandlers } = require('./ipc-chat');
const { registerImageHandlers } = require('./ipc-image');
const { IPC_CHANNELS, APP_STATE } = require('../shared/types');
const { setAppStartTime } = require('./utils/app-start-time');

setAppStartTime(Date.now());

let mainWindow = null;
const stateMachine = new StateMachine(APP_STATE.INIT);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0a0a0a',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (process.argv.includes('--dev')) {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function broadcastStateChange({ from, to }) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC_CHANNELS.STATE_CHANGE, { from, to });
  }
}

function bootstrap() {
  registerIpcHandlers({ stateMachine, getMainWindow: () => mainWindow });
  registerSettingsHandlers();
  registerReportsHandlers();
  registerChatHandlers({ getMainWindow: () => mainWindow });
  registerImageHandlers({ getMainWindow: () => mainWindow });
  stateMachine.onEnter(broadcastStateChange);
  createWindow();
  // 窗口就绪后进入隐私确认态，由渲染进程展示声明 Modal
  stateMachine.transition(APP_STATE.PRIVACY_ACK);
}

app.whenReady().then(bootstrap);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
