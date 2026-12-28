// Generates the synthetic evidence files used by the mock data (src/mocks/files/):
// 5 one-page PDFs (3 weighing tickets, 2 analyses) written by hand as PDF 1.4, and 5 small
// receipt images (JPG/PNG) rendered with sharp. Everything is fictitious (Q-NFR-03).
// The values printed here match src/mocks/fixtures/deliveries.ts; dates are relative to the
// day the script runs (Europe/Madrid), like the fixtures. Run from frontend/:
//   node scripts/gen-mock-evidence.mjs
import { mkdir, stat, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const outDir = new URL('../src/mocks/files/', import.meta.url)
const SYNTHETIC = 'DATOS FICTICIOS / SYNTHETIC DATA'
const COOP = 'COOPERATIVA OLIVARERA SAN ISIDRO (FICTICIA)'
const LAB = 'LABORATORIO AGROANALITICO SIERRA SUR (FICTICIO)'

// ---- Dates (same rule as the fixtures: business date in Europe/Madrid) ----
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
function day(offset) {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + offset)
  const [y, m, dd] = d.toISOString().slice(0, 10).split('-')
  return `${dd}/${m}/${y}`
}

// ---- Minimal PDF 1.4 writer (Type 1 base fonts, WinAnsiEncoding) ----
const winAnsi = { '€': '\x80', '—': '\x97', '–': '\x96' }
const pdfString = (s) =>
  '(' + [...s].map((c) => winAnsi[c] ?? c).join('').replace(/[\\()]/g, (c) => '\\' + c) + ')'

class Page {
  ops = []
  text(x, y, str, { size = 10, font = 'F1', gray = 0 } = {}) {
    this.ops.push(`${gray} g BT /${font} ${size} Tf ${x} ${y} Td ${pdfString(str)} Tj ET`)
  }
  line(x1, y1, x2, y2, width = 0.6) {
    this.ops.push(`0 G ${width} w ${x1} ${y1} m ${x2} ${y2} l S`)
  }
  box(x, y, w, h, fillGray) {
    this.ops.push(`${fillGray} g ${x} ${y} ${w} ${h} re f`)
  }
  watermark(x, y, str, size) {
    // Diagonal, light grey, drawn first so it stays behind the content.
    this.ops.unshift(`0.86 g BT /F2 ${size} Tf 0.8192 0.5736 -0.5736 0.8192 ${x} ${y} Tm ${pdfString(str)} Tj ET`)
  }
}

function buildPdf(page, { width, height, title }) {
  const content = page.ops.join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] ` +
      '/Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
    `<< /Title ${pdfString(title)} /Subject ${pdfString(SYNTHETIC)} /Producer (OliveTrack gen-mock-evidence) >>`,
  ]
  // Latin-1 string: one character is one byte, so string offsets are byte offsets.
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
  const offsets = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

// ---- Weighing tickets (A5 portrait) ----
function ticketPdf(t) {
  const W = 420, H = 595, p = new Page()
  p.watermark(60, 150, SYNTHETIC, 26)
  p.box(0, H - 26, W, 26, 0.15)
  p.text(24, H - 18, SYNTHETIC, { size: 10, font: 'F2', gray: 1 })
  p.text(24, H - 56, COOP, { size: 11, font: 'F2' })
  p.text(24, H - 70, 'CIF X-00000000 (ficticio)  ·  Ctra. Ficticia km 0, Jaén', { size: 8 })
  p.line(24, H - 80, W - 24, H - 80, 1)
  p.text(24, H - 104, 'TICKET DE PESADA', { size: 18, font: 'F2' })
  const rows = [
    ['Nº TICKET', t.ref],
    ['FECHA', day(t.day)],
    ['SOCIO', '0000 - OLIVAR DEL NORTE (FICTICIO)'],
    ['FINCA', t.finca],
    ['MATRÍCULA', t.plate],
    ['VARIEDAD', t.variety],
    ['PROCEDENCIA', t.origin],
  ]
  let y = H - 134
  for (const [k, v] of rows) {
    p.text(24, y, k, { size: 9, font: 'F2' })
    p.text(150, y, v, { size: 10, font: 'F3' })
    y -= 17
  }
  p.line(24, y + 4, W - 24, y + 4)
  y -= 16
  const kilos = [
    ['KILOS TOTALES', t.total],
    ['DESCUENTOS', t.discount],
    ['KILOS ASIGNADOS', t.assigned],
    ['MEDIANERIA %', t.sharecrop],
  ]
  for (const [k, v] of kilos) {
    const strong = k === 'KILOS ASIGNADOS'
    p.text(24, y, k, { size: strong ? 12 : 10, font: 'F2' })
    p.text(220, y, v, { size: strong ? 14 : 11, font: 'F3' })
    y -= strong ? 24 : 19
  }
  p.text(24, y, `Penalización: ${t.penalty}`, { size: 9 })
  y -= 26
  p.line(24, y + 10, W - 24, y + 10)
  p.text(24, y - 4, 'MOLTURACIÓN', { size: 9, font: 'F2' })
  p.text(24, y - 20, `INICIO  ${t.start}`, { size: 10, font: 'F3' })
  p.text(150, y - 20, `FIN  ${t.end}`, { size: 10, font: 'F3' })
  p.text(260, y - 20, `DURACIÓN  ${t.duration}`, { size: 10, font: 'F3' })
  p.box(0, 0, W, 34, 0.15)
  p.text(24, 13, `${SYNTHETIC} — documento de prueba sin validez`, { size: 9, font: 'F2', gray: 1 })
  return buildPdf(p, { width: W, height: H, title: `Ticket de pesada ${t.ref} (ficticio)` })
}

// ---- Analyses (A4 portrait) ----
function analysisPdf(a) {
  const W = 595, H = 842, p = new Page()
  p.watermark(80, 220, SYNTHETIC, 40)
  p.box(0, H - 30, W, 30, 0.15)
  p.text(36, H - 20, SYNTHETIC, { size: 11, font: 'F2', gray: 1 })
  p.text(36, H - 70, LAB, { size: 13, font: 'F2' })
  p.text(36, H - 86, `Muestras para ${COOP}`, { size: 9 })
  p.line(36, H - 98, W - 36, H - 98, 1)
  p.text(36, H - 130, 'BOLETÍN DE ANÁLISIS DE ACEITUNA', { size: 18, font: 'F2' })
  const rows = [
    ['Nº boletín', a.ref],
    ['Fecha de análisis', day(a.day)],
    ['Ticket de pesada', a.ticket],
    ['Variedad', a.variety],
    ['Método', 'RMN (resonancia magnética nuclear)'],
  ]
  let y = H - 170
  for (const [k, v] of rows) {
    p.text(36, y, k, { size: 10, font: 'F2' })
    p.text(200, y, v, { size: 11, font: 'F3' })
    y -= 20
  }
  y -= 14
  p.box(36, y - 6, W - 72, 22, 0.9)
  p.text(44, y, 'PARÁMETRO', { size: 10, font: 'F2' })
  p.text(380, y, 'RESULTADO', { size: 10, font: 'F2' })
  y -= 28
  for (const [k, v] of [
    ['Humedad (%)', a.moisture],
    ['Rendimiento graso sobre materia húmeda (%)', a.yieldPct],
    ['Rendimiento graso sobre materia seca (%)', a.dryYield],
    ['Acidez estimada (º)', a.acidity],
  ]) {
    p.text(44, y, k, { size: 11 })
    p.text(380, y, v, { size: 12, font: 'F3' })
    p.line(36, y - 8, W - 36, y - 8, 0.3)
    y -= 26
  }
  p.text(36, y - 20, 'Resultados referidos únicamente a la muestra analizada.', { size: 9, gray: 0.3 })
  p.box(0, 0, W, 40, 0.15)
  p.text(36, 15, `${SYNTHETIC} — documento de prueba sin validez`, { size: 10, font: 'F2', gray: 1 })
  return buildPdf(p, { width: W, height: H, title: `Boletín de análisis ${a.ref} (ficticio)` })
}

// ---- Receipt images (SVG rendered by sharp) ----
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
function receiptSvg({ width, height, paperWidth, lines, background, rotate }) {
  const lineHeight = 26
  const paperHeight = lines.length * lineHeight + 70
  const x = (width - paperWidth) / 2
  const y = (height - paperHeight) / 2
  const text = lines
    .map(([str, opts = {}], i) =>
      `<text x="${x + 22}" y="${y + 46 + i * lineHeight}" font-size="${opts.size ?? 17}" ` +
      `font-weight="${opts.bold ? 700 : 400}" fill="${opts.fill ?? '#262626'}">${esc(str)}</text>`)
    .join('')
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect width="100%" height="100%" fill="${background}"/>
  <g transform="rotate(${rotate} ${width / 2} ${height / 2})" font-family="DejaVu Sans Mono, monospace" xml:space="preserve">
    <rect x="${x + 6}" y="${y + 8}" width="${paperWidth}" height="${paperHeight}" fill="#000" opacity="0.25"/>
    <rect x="${x}" y="${y}" width="${paperWidth}" height="${paperHeight}" fill="#fbfaf5"/>
    <rect x="${x}" y="${y}" width="${paperWidth}" height="22" fill="#262626"/>
    <text x="${x + 12}" y="${y + 16}" font-size="13" font-weight="700" fill="#fff">${SYNTHETIC}</text>
    ${text}
  </g>
</svg>`)
}

const files = []
const write = async (name, buffer) => {
  await writeFile(new URL(name, outDir), buffer)
  files.push(name)
}

await mkdir(outDir, { recursive: true })

// Values below must match src/mocks/fixtures/deliveries.ts.
await write('ticket-pesada-TP-26-000412.pdf', ticketPdf({
  ref: 'TP-26-000412', day: -4, finca: 'CORTIJO LA LOMA', plate: 'E-0000-MCK', variety: 'PICUAL', origin: 'VUELO',
  total: '4.215,5', discount: '35,5 (0,84 %)', assigned: '4.180', sharecrop: '100,00',
  penalty: 'INCLUIDA en kilos asignados', start: '10:02:00', end: '10:08:00', duration: '00:06:00',
}))
await write('ticket-pesada-TP-26-000437.pdf', ticketPdf({
  ref: 'TP-26-000437', day: -3, finca: 'CORTIJO LA LOMA / LOS ALMENDROS', plate: '0000 MCK', variety: 'PICUAL / HOJIBLANCA',
  origin: 'VUELO + SUELO', total: '3.046,0', discount: '36,0 (1,18 %)', assigned: '3.010', sharecrop: '50,00',
  penalty: 'NO INCLUIDA (se liquida aparte)', start: '09:41:00', end: '09:47:00', duration: '00:06:00',
}))
await write('ticket-pesada-TP-26-000471.pdf', ticketPdf({
  ref: 'TP-26-000471', day: -1, finca: 'CORTIJO LA LOMA', plate: '0000 MCK', variety: 'HOJIBLANCA', origin: 'VUELO',
  total: '4.561,0', discount: '41,0 (0,90 %)', assigned: '4.520', sharecrop: '100,00',
  // Printed duration (6 min) does not match start/end (7 min): the app must flag it, not fix it.
  penalty: 'NO INCLUIDA (se liquida aparte)', start: '11:15:00', end: '11:22:00', duration: '00:06:00',
}))
await write('analisis-AN-26-1204.pdf', analysisPdf({
  ref: 'AN-26-1204', day: -4, ticket: 'TP-26-000412', variety: 'Picual',
  moisture: '47,80', yieldPct: '21,40', dryYield: '41,00', acidity: '0,2',
}))
await write('analisis-AN-26-1248.pdf', analysisPdf({
  ref: 'AN-26-1248', day: -2, ticket: 'TP-26-000455', variety: 'Picual',
  moisture: '50,10', yieldPct: '19,80', dryYield: '39,68', acidity: '0,3',
}))

const photo = (lines, rotate, background) =>
  receiptSvg({ width: 480, height: 640, paperWidth: 380, lines, rotate, background })
await write('foto-ticket-TP-26-000455.jpg', await sharp(photo([
  ['COOP. SAN ISIDRO (FICTICIA)', { bold: true, size: 15 }],
  ['TICKET DE PESADA', { bold: true, size: 20 }],
  [`Nº TP-26-000455   ${day(-2)}`],
  ['MATRICULA 0001 MCK'],
  ['VARIEDAD PICUAL   VUELO'],
  ['KILOS TOTALES      3.890,0'],
  ['KILOS ASIGNADOS    ----', { bold: true }],
  ['MEDIANERIA %       100,00'],
  ['(kilos asignados ilegibles)', { fill: '#8a1c1c' }],
], -4, '#6f5a43')).jpeg({ quality: 70 }).toBuffer())
await write('foto-ticket-TP-26-000478.jpg', await sharp(photo([
  ['COOP. SAN ISIDRO (FICTICIA)', { bold: true, size: 15 }],
  ['TICKET DE PESADA', { bold: true, size: 20 }],
  [`Nº TP-26-000478   ${day(-1)}`],
  ['MATRICULA E-0001-MCK'],
  ['FINCA HAZA DEL MOLINO'],
  ['KILOS TOTALES      2.902,5'],
  ['KILOS ASIGNADOS    2.875', { bold: true }],
  ['MEDIANERIA %       75,00'],
  ['PENALIZACION INCLUIDA'],
  ['MOLTURACION 17:30-17:35'],
  ['DURACION 00:05:00'],
], 3, '#5d6b57')).jpeg({ quality: 70 }).toBuffer())
await write('foto-analisis-AN-26-1266.jpg', await sharp(photo([
  ['LAB. SIERRA SUR (FICTICIO)', { bold: true, size: 15 }],
  ['BOLETIN DE ANALISIS', { bold: true, size: 20 }],
  [`Nº AN-26-1266   ${day(-1)}`],
  ['TICKET TP-26-000471'],
  ['HUMEDAD %          46,90'],
  ['RENDIMIENTO %      22,10', { bold: true }],
  ['R. SECO %          41,62'],
], 2, '#7a6650')).jpeg({ quality: 70 }).toBuffer())

const statement = (lines) =>
  receiptSvg({ width: 520, height: 420, paperWidth: 460, lines, rotate: 0, background: '#e7e5df' })
await write('liquidacion-LIQ-26-0088.png', await sharp(statement([
  ['COOP. SAN ISIDRO (FICTICIA)', { bold: true, size: 15 }],
  ['LIQUIDACION DEFINITIVA', { bold: true, size: 20 }],
  [`Nº LIQ-26-0088   ${day(-1)}`],
  ['Ticket TP-26-000412   4.180 kg'],
  ['Rendimiento 21,40 %'],
  ['IMPORTE FINAL      3.120,50 EUR', { bold: true }],
])).png({ palette: true, colours: 32 }).toBuffer())
await write('anticipo-ANT-26-0131.png', await sharp(statement([
  ['COOP. SAN ISIDRO (FICTICIA)', { bold: true, size: 15 }],
  ['ANTICIPO PROVISIONAL', { bold: true, size: 20 }],
  [`Nº ANT-26-0131   ${day(-2)}`],
  ['Ticket TP-26-000437   3.010 kg'],
  ['Medianeria 50,00 %'],
  ['IMPORTE A CUENTA   1.580,00 EUR', { bold: true }],
])).png({ palette: true, colours: 32 }).toBuffer())

// File sizes for the fixtures, so EvidenceFile.sizeBytes stays correct after regeneration.
const sizes = {}
for (const name of files) sizes[name] = (await stat(new URL(name, outDir))).size
await writeFile(
  new URL('sizes.ts', outDir),
  '// Generated by scripts/gen-mock-evidence.mjs. Do not edit by hand.\n' +
    `export const evidenceSizes: Record<string, number> = ${JSON.stringify(sizes, null, 2)}\n`,
)
for (const name of files) console.log(`${String(sizes[name]).padStart(7)}  ${name}`)
