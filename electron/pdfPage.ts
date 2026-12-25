import { randomUUID } from 'crypto'
import { BrowserWindow, session } from 'electron'
import { isWide, type Paper } from './paper'
import { footer, pageHtml } from './pdfHtml'

// Prints a result to PDF in a hidden window. The page never touches the disk, and it can't run scripts or load anything:
// the text in it comes from documents.

const SCHEME = 'cipher-print'
const pages = new Map<string, string>()
let printer: Electron.Session | null = null

export async function pdfFile(paper: Paper): Promise<Buffer> {
  const url = `${SCHEME}://${randomUUID()}/`
  pages.set(url, pageHtml(paper))
  const window = new BrowserWindow({
    show: false,
    webPreferences: { session: printSession(), javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  })
  const crashed = new Promise<never>((_, reject) => {
    window.webContents.once('render-process-gone', () => reject(new Error("The PDF couldn't be made. The document may be too long for it; try Word instead.")))
  })
  const print = async () => {
    await window.loadURL(url)
    return window.webContents.printToPDF({
      pageSize: 'A4',
      landscape: isWide(paper),
      margins: { top: 0.75, bottom: 0.85, left: 0.8, right: 0.8 },
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: footer(paper.title),
      generateTaggedPDF: true,
      generateDocumentOutline: true,
    })
  }
  try {
    return await Promise.race([print(), crashed])
  } finally {
    pages.delete(url)
    window.destroy()
  }
}

// A session of its own, kept in memory, whose only page is the one being printed
function printSession(): Electron.Session {
  if (!printer) {
    printer = session.fromPartition(SCHEME)
    printer.protocol.handle(SCHEME, (request) => new Response(pages.get(request.url) ?? '', { headers: { 'content-type': 'text/html; charset=utf-8' } }))
  }
  return printer
}
