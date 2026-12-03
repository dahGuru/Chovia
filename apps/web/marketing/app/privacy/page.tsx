export const metadata = { title: "Privacy Policy — CHOVIA" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16 text-[#0D2621]">
      <a className="text-sm font-semibold text-[#235347]" href="/">
        CHOVIA
      </a>
      <h1 className="mt-8 text-4xl font-bold">Privacy Policy</h1>
      <p className="mt-3 text-sm text-[#52665F]">
        Publication status: awaiting approved legal copy.
      </p>
      <section className="mt-8 rounded-2xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-6">
        <h2 className="font-bold">This page is not an operative privacy policy.</h2>
        <p className="mt-2 text-sm leading-6">
          CHOVIA has not supplied approved privacy-policy text. Do not publish this placeholder as a
          notice or use it to represent the company’s legal practices.
        </p>
      </section>
      <h2 className="mt-10 text-xl font-bold">Information required before publication</h2>
      <ul className="mt-4 list-disc space-y-2 pl-6 text-sm leading-6">
        <li>Correct legal entity name, jurisdiction, and registered/contact address.</li>
        <li>Data controller details and an approved privacy contact.</li>
        <li>Collected data categories, purposes, lawful bases, retention, and deletion rules.</li>
        <li>Recipient, processor, and cross-border transfer disclosures.</li>
        <li>Data subject rights, complaint route, effective date, and legal review approval.</li>
      </ul>
    </main>
  );
}
