const { app, BrowserWindow } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");
const http = require("node:http");

let mainWindow;
let viteProcess;

function waitForVite(url) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const check = () => {
      http
        .get(url, (response) => {
          response.resume();
          if (response.statusCode >= 200 && response.statusCode < 500) {
            resolve();
          } else {
            retry();
          }
        })
        .on("error", retry);
    };
    const retry = () => {
      if (Date.now() - startedAt > 30000) {
        reject(new Error("Vite 开发服务器启动超时。"));
      } else if (viteProcess?.exitCode !== null) {
        reject(new Error("Vite 开发服务器意外退出。"));
      } else {
        setTimeout(check, 250);
      }
    };
    check();
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 860,
    minHeight: 640,
    backgroundColor: "#101319",
    title: "便携 3D 查看器",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (app.isPackaged) {
    await mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
    return;
  }

  const url = "http://127.0.0.1:5173";
  viteProcess = spawn(
    process.execPath,
    [path.join(__dirname, "../node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--strictPort"],
    { stdio: "inherit" },
  );
  await waitForVite(url);
  await mainWindow.loadURL(url);
}

app.whenReady().then(createWindow).catch((error) => {
  console.error(error);
  app.quit();
});

app.on("window-all-closed", () => {
  if (viteProcess && viteProcess.exitCode === null) viteProcess.kill();
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});
