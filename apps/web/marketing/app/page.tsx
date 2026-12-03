import Image from "next/image";

const ECOSYSTEM_PILLARS = [
  {
    id: "customers",
    eyebrow: "Customer App",
    title: "Discover meals around you without guesswork.",
    description:
      "Browse open neighborhood restaurants by cuisine, review clear itemized pricing in Naira, pay securely, and track every preparation and delivery milestone in real time.",
    points: [
      "Location-aware restaurant discovery and menu search",
      "Transparent order, delivery, and fee breakdown before checkout",
      "Live status updates from CONFIRMED through DELIVERED",
    ],
    accentClass: "border-[#235347]/20 bg-[#235347]/6 text-[#235347]",
  },
  {
    id: "restaurants",
    eyebrow: "Restaurant Partner Portal",
    title: "Run kitchen dispatch and menus from one calm screen.",
    description:
      "Built for restaurant owners and kitchen teams to accept incoming paid orders, toggle item stock instantly, manage weekly operating hours, and track settlements.",
    points: [
      "Live incoming order queue with one-click Accept & Mark Ready",
      "Category, pricing, dish photo, and sold-out toggle control",
      "Staff invitations and clear order-by-order commission visibility",
    ],
    accentClass: "border-[#D4AF37]/35 bg-[#D4AF37]/12 text-[#80620A]",
  },
  {
    id: "riders",
    eyebrow: "Rider App & Verification",
    title: "Structured dispatch backed by verified rider onboarding.",
    description:
      "Verified riders receive clean pickup and drop-off assignments only after KYC review, ensuring reliable handoffs between kitchens and customers.",
    points: [
      "Document-verified KYC onboarding before going online",
      "Synchronized pickup readiness notifications from kitchens",
      "Audited delivery status updates across every active trip",
    ],
    accentClass: "border-[#0D2621]/15 bg-[#0D2621]/6 text-[#0D2621]",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Customer Places Paid Order",
    detail:
      "Customers pick dishes from nearby open stores, enter their delivery pin, and complete verified payment before reaching the kitchen.",
  },
  {
    step: "02",
    title: "Kitchen Accepts & Prepares",
    detail:
      "Paid orders land directly in the Restaurant Portal as CONFIRMED so staff can confirm prep or mark sold-out items safely.",
  },
  {
    step: "03",
    title: "Rider Collects & Delivers",
    detail:
      "Once the kitchen marks the meal READY, verified CHOVIA riders coordinate pickup and carry the order to the customer's door.",
  },
  {
    step: "04",
    title: "Clear Financial Accountability",
    detail:
      "Every order records authoritative subtotals, delivery fees, platform commissions, and refund eligibility in one shared ledger.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#F5F7F6] text-[#0D2621]">
      {/* Sticky Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#E2EBE6] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="#top" aria-label="CHOVIA Home" className="inline-flex items-center">
            <Image
              src="/brand/chovia-lockup-light.png"
              alt="Chovia — Food around you. Made easy."
              width={474}
              height={159}
              priority
              className="h-10 w-auto object-contain"
            />
          </a>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 text-sm font-semibold text-[#52665F] md:flex"
          >
            <a href="#ecosystem" className="transition-colors hover:text-[#235347]">
              Platform
            </a>
            <a href="#workflow" className="transition-colors hover:text-[#235347]">
              How it Works
            </a>
            <a href="#restaurants" className="transition-colors hover:text-[#235347]">
              For Restaurants
            </a>
            <a href="#riders" className="transition-colors hover:text-[#235347]">
              For Riders
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href="#ecosystem"
              className="hidden rounded-xl border border-[#D4DFD9] bg-white px-4 py-2 text-xs font-bold text-[#0D2621] transition-colors hover:bg-[#F5F7F6] sm:inline-flex"
            >
              Explore Platform
            </a>
            <a
              href="#partner"
              className="inline-flex rounded-xl bg-[#235347] px-4 py-2 text-xs font-bold text-white shadow-[0_1px_2px_rgba(13,38,33,0.16)] transition-colors hover:bg-[#1b4137]"
            >
              Partner With CHOVIA
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main id="top">
        <section className="relative overflow-hidden border-b border-[#E2EBE6] bg-gradient-to-b from-white via-[#F9FBFA] to-[#F5F7F6] py-16 sm:py-22 lg:py-26">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#235347]/20 bg-[#235347]/8 px-3.5 py-1 text-xs font-bold tracking-wide text-[#235347]">
                <span className="h-2 w-2 rounded-full bg-[#D4AF37]" aria-hidden="true" />
                Food around you. Made easy.
              </div>

              <h1 className="mt-6 text-4xl font-extrabold leading-[1.08] tracking-tight text-[#0D2621] sm:text-5xl lg:text-[54px]">
                Good food, connected kitchens, and dependable local delivery.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#52665F] sm:text-lg">
                CHOVIA brings customers, local restaurants, and KYC-verified riders into one unified
                food-delivery ecosystem—from crisp menu discovery and instant kitchen dispatch to
                transparent Naira checkout.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <a
                  href="#ecosystem"
                  className="inline-flex items-center justify-center rounded-xl bg-[#235347] px-6 py-3.5 text-sm font-bold text-white shadow-[0_4px_14px_rgba(35,83,71,0.22)] transition-all hover:bg-[#1b4137]"
                >
                  Explore the Ecosystem
                </a>
                <a
                  href="#workflow"
                  className="inline-flex items-center justify-center rounded-xl border border-[#D4DFD9] bg-white px-6 py-3.5 text-sm font-bold text-[#0D2621] transition-colors hover:bg-[#F5F7F6]"
                >
                  See How Orders Flow
                </a>
              </div>
            </div>

            {/* Connected Order Lifecycle Card Stack (Product Architecture Preview) */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-[#E2EBE6] bg-[#0D2621] p-6 text-white shadow-[0_20px_50px_-12px_rgba(13,38,33,0.22)] sm:p-7">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                    Connected Fulfillment
                  </span>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    End-to-End Sync
                  </span>
                </div>

                <div className="mt-5 space-y-3.5">
                  <div className="rounded-2xl border border-white/10 bg-white/6 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#A8C0B8]">
                        1. Customer Checkout
                      </span>
                      <span className="rounded-full bg-[#235347] px-2.5 py-0.5 text-[11px] font-bold text-white">
                        CONFIRMED
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-white">
                      Verified payment before order enters the kitchen queue
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/6 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#A8C0B8]">
                        2. Restaurant Portal
                      </span>
                      <span className="rounded-full bg-[#D4AF37] px-2.5 py-0.5 text-[11px] font-bold text-[#0D2621]">
                        PREPARING
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-white">
                      One-click acceptance &amp; rider readiness signaling
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/6 p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#A8C0B8]">
                        3. Verified Rider App
                      </span>
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                        DELIVERED
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-white">
                      Real-time status timeline &amp; documented handoff
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three-Sided Ecosystem Section */}
        <section id="ecosystem" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-22 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#235347]">
              One Unified Platform
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#0D2621] sm:text-4xl">
              Purpose-built tools for every side of the order.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#52665F]">
              Every app in the CHOVIA platform shares live status, verified pricing rules, and clear
              accountability.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {ECOSYSTEM_PILLARS.map((pillar) => (
              <article
                key={pillar.id}
                id={pillar.id === "restaurants" || pillar.id === "riders" ? pillar.id : undefined}
                className="flex flex-col justify-between rounded-2xl border border-[#E2EBE6] bg-white p-6 shadow-[0_1px_3px_rgba(13,38,33,0.04),0_8px_24px_rgba(13,38,33,0.03)]"
              >
                <div>
                  <span
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${pillar.accentClass}`}
                  >
                    {pillar.eyebrow}
                  </span>
                  <h3 className="mt-4 text-xl font-extrabold tracking-tight text-[#0D2621]">
                    {pillar.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#52665F]">
                    {pillar.description}
                  </p>
                </div>

                <ul className="mt-6 space-y-2.5 border-t border-[#E2EBE6] pt-5 text-xs font-semibold text-[#0D2621]">
                  {pillar.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#235347]"
                        aria-hidden="true"
                      />
                      <span className="leading-relaxed text-[#52665F]">{point}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* Workflow Section */}
        <section id="workflow" className="border-y border-[#E2EBE6] bg-white py-16 sm:py-22">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#235347]">
                Operational Flow
              </p>
              <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#0D2621] sm:text-4xl">
                From checkout to doorstep in four clear steps.
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-[#E2EBE6] bg-[#F8FAF9] p-5"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#0D2621] text-xs font-extrabold text-[#D4AF37]">
                    {item.step}
                  </span>
                  <h3 className="mt-4 text-base font-bold text-[#0D2621]">{item.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#52665F]">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#235347]">FAQs</p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-[#0D2621] sm:text-4xl">
              A few things to know about CHOVIA.
            </h2>
          </div>
          <div className="mt-8 divide-y divide-[#E2EBE6] border-y border-[#E2EBE6]">
            <details className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-[#0D2621]">
                What is CHOVIA?
                <span
                  aria-hidden="true"
                  className="text-[#235347] transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#52665F]">
                CHOVIA connects customers, local restaurant teams, and delivery riders through a
                shared food-ordering and fulfillment platform.
              </p>
            </details>
            <details className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-[#0D2621]">
                How do restaurant teams handle an order?
                <span
                  aria-hidden="true"
                  className="text-[#235347] transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#52665F]">
                Paid orders appear in the restaurant order queue. A team member can accept an order,
                prepare it, and mark it ready for rider dispatch.
              </p>
            </details>
            <details className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-[#0D2621]">
                How does rider verification work?
                <span
                  aria-hidden="true"
                  className="text-[#235347] transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#52665F]">
                Rider identity documents are reviewed before rider availability is enabled. Delivery
                status changes are recorded as the order moves through pickup and delivery.
              </p>
            </details>
            <details className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-[#0D2621]">
                Where can I use CHOVIA?
                <span
                  aria-hidden="true"
                  className="text-[#235347] transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[#52665F]">
                Restaurant and delivery availability depends on the service area shown in the
                customer app. Check the app for current availability near you.
              </p>
            </details>
          </div>
        </section>

        {/* Partner CTA Band */}
        <section id="partner" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-[#0D2621] px-6 py-12 text-white shadow-[0_20px_50px_-12px_rgba(13,38,33,0.28)] sm:px-12 sm:py-14">
            <div
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#235347]/65 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative z-10 flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#D4AF37]">
                  Partner With CHOVIA
                </p>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Ready to bring your kitchen or delivery fleet onto CHOVIA?
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#BFD6CE]">
                  Restaurant onboarding and rider recruitment are not accepting public applications
                  yet. Visit the partner information page for the launch status.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <a
                  href="/partners"
                  className="inline-flex items-center justify-center rounded-xl bg-[#D4AF37] px-5 py-3 text-sm font-bold text-[#0D2621] transition-colors hover:bg-[#c5a02c]"
                >
                  Partner launch status
                </a>
                <a
                  href="#workflow"
                  className="inline-flex items-center justify-center rounded-xl border border-white/20 bg-white/8 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-white/15"
                >
                  How Fulfillment Works
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#091c18] bg-[#0D2621] text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-4 py-12 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div className="space-y-3">
            <Image
              src="/brand/chovia-lockup-dark.png"
              alt="Chovia — Food around you. Made easy."
              width={474}
              height={159}
              loading="eager"
              className="h-10 w-auto object-contain"
            />
            <p className="max-w-sm text-xs leading-relaxed text-[#A8C0B8]">
              Connecting local kitchens, riders, and customers across the CHOVIA food-delivery
              platform.
            </p>
          </div>

          <div className="flex flex-wrap gap-6 text-xs font-semibold text-[#BFD6CE]">
            <a href="#ecosystem" className="hover:text-white">
              Platform
            </a>
            <a href="#workflow" className="hover:text-white">
              Operational Flow
            </a>
            <a href="#restaurants" className="hover:text-white">
              Restaurants
            </a>
            <a href="#riders" className="hover:text-white">
              Riders
            </a>
            <a href="#faq" className="hover:text-white">
              FAQs
            </a>
            <a href="/privacy" className="hover:text-white">
              Privacy
            </a>
            <a href="/terms" className="hover:text-white">
              Terms
            </a>
            <a href="/contact" className="hover:text-white">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
