import { MessageCircle } from 'lucide-react';

export function buildDeveloperWhatsAppUrl(
  message = 'Hi Sabith, I would like to contact you regarding LELOM Auction.'
) {
  return `https://wa.me/917907740075?text=${encodeURIComponent(message)}`;
}

const DEVELOPER_WHATSAPP_URL = buildDeveloperWhatsAppUrl();

export function AppFooter({ className = '' }) {
  return (
    <footer className={`mx-auto mt-10 border-t border-slate-900/90 px-4 py-6 text-center ${className}`}>
      <div className="flex flex-col items-center justify-center gap-2">
        <div className="text-xs font-black uppercase tracking-wider text-slate-200">
          DEVELOPED BY SABITH KATTUKOCHI
        </div>
        <a
          href={DEVELOPER_WHATSAPP_URL}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-400 transition"
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Contact on WhatsApp
        </a>
      </div>
    </footer>
  );
}
