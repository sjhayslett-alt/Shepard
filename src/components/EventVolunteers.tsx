import { useCallback, useEffect, useState } from "react";
import {
  getEventVolunteers,
  assignVolunteerToRole,
  updateAssignmentStatus,
  removeAssignment,
  type EventVolunteerAssignment,
  type AssignmentStatus,
} from "~/event-volunteers";
import { getVolunteers, getVolunteerRoles, type Volunteer, type VolunteerRole } from "~/volunteers";

const STATUS_STYLES: Record<AssignmentStatus, string> = {
  requested: "bg-amber-100 text-amber-800",
  confirmed: "bg-teal-100 text-teal-800",
  declined: "bg-red-100 text-red-700",
};

export function EventVolunteers({ eventId }: { eventId: string }) {
  const [assignments, setAssignments] = useState<EventVolunteerAssignment[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [roles, setRoles] = useState<VolunteerRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [volunteerId, setVolunteerId] = useState("");
  const [roleId, setRoleId] = useState("");

  const loadAssignments = useCallback(async () => {
    try {
      const rows = await getEventVolunteers({ data: { eventId } });
      setAssignments(rows);
    } catch (err: any) {
      setError(err.message || "Could not load volunteer assignments.");
    }
  }, [eventId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [rows, vols, roleList] = await Promise.all([
          getEventVolunteers({ data: { eventId } }),
          getVolunteers({ data: {} }),
          getVolunteerRoles(),
        ]);
        if (cancelled) return;
        setAssignments(rows);
        setVolunteers(vols as Volunteer[]);
        setRoles(roleList as VolunteerRole[]);
      } catch (err: any) {
        if (!cancelled) setError(err.message || "Could not load volunteer assignments.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const handleAssign = async () => {
    if (!volunteerId || !roleId) {
      setError("Pick a volunteer and a role first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await assignVolunteerToRole({ data: { eventId, volunteerId, roleId } });
      setVolunteerId("");
      setRoleId("");
      await loadAssignments();
    } catch (err: any) {
      setError(err.message || "Could not assign volunteer.");
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (assignmentId: string, status: AssignmentStatus) => {
    setBusy(true);
    setError("");
    try {
      await updateAssignmentStatus({ data: { assignmentId, status } });
      await loadAssignments();
    } catch (err: any) {
      setError(err.message || "Could not update status.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (assignmentId: string) => {
    if (!confirm("Remove this volunteer from the event?")) return;
    setBusy(true);
    setError("");
    try {
      await removeAssignment({ data: { assignmentId } });
      await loadAssignments();
    } catch (err: any) {
      setError(err.message || "Could not remove assignment.");
    } finally {
      setBusy(false);
    }
  };

  // Group by role name, preserving the server's ordering.
  const grouped: { roleName: string; rows: EventVolunteerAssignment[] }[] = [];
  for (const a of assignments) {
    const last = grouped[grouped.length - 1];
    if (last && last.roleName === a.role_name) last.rows.push(a);
    else grouped.push({ roleName: a.role_name, rows: [a] });
  }

  const noVolunteers = volunteers.length === 0;
  const noRoles = roles.length === 0;

  return (
    <section className="mt-8 rounded-2xl border border-warm-200/60 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-warm-900">Volunteer Assignments</h2>
          <p className="mt-1 text-sm text-warm-600">
            Assign people to roles on this event. Confirmed volunteers appear on the Command Center check-in roster.
          </p>
        </div>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
          {assignments.length} assigned
        </span>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* Add form */}
      {noVolunteers ? (
        <div className="mt-5 rounded-xl border border-dashed border-warm-300 bg-warm-50 px-4 py-4 text-sm text-warm-600">
          No volunteers yet — add volunteers on the Volunteers page first.
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-3 rounded-xl border border-warm-200 bg-warm-50 p-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-warm-500">Volunteer</label>
            <select
              value={volunteerId}
              onChange={(e) => setVolunteerId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-warm-300 bg-white px-3 py-2 text-sm text-warm-900"
            >
              <option value="">Select a volunteer…</option>
              {volunteers.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-warm-500">Role</label>
            <select
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-warm-300 bg-white px-3 py-2 text-sm text-warm-900"
              disabled={noRoles}
            >
              <option value="">Select a role…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <button
            onClick={handleAssign}
            disabled={busy || !volunteerId || !roleId}
            className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-teal-700 disabled:opacity-50"
          >
            {busy ? "Working…" : "Assign"}
          </button>
        </div>
      )}

      {/* Assignments grouped by role */}
      <div className="mt-6">
        {loading ? (
          <div className="flex justify-center py-6">
            <div className="h-6 w-6 animate-spin rounded-full border-4 border-teal-200 border-t-teal-600" />
          </div>
        ) : assignments.length === 0 ? (
          <div className="rounded-xl border border-warm-200 bg-white px-4 py-4 text-center text-sm text-warm-500">
            No volunteers assigned to this event yet.
          </div>
        ) : (
          <div className="space-y-4">
            {grouped.map((group) => (
              <div key={group.roleName} className="overflow-hidden rounded-xl border border-warm-200">
                <div className="border-b border-warm-100 bg-warm-50 px-4 py-2 text-xs font-bold uppercase tracking-wider text-warm-600">
                  {group.roleName}
                </div>
                <div className="divide-y divide-warm-100">
                  {group.rows.map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                      <span className="flex-1 text-sm font-medium text-warm-900">{a.volunteer_name}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[a.status]}`}>
                        {a.status}
                      </span>
                      <button
                        onClick={() => handleStatus(a.id, "confirmed")}
                        disabled={busy || a.status === "confirmed"}
                        className="rounded-lg border border-teal-200 px-2.5 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50 disabled:opacity-40"
                      >
                        Confirm
                      </button>
                      <button
                        onClick={() => handleStatus(a.id, "declined")}
                        disabled={busy || a.status === "declined"}
                        className="rounded-lg border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-700 transition hover:bg-amber-50 disabled:opacity-40"
                      >
                        Decline
                      </button>
                      <button
                        onClick={() => handleRemove(a.id)}
                        disabled={busy}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
