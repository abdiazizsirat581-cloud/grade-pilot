CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  student_number TEXT,
  programme TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN','STUDENT')),
  status TEXT NOT NULL CHECK (status IN ('PENDING','APPROVED','DISABLED','REJECTED')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS semesters (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  semester_name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_semesters_user ON semesters(user_id);

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  semester_id TEXT NOT NULL,
  unit_code TEXT NOT NULL,
  unit_name TEXT NOT NULL,
  credit_hours REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_units_semester_code ON units(semester_id, unit_code);
CREATE INDEX IF NOT EXISTS idx_units_semester ON units(semester_id);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL UNIQUE,
  cat_mode TEXT NOT NULL CHECK (cat_mode IN ('MODE_A','MODE_B')),
  cat1_mark REAL NOT NULL,
  cat2_mark REAL NOT NULL,
  examination_mark REAL NOT NULL,
  normalized_cat_mark REAL NOT NULL,
  overall_mark REAL NOT NULL,
  grade TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grading_rules (
  id INTEGER PRIMARY KEY,
  grade TEXT NOT NULL,
  minimum REAL NOT NULL,
  maximum REAL NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

INSERT OR IGNORE INTO grading_rules (id, grade, minimum, maximum) VALUES
  (1,'A',70,100),(2,'B',60,69.999),(3,'C',50,59.999),
  (4,'D',40,49.999),(5,'F',0,39.999);

CREATE TABLE IF NOT EXISTS degree_classification_rules (
  id TEXT PRIMARY KEY,
  classification_name TEXT NOT NULL,
  minimum_score REAL NOT NULL,
  maximum_score REAL NOT NULL,
  weighting_method TEXT NOT NULL CHECK (weighting_method IN ('AVERAGE','CREDIT_WEIGHTED')),
  applicable_programme TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_user_id TEXT,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  FOREIGN KEY (admin_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
