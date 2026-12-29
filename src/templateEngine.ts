import Handlebars from "handlebars";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePhoto } from "./avatar.js";
import { Employee } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = join(__dirname, "..", "templates", "poster.html");
const BACKGROUND_PATH = join(__dirname, "..", "templates", "assets", "fidelitus-birthday-bg.png");

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export interface PosterTemplateContext {
  EmployeeName: string;
  PhotoPlaceholder: string;
  Background: string;
  BirthDay: string;
  BirthMonth: string;
  Department?: string;
}

export type PosterEmployeeInput = Pick<Employee, "fullName" | "photoUrl" | "department" | "birthdate">;

let compiledTemplate: HandlebarsTemplateDelegate<PosterTemplateContext> | null = null;
let backgroundDataUri: string | null = null;

function getCompiledTemplate(): HandlebarsTemplateDelegate<PosterTemplateContext> {
  if (!compiledTemplate) {
    const source = readFileSync(TEMPLATE_PATH, "utf-8");
    compiledTemplate = Handlebars.compile<PosterTemplateContext>(source);
  }
  return compiledTemplate;
}

/** The Fidelitus master template's background, inlined as a data URI so Playwright's `setContent` (not a real page navigation) can resolve it without a filesystem/URL lookup. */
function getBackgroundDataUri(): string {
  if (!backgroundDataUri) {
    const buffer = readFileSync(BACKGROUND_PATH);
    backgroundDataUri = `data:image/png;base64,${buffer.toString("base64")}`;
  }
  return backgroundDataUri;
}

// Matches a name that's letters/spaces/hyphens/apostrophes only, entirely
// lowercase — i.e. plausibly just typed in lowercase rather than deliberately
// stylized. Deliberately narrow: names already containing any uppercase
// letter are left untouched, and anything with digits/punctuation outside
// that set (including HTML-injection payloads) never matches, so it can't
// interfere with the escaping tests.
const ALL_LOWERCASE_NAME_PATTERN = /^[a-z]+(?:['-]?[a-z]+)*(?: [a-z]+(?:['-]?[a-z]+)*)*$/;

/** "lara" -> "Lara"; leaves already-cased names ("Ada Lovelace") and non-name strings untouched. */
function titleCaseIfPlainLowercase(name: string): string {
  if (!ALL_LOWERCASE_NAME_PATTERN.test(name)) return name;
  return name.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** "3" -> "3rd", "11" -> "11th", "21" -> "21st", etc. */
function ordinal(day: number): string {
  if (day >= 11 && day <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

/**
 * Maps an employee record onto the master template's placeholder names. Photo
 * defaults to a generated fallback avatar when missing; Department is omitted
 * entirely when absent so `{{#if Department}}` skips it. BirthDay/BirthMonth
 * are derived from birthdate (e.g. "1990-08-15" -> "15th" / "August") for the
 * Fidelitus template's day/month placeholders — the design has no birth-year
 * display, consistent with not disclosing age on the poster itself.
 */
export function buildPosterContext(employee: PosterEmployeeInput): PosterTemplateContext {
  const [, month, day] = employee.birthdate.split("-").map(Number) as [number, number, number];
  const context: PosterTemplateContext = {
    EmployeeName: titleCaseIfPlainLowercase(employee.fullName),
    PhotoPlaceholder: resolvePhoto(employee.fullName, employee.photoUrl),
    Background: getBackgroundDataUri(),
    BirthDay: ordinal(day),
    BirthMonth: MONTH_NAMES[month - 1] ?? "",
  };
  if (employee.department && employee.department.trim()) {
    context.Department = employee.department;
  }
  return context;
}

/** Renders the master poster template for a given employee, fully resolved HTML. */
export function renderPosterHtml(employee: PosterEmployeeInput): string {
  const template = getCompiledTemplate();
  return template(buildPosterContext(employee));
}
