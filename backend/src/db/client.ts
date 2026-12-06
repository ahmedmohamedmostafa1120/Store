import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { env, isProd } from '../config/env.js';
import * as schema from './schema.js';

export const pool = mysql.createPool({
  uri: env.DATABASE_URL,
  connectionLimit: 20,
  waitForConnections: true,
  enableKeepAlive: true,
  timezone: 'Z',
  charset: 'utf8mb4_0900_ai_ci',
  // DECIMAL columns (sizes) come back as strings; we convert explicitly at the edges.
  decimalNumbers: false,
  // The local MySQL 8 container uses caching_sha2_password without TLS; allow RSA key exchange in dev only.
  allowPublicKeyRetrieval: !isProd,
});

// Pin every session to UTC so TIMESTAMP reads/writes and NOW() agree with the app's UTC Dates,
// regardless of the server's default time zone.
pool.pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

export const db = drizzle(pool, { schema, mode: 'default' });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
