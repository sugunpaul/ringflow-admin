import { ShieldAlert } from "lucide-react";
import { Checkbox } from "@/components/ui/form";
import { PERMISSIONS, SENSITIVE_PERMISSIONS, type Permission } from "@/lib/auth/permissions";

/**
 * Permission checkboxes grouped by area. Permissions the manager can't grant
 * are disabled; one the member already holds is kept via a hidden field so
 * saving never removes it by accident.
 */
export function PermissionPicker({ selected, grantable, idPrefix = "perm" }: { selected: readonly string[]; grantable: readonly Permission[]; idPrefix?: string }) {
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <fieldset key={group}>
          <legend className="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-navy/55 uppercase">
            {group}
            {group === "Administration" ? (
              <span className="inline-flex items-center gap-1 normal-case">
                <ShieldAlert aria-hidden className="size-3.5 text-amber-700" /> sensitive, off by default
              </span>
            ) : null}
          </legend>
          <div className="grid gap-1 sm:grid-cols-2">
            {PERMISSIONS.filter((p) => p.group === group).map((p) => {
              const canGrant = grantable.includes(p.key);
              const held = selected.includes(p.key);
              return (
                <div key={p.key}>
                  <Checkbox
                    id={`${idPrefix}-${p.key}`}
                    name="permissions"
                    value={p.key}
                    defaultChecked={held}
                    disabled={!canGrant}
                    label={p.label}
                    description={
                      !canGrant
                        ? SENSITIVE_PERMISSIONS.includes(p.key)
                          ? `${p.description} Only a Client Admin can change this.`
                          : `${p.description} You can't grant this.`
                        : p.description
                    }
                  />
                  {!canGrant && held ? <input type="hidden" name="permissions" value={p.key} /> : null}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
