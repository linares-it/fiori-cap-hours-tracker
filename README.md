# Control de Horas SAP (HH) — MVP v0.1

[![CI](https://github.com/linares-it/fiori-cap-hours-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/linares-it/fiori-cap-hours-tracker/actions/workflows/ci.yml)

**Demo en vivo:** [https://fiori-cap-hours-tracker.onrender.com](https://fiori-cap-hours-tracker.onrender.com)  
> *Nota: Entorno MVP con datos ficticios de prueba que se inicia bajo demanda; tras períodos de inactividad, la reactivación inicial puede demorar unos segundos.*

Aplicación web estilo **SAP Fiori** construida con **SAPUI5 (Freestyle)** y **SAP CAP** (OData V4) para el registro, seguimiento, filtrado y exportación de horas hombre (HH) de desarrollo y consultoría SAP. Sigue una **arquitectura desacoplada** con módulos puros de lógica de aplicación y está preparada para ejecutarse en local con `cds watch` o desplegarse como un servicio único en **Render** (frontend y backend bajo el mismo origen, sin problemas de CORS).

---

## Arquitectura

```text
fiori-cap-hours-tracker/
├── .github/
│   └── workflows/
│       └── ci.yml                        # Pipeline de CI en GitHub Actions (Node 22 + npm test)
├── docs/
│   └── assets/                           # Capturas de pantalla para documentación
│       ├── main-view.png
│       └── registro-modal.png
├── src/                                  # Proyecto SAP CAP + SAPUI5 (Freestyle)
│   ├── app/
│   │   ├── index.html                    # Redirección automática a webapp/index.html
│   │   └── webapp/                       # Frontend MVC SAPUI5 (Freestyle), tema sap_horizon vía CDN
│   │       ├── controller/Main.controller.js
│   │       ├── css/style.css
│   │       ├── i18n/
│   │       │   ├── i18n.properties
│   │       │   └── i18n_es_CL.properties
│   │       ├── model/formatter.js
│   │       ├── util/
│   │       │   ├── backendWakeup.js      # Detección de inactividad y reconexión resiliente (/health)
│   │       │   └── registroForm.js       # Mapeo y construcción de payload del formulario HH
│   │       ├── view/
│   │       │   ├── Main.view.xml         # Cabecera KPI, filtros y tabla principal
│   │       │   └── RegistroDialog.fragment.xml
│   │       ├── Component.js
│   │       ├── index.html
│   │       └── manifest.json
│   ├── db/
│   │   ├── schema.cds                    # Modelo relacional (Clientes, ServiceManagers, TiposTicket, RegistrosHH)
│   │   └── data/                         # Datos iniciales de prueba en CSV
│   │       ├── tracker-Clientes.csv
│   │       ├── tracker-ServiceManagers.csv
│   │       ├── tracker-TiposTicket.csv
│   │       └── tracker-RegistrosHH.csv
│   ├── srv/
│   │   ├── server.js                     # Bootstrap CAP y endpoint /health
│   │   ├── tracker-service.cds           # Exposición OData V4 en /odata/v4/tracker
│   │   └── tracker-service.js            # Validaciones de negocio (before CREATE/UPDATE)
│   ├── test/
│   │   ├── backend-wakeup.test.js        # Pruebas unitarias de inactividad y reconexión
│   │   ├── registro-form.test.js         # Pruebas unitarias de mapeo y payload de edición
│   │   └── service.test.js               # Pruebas de integración CAP OData V4 y /health
│   ├── package-lock.json
│   └── package.json
├── .gitignore
├── AGENTS.md
├── LICENSE
├── README.md
└── render.yaml
```

### Stack Tecnológico
- **Backend:** SAP Cloud Application Programming Model (`@sap/cds` v10, Node.js)
- **Protocolo:** OData V4 (`/odata/v4/tracker`) + endpoint `/health`
- **Base de datos:** SQLite en memoria (`@cap-js/sqlite`)
- **Frontend:** SAPUI5 (Freestyle) MVC con tema `sap_horizon` desde CDN oficial (`ui5.sap.com`) y `sap.ui.export.Spreadsheet` para exportación `.xlsx`
- **Diseño:** Arquitectura desacoplada con helpers UMD puros (`backendWakeup.js` y `registroForm.js`) ejecutables tanto en SAPUI5 como en `node:test` sin dependencias del DOM

---

## Funcionalidades del MVP

- **Cabecera KPI en tiempo real:** 4 tarjetas (`sap.m.GenericTile`) que se recalculan automáticamente según los filtros activos:
  - Total HH registradas
  - Total de Tickets
  - HH en Evolutivos / Proyectos (`EVO` + `PRY`)
  - HH en Incidentes / Soporte (`INC` + `SOP`)
- **Barra de Filtros:** Filtro por Cliente, Tipo de Ticket, rango de Fecha y búsqueda libre por Código o Descripción.
- **Tabla Principal:** Listado con estado semántico por tipo (`sap.m.ObjectStatus`), formato de fecha y HH, y acciones rápidas de edición y eliminación.
- **Formulario Modal:** Creación y edición de registros mediante `sap.m.Dialog` con `ComboBox` conectados a los catálogos OData y `DatePicker`.
- **Validaciones en Backend:** Verificación en `before CREATE/UPDATE` para exigir `hh > 0` y `codigo` no vacío.
- **Resiliencia ante reposo del backend:** Verificación silenciosa de `/health` tras períodos de inactividad, `BusyDialog` informativo ante arranque en frío o errores transitorios (`502`/`503`/red/timeout), refresco automático del modelo OData y opción de reintento mediante `MessageBox`.
- **Exportación a Excel:** Descarga directa en `.xlsx` de los registros visibles/filtrados usando `sap.ui.export.Spreadsheet`.

---

## Instalación y Ejecución Local

### Requisitos Previos
- **Node.js** `22.13+` (recomendado Node 22 LTS o superior, compatible con `node:sqlite` nativo utilizado por `@cap-js/sqlite`).
- **npm** instalado.

### Pasos

1. Clonar el repositorio, ubicarse en `src/` e instalar dependencias:
   ```bash
   cd src
   npm install
   ```

2. Iniciar el servidor de desarrollo CAP (desde `src/`):
   ```bash
   npx cds watch
   ```
   *(O también `npm run watch`)*

3. Abrir en el navegador:
   - **Aplicación Fiori — SAPUI5 (Freestyle):** `http://localhost:4004/` (o `http://localhost:4004/webapp/index.html`)
   - **Metadata OData V4:** `http://localhost:4004/odata/v4/tracker/$metadata`
   - **RegistrosHH JSON:** `http://localhost:4004/odata/v4/tracker/RegistrosHH?$expand=cliente,tipo,serviceManager`
   - **Health Check:** `http://localhost:4004/health`

---

## Pruebas Automatizadas y CI

La suite utiliza el runner nativo `node --test` (`node:test` y `node:assert/strict`) sin frameworks externos de testing.

### Ejecución local

Desde `src/`:
```bash
npm test
```

### Cobertura y Pipeline de CI (`.github/workflows/ci.yml`)

El workflow se ejecuta automáticamente en cada `push` y `pull_request` hacia `main` sobre `ubuntu-latest` con **Node.js 22** (`npm ci` + `npm test` en `src/`), cubriendo 3 suites (17 pruebas):

- **`service.test.js` (Integración CAP + SQLite en memoria):** verificación de `GET /health`, lectura `GET` sobre `/odata/v4/tracker/RegistrosHH`, creación `POST` y actualización `PATCH` válidas, y rechazo HTTP `400` ante `codigo` vacío o `hh <= 0`.
- **`backend-wakeup.test.js` (Unitarias con mocks de `fetch` y reloj/timers):** control de umbral de inactividad (`10 min`), verificación rápida vs. lenta (`> 2 s`), polling con recuperación ante `502`/`503`/red/timeout, agotamiento de reintentos y limpieza en `destroy()`.
- **`registro-form.test.js` (Unitarias de formulario):** inicialización en modo creación, precarga de claves foráneas (`cliente_ID`, `tipo_code`, `serviceManager_ID`) desde campos directos o asociaciones expandidas y generación del payload para `PATCH`.

---

## Despliegue en Render (Servicio Único)

El repositorio incluye el blueprint [`render.yaml`](render.yaml) para desplegar la aplicación como un **Web Service** monolítico:

1. Crear un nuevo **Web Service** en Render apuntando al repositorio (o importar `render.yaml`).
2. Configuración principal del servicio:
   - **Root Directory:** `src`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
3. Render expondrá tanto el frontend estático SAPUI5 (Freestyle) en `src/app/` como la API OData V4 en `/odata/v4/tracker` bajo el mismo dominio.

---

## Capturas de Pantalla

### Vista Principal (KPIs, Filtros y Tabla)
![Vista Principal](docs/assets/main-view.png)

### Modal de Registro / Edición de HH
![Modal Registro HH](docs/assets/registro-modal.png)
