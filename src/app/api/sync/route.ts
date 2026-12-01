import { NextResponse } from 'next/server'
import { Prisma, type Qr } from '@prisma/client'
import { db } from '@/lib/db'
import { armarDesdeCampos } from '@/lib/qr'

export const dynamic = 'force-dynamic'

type Tx = Prisma.TransactionClient

// Revisión global: cada escritura en el servidor genera una rev nueva,
// así cada PC puede pedir solo lo que le falta (rev > cursor).
async function siguienteRev(tx: Tx): Promise<number> {
  const agg = await tx.qr.aggregate({ _max: { rev: true } })
  return (agg._max?.rev ?? 0) + 1
}

function aIso(d: Date | null): string | null {
  return d ? d.toISOString() : null
}

function aPublico(qr: Qr) {
  return {
    deviceId: qr.deviceId,
    deviceKey: qr.deviceKey,
    appUrl: qr.appUrl,
    link: qr.link,
    createdAt: qr.createdAt.toISOString(),
    printCount: qr.printCount,
    lastPrintedAt: aIso(qr.lastPrintedAt),
    updatedAt: qr.updatedAt.toISOString(),
  }
}

interface CambioEntrante {
  deviceId?: unknown
  deviceKey?: unknown
  appUrl?: unknown
  link?: unknown
  createdAt?: unknown
  printCount?: unknown
  lastPrintedAt?: unknown
  updatedAt?: unknown
}

function aEnteroSeguro(v: unknown): number {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function aFechaSegura(v: unknown): Date | null {
  if (typeof v !== 'string') return null
  const d = new Date(v)
  return isNaN(d.getTime()) ? null : d
}

// POST /api/sync  ->  { cursor, cambios: [...] }
// Procesa los cambios que manda una PC y devuelve todo lo que esa PC
// no tiene todavía (lo generado en las demás). El servidor decide con
// autoridad: jamás se duplica un ID, una clave ni un enlace.
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }
  const b = (body ?? {}) as Record<string, unknown>
  const cursorPedido = aEnteroSeguro(b.cursor)
  const cambios = Array.isArray(b.cambios) ? (b.cambios as CambioEntrante[]).slice(0, 200) : []

  const aceptados: string[] = []
  const errores: { deviceId: string; mensaje: string }[] = []
  const tocados: Qr[] = []

  try {
    for (const cambio of cambios) {
      const deviceId = typeof cambio.deviceId === 'string' ? cambio.deviceId.trim() : ''
      if (!deviceId) {
        errores.push({ deviceId: '?', mensaje: 'Falta el ID del equipo.' })
        continue
      }
      try {
        const appUrl = typeof cambio.appUrl === 'string' ? cambio.appUrl : ''
        const deviceKey = typeof cambio.deviceKey === 'string' ? cambio.deviceKey : ''
        // Validación y forma canónica del enlace, igual que al generar.
        const partes = armarDesdeCampos(appUrl, deviceId, deviceKey)
        const printCount = aEnteroSeguro(cambio.printCount)
        const lastPrintedAt = aFechaSegura(cambio.lastPrintedAt)
        const createdAt = aFechaSegura(cambio.createdAt) ?? new Date()

        const resultado = await db.$transaction(async (tx) => {
          const existente = await tx.qr.findUnique({ where: { deviceId: partes.deviceId } })
          if (!existente) {
            // Nuevo en el servidor, salvo que la clave o el enlace ya sean de otro equipo.
            const porClave = await tx.qr.findUnique({ where: { deviceKey: partes.deviceKey } })
            const porLink = await tx.qr.findUnique({ where: { link: partes.link } })
            const colision = porClave ?? porLink
            if (colision) {
              // Adopta el registro que ya existía; sube los contadores si venían mayores.
              const nuevoPrint = Math.max(colision.printCount, printCount)
              const nuevoLast =
                lastPrintedAt &&
                (!colision.lastPrintedAt || lastPrintedAt > colision.lastPrintedAt)
                  ? lastPrintedAt
                  : colision.lastPrintedAt
              if (nuevoPrint > colision.printCount || nuevoLast !== colision.lastPrintedAt) {
                const rev = await siguienteRev(tx)
                const upd = await tx.qr.update({
                  where: { id: colision.id },
                  data: { printCount: nuevoPrint, lastPrintedAt: nuevoLast, rev },
                })
                return upd
              }
              return colision
            }
            const rev = await siguienteRev(tx)
            return tx.qr.create({
              data: {
                deviceId: partes.deviceId,
                deviceKey: partes.deviceKey,
                appUrl: partes.appUrl,
                link: partes.link,
                printCount,
                lastPrintedAt,
                createdAt,
                rev,
              },
            })
          }
          // Ya existe con ese ID: nunca se duplica. El registro del servidor manda;
          // solo se suben los contadores de impresión si venían mayores.
          const nuevoPrint = Math.max(existente.printCount, printCount)
          const nuevoLast =
            lastPrintedAt && (!existente.lastPrintedAt || lastPrintedAt > existente.lastPrintedAt)
              ? lastPrintedAt
              : existente.lastPrintedAt
          if (nuevoPrint > existente.printCount || nuevoLast !== existente.lastPrintedAt) {
            const rev = await siguienteRev(tx)
            return tx.qr.update({
              where: { id: existente.id },
              data: { printCount: nuevoPrint, lastPrintedAt: nuevoLast, rev },
            })
          }
          return existente
        })
        aceptados.push(partes.deviceId)
        tocados.push(resultado)
      } catch (e) {
        errores.push({
          deviceId,
          mensaje: (e as Error).message || 'Dato inválido.',
        })
      }
    }

    // Lo que esta PC todavía no tiene (incluye lo generado en otras PCs).
    const bajados = await db.qr.findMany({
      where: { rev: { gt: cursorPedido } },
      orderBy: { rev: 'asc' },
      take: 1000,
    })
    const porId = new Map<string, Qr>()
    for (const r of bajados) porId.set(r.deviceId, r)
    for (const r of tocados) porId.set(r.deviceId, r)

    const agg = await db.qr.aggregate({ _max: { rev: true } })
    const cursorNuevo = Math.max(cursorPedido, agg._max?.rev ?? 0)

    return NextResponse.json({
      cursor: cursorNuevo,
      registros: Array.from(porId.values()).map(aPublico),
      aceptados,
      errores,
    })
  } catch (e) {
    console.error('POST /api/sync', e)
    return NextResponse.json({ error: 'Fallo de sincronización en el servidor.' }, { status: 500 })
  }
}
