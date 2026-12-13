const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('cineDesktop', {
  isDesktop: true,
  platform: process.platform,
})
