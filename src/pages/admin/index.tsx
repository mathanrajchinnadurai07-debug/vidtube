import Head from 'next/head';
import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { useI18n } from '@/lib/i18n';
import { EmptyState, ErrorState } from '@/components/States';

interface ModerationItem {
  id: string;
  source: string;
  target_type: string;
  target_id: string;
  reason: string;
  risk_score: number | null;
  decision: string;
  created_at: string;
}

interface AuditLog {
  id: number;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  created_at: string;
}

export default function AdminDashboardPage() {
  const { t } = useI18n();
  const { profile, loading: authLoading, getIdToken } = useAuth();

  const [tab, setTab] = useState<'queue' | 'users' | 'audit'>('queue');
  const [items, setItems] = useState<ModerationItem[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [targetUid, setTargetUid] = useState('');
  const [userStatus, setUserStatus] = useState<'suspended' | 'banned' | 'active'>('suspended');
  const [statusReason, setStatusReason] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isStaff = profile?.role === 'moderator' || profile?.role === 'admin';

  const loadData = useCallback(async () => {
    if (!isStaff) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const headers = { Authorization: `Bearer ${token}` };
      const [qRes, aRes] = await Promise.all([
        fetch('/api/admin/moderation?decision=pending', { headers }),
        fetch('/api/admin/audit-logs', { headers }),
      ]);
      if (!qRes.ok || !aRes.ok) throw new Error('Failed to load moderation data');
      setItems(((await qRes.json()) as { items: ModerationItem[] }).items);
      setLogs(((await aRes.json()) as { logs: AuditLog[] }).logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [isStaff, getIdToken, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resolveItem = async (id: string, decision: 'approved' | 'age_restricted' | 'removed') => {
    const token = await getIdToken(true);
    if (!token) return;
    const res = await fetch(`/api/admin/moderation/${id}/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ decision, notes: `Resolved via Admin Dashboard (${decision})` }),
    });
    if (res.ok) {
      setItems((prev) => prev.filter((i) => i.id !== id));
      void loadData();
    }
  };

  const handleUserStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const token = await getIdToken(true);
    if (!token) return;
    const res = await fetch(`/api/admin/users/${encodeURIComponent(targetUid.trim())}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: userStatus, reason: statusReason.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatusMsg(`Updated user ${targetUid} to ${userStatus}.`);
      setTargetUid('');
      setStatusReason('');
      void loadData();
    } else {
      setStatusMsg(data.error || 'Action failed');
    }
  };

  if (authLoading) {
    return <div className="mx-auto max-w-5xl animate-pulse h-64 rounded-2xl bg-zinc-200 dark:bg-zinc-800" />;
  }

  if (!isStaff) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          title="Moderator / Admin access required"
          body="This area is restricted to authorized VidTube moderators and administrators."
        />
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>{`Safety & Admin — ${t('app.name')}`}</title>
      </Head>

      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-6 w-6 text-brand-600" aria-hidden="true" />
            <h1 className="text-2xl font-bold">Safety & Admin Dashboard</h1>
          </div>

          <div role="tablist" className="flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
            {(['queue', 'users', 'audit'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium capitalize ${
                  tab === k
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-950 dark:text-white'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {k === 'queue' ? `Queue (${items.length})` : k === 'users' ? 'Ban / Suspend' : 'Audit Log'}
              </button>
            ))}
          </div>
        </div>

        {error ? <ErrorState message={error} onRetry={() => void loadData()} /> : null}

        {loading ? (
          <div className="h-40 animate-pulse rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
        ) : tab === 'queue' ? (
          items.length === 0 ? (
            <EmptyState title="Moderation queue is clear" body="No pending AI flags, user reports, or copyright claims." />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold uppercase text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                        {item.source}
                      </span>
                      <span className="font-mono text-zinc-500">
                        {item.target_type}:{item.target_id.slice(0, 8)}
                      </span>
                      {item.risk_score !== null ? (
                        <span className="text-zinc-500">risk: {Number(item.risk_score).toFixed(2)}</span>
                      ) : null}
                    </div>
                    <p className="font-medium">{item.reason}</p>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void resolveItem(item.id, 'approved')}
                      className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      Approve
                    </button>
                    {item.target_type === 'video' ? (
                      <button
                        type="button"
                        onClick={() => void resolveItem(item.id, 'age_restricted')}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        Age Restrict (18+)
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void resolveItem(item.id, 'removed')}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                    >
                      Takedown / Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : tab === 'users' ? (
          <form
            onSubmit={(e) => void handleUserStatus(e)}
            className="max-w-lg space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="text-base font-bold">Account Enforcement (Admin Only)</h2>
            {statusMsg ? <p className="text-xs text-brand-600">{statusMsg}</p> : null}
            <div>
              <label htmlFor="uid" className="mb-1 block text-xs font-medium">User ID (Firebase UID)</label>
              <input
                id="uid"
                type="text"
                required
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>
            <div>
              <label htmlFor="st" className="mb-1 block text-xs font-medium">Status</label>
              <select
                id="st"
                value={userStatus}
                onChange={(e) => setUserStatus(e.target.value as 'suspended' | 'banned' | 'active')}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="suspended">Suspend</option>
                <option value="banned">Ban permanently</option>
                <option value="active">Reactivate</option>
              </select>
            </div>
            <div>
              <label htmlFor="reason" className="mb-1 block text-xs font-medium">Audit Reason</label>
              <input
                id="reason"
                type="text"
                required
                minLength={3}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>
            <button type="submit" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
              Apply Enforcement
            </button>
          </form>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 uppercase text-zinc-500 dark:bg-zinc-900">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-zinc-500">{new Date(l.created_at).toLocaleString()}</td>
                    <td className="px-4 py-2.5 font-mono">{l.actor_id ?? 'system'}</td>
                    <td className="px-4 py-2.5 font-semibold">{l.action}</td>
                    <td className="px-4 py-2.5 font-mono">{l.target_type}:{l.target_id.slice(0, 12)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
