import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { CipherApi, Progress } from './types'

// Calls the handler main.ts registered under the same name
const call =
  (name: keyof CipherApi) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(name, ...args)

const api: CipherApi = {
  getFilePath: (file) => webUtils.getPathForFile(file),
  pickSources: call('pickSources'),
  expandPaths: call('expandPaths'),

  estimate: call('estimate'),
  process: call('process'),
  stop: call('stop'),
  onProgress: (callback) => {
    const listener = (_event: IpcRendererEvent, progress: Progress) => callback(progress)
    ipcRenderer.on('progress', listener)
    return () => {
      ipcRenderer.removeListener('progress', listener)
    }
  },

  listRuns: call('listRuns'),
  getRun: call('getRun'),
  renameRun: call('renameRun'),
  deleteRun: call('deleteRun'),
  restoreRun: call('restoreRun'),
  exportRun: call('exportRun'),
  downloadRun: call('downloadRun'),
  showLastDownload: call('showLastDownload'),

  updatePairs: call('updatePairs'),
  combineRuns: call('combineRuns'),
  pickDatasets: call('pickDatasets'),
  importDatasets: call('importDatasets'),

  getSettings: call('getSettings'),
  saveSettings: call('saveSettings'),
  getAppInfo: call('getAppInfo'),
  openDataFolder: call('openDataFolder'),
}

contextBridge.exposeInMainWorld('cipher', api)
