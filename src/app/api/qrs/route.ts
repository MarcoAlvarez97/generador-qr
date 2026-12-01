import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { armarDesdeCampos, parsearEnlace, type QrParts } from '@/lib/qr'
import { aQrPublico, fechaCorta } from '@/lib/qr-server'

export const dynamic = 'force-dynamic'

// GET /api/qrs?q=...  ->  historial de QR guardados (más nuevos primero)
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const q = (searchParams.get('q') || '').trim()
    const qrs = await db.qr.findMany({
      where: q ? { deviceId: { contains: q } } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    const total = await db.qr.count()
    return NextResponse.json({ qrs: qrs.map(aQrPublico), total })
  } catch (e) {
    console.error('GET /api/qrs', e)
    return NextResponse.json({ error: 'No se pudo leer la base de datos.' }, { status: 500 })
  }
}

// POST /api/qrs  ->  genera y GUARDA un QR con control estricto de unicidad.
// Body: { link } (enlace pegado del Monitor Serie)  ó  { url, deviceId, deviceKey }.
export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }
  const b = (body ?? {}) as Record<string, unknown>

  let partes: QrParts
  try {
    if (typeof b.link === 'string' && b.link.trim()) {
      partes = parsearEnlace(b.link)
    } else if (
      typeof b.url === 'string' &&
      typeof b.deviceId === 'string' &&
      typeof b.deviceKey === 'string'
    ) {
      partes = armarDesdeCampos(b.url, b.deviceId, b.deviceKey)
    } else {
      return NextResponse.json(
        { error: 'Pegá el enlace del Monitor Serie, o completá los tres datos.' },
        { status: 400 },
      )
    }
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 })
  }

  try {
    // Control de unicidad, dato por dato: nunca se repite un ID, una clave ni un enlace.
    const porId = await db.qr.findUnique({ where: { deviceId: partes.deviceId } })
    if (porId) {
      return NextResponse.json(
        {
          code: 'deviceId',
          error:
            'Este ID de equipo ya tiene un QR guardado (creado el ' +
            fechaCorta(porId.createdAt.toISOString()) +
            '). No se permiten duplicados: podés reimprimirlo desde el Historial.',
          existing: aQrPublico(porId),
        },
        { status: 409 },
      )
    }
    const porClave = await db.qr.findUnique({ where: { deviceKey: partes.deviceKey } })
    if (porClave) {
      return NextResponse.json(
        {
          code: 'deviceKey',
          error:
            'Esta clave ya está asignada al equipo "' +
            porClave.deviceId +
            '". Cada equipo tiene que tener su propia clave, única e irrepetible.',
          existing: aQrPublico(porClave),
        },
        { status: 409 },
      )
    }
    const porLink = await db.qr.findUnique({ where: { link: partes.link } })
    if (porLink) {
      return NextResponse.json(
        {
          code: 'link',
          error: 'Este enlace exacto ya fue generado antes. Cada QR debe ser único.',
          existing: aQrPublico(porLink),
        },
        { status: 409 },
      )
    }

    const qr = await db.$transaction(async (tx) => {
      const agg = await tx.qr.aggregate({ _max: { rev: true } })
      const rev = (agg._max?.rev ?? 0) + 1
      return tx.qr.create({
        data: {
          deviceId: partes.deviceId,
          deviceKey: partes.deviceKey,
          appUrl: partes.appUrl,
          link: partes.link,
          rev,
        },
      })
    })
    return NextResponse.json({ qr: aQrPublico(qr) }, { status: 201 })
  } catch (e: unknown) {
    // Red de seguridad: violación de la restricción UNIQUE de la base.
    if (typeof e === 'object' && e !== null && 'code' in e && (e as { code?: string }).code === 'P2002') {
      return NextResponse.json(
        { code: 'unique', error: 'El QR ya existe en la base de datos: no se permiten duplicados.' },
        { status: 409 },
      )
    }
    console.error('POST /api/qrs', e)
    return NextResponse.json({ error: 'No se pudo guardar el QR en la base de datos.' }, { status: 500 })
  }
}
