import { expect, test } from "@playwright/test";
import pg from "pg";
import { E2E_INTERVIEW_ADMIN_EMAIL } from "../../playwright.config";
import { approvedAlumnus, expectAccessible, newStudent } from "./helpers";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://portal:portal@localhost:5433/alumni_portal_test";

/** A datetime-local value in IST, `days` from now at 10:00 or 16:00. */
function istSlot(days: number, hour: 10 | 16): string {
  const ist = new Date(Date.now() + days * 24 * 60 * 60 * 1000 + 5.5 * 60 * 60 * 1000);
  return `${ist.toISOString().slice(0, 10)}T${hour}:00`;
}

/** Moves the booked interview in this slot into the past, as if it had just been held. */
async function holdInterview(meetingUrl: string): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query(
      `UPDATE interview_slots SET starts_at = now() - interval '1 hour', ends_at = now() - interval '15 minutes'
       WHERE meeting_url = $1`,
      [meetingUrl],
    );
    expect(result.rowCount).toBe(1);
  } finally {
    await client.end();
  }
}

test("an alumnus offers times, a student books one, and gets feedback", async ({ browser }) => {
  // Signs up an alumnus, an admin and a student: slower than the default timeout allows.
  test.setTimeout(150_000);
  const company = `Hooli ${Date.now()}`;
  const meetFirst = `https://meet.example.com/first-${Date.now()}`;
  const meetSecond = `https://meet.example.com/second-${Date.now()}`;

  // The alumnus fills in their profile and turns on mock interviews.
  const alumnus = await approvedAlumnus(browser, E2E_INTERVIEW_ADMIN_EMAIL);
  await alumnus.goto("/profile");
  await alumnus.getByLabel("Full name").fill("Interview Alumnus");
  await alumnus.getByLabel("Branch").selectOption("Computer Science and Engineering");
  await alumnus.getByLabel("Graduation year").fill("2018");
  await alumnus.getByLabel("Current company").fill(company);
  await alumnus.getByLabel("Job title").fill("Staff Engineer");
  await alumnus.getByLabel("Open to mock interviews").check();
  await alumnus.getByRole("button", { name: "Save profile" }).click();
  await expect(alumnus.getByText("Profile saved.")).toBeVisible();

  // They add two times; a missing link is reported next to the field.
  await alumnus.goto("/interviews/slots");
  await expect(alumnus.getByRole("heading", { name: "Your interview times" })).toBeVisible();
  await alumnus.getByLabel("Start (IST)").fill(istSlot(2, 10));
  await alumnus.getByRole("button", { name: "Add time" }).click();
  await expect(alumnus.locator("#meetingUrl-error")).toContainText("Enter the meeting link");
  await expectAccessible(alumnus);

  await alumnus.getByLabel("Meeting link").fill(meetFirst);
  await alumnus.getByRole("button", { name: "Add time" }).click();
  await expect(alumnus.getByText("Time added.")).toBeVisible();
  await alumnus.getByLabel("Start (IST)").fill(istSlot(3, 16));
  await alumnus.getByLabel("Length").selectOption("30");
  await alumnus.getByLabel("Meeting link").fill(meetSecond);
  await alumnus.getByRole("button", { name: "Add time" }).click();
  const times = alumnus.getByRole("list", { name: "Your interview times" }).getByRole("listitem");
  await expect(times).toHaveCount(2);
  await expect(times.filter({ hasText: "Free" })).toHaveCount(2);
  await expectAccessible(alumnus);

  // The student finds the alumnus in the directory and opens the booking page.
  const student = await newStudent(browser);
  await student.getByLabel("Full name").fill("Interview Student");
  await student.getByLabel("Branch").selectOption("Information Technology");
  await student.getByLabel("Expected graduation year").fill(String(new Date().getFullYear() + 1));
  await student.getByRole("button", { name: "Save profile" }).click();
  await expect(student.getByText("Profile saved.")).toBeVisible();

  await student.goto(`/alumni?company=${encodeURIComponent(company)}`);
  await student.getByRole("link", { name: "Book a mock interview with Interview Alumnus" }).click();
  await expect(
    student.getByRole("heading", { name: "Book a mock interview with Interview Alumnus" }),
  ).toBeVisible();
  await expectAccessible(student);

  // Submitting without a time shows an error; then the first time is booked.
  await student.getByRole("button", { name: "Book interview" }).click();
  await expect(student.locator("#slotId-error")).toContainText("Choose a time");
  await student.getByRole("radio").first().check();
  await student.getByRole("radio", { name: "Behavioural" }).check();
  await student
    .getByLabel("What do you want to practise? (optional)")
    .fill("Telling the story of my final-year project.");
  await student.getByRole("button", { name: "Book interview" }).click();
  await expect(student).toHaveURL(/\/interviews\?booked=1/);
  await expect(student.getByText("Interview booked.")).toBeVisible();
  const booked = student
    .getByRole("listitem")
    .filter({ hasText: "Behavioural interview with Interview Alumnus" });
  await expect(booked.getByText("Booked", { exact: true })).toBeVisible();
  await expect(booked.getByRole("link", { name: new RegExp(meetFirst) })).toBeVisible();
  await expectAccessible(student);

  // The alumnus sees the booking on both pages.
  await alumnus.reload();
  await expect(times.filter({ hasText: "Interview Student" })).toHaveCount(1);
  await alumnus.goto("/interviews");
  const card = alumnus
    .getByRole("listitem")
    .filter({ hasText: "Behavioural interview with Interview Student" });
  await expect(card.getByText("Telling the story of my final-year project.")).toBeVisible();
  await expect(card.getByRole("button", { name: "Send feedback" })).toHaveCount(0);

  // After the interview, the alumnus leaves feedback.
  await holdInterview(meetFirst);
  await alumnus.reload();
  await expect(card.getByText("Needs feedback")).toBeVisible();
  await card.getByRole("button", { name: "Send feedback" }).click();
  await expect(card.getByText("Rate communication")).toBeVisible();
  await expectAccessible(alumnus);
  for (const [group, score] of [
    ["Communication", "4"],
    ["Problem solving", "3"],
    ["Technical depth", "5"],
  ] as const) {
    await card
      .getByRole("group", { name: new RegExp(group) })
      .getByRole("radio", { name: `${score} out of 5` })
      .check();
  }
  await card
    .getByLabel("Feedback for Interview Student")
    .fill("Good structure. Add numbers to show the impact of your project.");
  await card.getByRole("button", { name: "Send feedback" }).click();
  await expect(card.getByText("Feedback sent. The student has been told.")).toBeVisible();
  await expect(card.getByText("Completed", { exact: true })).toBeVisible();

  // The student reads it.
  await student.goto("/interviews");
  await expect(booked.getByText("Completed", { exact: true })).toBeVisible();
  await expect(
    booked.getByText("Good structure. Add numbers to show the impact of your project."),
  ).toBeVisible();
  await expect(booked.getByText("4 out of 5")).toBeVisible();
  await expectAccessible(student);

  // The student books the second time, then cancels it; it is free again for others.
  await student.goto(`/alumni?company=${encodeURIComponent(company)}`);
  await student.getByRole("link", { name: "Book a mock interview with Interview Alumnus" }).click();
  await student.getByRole("radio").first().check();
  await student.getByRole("button", { name: "Book interview" }).click();
  await expect(student).toHaveURL(/\/interviews\?booked=1/);
  const second = student
    .getByRole("listitem")
    .filter({ hasText: "Technical interview with Interview Alumnus" });
  await second
    .getByRole("button", { name: "Cancel Technical interview with Interview Alumnus" })
    .click();
  await second.getByLabel("Reason (optional)").fill("My exam was moved to that day.");
  await second.getByRole("button", { name: "Yes, cancel interview" }).click();
  await expect(second.getByText("Interview cancelled.", { exact: false })).toBeVisible();
  await expect(second.getByText("Cancelled by you")).toBeVisible();

  await alumnus.goto("/interviews/slots");
  await expect(times).toHaveCount(1);
  await expect(times.filter({ hasText: "Free" })).toHaveCount(1);

  // Each role is kept to its own pages.
  await student.goto("/interviews/slots");
  await expect(student).toHaveURL(/\/forbidden/);
  await alumnus.goto(`/interviews/book/${"0".repeat(8)}-0000-4000-8000-${"0".repeat(12)}`);
  await expect(alumnus).toHaveURL(/\/forbidden/);

  await student.context().close();
  await alumnus.context().close();
});
