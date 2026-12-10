import { createServerFn } from "@tanstack/react-start";
import { sql } from "~/db";
import { getAuthState } from "~/auth";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AssignmentStatus = "requested" | "confirmed" | "declined";

export const ASSIGNMENT_STATUSES: AssignmentStatus[] = [
  "requested",
  "confirmed",
  "declined",
];

export interface EventVolunteerAssignment {
  id: string;
  event_id: string;
  volunteer_id: string;
  role_id: string;
  volunteer_name: string;
  volunteer_email: string | null;
  volunteer_phone: string | null;
  role_name: string;
  status: AssignmentStatus;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Helpers — every write is validated against the caller's church first
// ---------------------------------------------------------------------------

async function requireUser() {
  const { user } = await getAuthState();
  if (!user) throw new Error("Unauthorized");
  return user;
}

async function assertEventInChurch(eventId: string, churchId: string) {
  const rows = await sql.query(
    "SELECT id FROM events WHERE id = $1 AND church_id = $2",
    [eventId, churchId],
  );
  if (rows.length === 0) throw new Error("Event not found");
}

async function assertVolunteerInChurch(volunteerId: string, churchId: string) {
  const rows = await sql.query(
    "SELECT id FROM volunteers WHERE id = $1 AND church_id = $2",
    [volunteerId, churchId],
  );
  if (rows.length === 0) throw new Error("Volunteer not found");
}

async function assertRoleInChurch(roleId: string, churchId: string) {
  const rows = await sql.query(
    "SELECT id FROM volunteer_roles WHERE id = $1 AND (church_id = $2 OR is_default = true)",
    [roleId, churchId],
  );
  if (rows.length === 0) throw new Error("Role not found");
}

// ---------------------------------------------------------------------------
// getEventVolunteers — assignments for one event, with volunteer + role names
// ---------------------------------------------------------------------------

export const getEventVolunteers = createServerFn({ method: "GET" })
  .validator((d: unknown) => {
    const data = d as { eventId?: string };
    if (!data.eventId) throw new Error("Event ID is required");
    return { eventId: data.eventId };
  })
  .handler(async ({ data }) => {
    const user = await requireUser();

    const rows = await sql.query(
      `SELECT ev.id, ev.event_id, ev.volunteer_id, ev.role_id, ev.status,
              ev.created_at,
              v.name AS volunteer_name, v.email AS volunteer_email,
              v.phone AS volunteer_phone,
              vr.name AS role_name
       FROM event_volunteers ev
       JOIN events e ON e.id = ev.event_id
       JOIN volunteers v ON v.id = ev.volunteer_id
       JOIN volunteer_roles vr ON vr.id = ev.role_id
       WHERE ev.event_id = $1 AND e.church_id = $2
       ORDER BY vr.name ASC, v.name ASC`,
      [data.eventId, user.churchId],
    );

    return rows as EventVolunteerAssignment[];
  });

// ---------------------------------------------------------------------------
// assignVolunteerToRole — idempotent (UNIQUE event_id, volunteer_id, role_id)
// ---------------------------------------------------------------------------

export const assignVolunteerToRole = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const data = d as {
      eventId?: string;
      volunteerId?: string;
      roleId?: string;
      status?: string;
    };
    if (!data.eventId) throw new Error("Event ID is required");
    if (!data.volunteerId) throw new Error("Volunteer is required");
    if (!data.roleId) throw new Error("Role is required");
    const status: AssignmentStatus =
      data.status === "confirmed" || data.status === "declined"
        ? (data.status as AssignmentStatus)
        : "requested";
    return {
      eventId: data.eventId,
      volunteerId: data.volunteerId,
      roleId: data.roleId,
      status,
    };
  })
  .handler(async ({ data }) => {
    const user = await requireUser();

    await assertEventInChurch(data.eventId, user.churchId);
    await assertVolunteerInChurch(data.volunteerId, user.churchId);
    await assertRoleInChurch(data.roleId, user.churchId);

    await sql.query(
      `INSERT INTO event_volunteers (event_id, volunteer_id, role_id, status)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id, volunteer_id, role_id) DO NOTHING`,
      [data.eventId, data.volunteerId, data.roleId, data.status],
    );

    return { success: true };
  });

// ---------------------------------------------------------------------------
// updateAssignmentStatus — requested / confirmed / declined
// ---------------------------------------------------------------------------

export const updateAssignmentStatus = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const data = d as { assignmentId?: string; status?: string };
    if (!data.assignmentId) throw new Error("Assignment ID is required");
    if (!ASSIGNMENT_STATUSES.includes(data.status as AssignmentStatus)) {
      throw new Error("Status must be requested, confirmed or declined");
    }
    return {
      assignmentId: data.assignmentId,
      status: data.status as AssignmentStatus,
    };
  })
  .handler(async ({ data }) => {
    const user = await requireUser();

    const rows = await sql.query(
      `UPDATE event_volunteers ev
       SET status = $1, updated_at = now()
       FROM events e
       WHERE ev.id = $2 AND ev.event_id = e.id AND e.church_id = $3
       RETURNING ev.id`,
      [data.status, data.assignmentId, user.churchId],
    );
    if (rows.length === 0) throw new Error("Assignment not found");

    return { success: true };
  });

// ---------------------------------------------------------------------------
// removeAssignment
// ---------------------------------------------------------------------------

export const removeAssignment = createServerFn({ method: "POST" })
  .validator((d: unknown) => {
    const data = d as { assignmentId?: string };
    if (!data.assignmentId) throw new Error("Assignment ID is required");
    return { assignmentId: data.assignmentId };
  })
  .handler(async ({ data }) => {
    const user = await requireUser();

    const rows = await sql.query(
      `DELETE FROM event_volunteers ev
       USING events e
       WHERE ev.id = $1 AND ev.event_id = e.id AND e.church_id = $2
       RETURNING ev.id`,
      [data.assignmentId, user.churchId],
    );
    if (rows.length === 0) throw new Error("Assignment not found");

    return { success: true };
  });
