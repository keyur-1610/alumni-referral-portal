import { Badge } from "@/components/ui/badge";
import type { InterviewItem } from "@/server/interview";

/** Label for an interview, from the point of view of whoever is looking at it. */
export function InterviewStatusBadge({
  interview,
  viewer,
}: {
  interview: Pick<InterviewItem, "status" | "upcoming" | "awaitingOutcome" | "cancelledBy">;
  viewer: "STUDENT" | "ALUMNI";
}) {
  if (interview.upcoming) return <Badge>Booked</Badge>;
  if (interview.awaitingOutcome) {
    return (
      <Badge variant="secondary">
        {viewer === "ALUMNI" ? "Needs feedback" : "Waiting for feedback"}
      </Badge>
    );
  }
  switch (interview.status) {
    case "COMPLETED":
      return <Badge>Completed</Badge>;
    case "NO_SHOW":
      return <Badge variant="outline">No-show</Badge>;
    default:
      return (
        <Badge variant="outline">
          {interview.cancelledBy === viewer ? "Cancelled by you" : "Cancelled"}
        </Badge>
      );
  }
}
