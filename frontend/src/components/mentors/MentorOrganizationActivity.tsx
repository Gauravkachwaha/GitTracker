import { EmptyState } from "@/components/layout/EmptyState"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { OrganizationActivity } from "@/lib/mentor-workspace"

export function MentorOrganizationActivity({
  organizations,
}: {
  organizations: OrganizationActivity[]
}) {
  return (
    <section id="organizations" className="space-y-4">
      <h3 className="text-lg font-semibold">Organizations and repositories</h3>
      {organizations.length === 0 ? (
        <EmptyState
          title="No organizations yet"
          description="This student has no stored repository contributions."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Organization</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Repositories</TableHead>
              <TableHead>PRs</TableHead>
              <TableHead>Merged PRs</TableHead>
              <TableHead>Open PRs</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {organizations.map((organization) => (
              <TableRow key={organization.key}>
                <TableCell>{organization.name}</TableCell>
                <TableCell>
                  <Badge variant={organization.kind === "gsoc" ? "secondary" : "outline"}>
                    {organization.kind === "gsoc" ? "GSoC organisation" : "Other repository owner"}
                  </Badge>
                </TableCell>
                <TableCell className="tabular-nums">{organization.repositoryCount}</TableCell>
                <TableCell className="tabular-nums">{organization.pullRequestCount}</TableCell>
                <TableCell className="tabular-nums">{organization.mergedPullRequestCount}</TableCell>
                <TableCell className="tabular-nums">{organization.openPullRequestCount}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  )
}
