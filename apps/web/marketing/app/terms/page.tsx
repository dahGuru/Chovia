export const metadata = { title: "Terms and Conditions — CHOVIA" };

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16 text-[#0D2621]">
      <a className="text-sm font-semibold text-[#235347]" href="/">
        CHOVIA
      </a>
      <h1 className="mt-8 text-4xl font-bold">Terms and Conditions</h1>
      <p className="mt-3 text-sm text-[#52665F]">
        Publication status: awaiting approved legal copy.
      </p>
      <section className="mt-8 rounded-2xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-6">
        <h2 className="font-bold">These terms are not available for acceptance.</h2>
        <p className="mt-2 text-sm leading-6">
          No approved terms have been provided. This placeholder does not create contractual terms
          and must be replaced and reviewed before launch.
        </p>
      </section>
      <h2 className="mt-10 text-xl font-bold">Information required before publication</h2>
      <ul className="mt-4 list-disc space-y-2 pl-6 text-sm leading-6">
        <li>Contracting entity, service areas, eligibility, and account requirements.</li>
        <li>Customer, restaurant, and rider obligations and service limitations.</li>
        <li>Order cancellation, refund, wallet, promotion, and coupon rules.</li>
        <li>Fees, restaurant commissions, payout and withdrawal terms.</li>
        <li>Dispute handling, liability, termination, governing law, and effective date.</li>
        <li>Legal review and an approved versioning and acceptance process.</li>
      </ul>
    </main>
  );
}
