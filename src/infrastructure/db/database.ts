import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

/**
 * Executor de queries Drizzle. O mesmo tipo cobre a conexão raiz e o
 * contexto transacional repassado pelo Unit of Work.
 */
export type Database = NodePgDatabase<typeof schema>;
