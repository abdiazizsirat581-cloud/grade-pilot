import { Hono } from 'hono';
import { calculateAssessment, DEFAULT_RULES, type GradingRule } from './grade';

type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_ENV: string;
  SESSION_SECRET?: string;
};

type User = {
  id: string;
  full_name: string;
  email: string;
  student_number: string | null;
  programme: string | null;
  role: 'ADMIN' | 'STUDENT';
  status: 'PENDING' | 'APPROVED' | 'DISABLED' | 'REJECTED';
};

type Variables = { user: User };
const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

const json = (c: any, body: unknown, status = 200) => c.json(body, status);
const bad = (c: any, message: string, status = 400) => json(c, { error: message }, status);
const id = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

function utf8(value: string) {
  return new TextEncoder().encode(value);
}

async function pbkdf2(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt.buffer as ArrayBuffer, iterations: 120000, hash: 'SHA-256' },
    key,
    256
  );
  return new Uint8Array(bits);
}

function base64(bytes: Uint8Array) {
  let output = '';
  bytes.forEach((b) => (output += String.fromCharCode(b)));
  return btoa(output);
}

function fromBase64(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const digest = await pbkdf2(password, salt);
  return `pbkdf2:120000:${base64(salt)}:${base64(digest)}`;
}

async function verifyPassword(password: string, stored: string) {
  const parts = stored.split(':');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const salt = fromBase64(parts[2]);
  const expected = fromBase64(parts[3]);
  const key = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt.buffer as ArrayBuffer, iterations, hash: 'SHA-256' },
    key,
    expected.length * 8
  );
  const actual = new Uint8Array(bits);
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i];
  return mismatch === 0;
}

function getCookie(request: Request, name: string) {
  const match = request.headers.get('Cookie')?.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

async function getSession(c: any): Promise<User | null> {
  const sessionId = getCookie(c.req.raw, 'gradepilot_session');
  if (!sessionId) return null;
  await c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(nowIso()).run();
  const row = await c.env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.id=? AND s.expires_at>?`
  ).bind(sessionId, nowIso()).first() as User | null;
  if (!row || row.status === 'DISABLED' || row.status === 'PENDING' || row.status === 'REJECTED') return null;
  return row;
}

app.use('*', async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const url = new URL(c.req.url);
    const origin = c.req.header('Origin');
    if (origin) {
      const originUrl = new URL(origin);
      if (originUrl.host !== url.host) return bad(c, 'Cross-site request blocked', 403);
    }
  }
  await next();
});

app.post('/api/auth/register', async (c) => {
  const body = await c.req.json();
  const fullName = String(body.fullName ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  const confirmPassword = String(body.confirmPassword ?? '');
  if (fullName.length < 2 || fullName.length > 100) return bad(c, 'Enter a valid full name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return bad(c, 'Enter a valid email');
  if (password.length < 10) return bad(c, 'Password must be at least 10 characters');
  if (password !== confirmPassword) return bad(c, 'Passwords do not match');
  const studentNumber = String(body.studentNumber ?? '').trim().slice(0, 50) || null;
  const programme = String(body.programme ?? '').trim().slice(0, 100) || null;
  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
  if (existing) return bad(c, 'An account with this email already exists', 409);
  const passwordHash = await hashPassword(password);
  await c.env.DB.prepare(
    `INSERT INTO users (id,full_name,email,student_number,programme,password_hash,role,status)
     VALUES (?,?,?,?,?,?, 'STUDENT','PENDING')`
  ).bind(id(), fullName, email, studentNumber, programme, passwordHash).run();
  return json(c, { message: 'Registration submitted. Your account is awaiting approval.' }, 201);
});

app.post('/api/auth/login', async (c) => {
  const body = await c.req.json();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!email || !password) return bad(c, 'Email and password are required');
  const user = await c.env.DB.prepare(
    `SELECT id,full_name,email,student_number,programme,password_hash,role,status FROM users WHERE email=?`
  ).bind(email).first<any>();
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return bad(c, 'Invalid email or password', 401);
  }
  if (user.status === 'PENDING') return bad(c, 'Your account is awaiting administrator approval', 403);
  if (user.status === 'DISABLED') return bad(c, 'Your account has been disabled', 403);
  if (user.status === 'REJECTED') return bad(c, 'Your account was rejected', 403);

  const sessionId = id();
  const expires = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
  await c.env.DB.prepare('INSERT INTO sessions (id,user_id,expires_at) VALUES (?,?,?)')
    .bind(sessionId, user.id, expires).run();
  const secure = c.env.APP_ENV === 'production' ? '; Secure' : '';
  c.header('Set-Cookie', `gradepilot_session=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=43200`);
  return json(c, { user: cleanUser(user) });
});

function cleanUser(user: any): User {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    student_number: user.student_number,
    programme: user.programme,
    role: user.role,
    status: user.status
  };
}

app.post('/api/auth/logout', async (c) => {
  const sessionId = getCookie(c.req.raw, 'gradepilot_session');
  if (sessionId) await c.env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(sessionId).run();
  c.header('Set-Cookie', 'gradepilot_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  return json(c, { message: 'Logged out' });
});

app.get('/api/auth/me', async (c) => {
  const user = await getSession(c);
  if (!user) return bad(c, 'Not authenticated', 401);
  return json(c, { user });
});

app.post('/api/auth/change-password', async (c) => {
  const user = await getSession(c);
  if (!user) return bad(c, 'Not authenticated', 401);
  const body = await c.req.json();
  const current = String(body.currentPassword ?? '');
  const next = String(body.newPassword ?? '');
  if (next.length < 10) return bad(c, 'New password must be at least 10 characters');
  const row = await c.env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(user.id).first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(current, row.password_hash))) return bad(c, 'Current password is incorrect');
  const passwordHash = await hashPassword(next);
  await c.env.DB.prepare('UPDATE users SET password_hash=?,updated_at=? WHERE id=?')
    .bind(passwordHash, nowIso(), user.id).run();
  return json(c, { message: 'Password changed' });
});

async function requireApproved(c: any, role?: 'ADMIN' | 'STUDENT') {
  const user = await getSession(c);
  if (!user) return { user: null, error: bad(c, 'Not authenticated', 401) };
  if (role && user.role !== role) return { user: null, error: bad(c, 'Forbidden', 403) };
  return { user, error: null };
}

async function ownedSemester(c: any, semesterId: string, userId: string) {
  return c.env.DB.prepare('SELECT * FROM semesters WHERE id=? AND user_id=?').bind(semesterId, userId).first();
}

async function ownedUnit(c: any, unitId: string, userId: string) {
  return c.env.DB.prepare(
    `SELECT u.* FROM units u JOIN semesters s ON s.id=u.semester_id
     WHERE u.id=? AND s.user_id=?`
  ).bind(unitId, userId).first();
}

app.get('/api/student/dashboard', async (c) => {
  const auth = await requireApproved(c, 'STUDENT');
  if (auth.error) return auth.error;
  const user = auth.user!;
  const semesterCount = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM semesters WHERE user_id=?').bind(user.id).first<{ n: number }>();
  const unitStats = await c.env.DB.prepare(
    `SELECT COUNT(u.id) AS total,
      SUM(CASE WHEN a.grade='A' THEN 1 ELSE 0 END) AS a,
      SUM(CASE WHEN a.grade='B' THEN 1 ELSE 0 END) AS b,
      SUM(CASE WHEN a.grade='C' THEN 1 ELSE 0 END) AS c,
      SUM(CASE WHEN a.grade='D' THEN 1 ELSE 0 END) AS d,
      SUM(CASE WHEN a.grade='F' THEN 1 ELSE 0 END) AS f
     FROM semesters s JOIN units u ON u.semester_id=s.id LEFT JOIN assessments a ON a.unit_id=u.id
     WHERE s.user_id=?`
  ).bind(user.id).first<any>();
  const recent = await c.env.DB.prepare(
    `SELECT s.academic_year,s.semester_name,u.unit_code,u.unit_name,a.overall_mark,a.grade,a.updated_at
     FROM assessments a JOIN units u ON u.id=a.unit_id JOIN semesters s ON s.id=u.semester_id
     WHERE s.user_id=? ORDER BY a.updated_at DESC LIMIT 8`
  ).bind(user.id).all();
  return json(c, {
    welcomeName: user.full_name,
    semesters: semesterCount?.n ?? 0,
    units: unitStats?.total ?? 0,
    grades: { A: unitStats?.a ?? 0, B: unitStats?.b ?? 0, C: unitStats?.c ?? 0, D: unitStats?.d ?? 0, F: unitStats?.f ?? 0 },
    recent: recent.results
  });
});

app.get('/api/semesters', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const rows = await c.env.DB.prepare(
    `SELECT s.*, COUNT(u.id) AS unit_count
     FROM semesters s LEFT JOIN units u ON u.semester_id=s.id
     WHERE s.user_id=? GROUP BY s.id ORDER BY s.created_at DESC`
  ).bind(auth.user!.id).all();
  return json(c, { semesters: rows.results });
});

app.post('/api/semesters', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const body = await c.req.json();
  const academicYear = String(body.academicYear ?? '').trim();
  const semesterName = String(body.semesterName ?? '').trim();
  if (!academicYear || !semesterName) return bad(c, 'Academic year and semester are required');
  if (academicYear.length > 30 || semesterName.length > 50) return bad(c, 'Semester fields are too long');
  const semesterId = id();
  await c.env.DB.prepare(
    'INSERT INTO semesters (id,user_id,academic_year,semester_name,description) VALUES (?,?,?,?,?)'
  ).bind(semesterId, auth.user!.id, academicYear, semesterName, String(body.description ?? '').trim().slice(0, 500) || null).run();
  return json(c, { id: semesterId }, 201);
});

app.get('/api/semesters/:id', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const row = await ownedSemester(c, c.req.param('id'), auth.user!.id);
  if (!row) return bad(c, 'Semester not found', 404);
  return json(c, { semester: row });
});

app.put('/api/semesters/:id', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const semesterId = c.req.param('id');
  if (!await ownedSemester(c, semesterId, auth.user!.id)) return bad(c, 'Semester not found', 404);
  const body = await c.req.json();
  const academicYear = String(body.academicYear ?? '').trim();
  const semesterName = String(body.semesterName ?? '').trim();
  if (!academicYear || !semesterName) return bad(c, 'Academic year and semester are required');
  await c.env.DB.prepare(
    'UPDATE semesters SET academic_year=?,semester_name=?,description=?,updated_at=? WHERE id=?'
  ).bind(academicYear, semesterName, String(body.description ?? '').trim().slice(0, 500) || null, nowIso(), semesterId).run();
  return json(c, { message: 'Semester updated' });
});

app.delete('/api/semesters/:id', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const semesterId = c.req.param('id');
  if (!await ownedSemester(c, semesterId, auth.user!.id)) return bad(c, 'Semester not found', 404);
  await c.env.DB.prepare('DELETE FROM semesters WHERE id=?').bind(semesterId).run();
  return json(c, { message: 'Semester deleted' });
});

app.get('/api/semesters/:id/units', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  if (!await ownedSemester(c, c.req.param('id'), auth.user!.id)) return bad(c, 'Semester not found', 404);
  const rows = await c.env.DB.prepare(
    `SELECT u.*,a.cat_mode,a.cat1_mark,a.cat2_mark,a.examination_mark,a.normalized_cat_mark,a.overall_mark,a.grade
     FROM units u LEFT JOIN assessments a ON a.unit_id=u.id
     WHERE u.semester_id=? ORDER BY u.unit_code`
  ).bind(c.req.param('id')).all();
  return json(c, { units: rows.results });
});

app.post('/api/semesters/:id/units', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const semesterId = c.req.param('id');
  if (!await ownedSemester(c, semesterId, auth.user!.id)) return bad(c, 'Semester not found', 404);
  const body = await c.req.json();
  const unitCode = String(body.unitCode ?? '').trim().toUpperCase();
  const unitName = String(body.unitName ?? '').trim();
  const creditHours = Number(body.creditHours ?? 0);
  if (!unitCode || !unitName) return bad(c, 'Unit code and name are required');
  if (!Number.isFinite(creditHours) || creditHours < 0 || creditHours > 20) return bad(c, 'Credit hours must be between 0 and 20');
  const duplicate = await c.env.DB.prepare('SELECT id FROM units WHERE semester_id=? AND unit_code=?')
    .bind(semesterId, unitCode).first();
  if (duplicate) return bad(c, 'This unit code already exists in the semester', 409);
  const unitId = id();
  await c.env.DB.prepare(
    'INSERT INTO units (id,semester_id,unit_code,unit_name,credit_hours) VALUES (?,?,?,?,?)'
  ).bind(unitId, semesterId, unitCode, unitName, creditHours).run();
  return json(c, { id: unitId }, 201);
});

app.put('/api/units/:id', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const unitId = c.req.param('id');
  const unit = await ownedUnit(c, unitId, auth.user!.id) as any;
  if (!unit) return bad(c, 'Unit not found', 404);
  const body = await c.req.json();
  const unitCode = String(body.unitCode ?? '').trim().toUpperCase();
  const unitName = String(body.unitName ?? '').trim();
  const creditHours = Number(body.creditHours ?? 0);
  if (!unitCode || !unitName) return bad(c, 'Unit code and name are required');
  if (!Number.isFinite(creditHours) || creditHours < 0 || creditHours > 20) return bad(c, 'Invalid credit hours');
  const duplicate = await c.env.DB.prepare(
    'SELECT id FROM units WHERE semester_id=? AND unit_code=? AND id<>?'
  ).bind(unit.semester_id, unitCode, unitId).first();
  if (duplicate) return bad(c, 'This unit code already exists in the semester', 409);
  await c.env.DB.prepare(
    'UPDATE units SET unit_code=?,unit_name=?,credit_hours=?,updated_at=? WHERE id=?'
  ).bind(unitCode, unitName, creditHours, nowIso(), unitId).run();
  return json(c, { message: 'Unit updated' });
});

app.delete('/api/units/:id', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  if (!await ownedUnit(c, c.req.param('id'), auth.user!.id)) return bad(c, 'Unit not found', 404);
  await c.env.DB.prepare('DELETE FROM units WHERE id=?').bind(c.req.param('id')).run();
  return json(c, { message: 'Unit deleted' });
});

async function getGradingRules(db: D1Database): Promise<GradingRule[]> {
  const result = await db.prepare('SELECT grade,minimum,maximum FROM grading_rules ORDER BY minimum DESC').all<GradingRule>();
  return result.results.length ? result.results : DEFAULT_RULES;
}

app.get('/api/units/:id/assessment', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  if (!await ownedUnit(c, c.req.param('id'), auth.user!.id)) return bad(c, 'Unit not found', 404);
  const row = await c.env.DB.prepare('SELECT * FROM assessments WHERE unit_id=?').bind(c.req.param('id')).first();
  return json(c, { assessment: row ?? null });
});

app.put('/api/units/:id/assessment', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  if (!await ownedUnit(c, c.req.param('id'), auth.user!.id)) return bad(c, 'Unit not found', 404);
  const body = await c.req.json();
  const catMode = body.catMode;
  const cat1 = Number(body.cat1);
  const cat2 = Number(body.cat2);
  const examination = Number(body.examination);
  let result;
  try {
    const rules = await getGradingRules(c.env.DB);
    result = calculateAssessment(catMode, cat1, cat2, examination, rules);
  } catch (error) {
    return bad(c, error instanceof Error ? error.message : 'Invalid assessment');
  }
  await c.env.DB.prepare(
    `INSERT INTO assessments (id,unit_id,cat_mode,cat1_mark,cat2_mark,examination_mark,normalized_cat_mark,overall_mark,grade)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(unit_id) DO UPDATE SET cat_mode=excluded.cat_mode,cat1_mark=excluded.cat1_mark,
       cat2_mark=excluded.cat2_mark,examination_mark=excluded.examination_mark,
       normalized_cat_mark=excluded.normalized_cat_mark,overall_mark=excluded.overall_mark,
       grade=excluded.grade,updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')`
  ).bind(id(), c.req.param('id'), catMode, cat1, cat2, examination, result.normalizedCat, result.overall, result.grade).run();
  return json(c, result);
});

app.get('/api/semesters/:id/results', async (c) => {
  const auth = await requireApproved(c, 'STUDENT'); if (auth.error) return auth.error;
  const semesterId = c.req.param('id');
  const semester = await ownedSemester(c, semesterId, auth.user!.id) as any;
  if (!semester) return bad(c, 'Semester not found', 404);
  const units = await c.env.DB.prepare(
    `SELECT u.unit_code,u.unit_name,u.credit_hours,a.overall_mark,a.grade
     FROM units u LEFT JOIN assessments a ON a.unit_id=u.id
     WHERE u.semester_id=? ORDER BY u.unit_code`
  ).bind(semesterId).all();
  const gradeCounts: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, F: 0 };
  let completed = 0;
  for (const unit of units.results as any[]) {
    if (unit.grade) { completed++; gradeCounts[unit.grade] = (gradeCounts[unit.grade] ?? 0) + 1; }
  }
  const classificationRules = await c.env.DB.prepare(
    `SELECT * FROM degree_classification_rules
     WHERE applicable_programme IS NULL OR applicable_programme=? ORDER BY minimum_score DESC`
  ).bind(auth.user!.programme ?? '').all();
  let degreeClassification = 'Degree classification unavailable — classification rules have not been configured.';
  const completedRows = (units.results as any[]).filter((u) => u.overall_mark != null);
  if (classificationRules.results.length && completedRows.length) {
    let score: number;
    if (classificationRules.results.some((r: any) => r.weighting_method === 'CREDIT_WEIGHTED')) {
      const totalCredits = completedRows.reduce((sum, u) => sum + Number(u.credit_hours || 0), 0);
      score = totalCredits ? completedRows.reduce((sum, u) => sum + u.overall_mark * Number(u.credit_hours || 0), 0) / totalCredits : 0;
    } else {
      score = completedRows.reduce((sum, u) => sum + u.overall_mark, 0) / completedRows.length;
    }
    const match = (classificationRules.results as any[]).find((r) => score >= r.minimum_score && score <= r.maximum_score);
    if (match) degreeClassification = match.classification_name;
  }
  return json(c, {
    student: { fullName: auth.user!.full_name, studentNumber: auth.user!.student_number, programme: auth.user!.programme },
    semester,
    units: units.results,
    summary: { total: units.results.length, completed, pending: units.results.length - completed, grades: gradeCounts },
    degreeClassification
  });
});

async function audit(c: any, adminId: string, action: string, targetUserId: string | null, details: string) {
  await c.env.DB.prepare(
    'INSERT INTO audit_logs (id,admin_id,action,target_user_id,details) VALUES (?,?,?,?,?)'
  ).bind(id(), adminId, action, targetUserId, details).run();
}

app.get('/api/admin/dashboard', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const counts = await c.env.DB.prepare(
    `SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status='APPROVED' THEN 1 ELSE 0 END) approved,
      SUM(CASE WHEN status='PENDING' THEN 1 ELSE 0 END) pending,
      SUM(CASE WHEN status='DISABLED' THEN 1 ELSE 0 END) disabled,
      SUM(CASE WHEN status='REJECTED' THEN 1 ELSE 0 END) rejected
     FROM users`
  ).bind().first<any>();
  const semesters = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM semesters').first<{ n: number }>();
  const units = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM units').first<{ n: number }>();
  return json(c, { ...counts, semesters: semesters?.n ?? 0, units: units?.n ?? 0 });
});

app.get('/api/admin/users', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const status = c.req.query('status');
  const search = (c.req.query('search') ?? '').trim();
  const page = Math.max(1, Number(c.req.query('page') ?? 1));
  const limit = Math.min(100, Math.max(10, Number(c.req.query('limit') ?? 20)));
  const offset = (page - 1) * limit;
  const clauses: string[] = [];
  const params: any[] = [];
  if (status) { clauses.push('status=?'); params.push(status); }
  if (search) { clauses.push('(full_name LIKE ? OR email LIKE ? OR student_number LIKE ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const data = await c.env.DB.prepare(
    `SELECT id,full_name,email,student_number,programme,role,status,created_at FROM users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all();
  const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM users ${where}`).bind(...params).first<{ n: number }>();
  return json(c, { users: data.results, page, limit, total: count?.n ?? 0 });
});

app.get('/api/admin/users/:id', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const row = await c.env.DB.prepare(
    'SELECT id,full_name,email,student_number,programme,role,status,created_at,updated_at FROM users WHERE id=?'
  ).bind(c.req.param('id')).first();
  if (!row) return bad(c, 'User not found', 404);
  return json(c, { user: row });
});

async function changeUserStatus(c: any, targetId: string, status: 'APPROVED' | 'REJECTED' | 'DISABLED', action: string) {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  if (targetId === auth.user!.id) return bad(c, 'The current administrator account cannot be changed from this action');
  const target = await c.env.DB.prepare('SELECT id,role,status FROM users WHERE id=?').bind(targetId).first() as any;
  if (!target) return bad(c, 'User not found', 404);
  if (target.role === 'ADMIN' && (status === 'DISABLED' || status === 'REJECTED')) {
    const adminCount = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM users WHERE role='ADMIN' AND status='APPROVED'"
    ).first() as { n: number } | null;
    if ((adminCount?.n ?? 0) <= 1) return bad(c, 'The final administrator account cannot be disabled or rejected');
  }
  await c.env.DB.prepare('UPDATE users SET status=?,updated_at=? WHERE id=?').bind(status, nowIso(), targetId).run();
  await audit(c, auth.user!.id, action, targetId, `Changed account status to ${status}`);
  return json(c, { message: `User ${status.toLowerCase()}` });
}

app.post('/api/admin/users/:id/approve', async (c) => changeUserStatus(c, c.req.param('id'), 'APPROVED', 'APPROVE_USER'));
app.post('/api/admin/users/:id/reject', async (c) => changeUserStatus(c, c.req.param('id'), 'REJECTED', 'REJECT_USER'));
app.post('/api/admin/users/:id/disable', async (c) => changeUserStatus(c, c.req.param('id'), 'DISABLED', 'DISABLE_USER'));
app.post('/api/admin/users/:id/enable', async (c) => changeUserStatus(c, c.req.param('id'), 'APPROVED', 'ENABLE_USER'));

app.delete('/api/admin/users/:id', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const targetId = c.req.param('id');
  if (targetId === auth.user!.id) return bad(c, 'You cannot delete your own administrator account');
  const target = await c.env.DB.prepare('SELECT id,role,status FROM users WHERE id=?').bind(targetId).first<any>();
  if (!target) return bad(c, 'User not found', 404);
  if (target.role === 'ADMIN') {
    const adminCount = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role='ADMIN'").first<{ n: number }>();
    if ((adminCount?.n ?? 0) <= 1) return bad(c, 'The final administrator account cannot be deleted');
  }
  await c.env.DB.prepare('DELETE FROM users WHERE id=?').bind(targetId).run();
  await audit(c, auth.user!.id, 'DELETE_USER', targetId, 'Deleted user account');
  return json(c, { message: 'User deleted' });
});

app.post('/api/admin/users/bulk-action', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const body = await c.req.json();
  const action = String(body.action ?? '');
  const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean) : [];
  const eligibleActions = ['approve','reject','disable','enable','delete','approve-all'];
  if (!eligibleActions.includes(action)) return bad(c, 'Invalid bulk action');
  let targets: string[] = [];
  if (action === 'approve-all') {
    const rows = await c.env.DB.prepare("SELECT id FROM users WHERE status='PENDING' AND role='STUDENT'").all();
    targets = (rows.results as Array<{ id: string }>).map((row) => row.id);
  } else {
    targets = ids.filter((targetId: string) => targetId !== auth.user!.id);
  }
  let affected = 0;
  for (const targetId of targets) {
    const target = await c.env.DB.prepare('SELECT id,role,status FROM users WHERE id=?').bind(targetId).first<any>();
    if (!target) continue;
    let status: string | null = null;
    if (action === 'approve' && target.status === 'PENDING') status = 'APPROVED';
    if (action === 'reject' && target.status === 'PENDING') status = 'REJECTED';
    if (action === 'disable' && target.status !== 'DISABLED' && target.role !== 'ADMIN') status = 'DISABLED';
    if (action === 'enable' && target.status !== 'APPROVED') status = 'APPROVED';
    if (action === 'approve-all' && target.status === 'PENDING') status = 'APPROVED';
    if (action === 'delete' && target.role !== 'ADMIN') {
      await c.env.DB.prepare('DELETE FROM users WHERE id=?').bind(targetId).run();
      await audit(c, auth.user!.id, 'DELETE_USER', targetId, 'Bulk deleted user account');
      affected++;
    } else if (status) {
      await c.env.DB.prepare('UPDATE users SET status=?,updated_at=? WHERE id=?').bind(status, nowIso(), targetId).run();
      await audit(c, auth.user!.id, action.toUpperCase(), targetId, `Bulk changed account status to ${status}`);
      affected++;
    }
  }
  return json(c, { message: 'Bulk action completed', affected });
});

app.get('/api/admin/grading-rules', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const rules = await c.env.DB.prepare('SELECT * FROM grading_rules ORDER BY minimum DESC').all();
  return json(c, { rules: rules.results });
});

app.put('/api/admin/grading-rules', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const body = await c.req.json();
  const rules = body.rules;
  if (!Array.isArray(rules) || rules.length !== 5) return bad(c, 'Exactly five grading rules are required');
  const allowed = new Set(['A','B','C','D','F']);
  const statements: D1PreparedStatement[] = [];
  for (const rule of rules) {
    const grade = String(rule.grade).toUpperCase();
    const minimum = Number(rule.minimum);
    const maximum = Number(rule.maximum);
    if (!allowed.has(grade) || !Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum < 0 || maximum > 100 || minimum > maximum) {
      return bad(c, 'Invalid grading rule');
    }
    statements.push(c.env.DB.prepare(
      'UPDATE grading_rules SET minimum=?,maximum=?,updated_at=? WHERE grade=?'
    ).bind(minimum, maximum, nowIso(), grade));
  }
  await c.env.DB.batch(statements);
  await audit(c, auth.user!.id, 'UPDATE_GRADING_RULES', null, 'Updated grading boundaries');
  return json(c, { message: 'Grading rules updated' });
});

app.get('/api/admin/audit-logs', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const logs = await c.env.DB.prepare(
    `SELECT a.*,u.full_name AS admin_name
     FROM audit_logs a LEFT JOIN users u ON u.id=a.admin_id
     ORDER BY a.created_at DESC LIMIT 200`
  ).all();
  return json(c, { logs: logs.results });
});

app.get('/api/admin/degree-rules', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const rules = await c.env.DB.prepare('SELECT * FROM degree_classification_rules ORDER BY minimum_score DESC').all();
  return json(c, { rules: rules.results });
});

app.put('/api/admin/degree-rules', async (c) => {
  const auth = await requireApproved(c, 'ADMIN'); if (auth.error) return auth.error;
  const body = await c.req.json();
  if (!Array.isArray(body.rules)) return bad(c, 'Rules must be an array');
  await c.env.DB.prepare('DELETE FROM degree_classification_rules').run();
  for (const rule of body.rules) {
    const name = String(rule.classificationName ?? '').trim();
    const minimum = Number(rule.minimum);
    const maximum = Number(rule.maximum);
    const method = rule.weightingMethod === 'CREDIT_WEIGHTED' ? 'CREDIT_WEIGHTED' : 'AVERAGE';
    const programme = String(rule.applicableProgramme ?? '').trim() || null;
    if (!name || !Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum < 0 || maximum > 100 || minimum > maximum) {
      return bad(c, 'Invalid degree classification rule');
    }
    await c.env.DB.prepare(
      'INSERT INTO degree_classification_rules (id,classification_name,minimum_score,maximum_score,weighting_method,applicable_programme) VALUES (?,?,?,?,?,?)'
    ).bind(id(), name, minimum, maximum, method, programme).run();
  }
  await audit(c, auth.user!.id, 'UPDATE_DEGREE_RULES', null, 'Updated degree classification rules');
  return json(c, { message: 'Degree classification rules updated' });
});

app.notFound(async (c) => {
  if (c.req.path.startsWith('/api/')) return bad(c, 'Endpoint not found', 404);
  if (c.env.ASSETS) return c.env.ASSETS.fetch(c.req.raw);
  return c.text('Not found', 404);
});

export default app;
