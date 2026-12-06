import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getPostgresSslConfig } from "./postgresSsl";

const originalPgSsl = process.env.PGSSL;
const originalPgSslCa = process.env.PGSSL_CA;

afterEach(() => {
  if (originalPgSsl === undefined) delete process.env.PGSSL;
  else process.env.PGSSL = originalPgSsl;
  if (originalPgSslCa === undefined) delete process.env.PGSSL_CA;
  else process.env.PGSSL_CA = originalPgSslCa;
});

describe("PostgreSQL SSL config", () => {
  it("keeps certificate verification enabled when SSL is on", () => {
    process.env.PGSSL = "true";
    delete process.env.PGSSL_CA;

    expect(getPostgresSslConfig()).toEqual({ rejectUnauthorized: true });
  });

  it("loads the configured CA certificate", () => {
    const directory = mkdtempSync(join(tmpdir(), "postgres-ssl-"));
    const caPath = join(directory, "supabase-ca.crt");
    const certificate = "-----BEGIN CERTIFICATE-----\nexample\n-----END CERTIFICATE-----";
    writeFileSync(caPath, certificate);
    process.env.PGSSL = "true";
    process.env.PGSSL_CA = caPath;

    try {
      expect(getPostgresSslConfig()).toEqual({
        rejectUnauthorized: true,
        ca: readFileSync(caPath, "utf8"),
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("does not enable SSL when PGSSL is not true", () => {
    process.env.PGSSL = "false";

    expect(getPostgresSslConfig()).toBeUndefined();
  });
});
