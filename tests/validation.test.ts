import { describe, expect, it } from "vitest";
import {
  isValidCalendarDate,
  isValidEmail,
  isValidPhone,
  isValidTimezone,
  validateEmployeeInput,
  validateEmployeeUpdateInput,
} from "../src/validation.js";

describe("isValidCalendarDate", () => {
  it("accepts valid dates", () => {
    expect(isValidCalendarDate("2000-02-29")).toBe(true); // leap year
    expect(isValidCalendarDate("1990-01-31")).toBe(true);
  });

  it("rejects malformed or impossible dates", () => {
    expect(isValidCalendarDate("2001-02-29")).toBe(false); // not a leap year
    expect(isValidCalendarDate("2020-13-01")).toBe(false); // invalid month
    expect(isValidCalendarDate("2020-04-31")).toBe(false); // April has 30 days
    expect(isValidCalendarDate("not-a-date")).toBe(false);
    expect(isValidCalendarDate("")).toBe(false);
  });
});

describe("isValidTimezone", () => {
  it("accepts valid IANA timezones", () => {
    expect(isValidTimezone("America/New_York")).toBe(true);
    expect(isValidTimezone("Asia/Kolkata")).toBe(true);
    expect(isValidTimezone("UTC")).toBe(true);
  });

  it("rejects invalid timezones", () => {
    expect(isValidTimezone("Not/A_Timezone")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
  });
});

describe("isValidEmail", () => {
  it("accepts well-formed addresses", () => {
    expect(isValidEmail("ada@example.com")).toBe(true);
    expect(isValidEmail("ada.lovelace+hr@example.co.uk")).toBe(true);
  });

  it("rejects malformed addresses", () => {
    expect(isValidEmail("not-an-email")).toBe(false);
    expect(isValidEmail("missing-domain@")).toBe(false);
    expect(isValidEmail("@missing-local.com")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });
});

describe("isValidPhone", () => {
  it("accepts common phone formats", () => {
    expect(isValidPhone("+1 555-123-4567")).toBe(true);
    expect(isValidPhone("(555) 123 4567")).toBe(true);
    expect(isValidPhone("5551234567")).toBe(true);
  });

  it("rejects phone numbers that are too short or contain letters", () => {
    expect(isValidPhone("12345")).toBe(false);
    expect(isValidPhone("call-me-maybe")).toBe(false);
    expect(isValidPhone("")).toBe(false);
  });
});

describe("validateEmployeeInput", () => {
  it("passes for a fully valid input", () => {
    expect(
      validateEmployeeInput({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "Europe/London",
      })
    ).toEqual([]);
  });

  it("reports missing required fields", () => {
    const errors = validateEmployeeInput({});
    expect(errors).toContain("fullName is required");
    expect(errors).toContain("birthdate is required");
    expect(errors).toContain("timezone is required");
  });

  it("reports an invalid birthdate distinctly from a missing one", () => {
    const errors = validateEmployeeInput({
      fullName: "Grace Hopper",
      birthdate: "2020-02-30",
      timezone: "UTC",
    });
    expect(errors.some((e) => e.includes("not a valid calendar date"))).toBe(true);
  });

  it("reports an invalid timezone", () => {
    const errors = validateEmployeeInput({
      fullName: "Alan Turing",
      birthdate: "1912-06-23",
      timezone: "Nowhere/Land",
    });
    expect(errors.some((e) => e.includes("not a recognized IANA timezone"))).toBe(true);
  });

  it("reports an invalid email when one is provided", () => {
    const errors = validateEmployeeInput({
      fullName: "Ada Lovelace",
      birthdate: "1990-05-14",
      timezone: "UTC",
      email: "not-an-email",
    });
    expect(errors.some((e) => e.includes("not a valid email address"))).toBe(true);
  });

  it("reports an invalid phone number when one is provided", () => {
    const errors = validateEmployeeInput({
      fullName: "Ada Lovelace",
      birthdate: "1990-05-14",
      timezone: "UTC",
      phone: "abc",
    });
    expect(errors.some((e) => e.includes("not a valid phone number"))).toBe(true);
  });

  it("does not require email or phone at all", () => {
    expect(
      validateEmployeeInput({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "UTC",
      })
    ).toEqual([]);
  });
});

describe("validateEmployeeUpdateInput", () => {
  it("passes for an empty update (no fields being changed)", () => {
    expect(validateEmployeeUpdateInput({})).toEqual([]);
  });

  it("passes when only an unrelated field (e.g. department) is being changed", () => {
    expect(validateEmployeeUpdateInput({ department: "Engineering" })).toEqual([]);
  });

  it("rejects an explicitly empty fullName", () => {
    const errors = validateEmployeeUpdateInput({ fullName: "   " });
    expect(errors).toContain("fullName cannot be empty");
  });

  it("rejects an invalid birthdate when birthdate is being changed", () => {
    const errors = validateEmployeeUpdateInput({ birthdate: "2020-02-30" });
    expect(errors.some((e) => e.includes("not a valid calendar date"))).toBe(true);
  });

  it("rejects an invalid timezone when timezone is being changed", () => {
    const errors = validateEmployeeUpdateInput({ timezone: "Nowhere/Land" });
    expect(errors.some((e) => e.includes("not a recognized IANA timezone"))).toBe(true);
  });

  it("accepts a valid partial update touching multiple fields", () => {
    expect(validateEmployeeUpdateInput({ birthdate: "1990-05-14", timezone: "UTC" })).toEqual([]);
  });

  it("allows explicitly clearing photoUrl/department to null", () => {
    expect(validateEmployeeUpdateInput({ photoUrl: null, department: null })).toEqual([]);
  });

  it("rejects an invalid email when email is being changed", () => {
    const errors = validateEmployeeUpdateInput({ email: "not-an-email" });
    expect(errors.some((e) => e.includes("not a valid email address"))).toBe(true);
  });

  it("rejects an invalid phone when phone is being changed", () => {
    const errors = validateEmployeeUpdateInput({ phone: "abc" });
    expect(errors.some((e) => e.includes("not a valid phone number"))).toBe(true);
  });

  it("allows clearing email/phone to null", () => {
    expect(validateEmployeeUpdateInput({ email: null, phone: null })).toEqual([]);
  });
});
