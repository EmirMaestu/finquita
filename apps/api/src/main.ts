import { PgBoss } from "pg-boss";
import { createApp, type JobQueue } from "./app";
import { createDb, databaseUrl } from "./db/client";
import { invoiceAiEnabled } from "./domain/invoiceScan";
import { EventHub } from "./lib/events";
import { log } from "./lib/log";

const port = Number(process.env.PORT ?? 3000);
const { db, sql } = createDb(databaseUrl());
const events = new EventHub();
await events.listen(sql);
// La API solo encola trabajos (factura por foto); los hace el worker.
let jobs: JobQueue | undefined;
if (invoiceAiEnabled()) {
  const boss = new PgBoss(databaseUrl());
  boss.on("error", (err) => log.error("pg-boss", { err: String(err) }));
  await boss.start();
  await boss.createQueue("invoice-scan");
  jobs = { send: (queue, data) => boss.send(queue, data) };
}
const app = createApp({ db, events, jobs });

log.info("api escuchando", { port });

export default { port, fetch: app.fetch, idleTimeout: 0 };
