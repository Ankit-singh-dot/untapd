import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

function createPrismaClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new Pool({
    // pg lets sslmode in the URL override the ssl option below, so it is removed.
    connectionString: url.replace(/[?&]sslmode=[^&]+/, ""),
    ssl: local ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 8000,
    max: local ? 1 : 10,
  });
  return new PrismaClient({ adapter: new PrismaPg(pool), log: ["error"] });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Shared in production too: pages and route handlers are bundled apart and would each open a pool.
globalForPrisma.prisma = prisma;
