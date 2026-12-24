import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
const svg = await readFile('public/marca.svg')
for (const size of [180, 192, 512, 'maskable']) {
  const width = size === 'maskable' ? 512 : size
  const logo = await sharp(svg, { density: 1024 })
    .resize(Math.round(width * (size === 'maskable' ? 0.78 : 0.87)))
    .png()
    .toBuffer()
  await sharp({ create: { width, height: width, channels: 3, background: '#1d1e20' } })
    .composite([{ input: logo }])
    .png()
    .toFile('public/icon-' + size + '.png')
}
