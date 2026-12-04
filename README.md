# Control de Horas SAP (HH) — MVP v0.1

[![CI](https://github.com/linares-it/fiori-cap-hours-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/linares-it/fiori-cap-hours-tracker/actions/workflows/ci.yml)

Aplicación web estilo **SAP Fiori** para el registro, seguimiento, filtrado y exportación de horas hombre (HH) de desarrollo y consultoría SAP. Diseñada para ejecutarse en local con `cds watch` y desplegarse como un único servicio monolítico en **Render** (frontend y backend bajo el mismo origen, sin problemas de CORS).

---

## Arquitectura

```text
fiori-cap-hours-tracker/
├── docs/
│   └── assets/                           # Capturas de pantalla para documentación
│       └── .gitkeep
├── src/                                  # Proyecto SAP CAP + SAPUI5
│   ├── app/
│   │   ├── index.html                    # Redirección automática a webapp/index.html
│   │   └── webapp/                       # Frontend MVC SAPUI5 (tema sap_horizon vía CDN)
│   │       ├── controller/Main.controller.js
│   │       ├── css/style.css
│   │       ├── i18n/
│   │       │   ├── i18n.properties
│   │       │   └── i18n_es_CL.properties
│   │       ├── model/formatter.js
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
│   │   ├── tracker-service.cds           # Exposición OData V4 en /odata/v4/tracker
│   │   └── tracker-service.js            # Validaciones de negocio (before CREATE/UPDATE)
│   ├── package-lock.json
│   └── package.json
├── .gitignore
├── AGENTS.md
├── LICENSE
└── README.md
```

### Stack Tecnológico
- **Backend:** SAP Cloud Application Programming Model (`@sap/cds` v10, Node.js)
- **Protocolo:** OData V4 (`/odata/v4/tracker`)
- **Base de datos:** SQLite (`@cap-js/sqlite`)
- **Frontend:** SAPUI5 (MVC, tema `sap_horizon` desde CDN oficial `ui5.sap.com`) + `sap.ui.export.Spreadsheet` para exportación `.xlsx`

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
   - **Aplicación Fiori (SAPUI5):** `http://localhost:4004/` (o `http://localhost:4004/webapp/index.html`)
   - **Metadata OData V4:** `http://localhost:4004/odata/v4/tracker/$metadata`
   - **RegistrosHH JSON:** `http://localhost:4004/odata/v4/tracker/RegistrosHH?$expand=cliente,tipo,serviceManager`

---

## Despliegue en Render (Servicio Único)

1. Crear un nuevo **Web Service** en Render apuntando al repositorio.
2. En la configuración del servicio, definir:
   - **Root Directory:** `src`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Render expondrá tanto el frontend estático en `src/app/` como la API OData V4 en `/odata/v4/tracker` bajo el mismo dominio.

---

## Capturas de Pantalla

### Vista Principal (KPIs, Filtros y Tabla)
![Vista Principal](docs/assets/main-view.png)

### Modal de Registro / Edición de HH
![Modal Registro HH](docs/assets/registro-modal.png)