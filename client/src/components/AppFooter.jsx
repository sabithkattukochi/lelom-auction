import { Link } from 'react-router-dom';
import { FileText, MessageCircle, ShieldCheck } from 'lucide-react';

export function buildDeveloperWhatsAppUrl(
  message = 'Hi Sabith, I would like to contact you regarding LELOM Auction.'
) {
  return `https://wa.me/917907740075?text=${encodeURIComponent(message)}`;
}

const DEVELOPER_WHATSAPP_URL = buildDeveloperWhatsAppUrl();

export function AppFooter({ className = '' }) {
  return (
    <footer className={`mx-auto mt-12 border-t border-slate-800/90 px-4 py-8 text-center ${className}`}>
      <div className="flex flex-col items-center justify-center gap-3">
        <div className="text-xs font-black uppercase tracking-wider text-slate-200">
          DEVELOPED BY SABITH KATTUKOCHI
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs">
          <a
            href={DEVELOPER_WHATSAPP_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-400 transition"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Contact on WhatsApp
          </a>
          <Link
            to="/privacy"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#131722] px-3.5 py-1.5 text-[11px] font-bold text-slate-300 hover:border-amber-400 hover:text-amber-300 transition"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
            Privacy Policy
          </Link>
          <Link
            to="/terms"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#131722] px-3.5 py-1.5 text-[11px] font-bold text-slate-300 hover:border-amber-400 hover:text-amber-300 transition"
          >
            <FileText className="h-3.5 w-3.5 text-sky-400" />
            Terms of Use
          </Link>
        </div>

        <p className="text-[11px] text-slate-500">
          LELOM — Multi-Sport Live Player Auction Platform • Cricket, Football, Volleyball, Kabaddi &amp; More
        </p>
      </div>
    </footer>
  );
}
