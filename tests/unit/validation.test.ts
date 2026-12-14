import { describe, expect, it } from "vitest";
import { isCollegeEmail } from "@/config/college";
import { collegeEmailSchema, emailSchema, reviewDecisionSchema } from "@/lib/validation/auth";

describe("college email", () => {
  it.each([
    "2203031050123@paruluniversity.ac.in",
    "  2203031050123@PARULUNIVERSITY.AC.IN ",
    "0000000000000@paruluniversity.ac.in",
  ])("accepts %s", (email) => {
    expect(collegeEmailSchema.safeParse(email).success).toBe(true);
    expect(isCollegeEmail(email)).toBe(true);
  });

  it.each([
    "220303105012@paruluniversity.ac.in", // 12 digits
    "22030310501234@paruluniversity.ac.in", // 14 digits
    "22030310501ab@paruluniversity.ac.in", // letters
    "2203031050123@paruluniversity.sc.in", // wrong domain
    "2203031050123@paruluniversity.ac.in.evil.com",
    "2203031050123@sub.paruluniversity.ac.in",
    "john@paruluniversity.ac.in",
    "2203031050123@gmail.com",
    "",
  ])("rejects %s", (email) => {
    expect(collegeEmailSchema.safeParse(email).success).toBe(false);
    expect(isCollegeEmail(email)).toBe(false);
  });

  it("normalizes to lower case", () => {
    expect(collegeEmailSchema.parse("2203031050123@ParulUniversity.ac.in")).toBe(
      "2203031050123@paruluniversity.ac.in",
    );
  });
});

describe("email", () => {
  it("trims and lower-cases", () => {
    expect(emailSchema.parse("  Asha.Patel@Gmail.com ")).toBe("asha.patel@gmail.com");
  });

  it.each(["", "not-an-email", "a@", "@b.com"])("rejects %s", (email) => {
    expect(emailSchema.safeParse(email).success).toBe(false);
  });
});

describe("review decision", () => {
  const requestId = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";

  it("approves without a note", () => {
    expect(reviewDecisionSchema.safeParse({ decision: "APPROVE", requestId }).success).toBe(true);
  });

  it("requires a reason to reject", () => {
    expect(reviewDecisionSchema.safeParse({ decision: "REJECT", requestId }).success).toBe(false);
    expect(
      reviewDecisionSchema.safeParse({ decision: "REJECT", requestId, note: "  no  " }).success,
    ).toBe(false);
    expect(
      reviewDecisionSchema.safeParse({ decision: "REJECT", requestId, note: "Not a graduate" })
        .success,
    ).toBe(true);
  });

  it("rejects unknown decisions and bad ids", () => {
    expect(reviewDecisionSchema.safeParse({ decision: "MAYBE", requestId }).success).toBe(false);
    expect(reviewDecisionSchema.safeParse({ decision: "APPROVE", requestId: "1" }).success).toBe(
      false,
    );
  });
});
