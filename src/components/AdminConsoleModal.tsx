import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Shield,
  ShieldOff,
  Smartphone,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  EASYPAISA_NUMBER,
  PLAN_CATALOG,
  adminGrantPlanToUser,
  approveEasyPaisaRequestAsAdmin,
  banIpInFirestore,
  listAllPaymentRequestsForAdmin,
  listAllUsersForAdmin,
  listBannedIpsForAdmin,
  rejectEasyPaisaRequestAsAdmin,
  toIpKey,
  unbanIpInFirestore,
  type BannedIpDoc,
  type PaymentRequestDoc,
  type UserAccountDoc,
} from '../lib/firebase';

interface AdminConsoleModalProps {
  adminUser: User;
  currentAdminIp: string;
  onClose: () => void;
}

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  adminUser,
  currentAdminIp,
  onClose,
}) => {
  const [users, setUsers] = useState<UserAccountDoc[]>([]);
  const [bannedIps, setBannedIps] = useState<BannedIpDoc[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequestDoc[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [manualIp, setManualIp] = useState('');
  const [manualReason, setManualReason] = useState('Suspected phishing / abuse');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setError(null);
    setLoading(true);
    try {
      const [userList, banList, requestList] = await Promise.all([
        listAllUsersForAdmin(),
        listBannedIpsForAdmin(),
        listAllPaymentRequestsForAdmin(),
      ]);
      setUsers(userList);
      setBannedIps(banList);
      setPaymentRequests(requestList);

      const idToken = await adminUser.getIdToken();
      await fetch('/api/admin/sync-bans', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ ips: banList.map((b) => b.ipAddress) }),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load admin directory.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const bannedIpSet = useMemo(
    () => new Set(bannedIps.map((b) => b.ipAddress)),
    [bannedIps]
  );

  const pendingEasyPaisaCount = useMemo(
    () => paymentRequests.filter((r) => r.status === 'pending').length,
    [paymentRequests]
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.lastIp.toLowerCase().includes(q) ||
        (u.locationLabel || '').toLowerCase().includes(q) ||
        u.authProvider.toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

  const handleApproveEasyPaisa = async (reqDoc: PaymentRequestDoc) => {
    setError(null);
    setStatusNotice(null);
    setBusyKey(reqDoc.requestId);
    try {
      const updatedUser = await approveEasyPaisaRequestAsAdmin(reqDoc);
      const spec = PLAN_CATALOG[reqDoc.plan];
      setPaymentRequests((prev) =>
        prev.map((item) =>
          item.requestId === reqDoc.requestId
            ? { ...item, status: 'approved', reviewedBy: 'hushpixel7@gmail.com' }
            : item
        )
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === reqDoc.userId
            ? updatedUser ?? {
                ...u,
                plan: reqDoc.plan,
                creditsRemaining: spec.credits,
                creditsLimit: spec.credits,
              }
            : u
        )
      );
      setStatusNotice(
        `Approved EasyPaisa TID ${reqDoc.tid} — ${reqDoc.userEmail} now has ${spec.credits.toLocaleString()} credits on ${spec.name}.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to approve EasyPaisa transfer and grant credits.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleRejectEasyPaisa = async (requestId: string) => {
    setError(null);
    setStatusNotice(null);
    setBusyKey(requestId);
    try {
      await rejectEasyPaisaRequestAsAdmin(requestId);
      setPaymentRequests((prev) =>
        prev.map((item) =>
          item.requestId === requestId
            ? { ...item, status: 'rejected', reviewedBy: 'hushpixel7@gmail.com' }
            : item
        )
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reject EasyPaisa transfer.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleDirectGrantPlan = async (
    targetUser: UserAccountDoc,
    plan: 'starter' | 'pro' | 'none'
  ) => {
    setError(null);
    setStatusNotice(null);
    setBusyKey(`plan-${targetUser.uid}`);
    try {
      const updated = await adminGrantPlanToUser(targetUser, plan);
      setUsers((prev) =>
        prev.map((u) => (u.uid === targetUser.uid ? updated : u))
      );
      setStatusNotice(
        plan === 'none'
          ? `Reset ${targetUser.email} to Unpaid (0 credits).`
          : `Activated ${PLAN_CATALOG[plan].name} for ${targetUser.email} with ${PLAN_CATALOG[plan].credits.toLocaleString()} credits.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update user plan and credits.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleBanIp = async (
    ipAddress: string,
    reason: string,
    targetUid?: string
  ) => {
    const cleanIp = ipAddress.trim();
    if (!cleanIp || cleanIp === 'unknown') {
      setError('Cannot ban an unrecorded IP address.');
      return;
    }
    if (cleanIp === currentAdminIp) {
      setError(
        'Blocked safety check: you cannot ban your own current admin IP address.'
      );
      return;
    }
    setError(null);
    setBusyKey(cleanIp);
    try {
      const idToken = await adminUser.getIdToken();
      const res = await fetch('/api/admin/ban-ip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ ip: cleanIp }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to enforce IP ban on server.');
      }

      const created = await banIpInFirestore(cleanIp, reason, targetUid);
      setBannedIps((prev) => [
        created,
        ...prev.filter((b) => b.ipAddress !== cleanIp),
      ]);
      if (targetUid) {
        setUsers((prev) =>
          prev.map((u) => (u.uid === targetUid ? { ...u, isBanned: true } : u))
        );
      }
      setManualIp('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to ban IP address.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnbanIp = async (ipAddress: string, targetUid?: string) => {
    setError(null);
    setBusyKey(ipAddress);
    try {
      const idToken = await adminUser.getIdToken();
      const res = await fetch('/api/admin/unban-ip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ ip: ipAddress }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to remove IP ban.');
      }

      await unbanIpInFirestore(toIpKey(ipAddress), targetUid);
      setBannedIps((prev) => prev.filter((b) => b.ipAddress !== ipAddress));
      if (targetUid) {
        setUsers((prev) =>
          prev.map((u) => (u.uid === targetUid ? { ...u, isBanned: false } : u))
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unban IP address.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-console-title"
        className="w-full max-w-6xl gothic-surface rounded-xl overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#2b2235] flex items-center justify-between gap-4 bg-[#100d15]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className="w-4 h-4 text-[#e5c37a] shrink-0" />
            <div className="min-w-0">
              <h2
                id="admin-console-title"
                className="font-display text-base font-bold text-[#f3ede2] truncate"
              >
                HEY LABS Admin · Accounts, Plans, EasyPaisa &amp; IP Telemetry
              </h2>
              <p className="text-[11px] text-[#9b91a8] truncate">
                Admin: {adminUser.email} · Your IP: {currentAdminIp} · EasyPaisa:{' '}
                {EASYPAISA_NUMBER}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ede6d8] bg-[#1a1522] border border-[#3a2f47] hover:border-[#c9a25e] rounded-md transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin console"
              className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#9b91a8] hover:text-[#f3ede2] hover:bg-[#221b2b] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 max-h-[82vh] overflow-y-auto space-y-6">
          <div className="px-4 py-3 gothic-inset rounded-lg text-xs text-[#bdb4c7] leading-relaxed">
            <strong className="text-[#f3ede2] font-semibold">
              Security &amp; Verification Overview:
            </strong>{' '}
            Approve EasyPaisa transfers ({EASYPAISA_NUMBER}) or grant Starter (30,000 credits) / Pro (90 credits) directly below. Passwords are protected by Firebase cryptographic hashing and never stored in plain text, while account logins, real IP addresses, and user-consented location statuses update in real time.
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 bg-[#2a1216] border border-[#7f1d1d] rounded-lg flex items-center gap-2 text-xs text-[#fecaca]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-[#f87171]" />
              <span>{error}</span>
            </div>
          )}

          {statusNotice && (
            <div
              role="status"
              className="px-3.5 py-2.5 bg-[#0f241c] border border-[#1f5c44] rounded-lg flex items-center gap-2 text-xs text-[#a7f3d0]"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#34d399]" />
              <span>{statusNotice}</span>
            </div>
          )}

          {/* EasyPaisa Verification Queue */}
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#e5c37a]" />
                <h3 className="font-display text-sm font-semibold text-[#f3ede2]">
                  EasyPaisa Verification Queue ({EASYPAISA_NUMBER}) ·{' '}
                  {pendingEasyPaisaCount} Pending
                </h3>
              </div>
              <span className="text-[11px] text-[#9b91a8]">
                Verify TID inside EasyPaisa before activating
              </span>
            </div>

            {paymentRequests.length === 0 ? (
              <p className="text-xs text-[#9b91a8] px-3.5 py-3 gothic-inset rounded-lg">
                No EasyPaisa transfer submissions yet.
              </p>
            ) : (
              <div className="gothic-inset rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#15111c] border-b border-[#2b2235] text-[#9b91a8] font-medium">
                      <th className="py-2.5 px-3">User Email</th>
                      <th className="py-2.5 px-3">Plan &amp; Credits</th>
                      <th className="py-2.5 px-3">Sender Mobile</th>
                      <th className="py-2.5 px-3">EasyPaisa TID</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#221b2b]">
                    {paymentRequests.map((reqItem) => {
                      const isBusy = busyKey === reqItem.requestId;
                      return (
                        <tr key={reqItem.requestId} className="hover:bg-[#16121e]">
                          <td className="py-2.5 px-3 font-medium text-[#f3ede2]">
                            {reqItem.userEmail}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[#cfc5da] whitespace-nowrap capitalize">
                            {reqItem.plan} · ${reqItem.amountUsd} (
                            {reqItem.creditsGranted.toLocaleString()} cr)
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[#bdb4c7] whitespace-nowrap">
                            {reqItem.senderNumber}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[#e5c37a] whitespace-nowrap">
                            {reqItem.tid}
                          </td>
                          <td className="py-2.5 px-3 capitalize whitespace-nowrap">
                            <span
                              className={`font-medium ${
                                reqItem.status === 'approved'
                                  ? 'text-[#6ee7b7]'
                                  : reqItem.status === 'rejected'
                                    ? 'text-[#fca5a5]'
                                    : 'text-[#fcd34d]'
                              }`}
                            >
                              {reqItem.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {reqItem.status === 'pending' ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleApproveEasyPaisa(reqItem)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#0f5132] hover:bg-[#146c43] border border-[#1f7a4d] disabled:opacity-40 rounded-md transition-colors"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Check className="w-3 h-3" />
                                  )}
                                  <span>Approve &amp; Activate</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleRejectEasyPaisa(reqItem.requestId)
                                  }
                                  className="px-2.5 py-1 text-xs font-medium text-[#fecaca] bg-[#2a1216] hover:bg-[#3f181f] border border-[#7f1d1d] disabled:opacity-40 rounded-md transition-colors"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#7c718a]">
                                Reviewed by admin
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Users Directory with Direct Plan Activation & Real IP / Consented Location */}
          <div className="pt-4 border-t border-[#2b2235]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <h3 className="font-display text-sm font-semibold text-[#f3ede2]">
                Registered Logins, Real IPs &amp; Credit Controls ({users.length})
              </h3>
              <div className="relative w-full sm:w-80">
                <Search className="w-3.5 h-3.5 text-[#7c718a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by email, name, IP, location, or provider..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e]"
                />
              </div>
            </div>

            <div className="gothic-inset rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#15111c] border-b border-[#2b2235] text-[#9b91a8] font-medium">
                    <th className="py-2.5 px-3">Account Login</th>
                    <th className="py-2.5 px-3">Method</th>
                    <th className="py-2.5 px-3">Plan &amp; Credits</th>
                    <th className="py-2.5 px-3 text-right">Words</th>
                    <th className="py-2.5 px-3">Real IP</th>
                    <th className="py-2.5 px-3">Location Consent</th>
                    <th className="py-2.5 px-3 text-right">Activate / Security</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#221b2b]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#9b91a8]">
                        <Loader2 className="w-4 h-4 animate-spin inline mr-2 text-[#e5c37a]" />
                        Loading accounts...
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#9b91a8]">
                        No matching user accounts found.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const ipIsBanned = bannedIpSet.has(u.lastIp) || u.isBanned;
                      const isSelf = u.uid === adminUser.uid;
                      const isPlanBusy = busyKey === `plan-${u.uid}`;
                      const locPerm = u.locationPermission || 'prompt';
                      return (
                        <tr key={u.uid} className="hover:bg-[#16121e]">
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-[#f3ede2]">{u.email}</div>
                            <div className="text-[11px] text-[#9b91a8]">
                              {u.displayName}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[#cfc5da] whitespace-nowrap">
                            {u.authProvider === 'google.com'
                              ? 'Google'
                              : 'Email/Pass'}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            {u.plan === 'unlimited_free' ? (
                              <span className="text-[#6ee7b7] font-medium">
                                Unlimited Free
                              </span>
                            ) : u.plan === 'none' ? (
                              <span className="text-[#8a7f99]">Unpaid (0)</span>
                            ) : (
                              <span className="text-[#e5c37a]">
                                {u.plan} · {u.creditsRemaining.toLocaleString()} /{' '}
                                {u.creditsLimit.toLocaleString()}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#cfc5da]">
                            {(u.wordsUsed ?? 0).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                ipIsBanned ? 'text-[#fca5a5] font-semibold' : 'text-[#ede6d8]'
                              }
                            >
                              {u.lastIp && u.lastIp !== 'unknown' ? u.lastIp : '127.0.0.1'}
                            </span>
                            {ipIsBanned && (
                              <span className="ml-1.5 text-[11px] text-[#f87171] font-sans font-medium">
                                · Banned
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <MapPin
                                className={`w-3 h-3 shrink-0 ${
                                  locPerm === 'allowed'
                                    ? 'text-[#6ee7b7]'
                                    : locPerm === 'denied'
                                      ? 'text-[#fca5a5]'
                                      : 'text-[#9b91a8]'
                                }`}
                              />
                              <span
                                className={
                                  locPerm === 'allowed'
                                    ? 'text-[#6ee7b7]'
                                    : locPerm === 'denied'
                                      ? 'text-[#fca5a5]'
                                      : 'text-[#9b91a8]'
                                }
                              >
                                {u.locationLabel ||
                                  (locPerm === 'allowed'
                                    ? 'Allowed'
                                    : locPerm === 'denied'
                                      ? 'Denied'
                                      : 'Pending')}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            {isSelf ? (
                              <span className="text-[11px] text-[#9b91a8] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#6ee7b7]" />
                                Admin
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isPlanBusy}
                                  onClick={() => void handleDirectGrantPlan(u, 'starter')}
                                  className="px-2 py-1 text-[11px] font-medium text-[#ede6d8] bg-[#1d1726] hover:bg-[#2a2137] border border-[#3a2f47] disabled:opacity-40 rounded transition-colors"
                                >
                                  +Starter (30k)
                                </button>
                                <button
                                  type="button"
                                  disabled={isPlanBusy}
                                  onClick={() => void handleDirectGrantPlan(u, 'pro')}
                                  className="gothic-crimson-btn px-2 py-1 text-[11px] font-medium disabled:opacity-40 rounded"
                                >
                                  +Pro (90)
                                </button>
                                {u.plan !== 'none' && (
                                  <button
                                    type="button"
                                    disabled={isPlanBusy}
                                    onClick={() => void handleDirectGrantPlan(u, 'none')}
                                    className="px-2 py-1 text-[11px] font-medium text-[#9b91a8] hover:text-[#f3ede2] border border-[#342a40] rounded transition-colors"
                                  >
                                    Reset
                                  </button>
                                )}
                                {ipIsBanned ? (
                                  <button
                                    type="button"
                                    disabled={busyKey === u.lastIp}
                                    onClick={() => void handleUnbanIp(u.lastIp, u.uid)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#ede6d8] bg-[#1d1726] hover:bg-[#2a2137] border border-[#3a2f47] rounded transition-colors"
                                  >
                                    <ShieldOff className="w-3 h-3" />
                                    <span>Unban</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={
                                      busyKey === u.lastIp ||
                                      !u.lastIp ||
                                      u.lastIp === 'unknown'
                                    }
                                    onClick={() =>
                                      void handleBanIp(
                                        u.lastIp,
                                        `Banned account ${u.email} for phishing/abuse`,
                                        u.uid
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#fecaca] bg-[#2a1216] hover:bg-[#3f181f] border border-[#7f1d1d] disabled:opacity-40 rounded transition-colors"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>Ban IP</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Manual IP Ban Tool & Active Ban List */}
          <div className="pt-4 border-t border-[#2b2235]">
            <h3 className="font-display text-sm font-semibold text-[#f3ede2] mb-3">
              Banned IP Addresses ({bannedIps.length})
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleBanIp(manualIp, manualReason);
              }}
              className="flex flex-col sm:flex-row gap-2 mb-4"
            >
              <input
                type="text"
                value={manualIp}
                onChange={(e) => setManualIp(e.target.value)}
                placeholder="Enter IPv4 / IPv6 address to ban (e.g. 203.0.113.45)"
                className="sm:w-64 px-3 py-1.5 text-xs font-mono text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e]"
              />
              <input
                type="text"
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="Reason (e.g. Phishing attempt)"
                className="flex-1 px-3 py-1.5 text-xs text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e]"
              />
              <button
                type="submit"
                disabled={!manualIp.trim() || busyKey === manualIp.trim()}
                className="px-4 py-1.5 text-xs font-medium text-white bg-[#991b1b] hover:bg-[#b91c1c] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                Ban IP Address
              </button>
            </form>

            {bannedIps.length === 0 ? (
              <p className="text-xs text-[#9b91a8]">
                No IP addresses are currently banned.
              </p>
            ) : (
              <div className="gothic-inset rounded-lg divide-y divide-[#221b2b]">
                {bannedIps.map((b) => (
                  <div
                    key={b.ipKey}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-[#fca5a5] tabular-nums">
                        {b.ipAddress}
                      </span>
                      <span aria-hidden="true" className="mx-2 text-[#5c5169]">
                        ·
                      </span>
                      <span className="text-[#bdb4c7]">{b.reason}</span>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === b.ipAddress}
                      onClick={() => void handleUnbanIp(b.ipAddress)}
                      className="px-2.5 py-1 text-xs font-medium text-[#ede6d8] bg-[#1a1522] hover:bg-[#271f33] border border-[#3a2f47] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      Unban
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
