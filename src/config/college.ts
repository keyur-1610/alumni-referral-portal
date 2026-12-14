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
