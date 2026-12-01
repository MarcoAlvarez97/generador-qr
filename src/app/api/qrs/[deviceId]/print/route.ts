import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { aQrPublico } from '@/lib/qr-server'

export const dynamic = 'force-dynamic'

// POST /api/qrs/[deviceId]/print  ->  registra una impresión de la etiqueta.
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ deviceId: string }> },
) {
  const { deviceId } = await params
  try {
    const qr = await db.$transaction(async (tx) => {
      const agg = await tx.qr.aggregate({ _max: { rev: true } })
      const rev = (agg._max?.rev ?? 0) + 1
      return tx.qr.update({
        where: { deviceId: decodeURIComponent(deviceId) },
        data: { printCount: { increment: 1 }, lastPrintedAt: new Date(), rev },
      })
    })
    return NextResponse.json({ qr: aQrPublico(qr) })
  } catch (e: unknown) {
    if (
      typeof e === 'object' &&
      e !== null &&
      'code' in e &&
      (e as { code?: string }).code === 'P2025'
    ) {
      return NextResponse.json({ error: 'Ese QR no está en la base de datos.' }, { status: 404 })
    }
    console.error('POST /api/qrs/[deviceId]/print', e)
    return NextResponse.json({ error: 'No se pudo registrar la impresión.' }, { status: 500 })
  }
}
