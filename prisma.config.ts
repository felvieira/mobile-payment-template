import { defineConfig } from 'prisma/config'

// `prisma generate` roda no build sem banco, por isso a URL pode faltar aqui.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
})
