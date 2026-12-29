import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { PrismaEmployeeRepository } from "../prismaRepository.js";
import { renderPosterHtml } from "../templateEngine.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, "..", "..", "preview");

export function parseArgs(argv: string[]): { employeeId: string } {
  const employeeId = argv[0];
  if (!employeeId || employeeId.startsWith("--")) {
    throw new Error("Usage: preview-employee <employeeId>");
  }
  return { employeeId };
}

/**
 * Renders a real employee's actual poster HTML to `preview/<employeeId>.html`
 * for visual inspection — e.g. to check a photo before it goes live, unlike
 * `npm run preview`'s fixed synthetic samples. Run with
 * `npm run preview:employee -- <employeeId>`.
 */
async function main() {
  const { employeeId } = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient();
  const repo = new PrismaEmployeeRepository(prisma);

  try {
    const employee = await repo.findById(employeeId);
    if (!employee) {
      throw new Error(`No employee found with id ${employeeId}`);
    }

    const html = renderPosterHtml(employee);
    mkdirSync(OUTPUT_DIR, { recursive: true });
    const outPath = join(OUTPUT_DIR, `${employeeId}.html`);
    writeFileSync(outPath, html, "utf-8");
    console.log(`Wrote ${outPath}`);
  } finally {
    await prisma.$disconnect();
  }
}

const isMainModule = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
