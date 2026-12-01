import crypto from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const fullName = process.env.ADMIN_FULL_NAME;
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const programme = process.env.ADMIN_PROGRAMME?.trim() || null;
const studentNumber = process.env.ADMIN_STUDENT_NUMBER?.trim() || null;
const production = process.env.ADMIN_PRODUCTION === '1';

if (!fullName || !email || !password) {
  console.error('Set ADMIN_FULL_NAME, ADMIN_EMAIL and ADMIN_PASSWORD environment variables.');
  process.exit(1);
}
if (password.length < 12) {
  console.error('ADMIN_PASSWORD must contain at least 12 characters.');
  process.exit(1);
}

const salt = crypto.randomBytes(16);
const digest = crypto.pbkdf2Sync(password, salt, 120000, 32, 'sha256');
const passwordHash = `pbkdf2:120000:${salt.toString('base64')}:${digest.toString('base64')}`;
const id = crypto.randomUUID();
const sqlValue = (value) => value === null ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`;
const sql = `INSERT INTO users (id,full_name,email,student_number,programme,password_hash,role,status)
VALUES (${sqlValue(id)},${sqlValue(fullName)},${sqlValue(email)},${sqlValue(studentNumber)},${sqlValue(programme)},${sqlValue(passwordHash)},'ADMIN','APPROVED');`;

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'gradepilot-admin-'));
const sqlFile = path.join(tempDir, 'provision-admin.sql');
const wranglerCli = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const args = [wranglerCli, 'd1', 'execute', 'gradepilot-db', '--file', sqlFile, production ? '--remote' : '--local'];

try {
  await writeFile(sqlFile, sql, { encoding: 'utf8', mode: 0o600 });
  const result = spawnSync(process.execPath, args, { stdio: 'inherit', windowsHide: true });
  if (result.error) {
    console.error(`Unable to run Wrangler: ${result.error.message}`);
    process.exitCode = 1;
  } else {
    process.exitCode = result.status ?? 1;
  }
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
