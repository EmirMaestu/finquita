import { hashPassword } from "better-auth/crypto";
import { hashPin } from "../src/auth/pin";
import { createDb, databaseUrl } from "../src/db/client";
import { seed } from "../src/seed/seed";

const { db, sql } = createDb(databaseUrl(), { max: 1 });
try {
  // PIN apagado (por defecto) y contraseñas de ejemplo para Lucía, Tomás y Nico (README).
  await seed(db, { today: process.env.SEED_TODAY, hashPin, hashPassword });
  console.log(JSON.stringify({ level: "info", msg: "datos de ejemplo cargados" }));
} finally {
  await sql.end();
}
