import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const POOL_VERSION = 2;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaPoolVersion: number | undefined;
};

function createPrismaClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new Pool({
    // pg lets sslmode in the URL override the ssl option below, so it is removed.
    connectionString: url.replace(/[?&]sslmode=[^&]+/, ""),
    ssl: local ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 15_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5_000,
    max: local ? 1 : 10,
  });
  pool.on("error", (error) => {
    console.error("Postgres pool idle client error:", error.message);
  });
  return new PrismaClient({ adapter: new PrismaPg(pool), log: ["error"] });
}

export const prisma =
  globalForPrisma.prisma && globalForPrisma.prismaPoolVersion === POOL_VERSION
    ? globalForPrisma.prisma
    : createPrismaClient();

// Shared in production too: pages and route handlers are bundled apart and would each open a pool.
globalForPrisma.prisma = prisma;
globalForPrisma.prismaPoolVersion = POOL_VERSION;

export function isConnectionClosedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; message?: unknown; cause?: unknown };
  const code = typeof err.code === "string" ? err.code : "";
  const msg = typeof err.message === "string" ? err.message : "";
  if (code === "P1017" || code === "P1001" || code === "P1002" || code === "ECONNRESET" || code === "EPIPE") {
    return true;
  }
  if (/Server has closed the connection|ConnectionClosed|Connection terminated unexpectedly|ECONNRESET|socket hang up/i.test(msg)) {
    return true;
  }
  return err.cause ? isConnectionClosedError(err.cause) : false;
}

/** Retries a database read/write when an idle RDS/NAT connection was dropped before or during a long AI call. */
export async function withDbRetry<T>(work: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await work();
    } catch (error) {
      lastError = error;
      if (attempt === retries || !isConnectionClosedError(error)) throw error;
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
  }
  throw lastError;
}
