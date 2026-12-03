export const metadata = { title: "Partner with CHOVIA" };

export default function PartnersPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16 text-[#0D2621]">
      <a className="text-sm font-semibold text-[#235347]" href="/">
        CHOVIA
      </a>
      <h1 className="mt-8 text-4xl font-bold">Partner and rider opportunities</h1>
      <p className="mt-3 text-sm text-[#52665F]">Public recruitment is not open.</p>
      <section className="mt-8 rounded-2xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-6">
        <h2 className="font-bold">Applications are not being collected.</h2>
        <p className="mt-2 text-sm leading-6">
          CHOVIA has not provided an approved application destination or recruitment contact. This
          page intentionally has no submission form; no application will be sent or stored here.
        </p>
      </section>
      <h2 className="mt-10 text-xl font-bold">Required before recruitment opens</h2>
      <ul className="mt-4 list-disc space-y-2 pl-6 text-sm leading-6">
        <li>Approved restaurant and rider application URLs or a staffed intake channel.</li>
        <li>Eligibility, onboarding steps, service area, and required documentation.</li>
        <li>Recruitment privacy notice, retention period, and contact for applicants.</li>
        <li>Named owner responsible for reviewing and responding to submissions.</li>
      </ul>
    </main>
  );
}
