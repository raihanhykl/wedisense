/**
 * Bring the employee list from HR (Excel) into the users table.
 *
 *   pnpm --filter api employees:import <list.xlsx> [--map <map.json>]            show what would change
 *   pnpm --filter api employees:import <list.xlsx> [--map <map.json>] --apply    change it
 *
 * The first sheet has the columns: Employee ID | Full Name | Job Position.
 *
 * An employee who is already in the database is UPDATED IN PLACE (name,
 * employee ID, job position), so their assets, history, login and roles stay
 * with them. Everyone else in the list is added as an employee without a
 * login. Employees missing from the list are reported and left alone.
 *
 * A row finds its employee by employee ID, then by the map, then by exact
 * name. The optional map covers names that are written differently:
 *
 *   { "match": { "<current employee ID>": "<employee ID in the list>" },
 *     "skip":  ["<employee ID in the list>"] }
 *
 * Skipped rows are neither matched nor added. Keep the list and the map out
 * of the repository: they are personal data.
 *
 * Runs in one transaction with an audit log per employee. Running it again
 * changes nothing.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import ExcelJS from 'exceljs';
import { PrismaClient, type Prisma } from '@prisma/client';
import { z } from 'zod';

const rowSchema = z.object({
  employeeId: z.string().min(1).max(50),
  name: z.string().min(1).max(255),
  jobPosition: z
    .string()
    .max(100)
    .transform((v) => v || null),
});
type Row = z.infer<typeof rowSchema>;

const mapSchema = z
  .object({
    match: z.record(z.string()).default({}),
    skip: z.array(z.string()).default([]),
  })
  .strict();

/** Trim, collapse spaces and drop invisible characters pasted from chat apps. */
const clean = (value: string) => value.replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim();
const key = (value: string) => clean(value).toLowerCase();

function duplicates(values: string[]): string[] {
  return [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
}

async function readList(path: string): Promise<Row[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('The workbook has no sheet');

  const header = [1, 2, 3].map((c) => key(sheet.getRow(1).getCell(c).text));
  if (header.join('|') !== 'employee id|full name|job position') {
    throw new Error(`Unexpected columns: ${header.join(' | ')}`);
  }
  const rows: Row[] = [];
  for (let n = 2; n <= sheet.rowCount; n += 1) {
    const [employeeId = '', name = '', jobPosition = ''] = [1, 2, 3].map((c) =>
      clean(sheet.getRow(n).getCell(c).text),
    );
    if (!employeeId && !name && !jobPosition) continue;
    const parsed = rowSchema.safeParse({ employeeId, name, jobPosition });
    if (!parsed.success) throw new Error(`Row ${n}: ${parsed.error.issues[0]?.message}`);
    rows.push(parsed.data);
  }
  const repeated = duplicates(rows.map((r) => key(r.employeeId)));
  if (repeated.length > 0) throw new Error(`Repeated employee IDs: ${repeated.join(', ')}`);
  return rows;
}

const prisma = new PrismaClient();

async function main() {
  // `pnpm run` starts in apps/api; paths are meant from where it was called.
  const from = process.env['INIT_CWD'] ?? process.cwd();
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    options: { map: { type: 'string' }, apply: { type: 'boolean', default: false } },
    allowPositionals: true,
  });
  const file = positionals[0];
  if (!file) throw new Error('Give the path of the Excel list');
  const { apply } = values;

  const list = await readList(resolve(from, file));
  const map = mapSchema.parse(
    values.map ? JSON.parse(readFileSync(resolve(from, values.map), 'utf8')) : {},
  );
  const listed = new Set(list.map((r) => r.employeeId));
  const unknown = [...Object.values(map.match), ...map.skip].filter((id) => !listed.has(id));
  if (unknown.length > 0) throw new Error(`In the map but not in the list: ${unknown.join(', ')}`);
  const mappedTwice = duplicates(Object.values(map.match));
  if (mappedTwice.length > 0) throw new Error(`Mapped twice: ${mappedTwice.join(', ')}`);

  await prisma.$transaction(
    async (tx) => {
      const actor = await tx.user.findFirst({
        where: { deletedAt: null, userRoles: { some: { role: { name: 'SUPER_ADMIN' } } } },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!actor) throw new Error('No SUPER_ADMIN user to record the change under');

      const employees = await tx.user.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, employeeId: true, jobPosition: true },
        orderBy: { name: 'asc' },
      });
      type Employee = (typeof employees)[number];
      const only = (found: Employee[], what: string): Employee | undefined => {
        if (found.length > 1) throw new Error(`${what} fits ${found.length} employees; use the map`);
        return found[0];
      };

      const taken = new Set<string>();
      const count = { updated: 0, same: 0, added: 0, skipped: 0 };
      for (const row of list) {
        const what = `${row.employeeId}  ${row.name}`;
        if (map.skip.includes(row.employeeId)) {
          count.skipped += 1;
          console.log(`-  ${what}: skipped`);
          continue;
        }
        const employee =
          only(employees.filter((e) => key(e.employeeId) === key(row.employeeId)), what) ??
          only(employees.filter((e) => map.match[e.employeeId] === row.employeeId), what) ??
          only(employees.filter((e) => key(e.name) === key(row.name)), what);

        if (!employee) {
          count.added += 1;
          console.log(`+  ${what}  (${row.jobPosition ?? 'no position'})`);
          if (!apply) continue;
          const created = await tx.user.create({
            data: row,
            select: { id: true, name: true, employeeId: true, jobPosition: true, status: true },
          });
          await tx.auditLog.create({
            data: {
              userId: actor.id,
              action: 'CREATE',
              resourceType: 'User',
              resourceId: created.id,
              newValues: created,
            },
          });
          continue;
        }

        if (taken.has(employee.id)) throw new Error(`${what}: that employee was already matched`);
        taken.add(employee.id);
        const changed = (['name', 'employeeId', 'jobPosition'] as const).filter(
          (field) => employee[field] !== row[field],
        );
        if (changed.length === 0) {
          count.same += 1;
          continue;
        }
        count.updated += 1;
        console.log(
          `~  ${employee.employeeId}  ${employee.name}  ->  ${what}  (${row.jobPosition ?? 'no position'})`,
        );
        if (!apply) continue;
        const pick = (source: Row) => Object.fromEntries(changed.map((f) => [f, source[f]]));
        await tx.user.update({ where: { id: employee.id }, data: pick(row) });
        await tx.auditLog.create({
          data: {
            userId: actor.id,
            action: 'UPDATE',
            resourceType: 'User',
            resourceId: employee.id,
            oldValues: pick(employee) as Prisma.InputJsonObject,
            newValues: pick(row) as Prisma.InputJsonObject,
          },
        });
      }

      const missing = employees.filter(({ id }) => !taken.has(id));
      for (const e of missing) {
        console.log(`?  ${e.employeeId}  ${e.name}: not in the list, left as it is`);
      }
      console.log(
        `\n${apply ? 'Done' : 'Nothing changed yet (add --apply)'}: ${count.updated} updated, ` +
          `${count.added} added, ${count.same} already right, ${count.skipped} skipped, ` +
          `${missing.length} not in the list`,
      );
    },
    { timeout: 60_000 },
  );
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
