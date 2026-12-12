// Makes every picture of the mark from the one drawing in mark.cjs. Run it with Electron (it
// needs a browser to turn the drawing into pixels), from the editor's folder:
//
//   node_modules\electron\dist\electron.exe packaging\icon\make-icon.cjs
//
// It writes
//   src/renderer/public/icon.ico     the icon: 16, 24, 32 and 48 pixels as plain bitmaps, 64, 128
//                                    and 256 as PNG. The window uses it, and make-app puts it
//                                    into the program file.
//   src/renderer/public/project.ico  the icon a project file (.vedit) wears in Windows: the
//                                    same sizes. main/filetype.ts names it in the registry.
//   src/renderer/src/assets/mark.svg the mark for the start screen
//   docs/kumi-studio-dark.png        the name beside the mark, for the top of the guide: light
//   docs/kumi-studio-light.png       letters for a dark page, dark letters for a light page
// and, when a folder is given as the first argument, a sheet of all of it there to LOOK at.
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { markSvg, fileSvg } = require('./mark.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const NAME = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).productName
const BITMAPS = [16, 24, 32, 48]
const PNGS = [64, 128, 256]
const sheetDir = process.argv.slice(2).find((a) => !a.startsWith('-'))

// one picture of an .ico as a plain bitmap: the header, the rows from the bottom up as blue,
// green, red, see-through, then one bit a pixel saying "nothing here" for programs that ask
function bitmap(size, rgba) {
  const head = Buffer.alloc(40)
  head.writeUInt32LE(40, 0)
  head.writeInt32LE(size, 4)
  head.writeInt32LE(size * 2, 8) // the picture and its one-bit mask, one above the other
  head.writeUInt16LE(1, 12)
  head.writeUInt16LE(32, 14)
  head.writeUInt32LE(size * size * 4, 20)
  const px = Buffer.alloc(size * size * 4)
  const row = Math.ceil(size / 32) * 4
  const mask = Buffer.alloc(row * size)
  for (let y = 0; y < size; y++) {
    const to = (size - 1 - y) * size * 4
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      px[to + x * 4] = rgba[i + 2]
      px[to + x * 4 + 1] = rgba[i + 1]
      px[to + x * 4 + 2] = rgba[i]
      px[to + x * 4 + 3] = rgba[i + 3]
      if (rgba[i + 3] === 0) mask[(size - 1 - y) * row + (x >> 3)] |= 0x80 >> (x & 7)
    }
  }
  return Buffer.concat([head, px, mask])
}

function icoFile(pictures) {
  const head = Buffer.alloc(6 + 16 * pictures.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(pictures.length, 4)
  let at = head.length
  pictures.forEach((p, i) => {
    const e = 6 + i * 16
    head[e] = p.size >= 256 ? 0 : p.size
    head[e + 1] = p.size >= 256 ? 0 : p.size
    head.writeUInt16LE(1, e + 4)
    head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(p.data.length, e + 8)
    head.writeUInt32LE(at, e + 12)
    at += p.data.length
  })
  return Buffer.concat([head, ...pictures.map((p) => p.data)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  let failed = false
  try {
    const win = new BrowserWindow({ show: false, width: 400, height: 300 })
    await win.loadURL('data:text/html,<html><body></body></html>')
    const sizes = [...BITMAPS, ...PNGS]
    const made = await win.webContents.executeJavaScript(`(async () => {
      const svgs = ${JSON.stringify(Object.fromEntries(sizes.map((s) => [s, markSvg(s)])))}
      const sheets = ${JSON.stringify(Object.fromEntries(sizes.map((s) => [s, fileSvg(s)])))}
      const NAME = ${JSON.stringify(NAME)}
      const load = async (svg) => { const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(svg); await img.decode(); return img }
      const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s) }
      const out = { icons: {}, files: {}, names: {} }
      for (const [from, to] of [[svgs, out.icons], [sheets, out.files]]) {
        for (const size of Object.keys(from).map(Number)) {
          const c = document.createElement('canvas'); c.width = c.height = size
          const g = c.getContext('2d', { willReadFrequently: true })
          g.drawImage(await load(from[size]), 0, 0, size, size)
          to[size] = { png: c.toDataURL('image/png').split(',')[1], rgba: b64(g.getImageData(0, 0, size, size).data) }
        }
      }
      // the name beside the mark, twice the size it is shown at
      const [first, ...rest] = NAME.split(' ')
      const H = 144, MARK = 132, FONT = "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif"
      const mark = await load(svgs[256])
      for (const [kind, ink, soft] of [['dark', '#e6edf5', '#9fb0c6'], ['light', '#1b2330', '#52627a']]) {
        const c = document.createElement('canvas'); c.height = H
        let g = c.getContext('2d')
        const fonts = ['600 84px ' + FONT, '400 84px ' + FONT]
        g.font = fonts[0]; const w1 = g.measureText(first).width
        g.font = fonts[1]; const w2 = g.measureText(' ' + rest.join(' ')).width
        c.width = Math.ceil(MARK + 30 + w1 + w2 + 6)
        g = c.getContext('2d')
        g.drawImage(mark, 0, (H - MARK) / 2, MARK, MARK)
        g.textBaseline = 'alphabetic'
        g.font = fonts[0]; g.fillStyle = ink; g.fillText(first, MARK + 30, 101)
        g.font = fonts[1]; g.fillStyle = soft; g.fillText(' ' + rest.join(' '), MARK + 30 + w1, 101)
        out.names[kind] = c.toDataURL('image/png').split(',')[1]
      }
      // a sheet to look at
      const S = document.createElement('canvas'); S.width = 1240; S.height = 900
      const g = S.getContext('2d')
      g.fillStyle = '#1f1f1f'; g.fillRect(0, 0, 620, 900); g.fillStyle = '#f1f3f5'; g.fillRect(620, 0, 620, 900)
      for (const side of [0, 1]) {
        let x = side * 620 + 20
        for (const size of [256, 128, 64, 48, 32, 24, 16]) { const img = new Image(); img.src = 'data:image/png;base64,' + out.icons[size].png; await img.decode(); g.drawImage(img, x, 20 + 256 - size); x += size + 14 }
        const n = new Image(); n.src = 'data:image/png;base64,' + out.names[side ? 'light' : 'dark']; await n.decode()
        g.drawImage(n, side * 620 + 20, 320, n.width / 2, n.height / 2)
        g.drawImage(n, side * 620 + 20, 430)
        x = side * 620 + 20
        for (const size of [256, 128, 64, 48, 32, 24, 16]) { const img = new Image(); img.src = 'data:image/png;base64,' + out.files[size].png; await img.decode(); g.drawImage(img, x, 620 + 256 - size); x += size + 14 }
      }
      out.sheet = S.toDataURL('image/png').split(',')[1]
      return out
    })()`)
    const picturesOf = (set) => sizes.map((size) => ({ size, data: BITMAPS.includes(size) ? bitmap(size, Buffer.from(set[size].rgba, 'base64')) : Buffer.from(set[size].png, 'base64') }))
    const pictures = picturesOf(made.icons)
    const write = (rel, data) => {
      const file = path.join(ROOT, rel)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, data)
      console.log(`wrote ${rel} (${data.length} bytes)`)
    }
    write('src/renderer/public/icon.ico', icoFile(pictures))
    write('src/renderer/public/project.ico', icoFile(picturesOf(made.files)))
    write('src/renderer/src/assets/mark.svg', markSvg(256))
    write('docs/kumi-studio-dark.png', Buffer.from(made.names.dark, 'base64'))
    write('docs/kumi-studio-light.png', Buffer.from(made.names.light, 'base64'))
    if (sheetDir) {
      fs.mkdirSync(sheetDir, { recursive: true })
      fs.writeFileSync(path.join(sheetDir, 'icon-sheet.png'), Buffer.from(made.sheet, 'base64'))
      console.log('a sheet to look at: ' + path.join(sheetDir, 'icon-sheet.png'))
    }
  } catch (e) {
    failed = true
    console.log('COULD NOT MAKE THE ICON: ' + ((e && e.message) || e))
  }
  app.exit(failed ? 1 : 0)
})
