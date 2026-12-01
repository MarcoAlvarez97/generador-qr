'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { toast } from 'sonner'
import {
  CloudOff,
  Cloud,
  Copy,
  Database,
  Download,
  History,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  WifiOff,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { parsearEnlace, armarDesdeCampos } from '@/lib/qr'
import {
  ahoraIso,
  localAgregar,
  localContar,
  localGuardar,
  localListar,
  localObtener,
  type QrLocal,
} from '@/lib/local-db'
import { sincronizar, suscribirSync, type EstadoSync } from '@/lib/sync'

type Pestana = 'generar' | 'historial'

interface EventoInstalar extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function fmtFecha(iso: string): string {
  return format(new Date(iso), "d MMM yyyy, HH:mm 'hs'", { locale: es })
}

// Dibuja el QR como SVG (mismo método que el generador original).
function qrSvg(texto: string): string {
  const qr = qrcode(0, 'M')
  qr.addData(texto)
  qr.make()
  const n = qr.getModuleCount()
  const margen = 4
  const lado = n + margen * 2
  let d = ''
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) d += 'M' + (c + margen) + ' ' + (r + margen) + 'h1v1h-1z'
    }
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    lado +
    ' ' +
    lado +
    '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' +
    d +
    '" fill="#000"/></svg>'
  )
}

function EtiquetaQR({ record }: { record: QrLocal }) {
  const svg = useMemo(() => qrSvg(record.link), [record.link])
  return (
    <div className="text-center">
      <div
        role="img"
        aria-label={'Código QR del equipo ' + record.deviceId}
        className="mx-auto w-[240px]"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <h2 className="mt-3 text-xl font-bold text-[#0B2A33]">Control de pileta</h2>
      <p className="mt-1 text-sm text-[#58747D]">
        Escaneá este código con la cámara de tu celular
      </p>
      <p className="mt-1">
        <code className="break-all rounded bg-[#EDF5F7] px-2 py-0.5 text-xs text-[#0B2A33]">
          {record.deviceId}
        </code>
      </p>
    </div>
  )
}

function PillEstado({
  estado,
  pendientes,
  total,
}: {
  estado: EstadoSync
  pendientes: number
  total: number
}) {
  const base = 'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold'
  if (estado === 'sincronizando') {
    return (
      <span className={base + ' bg-[#E3EEF1] text-[#0B2A33]'}>
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Sincronizando…
      </span>
    )
  }
  if (estado === 'sin-conexion') {
    return (
      <span className={base + ' bg-[#58747D]/15 text-[#58747D]'}>
        <WifiOff className="size-3.5" aria-hidden="true" />
        Sin conexión: se guarda igual y se sincroniza después
      </span>
    )
  }
  if (estado === 'pendiente' || pendientes > 0) {
    return (
      <span className={base + ' bg-[#C2491D]/10 text-[#C2491D]'}>
        <CloudOff className="size-3.5" aria-hidden="true" />
        {pendientes === 1 ? '1 QR sin sincronizar' : pendientes + ' QR sin sincronizar'}
      </span>
    )
  }
  return (
    <span className={base + ' bg-[#0E9FB0]/10 text-[#0A7F8E]'}>
      <Cloud className="size-3.5" aria-hidden="true" />
      Todo sincronizado ({total} {total === 1 ? 'QR' : 'QR'})
    </span>
  )
}

export default function Page() {
  const [tab, setTab] = useState<Pestana>('generar')
  // Formulario
  const [enlace, setEnlace] = useState('')
  const [url, setUrl] = useState('')
  const [equipoId, setEquipoId] = useState('')
  const [clave, setClave] = useState('')
  // Estado de generación
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [duplicado, setDuplicado] = useState<QrLocal | null>(null)
  const [actual, setActual] = useState<QrLocal | null>(null)
  // Historial (siempre desde la base local de esta PC)
  const [qrs, setQrs] = useState<QrLocal[]>([])
  const [total, setTotal] = useState(0)
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('')
  const [cargandoLista, setCargandoLista] = useState(true)
  // Sincronización / conexión
  const [online, setOnline] = useState(true)
  const [estadoSync, setEstadoSync] = useState<EstadoSync>('al-dia')
  const [pendientes, setPendientes] = useState(0)
  // Instalación como aplicación
  const [instalador, setInstalador] = useState<EventoInstalar | null>(null)

  const refrescarLista = useCallback(async (busqueda: string = filtro) => {
    setCargandoLista(true)
    try {
      const lista = await localListar(busqueda)
      setQrs(lista)
      setTotal(await localContar())
    } finally {
      setCargandoLista(false)
    }
  }, [filtro])

  useEffect(() => {
    try {
      setUrl(localStorage.getItem('qr_url') || '')
    } catch {
      /* sin localStorage */
    }
    setOnline(navigator.onLine)
  }, [])

  // Al abrir la app: guarda la app para usarla sin internet (service worker),
  // lee la base local de esta PC y sincroniza si hay internet.
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
    refrescarLista()
    const quitar = suscribirSync((estado, pen) => {
      setEstadoSync(estado)
      setPendientes(pen)
    })
    const avisarAdopcion = (msg: string) => toast.warning('Datos combinados', { description: msg })
    sincronizar(avisarAdopcion).then((r) => {
      if (r && (r.subidos > 0 || r.bajados > 0)) {
        const partes: string[] = []
        if (r.subidos > 0) partes.push(r.subidos + ' subido' + (r.subidos === 1 ? '' : 's'))
        if (r.bajados > 0) partes.push(r.bajados + ' bajado' + (r.bajados === 1 ? '' : 's'))
        toast.success('Sincronización completa', { description: partes.join(' · ') })
      }
      refrescarLista()
    })

    const alConectar = () => {
      setOnline(true)
      sincronizar(avisarAdopcion).then((r) => {
        if (r && (r.subidos > 0 || r.bajados > 0)) refrescarLista()
      })
    }
    const alDesconectar = () => {
      setOnline(false)
      toast('Sin internet', {
        description: 'Todo se guarda igual en esta PC y se sincroniza cuando vuelva la conexión.',
      })
    }
    const alEnfocar = () => {
      if (navigator.onLine) {
        sincronizar(avisarAdopcion).then((r) => {
          if (r && (r.subidos > 0 || r.bajados > 0)) refrescarLista()
        })
      }
    }
    window.addEventListener('online', alConectar)
    window.addEventListener('offline', alDesconectar)
    window.addEventListener('focus', alEnfocar)
    const intervalo = setInterval(alEnfocar, 60000)
    return () => {
      quitar()
      window.removeEventListener('online', alConectar)
      window.removeEventListener('offline', alDesconectar)
      window.removeEventListener('focus', alEnfocar)
      clearInterval(intervalo)
    }
  }, [])

  // Botón "Instalar aplicación" (Chrome/Edge lo ofrecen en escritorio).
  useEffect(() => {
    const capturar = (e: Event) => {
      e.preventDefault()
      setInstalador(e as EventoInstalar)
    }
    window.addEventListener('beforeinstallprompt', capturar)
    return () => window.removeEventListener('beforeinstallprompt', capturar)
  }, [])

  async function instalar(e: React.MouseEvent) {
    e.preventDefault()
    if (!instalador) return
    await instalador.prompt()
    const eleccion = await instalador.userChoice
    if (eleccion.outcome === 'accepted') {
      toast.success('Aplicación instalada', {
        description: 'Quedó el ícono en la PC: se abre como programa y funciona sin internet.',
      })
    }
    setInstalador(null)
  }

  async function generar(e?: React.FormEvent) {
    e?.preventDefault()
    setError(null)
    setDuplicado(null)
    let partes
    try {
      if (enlace.trim()) {
        partes = parsearEnlace(enlace.trim())
      } else {
        if (!url.trim() || !equipoId.trim() || !clave.trim()) {
          throw new Error('Pegá el enlace del Monitor Serie, o completá los tres datos.')
        }
        partes = armarDesdeCampos(url, equipoId, clave)
      }
    } catch (err) {
      setError((err as Error).message)
      return
    }
    setGuardando(true)
    try {
      // Control de unicidad sobre la base LOCAL (funciona igual sin internet).
      const { buscarDuplicadoLocal } = await import('@/lib/sync')
      const dup = await buscarDuplicadoLocal(partes.deviceId, partes.deviceKey, partes.link)
      if (dup) {
        const causa =
          dup.deviceId === partes.deviceId
            ? 'Este ID de equipo ya tiene un QR guardado (creado el ' +
              fmtFecha(dup.createdAt) +
              '). No se permiten duplicados: podés reimprimirlo desde el Historial.'
            : dup.deviceKey === partes.deviceKey
              ? 'Esta clave ya está asignada al equipo "' +
                dup.deviceId +
                '". Cada equipo tiene que tener su propia clave, única e irrepetible.'
              : 'Este enlace exacto ya fue generado antes. Cada QR debe ser único.'
        setError(causa)
        setDuplicado(dup)
        return
      }
      const nuevo: QrLocal = {
        deviceId: partes.deviceId,
        deviceKey: partes.deviceKey,
        appUrl: partes.appUrl,
        link: partes.link,
        createdAt: ahoraIso(),
        printCount: 0,
        lastPrintedAt: null,
        updatedAt: ahoraIso(),
        dirty: 1,
      }
      await localAgregar(nuevo)
      try {
        localStorage.setItem('qr_url', url.trim() || partes.appUrl)
      } catch {
        /* sin localStorage */
      }
      setActual(nuevo)
      setEnlace('')
      setEquipoId('')
      setClave('')
      toast.success('QR guardado en la base de datos', {
        description: online
          ? partes.deviceId + ' quedó registrado y va a sincronizarse con las otras PCs.'
          : partes.deviceId +
            ' quedó guardado en esta PC (sin internet). Se va a sincronizar solo cuando haya conexión.',
      })
      refrescarLista()
      sincronizar()
    } catch (err) {
      const nombre = (err as Error).name
      if (nombre === 'ConstraintError') {
        setError('El QR ya existe en la base de datos: no se permiten duplicados.')
      } else {
        setError('No se pudo guardar el QR en la base de datos. ' + (err as Error).message)
      }
    } finally {
      setGuardando(false)
    }
  }

  function verGuardada() {
    if (!duplicado) return
    setActual(duplicado)
    setDuplicado(null)
    setError(null)
    setTab('generar')
    window.scrollTo({ top: 0, behavior: 'smooth' })
    toast('Etiqueta guardada cargada', {
      description: 'Este QR ya está en la base de datos: podés reimprimirlo.',
    })
  }

  function reimprimir(r: QrLocal) {
    setActual(r)
    setError(null)
    setDuplicado(null)
    setTab('generar')
    window.scrollTo({ top: 0, behavior: 'smooth' })
    toast('Etiqueta lista para reimprimir', { description: r.deviceId })
  }

  async function imprimir(record: QrLocal) {
    // Se registra en la base LOCAL y queda pendiente para sincronizar.
    try {
      const registro = await localObtener(record.deviceId)
      if (registro) {
        const upd: QrLocal = {
          ...registro,
          printCount: (registro.printCount || 0) + 1,
          lastPrintedAt: ahoraIso(),
          updatedAt: ahoraIso(),
          dirty: 1,
        }
        await localGuardar(upd)
        setActual(upd)
        refrescarLista()
        sincronizar()
      }
    } catch {
      /* la impresión igual sigue */
    }
    window.print()
  }

  async function copiarEnlace(r: QrLocal) {
    try {
      await navigator.clipboard.writeText(r.link)
      toast.success('Enlace copiado al portapapeles')
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = r.link
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
        toast.success('Enlace copiado al portapapeles')
      } catch {
        toast.error('No se pudo copiar el enlace.')
      }
    }
  }

  function buscar(e: React.FormEvent) {
    e.preventDefault()
    setFiltro(q)
    refrescarLista(q)
  }

  async function sincronizarAhora() {
    const avisarAdopcion = (msg: string) => toast.warning('Datos combinados', { description: msg })
    const r = await sincronizar(avisarAdopcion)
    if (r) {
      if (r.subidos > 0 || r.bajados > 0) {
        const partes: string[] = []
        if (r.subidos > 0) partes.push(r.subidos + ' subido' + (r.subidos === 1 ? '' : 's'))
        if (r.bajados > 0) partes.push(r.bajados + ' bajado' + (r.bajados === 1 ? '' : 's'))
        toast.success('Sincronización completa', { description: partes.join(' · ') })
      } else {
        toast.success('Todo está sincronizado')
      }
      if (r.errores.length > 0) {
        toast.error('Problemas al sincronizar', { description: r.errores.join(' · ') })
      }
      refrescarLista()
    } else if (!navigator.onLine) {
      toast('Sin internet', {
        description: 'Cuando vuelva la conexión se sincroniza automáticamente.',
      })
    }
  }

  const estadoMostrado: EstadoSync = online ? estadoSync : 'sin-conexion'

  return (
    <div className="min-h-screen bg-[#EDF5F7] text-[#0B2A33]">
      <main className="mx-auto max-w-[560px] px-4 pb-16 pt-8 print:hidden">
        <header className="mb-4">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <QrCode className="size-7 text-[#0E9FB0]" aria-hidden="true" />
            Generador de QR
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#58747D]">
            Para armar la etiqueta de cada equipo. Pegá el enlace que muestra el Monitor Serie
            del controlador (línea “ENLACE”). La aplicación se puede instalar en la PC y funciona
            sin internet: todo queda guardado en la base de datos local y, cuando hay conexión,
            se sincroniza automáticamente para que todas las PCs compartan lo mismo.
          </p>
        </header>

        <div className="mb-4 flex flex-wrap items-center gap-2" aria-live="polite">
          <PillEstado estado={estadoMostrado} pendientes={pendientes} total={total} />
          <Button
            size="sm"
            variant="outline"
            onClick={sincronizarAhora}
            disabled={estadoMostrado === 'sincronizando'}
            className="h-8 rounded-full border-[#0B2A33]/20 px-3 text-xs text-[#0B2A33] hover:bg-[#E3EEF1]"
          >
            <RefreshCw
              className={'size-3.5' + (estadoMostrado === 'sincronizando' ? ' animate-spin' : '')}
              aria-hidden="true"
            />
            Sincronizar ahora
          </Button>
          {instalador && (
            <Button
              size="sm"
              onClick={instalar}
              className="h-8 rounded-full bg-[#0E9FB0] px-3 text-xs text-white hover:bg-[#0A7F8E]"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Instalar aplicación
            </Button>
          )}
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as Pestana)}>
          <TabsList className="mb-4 grid w-full grid-cols-2 rounded-xl bg-[#E3EEF1] p-1">
            <TabsTrigger
              value="generar"
              className="rounded-lg text-[#58747D] data-[state=active]:bg-white data-[state=active]:text-[#0B2A33] data-[state=active]:shadow-sm"
            >
              <QrCode className="size-4" aria-hidden="true" />
              Generar
            </TabsTrigger>
            <TabsTrigger
              value="historial"
              className="rounded-lg text-[#58747D] data-[state=active]:bg-white data-[state=active]:text-[#0B2A33] data-[state=active]:shadow-sm"
            >
              <History className="size-4" aria-hidden="true" />
              Historial ({total})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="generar" className="mt-0">
            <form
              onSubmit={generar}
              className="rounded-2xl border border-[#0B2A33]/10 bg-white p-5 shadow-[0_8px_24px_rgba(11,42,51,0.06)]"
            >
              <label htmlFor="enlace" className="mb-1 block text-sm text-[#58747D]">
                Enlace del equipo
              </label>
              <Input
                id="enlace"
                value={enlace}
                onChange={(e) => setEnlace(e.target.value)}
                placeholder="https://tu-app.vercel.app/#id=pileta-...&k=..."
                autoComplete="off"
                spellCheck={false}
                className="h-11 rounded-xl border-[#0B2A33]/20 bg-white"
              />

              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-[#0A7F8E]">
                  Armarlo a mano
                </summary>
                <label htmlFor="url" className="mb-1 mt-3 block text-sm text-[#58747D]">
                  Dirección de la app
                </label>
                <Input
                  id="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://tu-app.vercel.app/"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-11 rounded-xl border-[#0B2A33]/20 bg-white"
                />
                <label htmlFor="id" className="mb-1 mt-3 block text-sm text-[#58747D]">
                  ID del equipo
                </label>
                <Input
                  id="id"
                  value={equipoId}
                  onChange={(e) => setEquipoId(e.target.value)}
                  placeholder="pileta-a1b2c3d4e5f6"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-11 rounded-xl border-[#0B2A33]/20 bg-white"
                />
                <label htmlFor="clave" className="mb-1 mt-3 block text-sm text-[#58747D]">
                  Clave del equipo
                </label>
                <Input
                  id="clave"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  placeholder="32 letras y números"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-11 rounded-xl border-[#0B2A33]/20 bg-white"
                />
              </details>

              <Button
                type="submit"
                disabled={guardando}
                className="mt-4 h-12 w-full rounded-xl bg-[#0E9FB0] text-base text-white hover:bg-[#0A7F8E]"
              >
                {guardando && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {guardando ? 'Guardando en la base de datos…' : 'Generar QR'}
              </Button>

              {error && (
                <p role="alert" className="mt-2.5 text-sm leading-relaxed text-[#C2491D]">
                  {error}
                </p>
              )}

              {duplicado && (
                <div className="mt-3 rounded-xl border border-[#C2491D]/30 bg-[#C2491D]/5 p-3">
                  <p className="text-sm leading-relaxed">
                    Ya existe en la base de datos:{' '}
                    <span className="font-semibold">{duplicado.deviceId}</span> (creado el{' '}
                    {fmtFecha(duplicado.createdAt)}).
                  </p>
                  <Button
                    type="button"
                    onClick={verGuardada}
                    variant="outline"
                    className="mt-2 h-9 rounded-lg border-[#0E9FB0] text-[#0A7F8E] hover:bg-[#E3EEF1]"
                  >
                    Ver la etiqueta guardada para reimprimir
                  </Button>
                </div>
              )}

              <p className="mt-3 flex items-start gap-1.5 text-[13px] leading-relaxed text-[#58747D]">
                <Database
                  className="mt-0.5 size-3.5 shrink-0 text-[#0E9FB0]"
                  aria-hidden="true"
                />
                <span>
                  Cada QR se guarda en la base de datos local de esta PC (funciona sin internet)
                  y nunca se repite un ID, una clave ni un enlace. Al volver el internet se
                  sincroniza solo, sin duplicar nada.
                </span>
              </p>
            </form>

            {actual && (
              <section
                aria-label="Etiqueta QR"
                className="mt-4 rounded-2xl border border-[#0B2A33]/10 bg-white p-6 shadow-[0_8px_24px_rgba(11,42,51,0.06)]"
              >
                <EtiquetaQR record={actual} />
                {actual.printCount > 0 && (
                  <p className="mt-3 text-xs text-[#58747D]">
                    Impresiones registradas: {actual.printCount}
                    {actual.lastPrintedAt ? ' · última: ' + fmtFecha(actual.lastPrintedAt) : ''}
                  </p>
                )}
                <div className="mt-4 flex flex-col gap-2">
                  <Button
                    onClick={() => imprimir(actual)}
                    className="h-11 rounded-xl bg-[#E3EEF1] text-[#0B2A33] hover:bg-[#d3e4ea]"
                  >
                    <Printer className="size-4" aria-hidden="true" />
                    Imprimir etiqueta
                  </Button>
                  <Button
                    onClick={() => copiarEnlace(actual)}
                    variant="outline"
                    className="h-11 rounded-xl border-[#0B2A33]/20 text-[#0B2A33] hover:bg-[#E3EEF1]"
                  >
                    <Copy className="size-4" aria-hidden="true" />
                    Copiar enlace
                  </Button>
                </div>
                <p className="mt-3 text-[13px] leading-relaxed text-[#58747D]">
                  Este código es la llave del equipo: quien lo escanee puede controlarlo.
                  Entregalo solo al cliente.
                </p>
              </section>
            )}
          </TabsContent>

          <TabsContent value="historial" className="mt-0 space-y-3">
            <form onSubmit={buscar} className="flex gap-2" role="search">
              <Input
                aria-label="Buscar por ID de equipo"
                placeholder="Buscar por ID de equipo…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-11 rounded-xl border-[#0B2A33]/20 bg-white"
              />
              <Button
                type="submit"
                className="h-11 shrink-0 rounded-xl bg-[#0E9FB0] px-4 text-white hover:bg-[#0A7F8E]"
              >
                <Search className="size-4" aria-hidden="true" />
                Buscar
              </Button>
            </form>

            {cargandoLista ? (
              <div className="flex items-center gap-2 rounded-2xl border border-[#0B2A33]/10 bg-white p-6 text-sm text-[#58747D]">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Cargando el historial…
              </div>
            ) : qrs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#0B2A33]/20 bg-white/60 p-8 text-center text-sm leading-relaxed text-[#58747D]">
                {filtro.trim()
                  ? 'No hay QR guardados que coincidan con “' + filtro.trim() + '”.'
                  : 'Todavía no hay QR guardados en esta PC. Generá el primero en la pestaña Generar.'}
              </div>
            ) : (
              <>
                <p className="text-xs text-[#58747D]">
                  {qrs.length === 1 ? '1 QR guardado' : qrs.length + ' QR guardados'} de {total} en
                  esta PC{filtro.trim() ? ' (búsqueda activa)' : ''}
                  {pendientes > 0 ? ' · ' + pendientes + ' pendientes de sincronizar' : ''}
                </p>
                <ul className="scroll-fino max-h-[520px] space-y-3 overflow-y-auto pr-1">
                  {qrs.map((r) => (
                    <li
                      key={r.deviceId}
                      className="flex flex-col gap-3 rounded-2xl border border-[#0B2A33]/10 bg-white p-4 shadow-[0_4px_14px_rgba(11,42,51,0.05)] sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="break-all text-sm font-semibold">{r.deviceId}</p>
                        <p className="mt-1 text-xs text-[#58747D]">
                          Creado: {fmtFecha(r.createdAt)}
                        </p>
                        <p className="mt-0.5 text-xs text-[#58747D]">
                          {r.printCount > 0
                            ? 'Impresiones: ' + r.printCount +
                              (r.lastPrintedAt ? ' · última: ' + fmtFecha(r.lastPrintedAt) : '')
                            : 'Etiqueta aún no impresa'}
                        </p>
                        <p className="mt-1 truncate text-[11px] text-[#58747D]" title={r.link}>
                          {r.link}
                        </p>
                        {r.dirty === 1 && (
                          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#C2491D]/10 px-2 py-0.5 text-[11px] font-semibold text-[#C2491D]">
                            <CloudOff className="size-3" aria-hidden="true" />
                            Pendiente de sincronizar
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button
                          size="sm"
                          onClick={() => reimprimir(r)}
                          className="h-9 rounded-lg bg-[#0E9FB0] text-white hover:bg-[#0A7F8E]"
                        >
                          <Printer className="size-4" aria-hidden="true" />
                          Reimprimir
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => copiarEnlace(r)}
                          aria-label={'Copiar enlace de ' + r.deviceId}
                          className="h-9 rounded-lg border-[#0B2A33]/20 text-[#0B2A33] hover:bg-[#E3EEF1]"
                        >
                          <Copy className="size-4" aria-hidden="true" />
                          Copiar
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </TabsContent>
        </Tabs>
      </main>

      {/* Etiqueta que sale en papel al imprimir (en pantalla queda oculta). */}
      {actual && (
        <div id="zona-impresion" className="hidden">
          <EtiquetaQR record={actual} />
        </div>
      )}
    </div>
  )
}
