import type { Prisma } from "@prisma/client";

/** Drops undefined so a typed object can go into a JSON column. */
export const toJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
