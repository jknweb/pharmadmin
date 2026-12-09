"use client";

import { useState } from "react";
import { Copy, UserPlus } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, SkeletonRows } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { useAsync, unwrap } from "@/lib/hooks/use-async";
import { formatDate, formatDateTime, label, statusLabels } from "@/lib/format";
import { inviteMember } from "./actions";

type Member = {
  id: string;
  user_id: string;
  status: string;
  all_branches: boolean;
  created_at: string;
  roles: { code: string; name: string; rank: number } | null;
  membership_branches: { branch_id: string }[];
};
type Role = { id: string; code: string; name: string; description: string | null; rank: number };

export function StaffView() {
  const { pharmacyId, ws, canWrite } = useWorkspace();
  const toast = useToast();
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);

  const { data, error, loading, reload } = useAsync(async () => {
    const supabase = supabaseBrowser();
    const { data: claims } = await supabase.auth.getClaims();
    const [members, roles, invitations] = await Promise.all([
      supabase.from("memberships").select("id, user_id, status, all_branches, created_at, roles(code, name, rank), membership_branches(branch_id)").eq("pharmacy_id", pharmacyId).order("created_at"),
      supabase.from("roles").select("id, code, name, description, rank").is("pharmacy_id", null).order("rank"),
      supabase
        .from("pharmacy_invitations")
        .select("id, email, role_id, expires_at, created_at, accepted_at, revoked_at")
        .eq("pharmacy_id", pharmacyId)
        .is("accepted_at", null)
        .is("revoked_at", null)
        .order("created_at", { ascending: false }),
    ]);
    const rows = unwrap(members) as unknown as Member[];
    const profiles = rows.length ? await supabase.from("profiles").select("id, full_name, email, phone").in("id", rows.map((m) => m.user_id)) : { data: [] };
    return {
      me: claims?.claims?.sub as string | undefined,
      members: rows,
      roles: unwrap(roles) as Role[],
      invitations: invitations.data ?? [],
      profiles: new Map((profiles.data ?? []).map((p) => [p.id, p])),
    };
  }, [pharmacyId]);

  async function revoke(id: string) {
    if (!confirm("Révoquer cette invitation ? Le lien ne fonctionnera plus.")) return;
    const res = await supabaseBrowser().rpc("revoke_invitation", { p_invitation_id: id });
    if (res.error) return toast.error(res.error);
    toast.success("Invitation révoquée.");
    void reload();
  }

  const manage = canWrite("staff.manage");
  const roleName = (id: string) => data?.roles.find((r) => r.id === id)?.name ?? "";
  const branchNames = (m: Member) =>
    m.all_branches ? "Toutes les succursales" : m.membership_branches.map((b) => ws.branches.find((x) => x.id === b.branch_id)?.name).filter(Boolean).join(", ") || "Aucune succursale";

  return (
    <>
      <PageHeader
        title="Personnel"
        description="Chaque membre a un rôle et des succursales. Les droits sont vérifiés par le serveur à chaque action."
        actions={
          manage ? (
            <Button onClick={() => setInviting(true)}>
              <UserPlus aria-hidden className="size-4" /> Inviter
            </Button>
          ) : null
        }
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data ? <SkeletonRows /> : null}
      {data ? (
        <ul className="flex flex-col gap-2">
          {data.members.map((m) => {
            const p = data.profiles.get(m.user_id);
            return (
              <li key={m.id}>
                <Card className="flex flex-wrap items-center gap-3 text-sm">
                  <span aria-hidden className="grid size-10 place-items-center rounded-full bg-brand-100 font-semibold text-brand-800">
                    {(p?.full_name || p?.email || "?").slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {p?.full_name || p?.email || "Membre"} {m.user_id === data.me ? <span className="text-muted">(vous)</span> : null}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {p?.email} · {branchNames(m)}
                    </p>
                  </div>
                  <Badge tone="green">{m.roles?.name}</Badge>
                  {m.status !== "active" ? <Badge tone="red">{label(statusLabels, m.status)}</Badge> : null}
                  {manage && m.user_id !== data.me && m.roles?.code !== "owner" ? (
                    <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>
                      Modifier
                    </Button>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      ) : null}

      {data && data.invitations.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Invitations en attente</h2>
          {data.invitations.map((i) => (
            <Card key={i.id} className="flex flex-wrap items-center gap-3 text-sm">
              <div className="flex-1">
                <p className="font-medium">{i.email}</p>
                <p className="text-xs text-muted">
                  {roleName(i.role_id)} · envoyée le {formatDateTime(i.created_at)} · {new Date(i.expires_at) < new Date() ? "expirée" : `expire le ${formatDate(i.expires_at)}`}
                </p>
              </div>
              {manage ? (
                <Button size="sm" variant="ghost" onClick={() => revoke(i.id)}>
                  Révoquer
                </Button>
              ) : null}
            </Card>
          ))}
        </section>
      ) : null}
      {data && data.members.length === 0 ? <EmptyState title="Aucun membre" /> : null}

      {inviting && data ? (
        <InviteDialog
          roles={data.roles.filter((r) => r.code !== "owner")}
          onClose={() => setInviting(false)}
          onDone={() => void reload()}
        />
      ) : null}
      {editing && data ? (
        <MemberDialog
          member={editing}
          roles={data.roles.filter((r) => r.code !== "owner")}
          name={data.profiles.get(editing.user_id)?.full_name || data.profiles.get(editing.user_id)?.email || "Membre"}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      ) : null}
    </>
  );
}

function BranchChooser({ all, setAll, ids, setIds }: { all: boolean; setAll: (v: boolean) => void; ids: string[]; setIds: (v: string[]) => void }) {
  const { ws } = useWorkspace();
  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="mb-1 font-medium">Succursales accessibles</legend>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="size-5 accent-brand-700" /> Toutes, y compris les futures
      </label>
      {!all
        ? ws.branches.map((b) => (
            <label key={b.id} className="flex items-center gap-2 pl-4">
              <input
                type="checkbox"
                checked={ids.includes(b.id)}
                onChange={(e) => setIds(e.target.checked ? [...ids, b.id] : ids.filter((x) => x !== b.id))}
                className="size-5 accent-brand-700"
              />
              {b.name}
            </label>
          ))
        : null}
    </fieldset>
  );
}

function InviteDialog({ roles, onClose, onDone }: { roles: Role[]; onClose: () => void; onDone: () => void }) {
  const { pharmacyId, branchId } = useWorkspace();
  const toast = useToast();
  const [all, setAll] = useState(true);
  const [ids, setIds] = useState<string[]>([branchId]);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ link: string; emailed: boolean; note?: string } | null>(null);
  const [roleCode, setRoleCode] = useState(roles.find((r) => r.code === "cashier")?.code ?? roles[0]?.code ?? "");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email"));
    setSaving(true);
    const res = await inviteMember({ pharmacyId, email, roleCode, allBranches: all, branchIds: ids });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    setResult({ link: res.link, emailed: res.emailed, note: res.emailError });
    onDone();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Inviter un membre"
      footer={
        result ? (
          <Button onClick={onClose}>Terminé</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" form="invite-form" loading={saving} disabled={!all && ids.length === 0}>
              Envoyer l&apos;invitation
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="flex flex-col gap-3 text-sm">
          <p>{result.emailed ? "Invitation envoyée par email." : result.note}</p>
          <div className="flex gap-2">
            <Input readOnly value={result.link} onFocus={(e) => e.currentTarget.select()} aria-label="Lien d'invitation" />
            <Button
              variant="secondary"
              aria-label="Copier le lien"
              onClick={async () => {
                await navigator.clipboard.writeText(result.link);
                toast.success("Lien copié.");
              }}
            >
              <Copy aria-hidden className="size-4" />
            </Button>
          </div>
          <p className="text-xs text-muted">Le lien est valable 7 jours et ne fonctionne qu&apos;avec l&apos;adresse email invitée.</p>
        </div>
      ) : (
        <form id="invite-form" onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Email">
            <Input name="email" type="email" required inputMode="email" autoComplete="off" />
          </Field>
          <Field label="Rôle" hint={roles.find((r) => r.code === roleCode)?.description ?? undefined}>
            <Select value={roleCode} onChange={(e) => setRoleCode(e.target.value)}>
              {roles.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <BranchChooser all={all} setAll={setAll} ids={ids} setIds={setIds} />
        </form>
      )}
    </Modal>
  );
}

function MemberDialog({ member, roles, name, onClose, onSaved }: { member: Member; roles: Role[]; name: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [roleCode, setRoleCode] = useState(member.roles?.code ?? "cashier");
  const [status, setStatus] = useState(member.status);
  const [all, setAll] = useState(member.all_branches);
  const [ids, setIds] = useState(member.membership_branches.map((b) => b.branch_id));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const res = await supabaseBrowser().rpc("update_member", {
      p_membership_id: member.id,
      p_role_code: roleCode,
      p_status: status,
      p_all_branches: all,
      p_branch_ids: all ? undefined : ids,
    });
    setSaving(false);
    if (res.error) return toast.error(res.error);
    toast.success("Membre mis à jour.");
    onSaved();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={save} loading={saving} disabled={!all && ids.length === 0}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Rôle">
          <Select value={roleCode} onChange={(e) => setRoleCode(e.target.value)}>
            {roles.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Accès" hint="Un membre désactivé ne peut plus se connecter à cette pharmacie.">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Actif</option>
            <option value="disabled">Désactivé</option>
          </Select>
        </Field>
        <BranchChooser all={all} setAll={setAll} ids={ids} setIds={setIds} />
      </div>
    </Modal>
  );
}
