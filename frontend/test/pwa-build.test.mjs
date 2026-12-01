import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const dist = new URL('../dist/', import.meta.url)

test('the production build publishes the OliveTrack installation files', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', dist), 'utf8'))
  assert.equal(manifest.name, 'OliveTrack')
  assert.equal(manifest.short_name, 'OliveTrack')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.start_url, '/')
  assert.equal(manifest.scope, '/')

  for (const size of [192, 512]) {
    const sizes = String(size) + 'x' + size
    const icon = manifest.icons.find(item => item.sizes === sizes && (item.purpose ?? 'any').split(' ').includes('any'))
    assert.ok(icon, sizes + " install icon is required")
    assert.equal(icon.type, 'image/png')
    const { width, height, format } = await sharp(fileURLToPath(new URL(icon.src, dist))).metadata()
    assert.deepEqual({ width, height, format }, { width: size, height: size, format: 'png' })
  }
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.purpose?.split(' ').includes('maskable')))

  const html = await readFile(new URL('index.html', dist), 'utf8')
  assert.match(html, /rel="manifest"[^>]+href="\/manifest\.webmanifest"/)
  assert.ok(html.includes('name="theme-color" content="' + manifest.theme_color + '"'))
  const worker = await readFile(new URL('sw.js', dist), 'utf8')
  assert.match(worker, /index\.html/)
  assert.match(worker, /manifest\.webmanifest/)
})
