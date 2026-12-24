import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type MessageBoxOptions } from 'electron'
import path from 'path'
import fs from 'fs'
import { combineRuns, importDataset } from './combine'
import { applyPairEdits } from './datasetEdits'
import { prepareDownload, type FileToSave } from './download'
import { estimateCost } from './estimate'
import { zipFor } from './exportFiles'
import { listSupportedFiles } from './extract'
import { isSupported, SUPPORTED_EXTENSIONS } from './fileTypes'
import type { Hooks } from './jobs'
import { createLibrary, describeFileError, type NewRun } from './library'
import { RunError, runSources } from './run'
import { createSettings } from './settings'
import { createSpending } from './spending'
import type { CipherApi, DatasetRun, ExpandedPaths, FileNote, Run, RunSummary } from './types'

// Electron doesn't read .env by itself. A packaged app has no .env, so a missing file is fine.
try {
  process.loadEnvFile(path.join(app.getAppPath(), '.env'))
} catch {
  // no .env file
}

// Used by every output mode. Set CLAUDE_MODEL in .env to use another.
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-haiku-5-5'

const libraryFolder = path.join(app.getPath('userData'), 'library')
const library = createLibrary(libraryFolder)
const settings = createSettings(path.join(app.getPath('userData'), 'settings.json'))
const spending = createSpending(path.join(app.getPath('userData'), 'spending.json'), async () =>
  (await library.list()).reduce((sum, run) => sum + (run.costUsd ?? 0), 0)
)

let win: BrowserWindow | null = null
let jobRunning = false
// Told when the running job has ended and its result is saved
let onJobEnd: (() => void) | null = null
let stopRequested = false
const CLOSING_LABEL = 'Saving what is finished, then Cipher closes…'
// How long a stopped job gets to save what is finished before Cipher closes. What Claude is writing at that moment comes in first.
const CLOSING_MS = 60_000
let closing = false
// The window only ever gets to see this path, never to choose one
let lastSaved: string | null = null

// --- What the window can ask for ---------------------------------------------------

// One handler per CipherApi method, under the same name. getFilePath and onProgress live in the preload script.
const handlers: Omit<CipherApi, 'getFilePath' | 'onProgress'> = {
  async pickSources(kind) {
    const paths = await pickPaths(
      kind === 'folder'
        ? { properties: ['openDirectory'] }
        : { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Documents and images', extensions: SUPPORTED_EXTENSIONS.map((e) => e.slice(1)) }] }
    )
    return expandPaths(paths)
  },
  expandPaths,

  estimate: (sources, mode, options) => estimateCost({ model: CLAUDE_MODEL, sources, mode, options }),

  async process(sources, mode, options) {
    if (jobRunning) throw new Error('Cipher is already working on something. Wait for it to finish, or stop it first.')
    jobRunning = true
    stopRequested = false
    const hooks: Hooks = {
      onProgress: (label, done, total) => {
        if (win && !win.isDestroyed()) win.webContents.send('progress', { label: closing ? CLOSING_LABEL : label, done, total })
      },
      shouldStop: () => stopRequested,
    }
    try {
      const output = await runSources({ apiKey: process.env.CLAUDE_API_KEY, model: CLAUDE_MODEL, sources, mode, options }, hooks).catch(async (err) => {
        // Failed and stopped jobs are charged too
        if (err instanceof RunError) await spending.add(err.costUsd)
        throw err
      })
      await spending.add(output.costUsd)
      return await saveFinished({ ...output, origin: 'run' })
    } finally {
      jobRunning = false
      onJobEnd?.()
    }
  },
  async stop() {
    stopRequested = true
  },

  listRuns: library.list,
  getRun: library.get,
  renameRun: library.rename,
  deleteRun: library.delete,
  restoreRun: library.restore,
  async exportRun(id) {
    return saved(await saveFile(await zipToSave(await library.get(id))))
  },
  async downloadRun(id, format, item) {
    return saved(await saveFile(prepareDownload(await library.get(id), format, item, csvSeparator())))
  },
  async showLastDownload() {
    if (!lastSaved) return
    if (!fs.existsSync(lastSaved)) throw new Error("The file isn't there any more. It may have been moved or deleted.")
    shell.showItemInFolder(lastSaved)
  },

  async updatePairs(id, edits) {
    return asDataset(await library.update(id, (run) => applyPairEdits(asDataset(run), edits)))
  },
  async combineRuns(ids, title) {
    const chosen = [...new Set(ids)]
    if (chosen.length < 2) throw new Error('Choose at least two datasets to combine.')
    const runs = await Promise.all(chosen.map(async (id) => asDataset(await library.get(id))))
    return addCombined(combineRuns(runs), title.trim() || 'Combined dataset', 'combined')
  },
  pickDatasets: () => pickPaths({ properties: ['openFile', 'multiSelections'], filters: [{ name: 'Cipher datasets', extensions: ['zip'] }] }),
  async importDatasets(paths) {
    const runs: RunSummary[] = []
    const failures: FileNote[] = []
    for (const filePath of paths) {
      try {
        runs.push(await addCombined(await importDataset(filePath), path.basename(filePath, path.extname(filePath)), 'imported'))
      } catch (err) {
        failures.push({ file: path.basename(filePath), reason: describeFileError(err) })
      }
    }
    return { runs, failures }
  },

  getSettings: settings.get,
  saveSettings: settings.save,
  getAppInfo: async () => ({
    version: app.getVersion(),
    model: CLAUDE_MODEL,
    hasApiKey: !!process.env.CLAUDE_API_KEY,
    dataFolder: libraryFolder,
    spentUsd: await spending.total(),
  }),
  async openDataFolder() {
    await fs.promises.mkdir(libraryFolder, { recursive: true })
    const problem = await shell.openPath(libraryFolder)
    if (problem) throw new Error(`The folder couldn't be opened: ${problem}`)
  },
}

for (const [name, handler] of Object.entries(handlers)) {
  ipcMain.handle(name, (_event, ...args) => (handler as (...args: unknown[]) => unknown)(...args))
}

async function pickPaths(options: Electron.OpenDialogOptions): Promise<string[]> {
  const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options))
  return canceled ? [] : filePaths
}

// Dropped or chosen paths -> readable files; folders are searched, anything else unreadable is reported by name
async function expandPaths(paths: string[]): Promise<ExpandedPaths> {
  const files: string[] = []
  const unsupported: string[] = []
  const truncated: string[] = []
  for (const p of paths) {
    const stat = await fs.promises.stat(p).catch(() => null)
    if (stat?.isDirectory()) {
      const listed = await listSupportedFiles(p)
      files.push(...listed.files)
      if (listed.truncated) truncated.push(path.basename(p))
    } else if (stat?.isFile() && isSupported(p)) files.push(p)
    else unsupported.push(path.basename(p))
  }
  return { files, unsupported, truncated }
}

function asDataset(run: Run): DatasetRun {
  if (run.kind === 'ai-data' || run.kind === 'combined') return run
  throw new Error(`"${run.title}" isn't a dataset.`)
}

// Datasets put together without Claude, so they cost nothing by themselves
function addCombined(data: Extract<Run, { kind: 'combined' }>['data'], title: string, origin: 'combined' | 'imported'): Promise<RunSummary> {
  const sources = data.stats.sources.map((s) => s.source)
  return library.add({ kind: 'combined', mode: 'ai-data', origin, title, sources, costUsd: null, pairs: data.stats.pairs, sourceText: '', data })
}

// The result is already paid for, so when it can't be saved the person can fix the problem and try again, or keep it as a ZIP
async function saveFinished(run: NewRun): Promise<RunSummary> {
  for (;;) {
    try {
      return await library.add(run)
    } catch (err) {
      const reason = describeFileError(err)
      const choice = await ask({
        type: 'error',
        message: 'The finished result is not saved yet',
        detail: `${reason}\n\nCipher still has it, but it will be lost if you close the app now. Fix the problem and try again, or save it as a ZIP somewhere else.`,
        buttons: ['Try again', 'Save as ZIP', 'Discard the result'],
        cancelId: 0,
      })
      if (choice === 2) throw new Error(`The result was discarded. ${reason}`)
      if (choice === 1) {
        const filePath = await saveFile(await zipToSave(run)).catch(() => null)
        if (filePath) throw new Error(`The result isn't in the library, but it was saved as a ZIP: ${filePath}`)
      }
    }
  }
}

async function zipToSave(run: NewRun): Promise<FileToSave> {
  const { fileName, content } = await zipFor(run)
  return { fileName, filter: { name: 'ZIP Files', extensions: ['zip'] }, make: async () => content }
}

// Asks where to save, then makes and writes the file; null when the person cancels
async function saveFile({ fileName, filter, make }: FileToSave): Promise<string | null> {
  const options = { defaultPath: fileName, filters: [filter] }
  const { canceled, filePath } = await (win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options))
  if (canceled || !filePath) return null
  const content = await make()
  await fs.promises.writeFile(filePath, content).catch((err) => {
    throw new Error(`The file couldn't be saved: ${describeFileError(err)}`)
  })
  lastSaved = filePath
  return filePath
}

const saved = (filePath: string | null) => (filePath ? { success: true, filePath } : { success: false })

// Excel splits a CSV at the list separator of the computer's region: a semicolon wherever the comma is the decimal sign
const csvSeparator = () => (new Intl.NumberFormat(app.getSystemLocale()).format(1.5).includes(',') ? ';' : ',')

async function ask(options: MessageBoxOptions): Promise<number> {
  const { response } = await (win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options))
  return response
}

// --- Window and app ------------------------------------------------------------------

function createWindow() {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 880,
    minHeight: 600,
    backgroundColor: '#17151f',
    // Shown once the page is drawn, so there's no white flash
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win = window
  closing = false
  onJobEnd = null
  window.setMenuBarVisibility(false)
  window.once('ready-to-show', () => window.show())

  // Links open in the real browser, and nothing (a link, a dropped file) can replace the app's own page
  window.webContents.setWindowOpenHandler(({ url }) => {
    openInBrowser(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    // Reloading the same page is fine; Vite does that while developing
    if (url === window.webContents.getURL()) return
    event.preventDefault()
    openInBrowser(url)
  })

  let asking = false
  window.on('close', (event) => {
    // Closing a second time doesn't wait any longer
    if (!jobRunning || closing) return
    event.preventDefault()
    if (asking) return
    asking = true
    void ask({
      type: 'warning',
      message: 'Cipher is still working',
      detail: 'If you close it now, the job stops. Finished files and finished parts of a long document are kept in your Library, the rest is lost. Claude still charges for what it has already done.',
      buttons: ['Keep running', 'Stop and close'],
      defaultId: 0,
      cancelId: 0,
    }).then((choice) => {
      asking = false
      if (choice !== 1) return
      const close = () => window.isDestroyed() || window.destroy()
      // It may have finished while the question was open
      if (!jobRunning) return close()
      stopRequested = true
      closing = true
      window.webContents.send('progress', { label: CLOSING_LABEL, done: 0, total: 0 })
      onJobEnd = close
      setTimeout(close, CLOSING_MS)
    })
  })
  window.on('closed', () => {
    win = null
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    window.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    window.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

function openInBrowser(url: string) {
  if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url)
}

// The menu bar is hidden, but its keyboard shortcuts (copy, paste, undo, zoom, dev tools) still work
const buildMenu = () =>
  Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        ...(process.env.VITE_DEV_SERVER_URL ? [{ role: 'reload' as const }] : []),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
  ])

// Two copies of Cipher would overwrite each other's library index, so a second one just brings up the first
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  app.whenReady().then(() => {
    Menu.setApplicationMenu(buildMenu())
    void spending.start()
    createWindow()
    library.purgeTrash().catch((err) => console.error('Could not empty the old trash', err))
  })
  app.on('activate', () => {
    if (!win && app.isReady()) createWindow()
  })
  // Edits made a moment ago may still be on their way to the disk
  app.on('window-all-closed', async () => {
    await Promise.all([library.idle(), settings.idle(), spending.idle()])
    if (process.platform !== 'darwin') app.quit()
  })
}
