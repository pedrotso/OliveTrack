const assert = require("node:assert/strict");
const { test } = require("node:test");

test("serves API health and connects to migrated PostgreSQL", { timeout: 15_000 }, async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to a disposable PostgreSQL database with migrations applied.");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

  const { NestFactory } = require("@nestjs/core");
  const { AppModule } = require("../dist/app.module.js");
  const { PrismaService } = require("../dist/prisma/prisma.service.js");
  const app = await NestFactory.create(AppModule, { abortOnError: false, logger: false });
  t.after(() => app.close());

  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  const response = await fetch(new URL("/api/health", await app.getUrl()), { signal: AbortSignal.timeout(5_000) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });

  const prisma = app.get(PrismaService);
  const [database] = await prisma.$queryRaw`
    SELECT 1::integer AS connected,
           EXISTS (SELECT 1 FROM "_prisma_migrations"
                   WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS migrated
  `;
  assert.deepEqual(database, { connected: 1, migrated: true });
});
