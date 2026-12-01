// Genera los iconos de la PWA (192 y 512, más la versión "maskable").
import sharp from 'sharp'

const modulo = 10
const lado = 32 // cuadrícula tipo QR (32x32 módulos)

// Patrón determinista estilo QR: tres buscadores + módulos fijos.
function dibujarQr() {
  let celdas = ''
  const ocupa = new Set()
  const key = (x, y) => x + ',' + y

  function buscador(x0, y0) {
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < 7; j++) {
        const borde = i === 0 || i === 6 || j === 0 || j === 6
        const centro = i >= 2 && i <= 4 && j >= 2 && j <= 4
        if (borde || centro) ocupa.add(key(x0 + i, y0 + j))
      }
    }
  }
  buscador(1, 1)
  buscador(24, 1)
  buscador(1, 24)

  // módulos decorativos fijos (no aleatorios, para que sea reproducible)
  const puntos = [
    [10, 2], [12, 3], [11, 5], [13, 6], [15, 2], [17, 4], [19, 3], [21, 5], [22, 7],
    [10, 8], [12, 9], [14, 10], [16, 8], [18, 10], [20, 9], [3, 10], [5, 12], [7, 11],
    [9, 12], [11, 13], [13, 12], [15, 14], [17, 13], [19, 15], [21, 14], [23, 12],
    [25, 14], [27, 13], [29, 15], [4, 15], [6, 17], [8, 16], [10, 18], [12, 17],
    [14, 19], [16, 18], [18, 20], [20, 19], [22, 21], [24, 20], [26, 22], [28, 21],
    [3, 19], [5, 21], [7, 20], [9, 22], [11, 24], [13, 25], [15, 23], [17, 25],
    [19, 24], [21, 26], [10, 28], [12, 29], [14, 28], [16, 29], [18, 28], [20, 29],
  ]
  for (const [x, y] of puntos) {
    if (x >= 0 && y >= 0 && x < lado && y < lado && !ocupa.has(key(x, y))) ocupa.add(key(x, y))
  }

  for (const k of ocupa) {
    const [x, y] = k.split(',').map(Number)
    celdas += `<rect x="${x * modulo + 2}" y="${y * modulo + 2}" width="${modulo}" height="${modulo}" fill="#fff"/>`
  }
  return celdas
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lado * modulo + 4}" height="${lado * modulo + 4}" viewBox="0 0 ${lado * modulo + 4} ${lado * modulo + 4}">
  <rect width="100%" height="100%" rx="200" fill="#0E9FB0"/>
  ${dibujarQr()}
</svg>`

await sharp(Buffer.from(svg))
  .resize(512, 512)
  .toFile('public/icon-512.png')
await sharp(Buffer.from(svg))
  .resize(192, 192)
  .toFile('public/icon-192.png')
// maskable: zona segura (el logo ocupa el 80% central)
const svgMask = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0E9FB0"/>
  <g transform="translate(51,51) scale(0.8)">
    <rect width="100%" height="100%" rx="160" fill="#0E9FB0"/>
    ${dibujarQr()}
  </g>
</svg>`
await sharp(Buffer.from(svgMask))
  .resize(512, 512)
  .toFile('public/icon-maskable.png')
console.log('iconos generados')
