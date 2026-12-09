import { readFile, readdir } from 'node:fs/promises'
import { hash } from 'argon2'
import { pool, transaction } from './db.js'
import { componentInput, upsertComponent } from './inventory.js'
import { z } from 'zod'
import { seed } from './seed.js'

try {
  await transaction(async db => {
    await db.query('SELECT pg_advisory_xact_lock(529410)')
    await db.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
    for (const file of (await readdir(new URL('../db/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()) {
      if ((await db.query('SELECT 1 FROM migrations WHERE name=$1', [file])).rowCount) continue
      await db.query(await readFile(new URL('../db/' + file, import.meta.url), 'utf8'))
      await db.query('INSERT INTO migrations(name) VALUES($1)', [file])
    }
    for (const [id, name] of [['demo','Xodis demo catalog'],['micro-center','Micro Center'],['amazon','Amazon'],['newegg','Newegg'],['best-buy','Best Buy'],['ingram','Ingram Micro'],['td-synnex','TD SYNNEX'],['dandh','D&H']]) {
      await db.query('INSERT INTO suppliers(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,name])
    }
    if (process.env.SEED_DEMO === 'true') await seed(db)
    const catalog = z.array(componentInput).parse(JSON.parse(await readFile(new URL('../data/catalog/components.json',import.meta.url),'utf8')))
    for (const row of catalog) await upsertComponent(db,row,false)
    const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env
    if (ADMIN_EMAIL || ADMIN_PASSWORD) {
      if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 16) throw Error('Supply an admin email and password of at least 16 characters.')
      const email = ADMIN_EMAIL.trim().toLowerCase()
      await db.query("INSERT INTO accounts(email,password_hash,role) VALUES($1,$2,'admin') ON CONFLICT DO NOTHING",[email,await hash(ADMIN_PASSWORD)])
      const result = await db.query('SELECT role FROM accounts WHERE email=$1',[email])
      if (result.rows[0].role !== 'admin') throw Error('The bootstrap email already belongs to a customer.')
    }
  })
  console.log('Database is ready.')
} finally {
  await pool.end()
}
