# TBPL Node.js backend (v1.0.1 - Windows-friendly SQLite)

This backend adds a REST API and SQLite database to the existing Aquarium 7-in-1 frontend. The original image verification, pad detection, CIEDE2000 colour matching, replicate workflow and report generator are retained.

## Requirements
- Node.js 20 or newer (includes npm)
- No Visual Studio or C++ Build Tools required; SQLite now uses the WebAssembly-based `sql.js` package instead of the native `better-sqlite3` package.
- Internet access for the first dependency installation

## Start on Windows (VS Code terminal)
1. Open the `backend` folder in VS Code, or run the commands below from the project root.
2. `cd backend`
3. Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`; Command Prompt: `copy .env.example .env`).
4. If you previously attempted installation with the old backend, close any running Node terminals and remove the incomplete dependencies first (PowerShell, from the `backend` folder): `Remove-Item -Recurse -Force node_modules -ErrorAction SilentlyContinue` and `Remove-Item -Force package-lock.json -ErrorAction SilentlyContinue`.
5. Run `npm install`
6. Run `npm start`
7. Confirm the API is running at `http://127.0.0.1:3000/api/health`.
8. In a second terminal, from the project root run `npx serve . -l 5500` (or use VS Code Live Server on port 5500).
9. Open `http://127.0.0.1:5500`.

The frontend automatically connects to `http://127.0.0.1:3000/api`. A status message appears when it connects. Keep the backend terminal running while using the app.

## API routes
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Backend/database health |
| GET | `/api/samples` | List records; supports `limit`, `offset`, `q` |
| POST | `/api/samples` | Save a new test record |
| GET | `/api/samples/:sampleId` | Get one record |
| PUT | `/api/samples/:sampleId` | Update a record |
| DELETE | `/api/samples/:sampleId` | Delete a record |
| GET | `/api/stats` | Sample totals and latest records |
| GET | `/api/export` | Export all database records as JSON |
| GET | `/api/profiles` | List chart profiles |
| POST/PUT | `/api/profiles[/:id]` | Save/update a chart profile |
| DELETE | `/api/profiles/:id` | Delete a chart profile |
| GET | `/api/audit-logs` | Read recent create/update/delete events |

## Database
SQLite database is created automatically at `backend/data/tbpl.sqlite`. The database is saved to disk after each write operation. `sql.js` runs SQLite through WebAssembly, avoiding native compilation on Windows. Tables:
- `samples`: sample metadata, chart snapshot, seven parameter results, three replicate diagnostics and timestamps.
- `chart_profiles`: versionable manufacturer/model chart profiles.
- `audit_logs`: basic create/update/delete event history.

The frontend saves test records to SQLite when connected. If the API is unavailable, it falls back to the old browser-local storage and clearly reports that the record is local only. Existing records already in browser LocalStorage are not automatically migrated; export them from the old browser UI and import/migrate them deliberately after backing them up.

## Important deployment/security notes
- This is a local-development backend, not yet a production multi-user service. It currently has no user login/role-based access control. Do not expose it to the public internet or use real customer data on a public server until authentication, authorization, HTTPS, secure secrets, backups, retention controls and stronger audit requirements are implemented.
- Default host is `127.0.0.1`, so it is only reachable from the same computer. For a trusted LAN deployment, set `HOST=0.0.0.0`, set `CORS_ORIGINS` to the exact frontend origin(s), configure firewall rules, and add authentication before use.
- Image files themselves are not uploaded or stored in the database. The app stores replicate metadata and detected pad/colour diagnostics already present in the record object. Add controlled image storage and retention policy before production.
- These image-based estimates remain screening results, not certified drinking-water compliance results. Continue technician review and method validation against suitable reference instruments/laboratory methods.

## Configuration
See `.env.example`. `DB_FILE` may be absolute or relative to the backend directory. The database folder is created automatically.
