import React from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  Mail,
  MapPin,
  Navigation,
  Phone,
} from 'lucide-react';
import {
  CONVENIENCE_FEATURES,
  FEATURE_STRIP,
  ONLINE_PLATFORMS,
  POPULAR_SERVICES,
  SERVICES_LIST,
  STORE_INFO,
} from '../data/storeData';
import { WhatsAppIcon } from './FloatingActions';

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'h-12 w-12' }) => (
  <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const HomePage: React.FC = () => {
  return (
    <main>
      {/* Hero Section */}
      <section
        id="home"
        className="relative overflow-hidden bg-gradient-to-br from-[#f7faff] via-[#edf4ff] to-[#fff5f3] py-12 sm:py-16 lg:py-20"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-56 -right-24 h-96 w-96 rounded-full border border-[#c8d9f5]/80 ring-[32px] ring-[#dce8fa]/35"
        />

        <div className="relative z-10 mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:gap-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
          {/* Left Copy */}
          <div className="lg:col-span-7">
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#1455b8]">
              Your trusted service center
            </p>
            <h1 className="mt-3.5 max-w-2xl text-balance font-display text-[clamp(2.15rem,5.5vw,3.625rem)] font-extrabold leading-[1.06] tracking-tight text-[#082b70] sm:mt-4">
              All Services Under <span className="text-[#d9232e]">One Roof.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              From Aadhaar and PAN services to printing, online orders, payments and travel
              tickets — get everyday digital and documentation services in one convenient
              place.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <a
                href={`${STORE_INFO.whatsappBaseUrl}?text=${encodeURIComponent(
                  'Hello Santhoshi Matha Store, I need service details.'
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#d9232e] px-5 py-3 text-sm font-bold text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#b91c27] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9232e] sm:w-auto whitespace-nowrap"
              >
                <WhatsAppIcon className="h-5 w-5 shrink-0" />
                <span>Enquire on WhatsApp</span>
              </a>
              <a
                href="#services"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-[#082b70] transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] sm:w-auto whitespace-nowrap"
              >
                <span>Explore Services</span>
                <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-slate-600 sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[#168b50]" aria-hidden="true" />
                Multiple services
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[#168b50]" aria-hidden="true" />
                Helpful assistance
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-4 w-4 text-[#168b50]" aria-hidden="true" />
                One convenient place
              </span>
            </div>
          </div>

          {/* Right Popular Services Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xl shadow-[#082b70]/8 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-extrabold text-[#082b70] sm:text-xl">
                  Popular Services
                </h2>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#168b50]">
                  Available Here
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                {POPULAR_SERVICES.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200/80 bg-[#fbfcff] p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-xs sm:p-4"
                  >
                    <span className="block text-2xl leading-none" aria-hidden="true">
                      {item.icon}
                    </span>
                    <p className="mt-2.5 text-sm font-bold text-[#17243b]">{item.title}</p>
                    <p className="mt-1 text-xs leading-snug text-slate-500">
                      {item.subtitle}
                    </p>
                  </div>
                ))}
              </div>

              <a
                href={STORE_INFO.phoneHref}
                className="mt-4 flex w-full items-center justify-between gap-3 rounded-xl bg-[#082b70] px-5 py-3.5 text-white transition-colors duration-150 hover:bg-[#1455b8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
              >
                <div>
                  <span className="block text-xs text-blue-200">
                    Call for service enquiries
                  </span>
                  <strong className="font-display text-lg font-extrabold tracking-tight tabular-nums">
                    {STORE_INFO.phone}
                  </strong>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Phone className="h-5 w-5" aria-hidden="true" />
                </span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Navy Quick Strip */}
      <div className="bg-[#082b70] text-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-5 sm:px-6 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-white/15 lg:px-8">
          {FEATURE_STRIP.map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-start gap-2.5 px-2 sm:justify-center"
            >
              <span className="text-xl leading-none" aria-hidden="true">
                {item.icon}
              </span>
              <span className="text-xs font-bold sm:text-sm">{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Services Section */}
      <section id="services" className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
              What we offer
            </p>
            <h2 className="mt-2 text-balance font-display text-2xl font-extrabold tracking-tight text-[#082b70] sm:text-3xl lg:text-4xl">
              Services for your everyday needs
            </h2>
            <p className="mt-3 text-sm text-slate-600 sm:text-base">
              Choose a service below and contact us for details, requirements and assistance.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 items-stretch gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {SERVICES_LIST.map((service) => {
              const iconBgClass =
                service.accentTone === 'red'
                  ? 'bg-[#fff0f0]'
                  : service.accentTone === 'green'
                    ? 'bg-[#eff9f2]'
                    : 'bg-[#edf3ff]';

              return (
                <article
                  key={service.id}
                  className="group flex flex-col rounded-2xl border border-slate-200/90 bg-white p-6 transition-all duration-200 hover:-translate-y-1 hover:border-[#c8d8f3] hover:shadow-lg hover:shadow-[#082b70]/8"
                >
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl ${iconBgClass}`}
                      aria-hidden="true"
                    >
                      {service.icon}
                    </div>
                    <h3 className="font-display text-lg font-extrabold leading-snug text-[#082b70]">
                      {service.title}
                    </h3>
                  </div>

                  <ul className="mt-4 flex-1 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
                    {service.items.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>

                  <div className="mt-5 pt-1">
                    <a
                      href={`${STORE_INFO.whatsappBaseUrl}?text=${encodeURIComponent(
                        service.whatsappText
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#d9232e] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition-all duration-150 hover:bg-[#b91c27] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f6bd3b] whitespace-nowrap"
                    >
                      <span>{service.linkLabel}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Online Orders Section */}
      <section id="online" className="bg-[#f3f7ff] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
              Shop online with assistance
            </p>
            <h2 className="mt-2 text-balance font-display text-2xl font-extrabold tracking-tight text-[#082b70] sm:text-3xl lg:text-4xl">
              Online Orders
            </h2>
            <p className="mt-3 text-sm text-slate-600 sm:text-base">
              Need help placing an online order? Contact the store for assistance with the
              shopping platforms shown in our poster.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 min-[520px]:grid-cols-3 sm:mt-10 sm:gap-5">
            {ONLINE_PLATFORMS.map((platform) => (
              <div
                key={platform.name}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 text-center transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md sm:p-6"
              >
                <span className="block text-3xl leading-none" aria-hidden="true">
                  {platform.symbol}
                </span>
                <h3 className="mt-3 font-display text-lg font-extrabold text-[#082b70]">
                  {platform.name}
                </h3>
                <p className="mt-1 text-sm text-slate-600">{platform.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Convenience Section */}
      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:gap-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#082b70] to-[#174fa8] p-8 text-white sm:p-10 lg:col-span-5">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -right-14 h-56 w-56 rounded-full border border-white/20 ring-[26px] ring-white/5"
            />
            <span className="block text-5xl leading-none" aria-hidden="true">
              🏆
            </span>
            <h3 className="mt-4 max-w-xs font-display text-2xl font-extrabold leading-tight sm:text-3xl">
              All services under one roof
            </h3>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-blue-100 sm:text-base">
              Your trusted local service center for documents, digital services, printing,
              payments and more.
            </p>
          </div>

          <div className="lg:col-span-7">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
              Convenience in one place
            </p>
            <h2 className="mt-2 text-balance font-display text-3xl font-extrabold leading-tight tracking-tight text-[#082b70] sm:text-4xl">
              A simple way to get everyday tasks done
            </h2>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CONVENIENCE_FEATURES.map((feature) => (
                <div
                  key={feature}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-bold text-slate-700"
                >
                  <Check className="h-4 w-4 shrink-0 text-[#168b50]" aria-hidden="true" />
                  <span>{feature}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <section
        id="contact"
        className="bg-gradient-to-br from-[#082b70] to-[#164da2] py-16 text-white sm:py-20"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:gap-10 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:px-8">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#ffcf65]">
              Get in touch
            </p>
            <h2 className="mt-2 text-balance font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-[42px]">
              How can we help you today?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-blue-100 sm:text-base">
              Call or message Santhoshi Matha Store to ask about a service, documents
              required, availability or pricing.
            </p>

            <div className="mt-7 space-y-3">
              <a
                href={STORE_INFO.phoneHref}
                className="flex items-center gap-3.5 rounded-xl border border-white/15 bg-white/10 px-4 py-3.5 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Phone className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <small className="block text-xs text-blue-200">Phone / WhatsApp</small>
                  <strong className="block text-sm font-bold tabular-nums sm:text-base">
                    {STORE_INFO.phone} · {STORE_INFO.locality}
                  </strong>
                </span>
              </a>

              <a
                href={`mailto:${STORE_INFO.email}`}
                className="flex items-center gap-3.5 rounded-xl border border-white/15 bg-white/10 px-4 py-3.5 transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <small className="block text-xs text-blue-200">Email</small>
                  <strong className="block break-all text-sm font-bold sm:text-base">
                    {STORE_INFO.email}
                  </strong>
                </span>
              </a>

              <div className="flex items-center gap-3.5 rounded-xl border border-white/15 bg-white/10 px-4 py-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <small className="block text-xs text-blue-200">Location</small>
                  <strong className="block text-sm font-bold sm:text-base">
                    {STORE_INFO.address}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* White Action Box */}
          <div className="rounded-2xl bg-white p-6 text-slate-900 shadow-xl sm:p-8">
            <h3 className="font-display text-2xl font-extrabold text-[#082b70]">
              Contact our store
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              For a faster response, send us a WhatsApp message with the service you need.
            </p>

            <div className="mt-6 space-y-3">
              <a
                href={`${STORE_INFO.whatsappBaseUrl}?text=${encodeURIComponent(
                  'Hello, I would like to enquire about your services.'
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#d9232e] px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#b91c27] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9232e]"
              >
                <WhatsAppIcon className="h-5 w-5 shrink-0" />
                <span>Message on WhatsApp</span>
              </a>

              <a
                href={STORE_INFO.phoneHref}
                className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#082b70] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1455b8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8]"
              >
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">Call {STORE_INFO.phone}</span>
              </a>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Please do not send Aadhaar numbers, OTPs, passwords or sensitive identity
              documents over public channels.
            </p>
          </div>
        </div>
      </section>

      {/* Google Review Section */}
      <section id="google-review" className="bg-[#f5f8ff] py-16 text-center">
        <div className="mx-auto max-w-lg px-4 sm:px-6">
          <div className="flex justify-center">
            <GoogleGIcon className="h-12 w-12" />
          </div>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-[#082b70] sm:text-4xl">
            Enjoyed Our Service?
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            Your feedback means a lot to us! Share your experience and help others discover
            Santhoshi Matha Store.
          </p>
          <div
            aria-label="5 out of 5 stars"
            className="my-4 text-3xl tracking-[0.2em] text-[#fbbc04]"
          >
            ★★★★★
          </div>
          <a
            href={STORE_INFO.googleReviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#4285F4] px-6 py-3 text-sm font-bold text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#1765cc] active:bg-[#057519] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4285F4]"
          >
            <span>Write a Google Review</span>
          </a>
        </div>
      </section>

      {/* Google Maps Location Section */}
      <section id="location" className="border-t border-slate-200/70 bg-[#f8fafc] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#d9232e]">
              Find Us Easily
            </p>
            <h2 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-[#082b70] sm:text-3xl lg:text-4xl">
              Visit Our Store
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              We are happy to serve you. Find our shop location below.
            </p>
          </div>

          <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <iframe
              src={STORE_INFO.mapsEmbedUrl}
              className="block h-[260px] w-full border-0 sm:h-[360px] lg:h-[420px]"
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title="Santhoshi Matha Store Google Maps Location"
            />
          </div>

          <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:p-6">
            <div>
              <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-[#082b70]">
                <MapPin className="h-5 w-5 shrink-0 text-[#d9232e]" aria-hidden="true" />
                <span>{STORE_INFO.name}</span>
              </h3>
              <p className="mt-1 text-sm text-slate-600">{STORE_INFO.addressFormatted}</p>
            </div>
            <a
              href={STORE_INFO.mapsDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#082b70] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1455b8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1455b8] sm:w-auto whitespace-nowrap"
            >
              <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Get Directions</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  );
};
