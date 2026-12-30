import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Share2,
  Copy,
  Check,
  X,
  Download,
  ExternalLink,
  MessageCircle,
  UserPlus,
  Monitor,
  QrCode,
  Globe,
  Link2,
  Lock,
  Radio,
} from 'lucide-react';
import { getShareKeyFromUrl } from '../lib/api.js';
import { buildTournamentPath, copyToClipboard } from '../lib/format.js';

export function ShareTournamentModal({ tournament, onClose }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [obsBg, setObsBg] = useState('transparent');
  const [obsLayout, setObsLayout] = useState('lower');
  const [obsTicker, setObsTicker] = useState(true);
  const [obsReveal, setObsReveal] = useState('AUTO');
  const [obsSound, setObsSound] = useState(false);

  const code = tournament?.code || '';
  const visibility = String(tournament?.visibility || 'PUBLIC').toUpperCase();
  const shareKey = tournament?.share_access_token || getShareKeyFromUrl();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const viewerUrl = code ? `${origin}${buildTournamentPath(tournament, '', shareKey)}` : '';
  const registerUrl = code ? `${origin}${buildTournamentPath(tournament, 'register', shareKey)}` : '';
  const projectorUrl = code ? `${origin}${buildTournamentPath(tournament, 'projector', shareKey)}` : '';
  const obsBaseUrl = code ? `${origin}${buildTournamentPath(tournament, 'overlay', shareKey)}` : '';
  const obsUrl = obsBaseUrl
    ? `${obsBaseUrl}${obsBaseUrl.includes('?') ? '&' : '?'}bg=${obsBg}&layout=${obsLayout}&ticker=${obsTicker ? '1' : '0'}&sound=${obsSound ? '1' : '0'}&reveal=${obsReveal}`
    : '';

  useEffect(() => {
    let cancelled = false;
    if (!viewerUrl) return;
    QRCode.toDataURL(viewerUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#0b0d12', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [viewerUrl]);

  if (!tournament) return null;

  function copyLink(key, value) {
    if (!value) return;
    copyToClipboard(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  }

  async function handleNativeShare() {
    const shareText = `Watch ${tournament.name} Live Auction on LELOM!`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: tournament.name,
          text: shareText,
          url: viewerUrl,
        });
        return;
      } catch {
        // Fallback to copy with tournament name + link
      }
    }
    copyLink('viewer', `${tournament.name}\n${viewerUrl}`);
  }

  function downloadQr() {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${code}-viewer-qr.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    `*${tournament.name}* (${String(tournament.sport || '').toUpperCase()})\n${
      tournament.venue ? `Venue: ${tournament.venue}\n` : ''
    }${tournament.date_time ? `Date: ${tournament.date_time}\n` : ''}\nWatch live auction, teams & players here:\n${viewerUrl}`
  )}`;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4 cursor-default shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-400">
              <Share2 className="h-3.5 w-3.5" /> Share Tournament With Viewers
            </div>
            <h3 className="font-display text-2xl font-black uppercase text-white truncate mt-0.5">
              {tournament.name}
            </h3>
            <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-slate-300">
              {visibility === 'PRIVATE' ? (
                <>
                  <Lock className="h-3 w-3 text-rose-400" /> Private (Organiser Only)
                </>
              ) : visibility === 'UNLISTED' ? (
                <>
                  <Link2 className="h-3 w-3 text-amber-400" /> Only With Shareable Link
                </>
              ) : (
                <>
                  <Globe className="h-3 w-3 text-emerald-400" /> Public (Anyone)
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Viewer URL Box */}
        {visibility === 'PRIVATE' && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            <strong>Private Mode is Active:</strong> Only signed-in organising panel members can open this tournament. Switch visibility to <em>Public</em> or <em>Only with Shareable Link</em> in Tournament Info so viewers can watch.
          </div>
        )}
        <div className="rounded-2xl border border-amber-400/40 bg-[#0d1018] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-amber-300">
            <span>Public Viewer Link</span>
            <span className="font-mono text-slate-400">{code}</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={viewerUrl}
              onClick={(e) => e.target.select()}
              className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => copyLink('viewer', viewerUrl)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 cursor-pointer shrink-0"
            >
              {copiedKey === 'viewer' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'viewer' ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
            >
              <Share2 className="h-4 w-4 text-amber-400" /> Share Link
            </button>
          </div>
        </div>

        {/* Scannable QR Code */}
        {qrDataUrl && (
          <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-4 flex items-center gap-4">
            <img
              src={qrDataUrl}
              alt={`QR code for ${tournament.name}`}
              className="h-28 w-28 rounded-xl border border-slate-700 bg-white p-1 shrink-0"
            />
            <div className="space-y-2 min-w-0">
              <div className="inline-flex items-center gap-1 text-xs font-extrabold uppercase text-white">
                <QrCode className="h-3.5 w-3.5 text-amber-400" /> Scan To Watch Live
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Viewers can scan this QR code on mobile to follow live bids, squads, and sold players.
              </p>
              <button
                type="button"
                onClick={downloadQr}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:border-amber-400 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Download QR PNG
              </button>
            </div>
          </div>
        )}

        {/* Quick Extra Links */}
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">More Tournament Links</div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0d1018] px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span className="font-bold text-slate-200 truncate">Player Registration</span>
            </div>
            <button
              type="button"
              onClick={() => copyLink('register', registerUrl)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:border-emerald-400 cursor-pointer shrink-0"
            >
              {copiedKey === 'register' ? 'Copied!' : 'Copy Link'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0d1018] px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Monitor className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span className="font-bold text-slate-200 truncate">Projector Screen</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => copyLink('projector', projectorUrl)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:border-sky-400 cursor-pointer"
              >
                {copiedKey === 'projector' ? 'Copied!' : 'Copy Link'}
              </button>
              <a
                href={viewerUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:text-white"
                title="Open Viewer Page"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* YouTube Live / OBS Studio Overlay Builder */}
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/5 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-rose-300">
              <span className="inline-flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-rose-400" /> YouTube Live / OBS Studio Overlay
              </span>
              <span className="text-[10px] font-mono text-slate-400">1920×1080</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <select
                value={obsLayout}
                onChange={(e) => setObsLayout(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-bold text-slate-200 focus:outline-none"
              >
                <option value="lower">Lower-Third (Camera Overlay)</option>
                <option value="corner">Side Corner Card</option>
              </select>
              <select
                value={obsBg}
                onChange={(e) => setObsBg(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-bold text-slate-200 focus:outline-none"
              >
                <option value="transparent">Transparent (OBS Browser)</option>
                <option value="green">Chroma Key Green</option>
                <option value="blue">Chroma Key Blue</option>
                <option value="dark">Solid Broadcast Dark</option>
              </select>
              <select
                value={obsReveal}
                onChange={(e) => setObsReveal(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-bold text-slate-200 focus:outline-none"
              >
                <option value="AUTO">Spin: Follow Organiser</option>
                <option value="TOSS">Spin: Coin Toss</option>
                <option value="DRAW">Spin: Lucky Draw</option>
                <option value="CONFETTI">Spin: Confetti</option>
                <option value="NONE">Spin: Instant (No Spin)</option>
              </select>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-slate-200">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={obsTicker} onChange={(e) => setObsTicker(e.target.checked)} className="accent-amber-400" />
                  Purse Strip
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={obsSound} onChange={(e) => setObsSound(e.target.checked)} className="accent-amber-400" />
                  Audio
                </label>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                readOnly
                value={obsUrl}
                onClick={(e) => e.target.select()}
                className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => copyLink('obs', obsUrl)}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-500 px-3 py-1.5 text-[11px] font-black text-white hover:bg-rose-400 cursor-pointer shrink-0"
              >
                {copiedKey === 'obs' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'obs' ? 'Copied' : 'Copy OBS'}
              </button>
              <a
                href={obsUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-white shrink-0"
                title="Preview OBS Overlay"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="text-[10px] text-slate-400 leading-relaxed">
              In <strong>OBS Studio</strong>: Sources → <strong>+ Browser</strong> → paste URL above → Width <code className="text-slate-200">1920</code>, Height <code className="text-slate-200">1080</code> → place above your Webcam / Stage Camera source.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
