import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import type { EngineeringMetrics } from '@/lib/assessment'

export const projects = pgTable('flowverify_projects', {
  id: text('id').primaryKey(),
  ownerUserId: text('owner_user_id').notNull(),
  name: text('name').notNull(),
  repository: text('repository').notNull().default(''),
  methodology: text('methodology').notNull().default('Agile'),
  phase: text('phase').notNull().default('Development'),
  owner: text('owner').notNull().default(''),
  status: text('status').notNull().default('In progress'),
  metrics: jsonb('metrics').$type<EngineeringMetrics>().notNull(),
  findings: jsonb('findings').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export type ProjectRecord = typeof projects.$inferSelect
