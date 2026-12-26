import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText, MessageCircle, ShieldCheck } from 'lucide-react';
import { AppFooter, buildDeveloperWhatsAppUrl } from '../components/AppFooter.jsx';
import { HomeButton, ThemeControls } from '../components/ThemeControls.jsx';
import { resetDocumentSeo, updateDocumentSeo } from '../lib/seo.js';

export function LegalPage({ mode = 'privacy' }) {
  const isPrivacy = mode === 'privacy';

  useEffect(() => {
    updateDocumentSeo({
      title: isPrivacy ? 'Privacy Policy — LELOM Auction' : 'Terms of Use — LELOM Auction',
      description: isPrivacy
        ? 'How LELOM handles organiser accounts, player registrations, payment proofs, and tournament privacy.'
        : 'Terms and fair-use guidelines for tournament organisers, co-organisers, and players on LELOM.',
    });
    return () => resetDocumentSeo();
  }, [isPrivacy]);

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-12">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b0d12]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <HomeButton />
            <Link to="/" className="rounded-xl border border-slate-800 bg-[#131722] p-2 text-slate-300 hover:text-white">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="font-display text-lg font-black uppercase tracking-wide text-white">
              {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
            </div>
          </div>
          <ThemeControls showPalette={false} />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-8 space-y-6">
        <div className="rounded-3xl border border-slate-800 bg-[#131722] p-6 sm:p-8 space-y-5 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-400">
              {isPrivacy ? <ShieldCheck className="h-6 w-6" /> : <FileText className="h-6 w-6" />}
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-black uppercase text-white">
                {isPrivacy ? 'LELOM Privacy Policy' : 'LELOM Terms of Use'}
              </h1>
              <p className="text-xs text-slate-400">Sports Player Auction Platform • Last Updated 2026</p>
            </div>
          </div>

          {isPrivacy ? (
            <div className="space-y-4 text-sm leading-relaxed text-slate-300">
              <section className="space-y-1.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">1. Information We Store</h2>
                <p>
                  LELOM stores only the details required to run your tournament auction: organiser account details (name, phone number, verified email), tournament settings, team profiles, player registration fields (name, photo, role, place, jersey preferences), and optional UPI registration payment screenshots.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">2. Public vs Private Data Protection</h2>
                <p>
                  Player phone numbers and payment screenshots are visible only to authenticated tournament organisers and co-organisers. Public viewers never receive player phone numbers or private receipts. Organisers can also restrict any tournament to Link-Only (Unlisted) or Private (Organiser Only).
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">3. Media &amp; Data Cleanup</h2>
                <p>
                  Organisers can download complete JSON backups or clear uploaded payment screenshots and archive player media anytime from Tournament Settings to keep their event footprint minimal.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-4 text-sm leading-relaxed text-slate-300">
              <section className="space-y-1.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">1. Organiser Responsibilities</h2>
                <p>
                  Tournament creators and permitted panel members are responsible for verifying player registrations, fee payments (including manual UPI screenshots), squad purse limits, and tournament rules within their event.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">2. Fair Auction Rules &amp; Integrity</h2>
                <p>
                  All live bids are validated server-side against remaining purse balances, reserved minimum base bids for remaining squad slots, and team capacity. Unauthorised attempts to modify bids or admin endpoints are blocked.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">3. Support &amp; Contact</h2>
                <p>
                  For tournament onboarding, developer approvals, or account recovery, reach out via the official developer WhatsApp channel.
                </p>
              </section>
            </div>
          )}

          <div className="pt-4 border-t border-slate-800 flex flex-wrap gap-3">
            <a
              href={buildDeveloperWhatsAppUrl()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400"
            >
              <MessageCircle className="h-4 w-4" /> Contact Support on WhatsApp
            </a>
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-400"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </main>

      <AppFooter className="max-w-4xl" />
    </div>
  );
}
