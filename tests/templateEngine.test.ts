import { describe, expect, it } from "vitest";
import { buildPosterContext, renderPosterHtml } from "../src/templateEngine.js";

describe("buildPosterContext", () => {
  it("maps a full employee record onto the template placeholders", () => {
    const context = buildPosterContext({
      fullName: "Ada Lovelace",
      photoUrl: "https://example.com/ada.jpg",
      department: "Engineering",
      birthdate: "1990-08-15",
    });
    expect(context).toMatchObject({
      EmployeeName: "Ada Lovelace",
      PhotoPlaceholder: "https://example.com/ada.jpg",
      Department: "Engineering",
      BirthDay: "15th",
      BirthMonth: "August",
    });
    expect(context.Background).toMatch(/^data:image\/png;base64,/);
  });

  it("omits Department from the context when null", () => {
    const context = buildPosterContext({
      fullName: "Ada Lovelace",
      photoUrl: "https://example.com/ada.jpg",
      department: null,
      birthdate: "1990-08-15",
    });
    expect(context.Department).toBeUndefined();
  });

  it("omits Department when it is an empty/whitespace string", () => {
    const context = buildPosterContext({
      fullName: "Ada Lovelace",
      photoUrl: null,
      department: "   ",
      birthdate: "1990-08-15",
    });
    expect(context.Department).toBeUndefined();
  });

  it("falls back to a generated avatar when photoUrl is missing", () => {
    const context = buildPosterContext({
      fullName: "Ada Lovelace",
      photoUrl: null,
      department: null,
      birthdate: "1990-08-15",
    });
    expect(context.PhotoPlaceholder).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it("formats BirthDay with the correct ordinal suffix", () => {
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-01-01" }).BirthDay).toBe("1st");
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-01-02" }).BirthDay).toBe("2nd");
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-01-03" }).BirthDay).toBe("3rd");
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-01-11" }).BirthDay).toBe("11th");
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-01-12" }).BirthDay).toBe("12th");
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-01-13" }).BirthDay).toBe("13th");
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-01-21" }).BirthDay).toBe("21st");
  });

  it("title-cases a plainly-lowercase name", () => {
    expect(buildPosterContext({ fullName: "lara", photoUrl: null, department: null, birthdate: "1990-01-01" }).EmployeeName).toBe("Lara");
    expect(buildPosterContext({ fullName: "abhith kumar m p", photoUrl: null, department: null, birthdate: "1990-01-01" }).EmployeeName).toBe(
      "Abhith Kumar M P"
    );
  });

  it("leaves an already-cased name untouched", () => {
    expect(buildPosterContext({ fullName: "Ada Lovelace", photoUrl: null, department: null, birthdate: "1990-01-01" }).EmployeeName).toBe(
      "Ada Lovelace"
    );
  });

  it("maps every month number to its name", () => {
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-02-14" }).BirthMonth).toBe("February");
    expect(buildPosterContext({ fullName: "A", photoUrl: null, department: null, birthdate: "1990-12-25" }).BirthMonth).toBe("December");
  });
});

describe("renderPosterHtml", () => {
  it("produces complete HTML with no leftover placeholders, given full data", () => {
    const html = renderPosterHtml({
      fullName: "Ada Lovelace",
      photoUrl: "https://example.com/ada.jpg",
      department: "Engineering",
      birthdate: "1990-08-15",
    });

    expect(html).toContain("Ada Lovelace");
    expect(html).toContain("https://example.com/ada.jpg");
    expect(html).toContain("15th");
    expect(html).toContain("August");
    expect(html).not.toMatch(/\{\{.*?\}\}/);
    expect(html).not.toContain("undefined");
    expect(html).not.toContain("null");
  });

  it("embeds a fallback avatar data URI when photoUrl is missing", () => {
    const html = renderPosterHtml({
      fullName: "Alan Turing",
      photoUrl: null,
      department: "Research",
      birthdate: "1912-06-23",
    });

    expect(html).toContain("data:image/svg+xml;base64,");
    expect(html).not.toContain('src=""');
  });

  it("embeds the Fidelitus background as a data URI", () => {
    const html = renderPosterHtml({
      fullName: "Alan Turing",
      photoUrl: null,
      department: null,
      birthdate: "1912-06-23",
    });

    expect(html).toContain("data:image/png;base64,");
  });

  it("HTML-escapes employee-controlled fields to prevent markup injection", () => {
    const html = renderPosterHtml({
      fullName: "<script>alert(1)</script>",
      photoUrl: "https://example.com/x.jpg",
      department: "<img src=x onerror=alert(1)>",
      birthdate: "1990-08-15",
    });

    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x onerror=alert(1)>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("is valid enough HTML to contain a single doctype and html root", () => {
    const html = renderPosterHtml({
      fullName: "Ada Lovelace",
      photoUrl: null,
      department: null,
      birthdate: "1990-08-15",
    });
    expect(html.trim().startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain("<html");
    expect(html).toContain("</html>");
  });
});
