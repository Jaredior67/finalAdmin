import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from '../src/config/db.js';
import { buildSafeBackupSnapshot } from '../src/utils/systemBackup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backupsDir = path.join(__dirname, '..', 'backups');

async function main() {
  try {
    fs.mkdirSync(backupsDir, { recursive: true });
    const snapshot = await buildSafeBackupSnapshot(pool);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outFile = path.join(backupsDir, `fixit-pdas-backup-${stamp}.json`);
    fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2), 'utf8');
    console.log('[backup] Saved sanitized backup to:', outFile);
    console.log('[backup] Counts:', snapshot.counts);
  } catch (err) {
    console.error('[backup] Backup failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
}

main();
