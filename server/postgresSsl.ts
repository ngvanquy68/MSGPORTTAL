import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function getPostgresSslConfig() {
  if (process.env.PGSSL !== "true") return undefined;

  const caPath = process.env.PGSSL_CA?.trim();
  return {
    rejectUnauthorized: true,
    ...(caPath ? { ca: readFileSync(resolve(caPath), "utf8") } : {}),
  };
}
