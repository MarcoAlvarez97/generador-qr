// Utilidades del lado del servidor para la API de QR.
import type { Qr } from '@prisma/client'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import type { QrRecord } from '@/lib/qr'

export type QrPublico = QrRecord

// Registro interno de Prisma -> objeto público para el cliente.
export function aQrPublico(qr: Qr): QrPublico {
  return {
    id: qr.id,
    deviceId: qr.deviceId,
    appUrl: qr.appUrl,
    link: qr.link,
    createdAt: qr.createdAt.toISOString(),
    printCount: qr.printCount,
    lastPrintedAt: qr.lastPrintedAt ? qr.lastPrintedAt.toISOString() : null,
  }
}

export function fechaCorta(iso: string): string {
  return format(new Date(iso), "d MMM yyyy, HH:mm 'hs'", { locale: es })
}
