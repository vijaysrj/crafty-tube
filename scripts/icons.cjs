// Renders public/icon.svg to the PNG icons the manifest and iOS need.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const svg = fs.readFileSync(path.join(__dirname, '../public/icon.svg'), 'utf8')
;(async () => {
  const b = await chromium.launch()
  const p = await b.newPage()
  const shot = async (size, file, { pad = 0, bg = 'transparent', square = false } = {}) => {
    await p.setViewportSize({ width: size, height: size })
    const inner = size - (typeof pad === 'number' ? pad * 2 : 0)
    let s = square ? svg.replace(/rx="112"/g, 'rx="0"') : svg
    // Maskable icons get cropped to a circle or squircle: keep the art inside the 80% safe zone.
    if (pad === 'mask') s = s.replace('<g id="art">', '<g id="art" transform="translate(51.2 51.2) scale(.8)">')
    await p.setContent(`<html><body style="margin:0;background:${bg};display:grid;place-items:center;width:${size}px;height:${size}px">
      <div style="width:${inner}px;height:${inner}px">${s.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`)
    await p.screenshot({ path: path.join(__dirname, '../public', file), omitBackground: bg === 'transparent' })
  }
  await shot(192, 'icon-192.png')
  await shot(512, 'icon-512.png')
  await shot(512, 'icon-maskable-512.png', { pad: 'mask', square: true })
  await shot(180, 'apple-touch-icon.png', { square: true })
  await shot(48, 'favicon-48.png')
  await shot(32, 'favicon-32.png')
  await b.close()
})()
