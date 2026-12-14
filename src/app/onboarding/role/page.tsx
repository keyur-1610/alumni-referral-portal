import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isCollegeEmail } from "@/config/college";
import { getCurrentUser } from "@/server/authz";
import { RoleForm } from "./role-form";

export const metadata = { title: "Choose your role" };

export default async function ChooseRolePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role) redirect("/dashboard");
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle className="text-xl">
          <h1>Welcome!</h1>
        </CardTitle>
        <CardDescription>Signed in as {user.email}</CardDescription>
      </CardHeader>
      <CardContent>
        <RoleForm canBeStudent={isCollegeEmail(user.email)} />
      </CardContent>
    </Card>
  );
}
