import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { guardPage } from "@/server/authz";
import { getMyProfile } from "@/server/profile";
import { ProfileForm, type ProfileFormValues } from "./profile-form";
import { ResumeSection } from "./resume-form";

export const metadata = { title: "Your profile" };

export default async function ProfilePage() {
  const user = await guardPage("STUDENT", "ALUMNI");
  const me = await getMyProfile(user);
  const role = user.role === "ALUMNI" ? "ALUMNI" : "STUDENT";
  const profile = role === "ALUMNI" ? me.alumniProfile : me.studentProfile;
  const resume = me.resumes[0];

  const saved: ProfileFormValues = {
    name: me.name ?? "",
    branch: profile?.branch ?? "",
    gradYear: profile ? String(profile.gradYear) : "",
    skills: profile?.skills.join(", ") ?? "",
    bio: profile?.bio ?? "",
    linkedinUrl: profile?.linkedinUrl ?? "",
  };
  if (me.studentProfile) saved.githubUrl = me.studentProfile.githubUrl ?? "";
  if (role === "ALUMNI") {
    saved.company = me.alumniProfile?.company ?? "";
    saved.jobTitle = me.alumniProfile?.jobTitle ?? "";
    saved.location = me.alumniProfile?.location ?? "";
    // New alumni start as open to referrals.
    saved.openToReferrals = (me.alumniProfile?.openToReferrals ?? true) ? "on" : "";
    saved.openToInterviews = me.alumniProfile?.openToInterviews ? "on" : "";
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Your profile</h1>
        <p className="text-muted-foreground">
          {profile
            ? role === "ALUMNI"
              ? "Students see this in the alumni directory once your account is verified."
              : "Alumni see this when you ask them for a referral."
            : "Tell us a bit about yourself to get started."}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Details</h2>
          </CardTitle>
          <CardDescription>Signed in as {me.email}</CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm role={role} saved={saved} />
        </CardContent>
      </Card>
      {role === "STUDENT" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Resume</h2>
            </CardTitle>
            <CardDescription>Alumni need it to refer you.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResumeSection
              resume={
                resume
                  ? {
                      id: resume.id,
                      fileName: resume.fileName,
                      sizeBytes: resume.sizeBytes,
                      createdAt: resume.createdAt.toISOString(),
                    }
                  : null
              }
            />
          </CardContent>
        </Card>
      ) : null}
      <p className="text-sm">
        <Link href="/dashboard" className="underline underline-offset-4">
          Back to dashboard
        </Link>
      </p>
    </div>
  );
}
