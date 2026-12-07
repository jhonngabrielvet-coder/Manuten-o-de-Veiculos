-- Esquema do banco de dados (SQLite) - Sistema de Controle de Manutenção de Veículos
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vehicles (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    brand      TEXT NOT NULL,
    model      TEXT NOT NULL,
    year       INTEGER NOT NULL,
    plate      TEXT NOT NULL,
    mileage    INTEGER NOT NULL DEFAULT 0 CHECK (mileage >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, plate)
);

-- user_id NULL = tipo padrão do sistema, visível para todos os usuários
CREATE TABLE IF NOT EXISTS maintenance_types (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER REFERENCES users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    description     TEXT,
    interval_km     INTEGER NOT NULL DEFAULT 0 CHECK (interval_km >= 0),
    interval_months INTEGER NOT NULL DEFAULT 0 CHECK (interval_months >= 0)
);

CREATE TABLE IF NOT EXISTS maintenances (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    type_id    INTEGER NOT NULL REFERENCES maintenance_types(id),
    date       TEXT NOT NULL,
    mileage    INTEGER NOT NULL CHECK (mileage >= 0),
    cost       REAL NOT NULL DEFAULT 0 CHECK (cost >= 0),
    workshop   TEXT,
    notes      TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attachments (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    maintenance_id INTEGER NOT NULL REFERENCES maintenances(id) ON DELETE CASCADE,
    original_name  TEXT NOT NULL,
    stored_name    TEXT NOT NULL,
    mime_type      TEXT,
    size           INTEGER,
    created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS schedules (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id  INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    type_id     INTEGER NOT NULL REFERENCES maintenance_types(id),
    due_date    TEXT,
    due_mileage INTEGER CHECK (due_mileage IS NULL OR due_mileage > 0),
    status      TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status IN ('PENDENTE', 'CONCLUIDA')),
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK (due_date IS NOT NULL OR due_mileage IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_vehicles_user ON vehicles(user_id);
CREATE INDEX IF NOT EXISTS idx_maintenances_vehicle_date ON maintenances(vehicle_id, date);
CREATE INDEX IF NOT EXISTS idx_schedules_vehicle_status ON schedules(vehicle_id, status);
