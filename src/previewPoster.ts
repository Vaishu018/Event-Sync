import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PosterEmployeeInput, renderPosterHtml } from "./templateEngine.js";

/**
 * Generates sample poster HTML files for visual inspection, covering every
 * combination of "has photo / has fallback avatar" x "has department / no
 * department". Run with `npm run preview`.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, "..", "preview");

const samples: Record<string, PosterEmployeeInput> = {
  "with-photo-with-department": {
    fullName: "Ada Lovelace",
    photoUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
    department: "Engineering",
    birthdate: "1990-08-15",
  },
  "with-photo-no-department": {
    fullName: "Alan Turing",
    photoUrl: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&h=400&fit=crop",
    department: null,
    birthdate: "1912-06-23",
  },
  "no-photo-with-department": {
    fullName: "Grace Hopper",
    photoUrl: null,
    department: "US Navy / Research",
    birthdate: "1906-12-09",
  },
  "no-photo-no-department": {
    fullName: "Katherine Johnson",
    photoUrl: null,
    department: null,
    birthdate: "1918-08-26",
  },
};

mkdirSync(OUTPUT_DIR, { recursive: true });

for (const [name, employee] of Object.entries(samples)) {
  const html = renderPosterHtml(employee);
  const outPath = join(OUTPUT_DIR, `${name}.html`);
  writeFileSync(outPath, html, "utf-8");
  console.log(`Wrote ${outPath}`);
}
