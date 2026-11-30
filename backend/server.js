'use strict';
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

let db;
const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const dbFile = path.resolve(__dirname, process.env.DB_FILE || './data/tbpl.sqlite');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

(async function start() {
 const SQL = await initSqlJs();
 const existing = fs.existsSync(dbFile) ? new Uint8Array(fs.readFileSync(dbFile)) : null;
 const rawDb = existing ? new SQL.Database(existing) : new SQL.Database();
 db = createDbAdapter(rawDb);
// sql.js is WebAssembly-based and does not require Visual Studio/C++ build tools on Windows.
// Persist the SQLite database file after each write operation.
function persistDatabase() {
 const data = db.export();
 fs.writeFileSync(dbFile, Buffer.from(data));
}
function createDbAdapter(database) {
 return {
  exec(sql) { database.run(sql); persistDatabase(); },
  close() { persistDatabase(); database.close(); },
  pragma() { /* SQLite defaults are sufficient for this local MVP. */ },
  prepare(sql) {
   return {
    all(...args) {
     const stmt = database.prepare(sql);
     try { if (args.length) stmt.bind(args.length === 1 && args[0] && !Array.isArray(args[0]) && typeof args[0] === 'object' ? Object.fromEntries(Object.entries(args[0]).map(([k,v]) => [k.startsWith('@') || k.startsWith(':') || k.startsWith('$') ? k : '@'+k, v])) : (args.length === 1 ? args[0] : args)); const rows=[]; while(stmt.step()) rows.push(stmt.getAsObject()); return rows; }
     finally { stmt.free(); }
    },
    get(...args) {
     const stmt = database.prepare(sql);
     try { if (args.length) stmt.bind(args.length === 1 && args[0] && !Array.isArray(args[0]) && typeof args[0] === 'object' ? Object.fromEntries(Object.entries(args[0]).map(([k,v]) => [k.startsWith('@') || k.startsWith(':') || k.startsWith('$') ? k : '@'+k, v])) : (args.length === 1 ? args[0] : args)); return stmt.step() ? stmt.getAsObject() : undefined; }
     finally { stmt.free(); }
    },
    run(...args) {
     const stmt = database.prepare(sql);
     try { if (args.length) stmt.bind(args.length === 1 && args[0] && !Array.isArray(args[0]) && typeof args[0] === 'object' ? Object.fromEntries(Object.entries(args[0]).map(([k,v]) => [k.startsWith('@') || k.startsWith(':') || k.startsWith('$') ? k : '@'+k, v])) : (args.length === 1 ? args[0] : args)); stmt.step(); const changes=database.getRowsModified(); stmt.free(); const id=database.exec('SELECT last_insert_rowid() AS id'); persistDatabase(); return { changes, lastInsertRowid: id[0]?.values?.[0]?.[0] ?? 0 }; }
     catch (error) { try { stmt.free(); } catch (_) {} throw error; }
    }
   };
  }
 };
}

db.exec(`
CREATE TABLE IF NOT EXISTS samples (
 id INTEGER PRIMARY KEY AUTOINCREMENT, sample_id TEXT NOT NULL UNIQUE, testing_date TEXT NOT NULL,
 customer TEXT, technician TEXT, water_source TEXT, pincode TEXT, location TEXT, manufacturer TEXT, model TEXT, profile_id TEXT, notes TEXT,
 gps_json TEXT, location_source TEXT,
 chart_snapshot_json TEXT, results_json TEXT NOT NULL, replicates_json TEXT NOT NULL, saved_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_samples_testing_date ON samples(testing_date);
CREATE INDEX IF NOT EXISTS idx_samples_customer ON samples(customer);
CREATE TABLE IF NOT EXISTS chart_profiles (
 id TEXT PRIMARY KEY, manufacturer TEXT NOT NULL, model TEXT NOT NULL, profile_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT, details_json TEXT,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);
// Add map metadata to databases created by earlier app versions.
const sampleColumns = new Set(db.prepare('PRAGMA table_info(samples)').all().map(column => column.name));
if (!sampleColumns.has('gps_json')) db.exec('ALTER TABLE samples ADD COLUMN gps_json TEXT');
if (!sampleColumns.has('location_source')) db.exec('ALTER TABLE samples ADD COLUMN location_source TEXT');

app.disable('x-powered-by');
app.use(helmet());
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://127.0.0.1:5500,http://localhost:5500,http://127.0.0.1:3000,http://localhost:3000').split(',').map(x=>x.trim());
app.use(cors({ origin(origin, cb) { if (!origin || allowedOrigins.includes(origin)) return cb(null, true); cb(new Error('Origin not allowed by CORS')); }, methods:['GET','POST','PUT','DELETE','OPTIONS'], allowedHeaders:['Content-Type'] }));
app.use(express.json({ limit: '12mb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }));

const log = db.prepare('INSERT INTO audit_logs(action,entity_type,entity_id,details_json) VALUES(?,?,?,?)');
const asJson = value => JSON.stringify(value ?? null);
function mapSample(row) {
 if (!row) return null;
 return { id:row.id, sampleId:row.sample_id, testingDate:row.testing_date, customer:row.customer,
  technician:row.technician, waterSource:row.water_source, pincode:row.pincode, location:row.location,
  gps:JSON.parse(row.gps_json || 'null'), locationSource:row.location_source || 'manual',
  manufacturer:row.manufacturer, model:row.model, profileId:row.profile_id, notes:row.notes,
  chartSnapshot:JSON.parse(row.chart_snapshot_json || 'null'), results:JSON.parse(row.results_json),
  replicates:JSON.parse(row.replicates_json), savedAt:row.saved_at, createdAt:row.created_at, updatedAt:row.updated_at };
}
const sampleSelect = db.prepare('SELECT * FROM samples');
const insertSample = db.prepare(`INSERT INTO samples(sample_id,testing_date,customer,technician,water_source,pincode,location,manufacturer,model,profile_id,notes,gps_json,location_source,chart_snapshot_json,results_json,replicates_json,saved_at) VALUES(@sampleId,@testingDate,@customer,@technician,@waterSource,@pincode,@location,@manufacturer,@model,@profileId,@notes,@gps,@locationSource,@chartSnapshot,@results,@replicates,@savedAt)`);
const updateSample = db.prepare(`UPDATE samples SET testing_date=@testingDate,customer=@customer,technician=@technician,water_source=@waterSource,pincode=@pincode,location=@location,manufacturer=@manufacturer,model=@model,profile_id=@profileId,notes=@notes,gps_json=@gps,location_source=@locationSource,chart_snapshot_json=@chartSnapshot,results_json=@results,replicates_json=@replicates,saved_at=@savedAt,updated_at=datetime('now') WHERE sample_id=@sampleId`);
function normalizeRecord(r) {
 if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('A sample record object is required.');
 const sampleId = String(r.sampleId || '').trim();
 const testingDate = String(r.testingDate || '').trim();
 if (!/^[A-Za-z0-9_-]{4,80}$/.test(sampleId)) throw new Error('sampleId is required and may contain letters, numbers, hyphens and underscores.');
 if (!/^\d{4}-\d{2}-\d{2}$/.test(testingDate) || Number.isNaN(Date.parse(testingDate))) throw new Error('testingDate must use YYYY-MM-DD.');
 if (!Array.isArray(r.results) || r.results.length !== 7) throw new Error('Exactly seven parameter results are required for this Aquarium 7-in-1 profile.');
 if (!Array.isArray(r.replicates) || r.replicates.length !== 3) throw new Error('Exactly three replicate records are required.');
 return { sampleId, testingDate, customer:r.customer||'', technician:r.technician||'', waterSource:r.waterSource||'', pincode:r.pincode||'', location:r.location||'', manufacturer:r.manufacturer||'', model:r.model||'', profileId:r.profileId||'', notes:r.notes||'', gps:asJson(r.gps), locationSource:r.locationSource||'manual', chartSnapshot:asJson(r.chartSnapshot), results:asJson(r.results), replicates:asJson(r.replicates), savedAt:r.savedAt || new Date().toISOString() };
}

app.get('/api/health', (req,res)=>res.json({status:'ok',service:'TBPL Water Testing API',database:'SQLite',time:new Date().toISOString()}));
app.get('/api', (req,res)=>res.json({name:'THE BLUE PAPER LAB API',version:'1.0.0',endpoints:['GET /api/health','GET|POST /api/samples','GET|PUT|DELETE /api/samples/:sampleId','GET /api/stats','GET /api/export','GET|POST /api/profiles','GET|PUT|DELETE /api/profiles/:id']}));

app.get('/api/samples', (req,res)=>{
 const limit = Math.min(Math.max(Number(req.query.limit)||100,1),500);
 const offset = Math.max(Number(req.query.offset)||0,0);
 const q = String(req.query.q||'').trim();
 const rows = q ? db.prepare(`SELECT * FROM samples WHERE sample_id LIKE @q OR customer LIKE @q OR technician LIKE @q OR pincode LIKE @q ORDER BY id DESC LIMIT @limit OFFSET @offset`).all({q:`%${q}%`,limit,offset}) : db.prepare('SELECT * FROM samples ORDER BY id DESC LIMIT ? OFFSET ?').all(limit,offset);
 const total = q ? db.prepare('SELECT count(*) n FROM samples WHERE sample_id LIKE ? OR customer LIKE ? OR technician LIKE ? OR pincode LIKE ?').get(`%${q}%`,`%${q}%`,`%${q}%`,`%${q}%`).n : db.prepare('SELECT count(*) n FROM samples').get().n;
 res.json({data:rows.map(mapSample),pagination:{total,limit,offset}});
});
app.post('/api/samples', (req,res)=>{
 let record; try { record=normalizeRecord(req.body); } catch(e) { return res.status(400).json({error:e.message}); }
 try { insertSample.run(record); log.run('CREATE','sample',record.sampleId,asJson({customer:record.customer,testingDate:record.testingDate}));
  res.status(201).json({message:'Sample record saved to database.',data:mapSample(db.prepare('SELECT * FROM samples WHERE sample_id=?').get(record.sampleId))});
 } catch(e) { if (String(e.message).includes('UNIQUE constraint failed')) return res.status(409).json({error:`Sample ID ${record.sampleId} already exists.`}); throw e; }
});
app.get('/api/samples/:sampleId',(req,res)=>{const row=mapSample(db.prepare('SELECT * FROM samples WHERE sample_id=?').get(req.params.sampleId)); if(!row)return res.status(404).json({error:'Sample not found.'});res.json({data:row});});
app.put('/api/samples/:sampleId',(req,res)=>{
 let record; try {record=normalizeRecord({...req.body,sampleId:req.params.sampleId});}catch(e){return res.status(400).json({error:e.message});}
 const result=updateSample.run(record); if(!result.changes)return res.status(404).json({error:'Sample not found.'});
 log.run('UPDATE','sample',record.sampleId,'{}');res.json({message:'Sample updated.',data:mapSample(db.prepare('SELECT * FROM samples WHERE sample_id=?').get(record.sampleId))});
});
app.delete('/api/samples/:sampleId',(req,res)=>{const result=db.prepare('DELETE FROM samples WHERE sample_id=?').run(req.params.sampleId);if(!result.changes)return res.status(404).json({error:'Sample not found.'});log.run('DELETE','sample',req.params.sampleId,'{}');res.json({message:'Sample deleted.'});});
app.get('/api/stats',(req,res)=>{const total=db.prepare('SELECT count(*) n FROM samples').get().n;const today=db.prepare("SELECT count(*) n FROM samples WHERE testing_date=date('now','localtime')").get().n;const latest=db.prepare('SELECT sample_id,testing_date,customer FROM samples ORDER BY id DESC LIMIT 5').all();res.json({totalSamples:total,todaySamples:today,latest});});
app.get('/api/export',(req,res)=>{const rows=sampleSelect.all().map(mapSample);res.setHeader('Content-Disposition','attachment; filename="tbpl-test-records.json"');res.json(rows);});

app.get('/api/profiles',(req,res)=>res.json({data:db.prepare('SELECT profile_json FROM chart_profiles ORDER BY manufacturer,model').all().map(x=>JSON.parse(x.profile_json))}));
app.post('/api/profiles',(req,res)=>saveProfile(req,res,false));
app.put('/api/profiles/:id',(req,res)=>saveProfile(req,res,true));
function saveProfile(req,res,isUpdate){const p=req.body;if(!p||!p.id||!p.manufacturer||!p.model||!Array.isArray(p.parameters))return res.status(400).json({error:'Profile id, manufacturer, model and parameters are required.'});const exists=db.prepare('SELECT id FROM chart_profiles WHERE id=?').get(isUpdate?req.params.id:p.id);if(isUpdate&&!exists)return res.status(404).json({error:'Profile not found.'});db.prepare(`INSERT INTO chart_profiles(id,manufacturer,model,profile_json,updated_at) VALUES(?,?,?,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET manufacturer=excluded.manufacturer,model=excluded.model,profile_json=excluded.profile_json,updated_at=datetime('now')`).run(p.id,p.manufacturer,p.model,asJson(p));log.run(isUpdate?'UPDATE':'UPSERT','profile',p.id,'{}');res.status(isUpdate?200:201).json({message:'Profile saved.',data:p});}
app.delete('/api/profiles/:id',(req,res)=>{const result=db.prepare('DELETE FROM chart_profiles WHERE id=?').run(req.params.id);if(!result.changes)return res.status(404).json({error:'Profile not found.'});log.run('DELETE','profile',req.params.id,'{}');res.json({message:'Profile deleted.'});});
app.get('/api/audit-logs',(req,res)=>{const limit=Math.min(Math.max(Number(req.query.limit)||100,1),500);res.json({data:db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit).map(x=>({...x,details:JSON.parse(x.details_json||'null')}))});});

app.use((err,req,res,next)=>{console.error(err);if(res.headersSent)return next(err);res.status(err.status||500).json({error:process.env.NODE_ENV==='production'?'Internal server error':err.message||'Internal server error'});});
app.listen(PORT,HOST,()=>console.log(`TBPL API running at http://${HOST}:${PORT}\nSQLite database: ${dbFile}`));
process.on('SIGINT',()=>{db.close();process.exit(0)});
process.on('SIGTERM',()=>{db.close();process.exit(0)});

})();
