export const metadata = { title: "Contact — CHOVIA" };

export default function ContactPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16 text-[#0D2621]">
      <a className="text-sm font-semibold text-[#235347]" href="/">
        CHOVIA
      </a>
      <h1 className="mt-8 text-4xl font-bold">Contact CHOVIA</h1>
      <p className="mt-3 text-sm text-[#52665F]">
        Official contact details have not been approved for publication.
      </p>
      <section className="mt-8 rounded-2xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-6">
        <h2 className="font-bold">Contact channel unavailable</h2>
        <p className="mt-2 text-sm leading-6">
          No address, telephone number, or support email is displayed until CHOVIA confirms the
          official details. This page does not accept or transmit messages.
        </p>
      </section>
      <h2 className="mt-10 text-xl font-bold">Required before launch</h2>
      <ul className="mt-4 list-disc space-y-2 pl-6 text-sm leading-6">
        <li>Approved customer support channel and monitored service hours.</li>
        <li>Separate privacy/legal contact, if applicable.</li>
        <li>Official company address and public telephone number, if approved.</li>
        <li>Escalation route for restaurant, rider, payment, and safety issues.</li>
      </ul>
    </main>
  );
}
