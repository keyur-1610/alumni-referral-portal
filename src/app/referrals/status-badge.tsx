import type { ReferralStatus } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";

const STATUS = {
  PENDING: { label: "Waiting for reply", variant: "secondary" },
  ACCEPTED: { label: "Accepted", variant: "default" },
  DECLINED: { label: "Declined", variant: "outline" },
  REFERRED: { label: "Referred", variant: "default" },
  WITHDRAWN: { label: "Withdrawn", variant: "outline" },
  EXPIRED: { label: "Expired", variant: "outline" },
} as const satisfies Record<
  ReferralStatus,
  { label: string; variant: "default" | "secondary" | "outline" }
>;

export function ReferralStatusBadge({ status }: { status: ReferralStatus }) {
  const { label, variant } = STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}
