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
    const inner = size - pad * 2
    const s = square ? svg.replace(/rx="112"/, 'rx="0"') : svg
    await p.setContent(`<html><body style="margin:0;background:${bg};display:grid;place-items:center;width:${size}px;height:${size}px">
      <div style="width:${inner}px;height:${inner}px">${s.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`)
    await p.screenshot({ path: path.join(__dirname, '../public', file), omitBackground: bg === 'transparent' })
  }
  await shot(192, 'icon-192.png')
  await shot(512, 'icon-512.png')
  await shot(512, 'icon-maskable-512.png', { pad: 56, bg: '#FFB04F', square: true })
  await shot(180, 'apple-touch-icon.png', { square: true })
  await b.close()
})()
