const { app, BrowserWindow, desktopCapturer, session, shell, Menu } = require('electron')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

// Otimizações de GPU e mídia para reprodução local 4K + WebGL2 3D no dispositivo do usuário
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('enable-zero-copy')
app.commandLine.appendSwitch('ignore-gpu-blocklist')

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL)

// Garante instância única do aplicativo
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

let mainWindow = null
let localServer = null
let appOrigin = 'http://localhost'

/**
 * Sobe um servidor HTTP estático 100% local (127.0.0.1) para servir a pasta dist/.
 * Isso garante origem http://localhost:<porta> válida para embeds do YouTube, Vimeo,
 * Twitch, Google Drive, Dailymotion e Loom (que bloqueiam páginas abertas via file://).
 */
function startLocalDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://localhost')
        let pathname = decodeURIComponent(reqUrl.pathname)
        if (pathname === '/' || pathname === '') pathname = '/index.html'

        const filePath = path.normalize(path.join(distDir, pathname))
        if (!filePath.startsWith(distDir)) {
          res.writeHead(403)
          res.end('Forbidden')
          return
        }

        fs.stat(filePath, (err, stat) => {
          const target = !err && stat.isFile() ? filePath : path.join(distDir, 'index.html')
          const ext = path.extname(target).toLowerCase()
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache',
          })
          fs.createReadStream(target).pipe(res)
        })
      } catch {
        res.writeHead(500)
        res.end('Internal Server Error')
      }
    })

    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      localServer = server
      resolve(`http://localhost:${addr.port}`)
    })
  })
}

function setupEmbedHeaders(originUrl) {
  const embedFilter = {
    urls: [
      'https://*.youtube.com/*',
      'https://*.youtube-nocookie.com/*',
      'https://*.googlevideo.com/*',
      'https://*.vimeo.com/*',
      'https://*.twitch.tv/*',
      'https://*.dailymotion.com/*',
      'https://*.loom.com/*',
      'https://drive.google.com/*',
    ],
  }

  session.defaultSession.webRequest.onBeforeSendHeaders(embedFilter, (details, callback) => {
    const headers = { ...details.requestHeaders }
    const refererValue = `${originUrl}/`
    if (!headers['Referer'] && !headers['referer']) {
      headers['Referer'] = refererValue
    }
    callback({ requestHeaders: headers })
  })
}

function createMainWindow(startUrl) {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'app-icon.png')
    : path.join(__dirname, '..', 'build', 'icon.ico')

  mainWindow = new BrowserWindow({
    title: 'Cine Ultimate 3D',
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#07090F',
    icon: iconPath,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  })

  // Remove a barra de menu padrão para uma experiência de cinema limpa
  Menu.setApplicationMenu(null)

  // Mostra a janela apenas quando estiver pronta para evitar flash branco
  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  // Atalhos nativos de PC: F11 ou Alt+Enter para alternar tela cheia
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      event.preventDefault()
      mainWindow.setFullScreen(!mainWindow.isFullScreen())
    }
  })

  // Abre links externos no navegador padrão do sistema
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.loadURL(startUrl)

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.whenReady().then(async () => {
  // Habilita o recurso "Transmitir Tela" (getDisplayMedia) nativamente no app desktop
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] })
        if (sources.length > 0) {
          callback({ video: sources[0], audio: 'loopback' })
        } else {
          callback({})
        }
      } catch {
        callback({})
      }
    },
    { useSystemPicker: true },
  )

  if (isDev) {
    appOrigin = process.env.VITE_DEV_SERVER_URL.replace(/\/$/, '')
  } else {
    const distDir = path.join(__dirname, '..', 'dist')
    appOrigin = await startLocalDistServer(distDir)
  }

  setupEmbedHeaders(appOrigin)
  createMainWindow(`${appOrigin}/`)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow(`${appOrigin}/`)
    }
  })
})

app.on('will-quit', () => {
  if (localServer) {
    try {
      localServer.close()
    } catch {
      // ignore
    }
    localServer = null
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
