const { app, BrowserWindow, dialog } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

const logDir = path.join(rootDir, "logs");
const appUrl = "http://127.0.0.1:8787";
let serverProcess = null;
let mainWindow = null;
let appLog = null;
let serverLog = null;

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

function timeStamp() {
  return new Date().toISOString();
}

function ensureLogs() {
  fs.mkdirSync(logDir, { recursive: true });
  appLog = path.join(logDir, `desktop-${dateStamp()}.log`);
  serverLog = path.join(logDir, `ui-server-${dateStamp()}.log`);
}

function writeLog(file, message) {
  fs.appendFileSync(file, `[${timeStamp()}] ${message}\n`, "utf8");
}

function waitForServer(timeoutMs = 10000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(`${appUrl}/api/memories?limit=1`, (res) => {
        res.resume();
        writeLog(appLog, `UI service responded with HTTP ${res.statusCode}.`);
        resolve();
      });
      req.on("error", (error) => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`AGI Memory UI service did not start in time. Last error: ${error.message}`));
          return;
        }
        setTimeout(tick, 250);
      });
      req.setTimeout(1000, () => {
        req.destroy();
      });
    };
    tick();
  });
}

function startServer() {
  writeLog(appLog, "Starting Python UI service.");
  const output = fs.openSync(serverLog, "a");

  serverProcess = spawn("python", ["ui_server.py"], {
    cwd: rootDir,
    windowsHide: true,
    stdio: ["ignore", output, output],
  });

  serverProcess.on("error", (error) => {
    writeLog(appLog, `Failed to start Python UI service: ${error.stack || error.message}`);
  });

  serverProcess.on("exit", (code, signal) => {
    writeLog(appLog, `Python UI service exited. code=${code} signal=${signal}`);
    fs.closeSync(output);
    serverProcess = null;
  });
}

async function createWindow() {
  ensureLogs();
  writeLog(appLog, "AGI Memory desktop starting.");
  startServer();

  try {
    await waitForServer();
  } catch (error) {
    writeLog(appLog, error.stack || error.message);
    dialog.showErrorBox("AGI Memory", `${error.message}\n\nLog files:\n${appLog}\n${serverLog}`);
  }

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    title: "AGI Memory",
    backgroundColor: "#f6f7f8",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    writeLog(appLog, `Window failed to load ${validatedURL}: ${errorCode} ${errorDescription}`);
  });

  await mainWindow.loadURL(appUrl);
  writeLog(appLog, "Main window loaded.");
}

app.on("second-instance", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

process.on("uncaughtException", (error) => {
  ensureLogs();
  writeLog(appLog, `Uncaught exception: ${error.stack || error.message}`);
});

process.on("unhandledRejection", (reason) => {
  ensureLogs();
  writeLog(appLog, `Unhandled rejection: ${reason && reason.stack ? reason.stack : reason}`);
});

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  writeLog(appLog, "All windows closed; shutting down.");
  if (serverProcess) {
    serverProcess.kill();
  }
  app.quit();
});
