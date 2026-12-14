"use client";

import { DownloadIcon, FileTextIcon } from "lucide-react";
import { useActionState } from "react";
import { FieldError, FormMessage } from "@/components/form-message";
import { LocalTime } from "@/components/local-time";
import { SubmitButton } from "@/components/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initialFormState } from "@/lib/form-state";
import { resumeAction } from "./actions";

export type CurrentResume = { id: string; fileName: string; sizeBytes: number; createdAt: string };

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ResumeSection({ resume }: { resume: CurrentResume | null }) {
  const [state, action] = useActionState(resumeAction, initialFormState);
  const error = state.fieldErrors?.resume;

  return (
    <div className="space-y-4">
      <FormMessage state={error ? { status: "idle" } : state} />
      {resume ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
          <FileTextIcon className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{resume.fileName}</p>
            <p className="text-muted-foreground text-sm">
              {formatSize(resume.sizeBytes)} · uploaded <LocalTime iso={resume.createdAt} />
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/resumes/${resume.id}`} download>
                <DownloadIcon aria-hidden="true" />
                Download
              </a>
            </Button>
            <form
              action={action}
              onSubmit={(event) => {
                if (!window.confirm("Delete your resume? This cannot be undone.")) {
                  event.preventDefault();
                }
              }}
            >
              <input type="hidden" name="intent" value="delete" />
              <SubmitButton variant="ghost" size="sm" pendingText="Deleting…">
                Delete
              </SubmitButton>
            </form>
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">You have not uploaded a resume yet.</p>
      )}
      <form action={action} className="space-y-3" noValidate>
        <div className="space-y-2">
          <Label htmlFor="resume">{resume ? "Replace with a new PDF" : "Upload a PDF"}</Label>
          <Input
            id="resume"
            name="resume"
            type="file"
            accept="application/pdf,.pdf"
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "resume-error resume-hint" : "resume-hint"}
            className="h-auto py-1.5"
          />
          <p id="resume-hint" className="text-muted-foreground text-sm">
            PDF only, up to 5 MB. Only you and admins can see it until you send it with a referral
            request.
          </p>
          <FieldError id="resume-error" message={error} />
        </div>
        <SubmitButton variant={resume ? "outline" : "default"} pendingText="Uploading…">
          {resume ? "Replace resume" : "Upload resume"}
        </SubmitButton>
      </form>
    </div>
  );
}
