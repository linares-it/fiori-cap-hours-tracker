---
description: Reglas de arquitectura, privacidad y flujo Git oficial para el proyecto Control de Horas SAP (HH).
---

# AGENTS.md — Control de Horas SAP (HH)

Este archivo gobierna el desarrollo asistido por agentes en este repositorio. Toda tarea debe respetar estas reglas de principio a fin.

---

## 1. Contexto del Proyecto y Stack

- **Estructura del repositorio:** El proyecto SAP CAP + SAPUI5 reside en `src/` (`src/package.json`, `src/db/`, `src/srv/`, `src/app/`). La carpeta `docs/assets/` en la raíz aloja las capturas de pantalla del `README.md`.
- **Backend:** SAP Cloud Application Programming Model (`@sap/cds`, Node.js), servicio OData V4 (`/odata/v4/tracker`) y SQLite (`@cap-js/sqlite`).
- **Frontend:** SAPUI5 / OpenUI5 MVC con tema `sap_horizon`, servido directamente desde `src/app/` (`src/app/webapp/`).
- **Entorno local:** Windows / PowerShell y VS Code (`cd src; npx cds watch`).
- **Despliegue:** Servicio único monolítico en Render con Root Directory `src` (sin CORS).
- **Idioma obligatorio:** Español para documentación (`README.md`, comentarios relevantes), interfaz de usuario (`i18n`) y mensajes de commit.

---

## 2. Privacidad y Archivos Protegidos

- **Repositorio público:** Toda información en `src/db/data/*.csv` debe ser siempre **ficticia y anonimizada**. Nunca incluir nombres reales de clientes, personas, credenciales ni datos productivos reales.
- **Archivos prohibidos en Git:** NUNCA agregar al staging ni commitear:
  - `*.sqlite`
  - `*.db`
  - `*.xlsx`
  - `.env`
  - `.cdsrc-private.json`
  - `gen/`
- Si existen archivos sin rastrear que coincidan con estos patrones, **detente, avisa al usuario y exige confirmación explícita archivo por archivo** antes de realizar cualquier acción sobre ellos.

---

## 3. Flujo Git Oficial

1. **Sincronización inicial en `main`:**
   - Verifica que el árbol de trabajo esté limpio en `main` (`git status --porcelain`).
   - Si existe remoto configurado, ejecuta `git pull --ff-only origin main`.
2. **Creación de rama de trabajo:**
   - Crea una rama desde `main` usando los prefijos `feat/`, `fix/`, `docs/` o `chore/`, seguida de la fecha `YYYY-MM-DD` y una descripción en `kebab-case` ASCII.
   - Ejemplo: `chore/2026-12-03-agents-md`.
3. **Commits atómicos:**
   - Realiza commits pequeños, atómicos y descriptivos **en español**, únicamente dentro de la rama de trabajo.
4. **Verificaciones previas al cierre:**
   - Antes de dar por terminada la tarea, valida desde `src/` que no existan errores de sintaxis en CDS ni JS y revisa `git status`:
     - Compilación CDS desde `src/`: `cd src; npx cds compile srv/ --to edmx` (o `npx cds build`).
     - Validación de sintaxis JS con `node -c` en `src/srv/` y `src/app/` (por ejemplo `node -c src/srv/tracker-service.js`, `src/app/webapp/Component.js`, `src/app/webapp/controller/Main.controller.js`, `src/app/webapp/model/formatter.js`).
     - Verificación de arranque desde `src/` (`npx cds watch`) cuando corresponda.
   - Limpia artefactos temporales de build como `src/gen/` o `gen/` si se generaron localmente durante la validación y no deben quedar en el árbol de trabajo.
5. **Sin merge ni push automáticos:**
   - Al finalizar el trabajo **NO** hagas `merge` ni `push`.
   - Las ramas de trabajo **nunca** se publican en el remoto.
   - Quédate posicionado en la rama de trabajo con todos los cambios commiteados y el árbol limpio.
6. **Entrega obligatoria por pantalla al final de cada tarea:**
   - **a) Resumen:** nombre de la rama, salida de `git log --oneline main..<rama>`, salida de `git diff --stat main..<rama>` y lista de pendientes si existen.
   - **b) Comandos para merge manual:** en dos bloques de una sola línea separados por `;` (PowerShell), sin `&&`, sin comentarios, con el nombre real de la rama y un mensaje de merge sugerido en español:
     - Bloque 1 (merge local):
       `git switch main; git pull --ff-only origin main; git merge --no-ff <rama> -m "<mensaje>"`
     - Bloque 2 (solo si el bloque 1 terminó sin errores):
       `git push origin main; git branch -d <rama>`
   - **c) Frase exacta de cierre:**
     `Si prefieres, pídeme «mergea <rama>» y ejecuto estos mismos pasos por ti.`
7. **Merge asistido:**
   - Ejecutar **solo** si el usuario lo solicita explícitamente (`mergea <rama>`, `integra <rama> a main` o equivalente). Respuestas breves como `"ok"`, `"listo"`, `"bien"` o `"continúa"` **NO** autorizan un merge.
   - Pasos obligatorios (comprobando el resultado de cada uno antes de continuar):
     - **a)** Confirma el nombre exacto de la rama a integrar.
     - **b)** Ejecuta `git status --porcelain`. Si hay cambios del usuario sin commitear en la rama de trabajo, muéstralos con `git status --short` (excluyendo siempre `*.sqlite`, `*.db`, `*.xlsx`, `.env`, `.cdsrc-private.json`, `gen/`) e inclúyelos en un commit en español indicando que son ajustes manuales. Si el árbol sucio está en `main`, detente y avisa; nunca hagas commits directos en `main`.
     - **c)** Repite las verificaciones previas del paso 4. Si alguna falla, detente y reporta.
     - **d)** Ejecuta:
       `git switch main; git pull --ff-only origin main; git merge --no-ff <rama> -m "<mensaje en español>"`
       Si hay conflictos, ejecuta `git merge --abort`, avisa al usuario y detente.
     - **e)** Ejecuta `git push origin main` (jamás `--force`). Si es rechazado, detente y avisa; no borres la rama.
     - **f)** Solo si el merge y el push fueron exitosos: ejecuta `git branch -d <rama>` (nunca `-D`), únicamente para esa rama local.
     - **g)** Entrega el reporte final: rama integrada, hash del commit de merge, `git diff --stat`, resultado del push y confirmación del borrado de la rama local.
8. **Reversión:**
   - Para deshacer cambios ya integrados en `main`, usar únicamente `git revert -m 1 <hash-del-merge>` mediante una nueva rama y siguiendo este mismo flujo. No usar Pull Requests.

---

## 4. Acciones Fuera del Flujo (Prohibidas)

Queda estrictamente prohibido:
- Borrar `main` o cualquier rama remota.
- Borrar ramas locales, salvo la única excepción de `git branch -d <rama>` sobre la rama recién fusionada y publicada en `main` dentro del merge asistido (paso 7f). Nunca usar `-D`.
- Publicar ramas de trabajo en el remoto (`git push origin <rama>`).
- Hacer `merge` o `push` sin pedido explícito del usuario.
- Usar `--force` en push, reescribir historial (`rebase`, `reset --hard`, `amend` sobre commits publicados), hacer commits directos en `main`, ejecutar `git clean`, crear tags sin autorización o usar `--no-verify`.
- Modificar estas reglas sin confirmación explícita del usuario con la clave `CONFIRMO CAMBIO DE REGLAS`. Ante cualquier duda, preguntar antes de ejecutar.
