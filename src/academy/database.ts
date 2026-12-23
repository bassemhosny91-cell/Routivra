/** Connects the Academy to MySQL or MariaDB, and creates its tables the first time. */
import mysql from 'mysql2/promise';
import type { Db, Statement, Value } from './types.ts';

type Runner = Pick<mysql.Connection, 'execute'>;

const statement = (runner: () => Promise<Runner>, sql: string, values: Value[] = []): Statement => {
  const send = async () => (await (await runner()).execute(sql, values))[0];
  return {
    bind: (...next) => statement(runner, sql, next),
    first: async <T>() => ((await send()) as T[])[0] ?? null,
    all: async <T>() => ({ results: (await send()) as T[] }),
    run: async () => {
      const { affectedRows, insertId } = (await send()) as mysql.ResultSetHeader;
      return { changes: affectedRows, id: insertId };
    },
  };
};

/** True when a value that must be unique is already there. */
export const isDuplicate = (error: unknown) => (error as { code?: string }).code === 'ER_DUP_ENTRY';

/** `files` are the migrations: file name and SQL. Each runs once, in the order of their names. */
async function migrate(pool: mysql.Pool, files: Record<string, string>) {
  const connection = await pool.getConnection();
  try {
    // Two copies of the site may start together, so only one may work on the tables.
    const [[lock]] = await connection.query<mysql.RowDataPacket[]>(
      "SELECT GET_LOCK(CONCAT('routivra-tables-', DATABASE()), 30) AS ok",
    );
    if (!lock?.ok) throw new Error('The database is busy preparing its tables.');
    await connection.query(
      'CREATE TABLE IF NOT EXISTS migrations (name VARCHAR(100) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin',
    );
    const [done] = await connection.query<mysql.RowDataPacket[]>('SELECT name FROM migrations');
    for (const name of Object.keys(files).sort()) {
      if (done.some((row) => row.name === name)) continue;
      // Tables are saved at once. Rows are saved together with the note that this file is done.
      await connection.beginTransaction();
      for (const sql of files[name]!.split(/;\s*(?:\n|$)/)) {
        if (sql.replace(/^\s*--.*$/gm, '').trim()) await connection.query(sql);
      }
      await connection.query('INSERT INTO migrations (name) VALUES (?)', [name]);
      await connection.commit();
    }
  } finally {
    // Closing the connection also gives back the lock and undoes unfinished rows.
    connection.destroy();
  }
}

export function openDatabase(url: string, files: Record<string, string>): Db & { close(): Promise<void> } {
  const pool = mysql.createPool({ uri: url, connectionLimit: 5, charset: 'utf8mb4_bin' });
  // Refuse values that do not fit instead of shortening them.
  pool.on('connection', (connection) => {
    connection.query("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION'");
  });
  let prepared: Promise<unknown> | undefined;
  const ready = async () => {
    prepared ??= migrate(pool, files);
    try {
      await prepared;
    } catch (error) {
      prepared = undefined; // Try again on the next visit.
      throw error;
    }
    return pool;
  };
  return {
    prepare: (sql) => statement(ready, sql),
    async transaction(work) {
      const connection = await (await ready()).getConnection();
      try {
        await connection.beginTransaction();
        const result = await work({ prepare: (sql) => statement(async () => connection, sql) });
        await connection.commit();
        connection.release();
        return result;
      } catch (error) {
        connection.destroy();
        throw error;
      }
    },
    close: () => pool.end(),
  };
}
