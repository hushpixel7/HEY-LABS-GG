import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Smartphone,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  EASYPAISA_NUMBER,
  PLAN_CATALOG,
  activateCardSubscriptionPlan,
  listMyPaymentRequests,
  submitEasyPaisaRequest,
  type PaymentRequestDoc,
  type UserAccountDoc,
} from '../lib/firebase';

interface PlansModalProps {
  user: User;
  account: UserAccountDoc | null;
  onClose: () => void;
  onAccountUpdated: (next: UserAccountDoc, message?: string) => void;
}

interface PaymentConfigResponse {
  cardEnabled: boolean;
  easypaisaNumber: string;
  easypaisaAccountTitle: string;
  pkrEstimates: {
    starter: number;
    pro: number;
  };
}

function formatCardInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function isValidExpiry(mmYy: string): boolean {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(mmYy.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

export const PlansModal: React.FC<PlansModalProps> = ({
  user,
  account,
  onClose,
  onAccountUpdated,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<'starter' | 'pro'>(
    account?.plan === 'pro' ? 'pro' : 'starter'
  );
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'easypaisa'>('card');

  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigResponse>({
    cardEnabled: true,
    easypaisaNumber: EASYPAISA_NUMBER,
    easypaisaAccountTitle: 'HEY LABS',
    pkrEstimates: { starter: 280, pro: 3350 },
  });

  // Card form state
  const [cardHolder, setCardHolder] = useState(
    user.displayName || account?.displayName || ''
  );
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [submittingCard, setSubmittingCard] = useState(false);

  // EasyPaisa (Pakistan) state
  const [senderNumber, setSenderNumber] = useState('');
  const [tid, setTid] = useState('');
  const [submittingEasyPaisa, setSubmittingEasyPaisa] = useState(false);
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [myRequests, setMyRequests] = useState<PaymentRequestDoc[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [cfgRes, reqList] = await Promise.all([
          fetch('/api/payments/config'),
          listMyPaymentRequests(user.uid).catch(() => [] as PaymentRequestDoc[]),
        ]);
        if (cfgRes.ok && active) {
          const cfg = (await cfgRes.json()) as PaymentConfigResponse;
          setPaymentConfig(cfg);
        }
        if (active) {
          setMyRequests(reqList);
        }
      } catch {
        // Fallback defaults already active
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [user.uid]);

  const handleCopyEasyPaisa = async () => {
    try {
      await navigator.clipboard.writeText(paymentConfig.easypaisaNumber);
      setCopiedNumber(true);
      window.setTimeout(() => setCopiedNumber(false), 1800);
    } catch {
      setError(`Copy this EasyPaisa number manually: ${paymentConfig.easypaisaNumber}`);
    }
  };

  const handleCardCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) {
      setError('Enter a valid 13–19 digit debit or credit card number.');
      return;
    }
    if (!isValidExpiry(expiry)) {
      setError('Enter a valid non-expired expiry date in MM/YY format.');
      return;
    }
    if (!/^\d{3,4}$/.test(cvv.trim())) {
      setError('Enter a valid 3 or 4 digit CVV security code.');
      return;
    }

    setError(null);
    setSuccessMessage(null);
    setSubmittingCard(true);

    try {
      const last4 = digits.slice(-4);
      const updated = await activateCardSubscriptionPlan(
        user,
        selectedPlan,
        last4
      );
      const spec = PLAN_CATALOG[selectedPlan];
      onAccountUpdated(
        updated,
        `${spec.name} plan activated (${spec.credits.toLocaleString()} monthly credits added, card ending in ${last4}).`
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to process card payment and activate plan.'
      );
    } finally {
      setSubmittingCard(false);
    }
  };

  const handleSubmitEasyPaisa = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSender = senderNumber.trim();
    const digitsOnly = cleanSender.replace(/\D/g, '');
    const cleanTid = tid.trim();

    if (digitsOnly.length < 7 || cleanSender.length > 24) {
      setError(
        'Enter the Pakistan mobile number you sent the EasyPaisa transfer from (e.g. 03XX-XXXXXXX).'
      );
      return;
    }
    if (cleanTid.length < 4 || cleanTid.length > 80) {
      setError(
        'Enter your valid EasyPaisa Transaction ID / TID (at least 4 characters).'
      );
      return;
    }

    setError(null);
    setSuccessMessage(null);
    setSubmittingEasyPaisa(true);

    try {
      const created = await submitEasyPaisaRequest(
        user,
        selectedPlan,
        cleanSender,
        cleanTid
      );
      setMyRequests((prev) => [created, ...prev]);
      setSenderNumber('');
      setTid('');
      setSuccessMessage(
        `EasyPaisa transfer submitted (TID: ${created.tid}). Once ${paymentConfig.easypaisaNumber} is confirmed by the admin, your ${PLAN_CATALOG[selectedPlan].name} credits (${PLAN_CATALOG[selectedPlan].credits.toLocaleString()}) will be activated.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit EasyPaisa verification request.'
      );
    } finally {
      setSubmittingEasyPaisa(false);
    }
  };

  const selectedSpec = PLAN_CATALOG[selectedPlan];
  const selectedPkrEstimate = paymentConfig.pkrEstimates[selectedPlan];
  const displayEmail = account?.email || user.email || 'Signed-in user';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plans-modal-title"
        className="w-full max-w-2xl gothic-surface rounded-xl overflow-hidden my-auto"
      >
        <div className="px-6 py-4 border-b border-[#2b2235] flex items-center justify-between bg-[#100d15]">
          <div>
            <h2
              id="plans-modal-title"
              className="font-display text-xl font-bold text-[#f3ede2]"
            >
              Manage Plan &amp; Payment Method
            </h2>
            <p className="text-xs text-[#9b91a8] mt-0.5">
              Signed in as {displayEmail}
              {account && account.plan !== 'none'
                ? ` · Active: ${account.plan} (${account.creditsRemaining.toLocaleString()} credits left)`
                : ' · Choose a monthly plan below'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plans window"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#9b91a8] hover:text-[#f3ede2] hover:bg-[#221b2b] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[82vh] overflow-y-auto space-y-6">
          {/* Plan Comparison Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(['starter', 'pro'] as const).map((planKey) => {
              const plan = PLAN_CATALOG[planKey];
              const isSelected = selectedPlan === planKey;
              const isCurrent = account?.plan === planKey;
              return (
                <div
                  key={plan.id}
                  className={`rounded-xl p-5 flex flex-col justify-between transition-colors ${
                    isSelected
                      ? 'gothic-card-3d border-[#c9a25e]'
                      : 'gothic-inset border-[#2b2235]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-lg font-bold text-[#f3ede2]">
                        {plan.name}
                      </span>
                      {isCurrent && (
                        <span className="text-xs font-medium text-[#6ee7b7]">
                          Current Plan
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#9b91a8] mt-0.5">{plan.audience}</p>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="font-display text-3xl font-bold tabular-nums text-[#e5c37a]">
                        {plan.priceLabel}
                      </span>
                      <span className="text-xs text-[#9b91a8]">
                        / mo · ~PKR {paymentConfig.pkrEstimates[planKey].toLocaleString()}
                      </span>
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-[#cfc5da] border-t border-[#261f30] pt-4">
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-[#c9a25e] shrink-0" />
                        <span className="font-medium tabular-nums">
                          {plan.creditsLabel}
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-[#c9a25e] shrink-0" />
                        <span>{plan.unitLabel}</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-[#c9a25e] shrink-0" />
                        <span>All 27 HEY LABS voices + AI Auto-Tagging + WAV export</span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlan(planKey);
                      setError(null);
                      setSuccessMessage(null);
                    }}
                    className={`mt-5 w-full py-2 px-4 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'gothic-crimson-btn'
                        : 'bg-[#1a1522] border border-[#3a2f47] text-[#ede6d8] hover:border-[#c9a25e]'
                    }`}
                  >
                    {isSelected
                      ? `Selected ${plan.name}`
                      : isCurrent
                        ? `Renew ${plan.name} (${plan.priceLabel})`
                        : `Select ${plan.name} (${plan.priceLabel})`}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Payment Method Section */}
          <div className="pt-5 border-t border-[#2b2235] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#f3ede2]">
                Checkout — {selectedSpec.name} ({selectedSpec.priceLabel}/mo · ~PKR{' '}
                {selectedPkrEstimate.toLocaleString()})
              </span>

              <div className="inline-flex items-center gap-1 p-1 gothic-inset rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('card');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    paymentMethod === 'card'
                      ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                      : 'text-[#9b91a8] hover:text-[#ede6d8]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 text-[#c9a25e]" />
                  <span>Credit / Debit Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('easypaisa');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    paymentMethod === 'easypaisa'
                      ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                      : 'text-[#9b91a8] hover:text-[#ede6d8]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 text-[#6ee7b7]" />
                  <span>EasyPaisa (Pakistan)</span>
                </button>
              </div>
            </div>

            {paymentMethod === 'card' ? (
              <form
                onSubmit={handleCardCheckout}
                className="p-4 gothic-inset rounded-xl space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-12">
                    <label className="block text-xs font-medium text-[#cfc5da] mb-1">
                      Cardholder Name
                    </label>
                    <input
                      type="text"
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      placeholder="Full name on card"
                      className="w-full px-3 py-2 text-sm text-[#f3ede2] placeholder:text-[#665c73] bg-[#14101a] border border-[#342a40] rounded-lg focus:outline-none focus:border-[#c9a25e]"
                    />
                  </div>

                  <div className="sm:col-span-6">
                    <label className="block text-xs font-medium text-[#cfc5da] mb-1">
                      Card Number
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardInput(e.target.value))}
                      placeholder="4242 4242 4242 4242"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#f3ede2] placeholder:text-[#665c73] bg-[#14101a] border border-[#342a40] rounded-lg focus:outline-none focus:border-[#c9a25e]"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#cfc5da] mb-1">
                      Expiry Date
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-exp"
                      required
                      value={expiry}
                      onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                      placeholder="MM/YY"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#f3ede2] placeholder:text-[#665c73] bg-[#14101a] border border-[#342a40] rounded-lg focus:outline-none focus:border-[#c9a25e]"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-medium text-[#cfc5da] mb-1">
                      CVV
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      maxLength={4}
                      required
                      value={cvv}
                      onChange={(e) =>
                        setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="123"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#f3ede2] placeholder:text-[#665c73] bg-[#14101a] border border-[#342a40] rounded-lg focus:outline-none focus:border-[#c9a25e]"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-[11px] text-[#9b91a8]">
                    Only the last 4 card digits are saved on your receipt. Credits activate immediately.
                  </p>
                  <button
                    type="submit"
                    disabled={submittingCard}
                    className="gothic-crimson-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-medium disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {submittingCard ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Activating Plan...</span>
                      </>
                    ) : (
                      <span>
                        Buy {selectedSpec.name} ({selectedSpec.priceLabel}/mo)
                      </span>
                    )}
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={handleSubmitEasyPaisa}
                className="p-4 gothic-inset rounded-xl space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#261f30]">
                  <div>
                    <div className="text-[11px] text-[#9b91a8] font-medium">
                      Pakistan EasyPaisa — Send Payment To
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="font-mono text-lg font-bold tabular-nums text-[#e5c37a]">
                        {paymentConfig.easypaisaNumber}
                      </span>
                      <span className="text-xs text-[#9b91a8]">
                        ({paymentConfig.easypaisaAccountTitle})
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono tabular-nums text-[#cfc5da]">
                      ~PKR {selectedPkrEstimate.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyEasyPaisa()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#ede6d8] bg-[#181320] border border-[#3a2f47] hover:border-[#c9a25e] rounded-md transition-colors whitespace-nowrap"
                    >
                      {copiedNumber ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#6ee7b7]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#c9a25e]" />
                          <span>Copy Number</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#cfc5da] mb-1">
                      Your EasyPaisa Mobile Number
                    </label>
                    <input
                      type="text"
                      required
                      value={senderNumber}
                      onChange={(e) => setSenderNumber(e.target.value)}
                      placeholder="03XX-XXXXXXX"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums text-[#f3ede2] placeholder:text-[#665c73] bg-[#14101a] border border-[#342a40] rounded-lg focus:outline-none focus:border-[#c9a25e]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#cfc5da] mb-1">
                      Transaction ID / TID
                    </label>
                    <input
                      type="text"
                      required
                      value={tid}
                      onChange={(e) => setTid(e.target.value)}
                      placeholder="Enter EasyPaisa TID"
                      className="w-full px-3 py-2 text-sm font-mono text-[#f3ede2] placeholder:text-[#665c73] bg-[#14101a] border border-[#342a40] rounded-lg focus:outline-none focus:border-[#c9a25e]"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-[11px] text-[#9b91a8]">
                    After sending to {paymentConfig.easypaisaNumber}, submit your TID so admin activates your credits.
                  </p>
                  <button
                    type="submit"
                    disabled={submittingEasyPaisa}
                    className="gothic-crimson-btn inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                  >
                    {submittingEasyPaisa ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <span>Submit EasyPaisa TID</span>
                    )}
                  </button>
                </div>
              </form>
            )}

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 bg-[#2a1216] border border-[#7f1d1d] rounded-lg flex items-center gap-2 text-xs text-[#fecaca]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-[#f87171]" />
                <span>{error}</span>
              </div>
            )}

            {successMessage && (
              <div
                role="status"
                className="px-3.5 py-2.5 bg-[#0f241c] border border-[#1f5c44] rounded-lg flex items-center gap-2 text-xs text-[#a7f3d0]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#34d399]" />
                <span>{successMessage}</span>
              </div>
            )}
          </div>

          {/* Submitted EasyPaisa Verification Status History */}
          {myRequests.length > 0 && (
            <div className="pt-4 border-t border-[#2b2235]">
              <h3 className="text-xs font-semibold text-[#f3ede2] mb-2">
                Your Recent EasyPaisa Submissions
              </h3>
              <div className="gothic-inset rounded-lg divide-y divide-[#221b2b]">
                {myRequests.map((reqItem) => (
                  <div
                    key={reqItem.requestId}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="font-mono tabular-nums text-[#cfc5da]">
                      <span className="font-semibold text-[#f3ede2] capitalize">
                        {reqItem.plan}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-[#5c5169]">
                        ·
                      </span>
                      <span>TID: {reqItem.tid}</span>
                      <span aria-hidden="true" className="mx-1.5 text-[#5c5169]">
                        ·
                      </span>
                      <span>From {reqItem.senderNumber}</span>
                    </div>
                    <span
                      className={`text-xs font-medium capitalize ${
                        reqItem.status === 'approved'
                          ? 'text-[#6ee7b7]'
                          : reqItem.status === 'rejected'
                            ? 'text-[#fca5a5]'
                            : 'text-[#fcd34d]'
                      }`}
                    >
                      {reqItem.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
