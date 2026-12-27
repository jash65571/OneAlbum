import { Reading, meta } from "@/components/reading";
export const metadata = meta(
  "Payments and refunds",
  "Free accounts need no card. This policy applies only to purchases made through AlbumDays.",
  "refunds",
);
export default function Page() {
  return (
    <Reading
      name="Payments and refunds"
      lead="Free accounts need no card. This policy applies only to purchases made through AlbumDays."
      sections={[
        [
          "Before you pay",
          "Check the price, currency, renewal interval and storage allowance in Settings and Stripe Checkout. Payment is completed on Stripe. Paid access starts after we confirm payment. Test transactions in a sandbox do not take money.",
        ],
        [
          "Subscriptions",
          "Monthly and annual plans renew at the displayed rate until canceled. Open Settings, then Plan & storage, to stop the next renewal. Keep access through the paid period unless payment is reversed. Changes in the portal display their timing and any charges or credits before confirmation.",
        ],
        [
          "Event pass",
          "The pass is a single payment for 30 days of extra storage on one chosen album and its host account. It does not renew. You can have one paid plan or pass at a time. When it ends the free limits apply. Existing files remain accessible. Free space before adding new files if you are over your allowance.",
        ],
        [
          "Requesting a refund",
          "Open Support, select Refund and identify the purchase date and the payment reference in Settings. Never include card details. Report duplicate charges, missing access or a mistaken payment promptly. We review the payment record and respond in the request. Approved refunds go to the original payment method. Bank processing time varies.",
        ],
        [
          "Failed payments and disputes",
          "If a renewal fails, check your payment method in the billing portal. Stripe may retry. Paid features can pause after verified time ends or while a payment is disputed. A refund does not automatically cancel a subscription. Cancel renewal separately if you no longer need it.",
        ],
        [
          "Your rights",
          "These terms do not limit mandatory rights to withdraw, cancel, obtain a refund or seek remedies for a service that was not supplied as promised. Local consumer protection rules take priority. You can contact Support even if you cannot sign in.",
        ],
      ]}
    />
  );
}
