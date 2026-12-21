/** College-specific settings. Shared by client and server code. */
export const COLLEGE = {
  name: "Parul University",
  emailDomain: "paruluniversity.ac.in",
  enrollmentNumberDigits: 13,
} as const;

/** e.g. 2203031050123@paruluniversity.ac.in */
export const COLLEGE_EMAIL_PATTERN = /^\d{13}@paruluniversity\.ac\.in$/;

export const COLLEGE_EMAIL_EXAMPLE = `2203031050123@${COLLEGE.emailDomain}`;

export function isCollegeEmail(email: string): boolean {
  return COLLEGE_EMAIL_PATTERN.test(email.trim().toLowerCase());
}

/** Branches offered in profile forms. Stored as text, so this list can change freely. */
export const BRANCHES = [
  "Computer Science and Engineering",
  "Information Technology",
  "Artificial Intelligence and Machine Learning",
  "Artificial Intelligence and Data Science",
  "Cyber Security",
  "Electronics and Communication Engineering",
  "Electrical Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Chemical Engineering",
  "Automobile Engineering",
  "Biotechnology",
  "Computer Applications (BCA / MCA)",
  "Management (BBA / MBA)",
  "Other",
] as const;

export type Branch = (typeof BRANCHES)[number];

/**
 * Time zone for entering and showing interview times. India has no daylight saving,
 * so the offset is fixed.
 */
export const TIME_ZONE = { id: "Asia/Kolkata", label: "IST", offset: "+05:30" } as const;
