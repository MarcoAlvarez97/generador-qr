# Generador de QR - versión para Vercel (base de datos en la nube) - v2

Esta versión guarda los QR en una **base de datos PostgreSQL en la nube** (Neon, gratis) y corre en **Vercel** (gratis). Resultado:

- **Una sola dirección para todas las PCs**: cada PC abre la app, la instala con el botón "Instalar aplicación" y queda funcionando.
- **Funciona sin internet** en cada PC: guarda todo en la base local del navegador y, cuando vuelve la conexión, se sincroniza sola.
- **La base compartida es una sola, en internet**: no hace falta una PC encendida en el local. Lo que se genera en una PC aparece en todas.
- **Nunca se repite un ID, una clave ni un enlace**: el control de unicidad es doble (local + servidor).

## Qué se corrigió en esta v2

- **El build fallaba en Vercel con "Module not found: Can't resolve '@/lib/local-db'"**: el archivo `src/lib/local-db.ts` nunca llegó al repositorio de GitHub, porque el `.gitignore` anterior tenía la regla `local-*`, que dejaba afuera cualquier archivo cuyo nombre empieza con "local-". Se corrigió el `.gitignore` y el archivo está incluido.
- **Sincronización más robusta**: si una PC generó algo sin internet y esa clave o enlace ya estaba en el servidor (registrado desde otra PC), al sincronizar se adopta el registro del servidor y se suman los contadores de impresión. No se duplica nada y no se pierde ninguna impresión.

> Alternativa: `generador-qr-app-web.zip` es la misma app pero con la base en un archivo SQLite, para usarla como servidor en la PC del local. Si ya vas a usar Vercel, no la necesitás.

## Pasos (una sola vez, unos 20 minutos)

### 1. Crear la base de datos en Neon (gratis)

1. Entrar a [neon.tech](https://neon.tech) y crear cuenta (con Google o GitHub).
2. Crear un proyecto ("Create project"), nombre libre (ej: `qr-piletas`).
3. En la pantalla de conexión (o "Connect" / "Connection Details"), copiar el **connection string**.
   - Importante: si hay un interruptor "Pooled connection" / "Pooler", **desactivalo** (queremos la conexión directa, sin la palabra `-pooler` en la dirección).
   - Se ve así: `postgresql://usuario:clave@ep-xxxxx.aws.neon.tech/neondb?sslmode=require`
   - Guardar esa dirección, se usa en el paso 3.

### 2. Crear las tablas (2 minutos, sin terminal)

1. En el panel de Neon, abrir **SQL Editor**.
2. Abrir el archivo `base-inicial.sql` que viene en este zip, copiar TODO su contenido y pegarlo en el editor.
3. Botón **Run**. Con eso queda creada la tabla con sus reglas de unicidad.

### 3. Subir el código a GitHub (gratis)

1. Entrar a [github.com](https://github.com) con tu cuenta y abrir tu repositorio (`MarcoAlvarez97/generador-qr`).
2. Si el repo ya tiene archivos viejos de la versión anterior, **borralos primero** (desde la web de GitHub: seleccioná los archivos y tocá el basurero) para que no se mezclen versiones.
3. Usar la opción **"Add file" → "Upload files"**.
4. Abrir la carpeta descomprimida de este zip y **arrastrar TODO lo que tiene adentro** (los archivos y las carpetas `src`, `prisma`, `public`, etc., junto con `package.json`).
   - ¡Ojo! No arrastrar la carpeta contenedora, sino todo su contenido. Si queda una carpeta adentro de otra, Vercel no puede armar la app.
5. Confirmar con **"Commit changes"** y esperar que terminen de subir todos los archivos.
   - **Verificá que exista `src/lib/local-db.ts`** en el repo (entrar a la carpeta `src` → `lib`). Ese archivo es justamente el que faltaba la última vez.

### 4. Publicar en Vercel (gratis)

1. Entrar a [vercel.com](https://vercel.com) con "Continue with GitHub" (misma cuenta de GitHub).
2. "Add New..." → "Project" → importar el repositorio (si ya lo habías importado, Vercel lo compila solo con el nuevo commit).
3. ANTES de tocar "Deploy": abrir la sección **"Environment Variables"** de esa misma pantalla y agregar:
   - Nombre: `DATABASE_URL`
   - Valor: la dirección de Neon del paso 1
4. Tocar **Deploy** y esperar 1-2 minutos.
5. Te da la dirección final, tipo `https://qr-piletas.vercel.app`. Esa es la app para todas las PCs.

> Si ya deployaste sin la variable: Settings → Environment Variables → agregarla → después "Deployments" → los tres puntitos del último deploy → "Redeploy".

## En cada PC (después del deploy)

1. Abrir la dirección de Vercel en Chrome o Edge.
2. Botón **"Instalar aplicación"** → queda el ícono en la PC y se abre como programa.
3. Listo: sin internet guarda igual, con internet sincroniza solo con las demás PCs.

La PWA de Netlify (`generador-qr-pwa-netlify.zip`) también puede usarse apuntando a este servidor: pestaña Generar → "Servidor de sincronización" → poner `https://tu-proyecto.vercel.app` → "Guardar servidor".

## Qué hacer si algo falla

- **"Module not found: Can't resolve '@/lib/local-db'"** en el build de Vercel: al repo le falta el archivo `src/lib/local-db.ts`. Solución rápida (2 minutos): en la carpeta `arreglos-github` está ese archivo listo para subir. En GitHub, entrar a la carpeta `src/lib` → "Add file" → "Upload files" → arrastrar `local-db.ts` y `sync.ts` → "Commit changes". Vercel recompila solo.
- **"Environment variable not found: DATABASE_URL"** en Vercel: la variable no está cargada (paso 4.3-4.5).
- **La app abre pero no guarda**: falta ejecutar `base-inicial.sql` en Neon (paso 2).
- **Error de compilación en Vercel**: lo más común es que el repo tenga una carpeta adentro de otra (paso 3.4): el `package.json` tiene que estar en la RAÍZ del repositorio.
- **La app abre pero dice "Sin conexión" con internet activo**: revisar que la dirección de Neon esté bien copiada y sin el `-pooler`.

## Costo

Plan gratuito de Vercel (Hobby) y de Neon: suficiente para este uso. Neon apaga la base si pasa mucho tiempo sin usarse, pero **se enciende sola** la próxima vez que la app la consulta; no se pierde nada.
