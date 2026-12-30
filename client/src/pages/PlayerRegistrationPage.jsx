import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  Info,
  MapPin,
  Phone,
  Shirt,
  Upload,
  User,
  MessageCircle,
  Download,
  Lock,
  Search,
} from 'lucide-react';
import { apiRequest, useTournamentLive, useTournamentVisitorPing, withShareKey } from '../lib/api.js';
import {
  copyToClipboard,
  formatMoney,
  getCategoriesForSport,
  getDefaultCategoryForSport,
  getDefaultJerseySizeForConfig,
  getJerseySizesForConfig,
} from '../lib/format.js';
import { downloadPlayerCardImage } from '../lib/exportSquad.js';
import { generateUpiQrSvg } from '../lib/image.js';
import { ImageCropModal } from '../components/ImageCropModal.jsx';
import { SponsorDisplay } from '../components/SponsorDisplay.jsx';
import { getNormalizedRegForm } from '../components/RegistrationFormBuilder.jsx';
import { AppFooter, buildDeveloperWhatsAppUrl } from '../components/AppFooter.jsx';
import { CardFormSkeleton } from '../components/PageSkeletons.jsx';
import { HomeButton, ThemeControls } from '../components/ThemeControls.jsx';

const emptyRegForm = {
  photo_url: '',
  name: '',
  phone: '',
  place: '',
  category: '',
  jersey_size: '',
  jersey_name: '',
  jersey_number: '',
  payment_screenshot_url: '',
  custom_fields: {},
};

export function PlayerRegistrationPage() {
  const { code } = useParams();
  const { snapshot, loading, error } = useTournamentLive(code);

  const tournament = snapshot?.tournament;
  useTournamentVisitorPing(code, Boolean(tournament));
  const [step, setStep] = useState(1); // 1 = Player Details, 2 = Payment (QR + Screenshot)
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);
  const [copiedField, setCopiedField] = useState('');
  const [cropJob, setCropJob] = useState(null);
  const [includeBaseInCard, setIncludeBaseInCard] = useState(true);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupResults, setLookupResults] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');

  const [form, setForm] = useState(emptyRegForm);

  const regConfig = useMemo(() => getNormalizedRegForm(tournament?.registration_form), [tournament?.registration_form]);
  const sf = regConfig.standardFields;
  const customFields = regConfig.customFields;

  const categories = getCategoriesForSport(tournament?.sport || 'cricket');
  const jerseySizes = useMemo(() => getJerseySizesForConfig(regConfig), [regConfig]);
  const defaultCategory = getDefaultCategoryForSport(tournament?.sport || 'cricket');
  const defaultJerseySize = getDefaultJerseySizeForConfig(regConfig);
  const activeCategory = sf.category.enabled ? form.category || defaultCategory : '';
  const selectedJerseyValid = jerseySizes.includes(form.jersey_size);
  const activeJerseySize = sf.jersey_size.enabled
    ? selectedJerseyValid
      ? form.jersey_size
      : sf.jersey_size.required
      ? defaultJerseySize
      : ''
    : '';
  const paymentCompulsory = Boolean(tournament?.payment_required);
  const showPaymentStep = paymentCompulsory || Number(tournament?.registration_fee) > 0;

  const qrImageSrc = useMemo(() => {
    if (!tournament) return '';
    if (tournament.upi_qr_url) return tournament.upi_qr_url;
    return generateUpiQrSvg(
      tournament.upi_id || 'auction@upi',
      tournament.upi_payee_name || tournament.name,
      tournament.registration_fee || 500
    );
  }, [tournament]);

  function handleImageUpload(field, file, event) {
    if (event?.target) event.target.value = '';
    if (!file) return;
    setCropJob({
      file,
      field,
      aspect: 'free',
      title: field === 'photo_url' ? 'Adjust Player Photo' : 'Adjust Payment Screenshot',
    });
  }

  function handleStep1Next(e) {
    e.preventDefault();
    setSubmitError('');
    if (sf.photo_url.enabled && sf.photo_url.required && !form.photo_url) {
      setSubmitError(`${sf.photo_url.label} is required.`);
      return;
    }
    if (!form.name.trim()) {
      setSubmitError(`${sf.name.label} is required.`);
      return;
    }
    if (sf.phone.enabled && sf.phone.required && form.phone.replace(/[\s\-()]/g, '').length < 7) {
      setSubmitError(`Valid ${sf.phone.label} is required.`);
      return;
    }
    if (sf.place.enabled && sf.place.required && !form.place.trim()) {
      setSubmitError(`${sf.place.label} is required.`);
      return;
    }
    if (sf.category.enabled && sf.category.required && !activeCategory) {
      setSubmitError(`${sf.category.label} is required.`);
      return;
    }
    if (sf.jersey_size.enabled && sf.jersey_size.required && !activeJerseySize) {
      setSubmitError(`${sf.jersey_size.label} is required.`);
      return;
    }
    if (sf.jersey_name.enabled && sf.jersey_name.required && !form.jersey_name.trim()) {
      setSubmitError(`${sf.jersey_name.label} is required.`);
      return;
    }
    if (sf.jersey_number.enabled && sf.jersey_number.required && !form.jersey_number.trim()) {
      setSubmitError(`${sf.jersey_number.label} is required (enter NIL if not needed).`);
      return;
    }

    for (const cf of customFields) {
      const val = form.custom_fields?.[cf.id];
      if (cf.type === 'checkbox') {
        if (cf.required && !val) {
          setSubmitError(`"${cf.label}" is required.`);
          return;
        }
      } else if (cf.required && !String(val ?? '').trim()) {
        setSubmitError(`"${cf.label}" is required.`);
        return;
      }
    }

    if (showPaymentStep) {
      setStep(2);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      submitRegistration();
    }
  }

  async function submitRegistration(e) {
    if (e) e.preventDefault();
    setSubmitError('');
    if (paymentCompulsory && !form.payment_screenshot_url) {
      setSubmitError('Payment screenshot is required for this tournament.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest(`/tournaments/${code}/players/register`, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          category: activeCategory,
          jersey_size: activeJerseySize,
          phone: sf.phone.enabled ? form.phone : '',
          place: sf.place.enabled ? form.place : '',
          jersey_name: sf.jersey_name.enabled ? form.jersey_name : '',
          jersey_number: sf.jersey_number.enabled ? form.jersey_number : '',
          photo_url: sf.photo_url.enabled ? form.photo_url : '',
        }),
      });
      setSubmitted(res);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function copyValue(label, value) {
    if (!value) return;
    copyToClipboard(value);
    setCopiedField(label);
    setTimeout(() => setCopiedField(''), 1800);
  }

  async function handleStatusLookup(e) {
    e.preventDefault();
    setLookupError('');
    const digits = lookupPhone.replace(/[\s\-()]/g, '');
    if (digits.length < 7) {
      setLookupError('Enter at least 7 digits of your registered phone number.');
      return;
    }
    setLookupLoading(true);
    try {
      const data = await apiRequest(
        `/tournaments/${encodeURIComponent(code)}/players/lookup?phone=${encodeURIComponent(lookupPhone.trim())}`
      );
      setLookupResults(Array.isArray(data?.players) ? data.players : []);
    } catch (err) {
      setLookupError(err.message || 'Unable to check registration status.');
      setLookupResults(null);
    } finally {
      setLookupLoading(false);
    }
  }

  function renderStatusLookupPanel() {
    return (
      <div className="mb-4 rounded-2xl border border-sky-500/35 bg-[#131722] p-3.5 text-left space-y-3 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-sky-300">
            <Search className="h-3.5 w-3.5" /> Already Registered? Check Status &amp; Card
          </div>
          <button
            type="button"
            onClick={() => setLookupOpen((o) => !o)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-sky-400 cursor-pointer"
          >
            {lookupOpen ? 'Hide' : 'Check Status'}
          </button>
        </div>

        {lookupOpen && (
          <div className="space-y-2.5 border-t border-slate-800 pt-2.5">
            <form onSubmit={handleStatusLookup} className="flex gap-2">
              <input
                type="tel"
                value={lookupPhone}
                onChange={(e) => setLookupPhone(e.target.value)}
                placeholder="Enter registered phone number..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="rounded-xl bg-sky-400 px-4 py-2 text-xs font-black uppercase text-slate-950 hover:bg-sky-300 disabled:opacity-50 cursor-pointer"
              >
                {lookupLoading ? 'Checking...' : 'Check'}
              </button>
            </form>
            {lookupError && <div className="text-[11px] font-semibold text-rose-400">{lookupError}</div>}
            {Array.isArray(lookupResults) && lookupResults.length === 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs text-slate-400">
                No player registration found with that phone number in this tournament.
              </div>
            )}
            {Array.isArray(lookupResults) && lookupResults.length > 0 && (
              <div className="space-y-2">
                {lookupResults.map((p) => {
                  const statusTone =
                    p.approval_status === 'APPROVED'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : p.approval_status === 'REJECTED'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : 'bg-amber-400/20 text-amber-300 border-amber-400/40';
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-700 bg-slate-900/80 p-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {p.photo_url && (
                          <img
                            src={p.photo_url}
                            alt={p.name}
                            className="h-12 w-12 rounded-lg object-contain bg-slate-950 p-0.5 border border-slate-700 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                              #{p.lot_number}
                            </span>
                            <span className="text-xs font-black uppercase text-white truncate">{p.name}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className={`rounded-full border px-2 py-0.5 font-extrabold uppercase ${statusTone}`}>
                              {p.approval_status}
                            </span>
                            {p.approval_status === 'APPROVED' && (
                              <span className="rounded-full bg-slate-800 px-2 py-0.5 font-bold text-slate-300">
                                {p.auction_status === 'SOLD'
                                  ? `SOLD → ${p.sold_team_name || 'TEAM'} (${formatMoney(p.sold_price, tournament.currency_symbol)})`
                                  : p.auction_status === 'UNSOLD'
                                  ? 'UNSOLD'
                                  : 'IN AUCTION POOL'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadPlayerCardImage(tournament, p, { showBasePrice: includeBaseInCard })}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" /> Card PNG
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (loading) {
    return <CardFormSkeleton />;
  }

  if (error || !tournament) {
    return (
      <div className="min-h-screen bg-[#0b0d12] flex flex-col items-center justify-center p-6 text-center">
        <div className="text-rose-400 font-bold">{error || 'Tournament not found'}</div>
        <Link to="/" className="mt-4 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950">Back</Link>
      </div>
    );
  }

  const regStatus = tournament.registrationStatus;
  if (regStatus && !regStatus.isOpen) {
    const needsDevApproval = regStatus.reason === 'DEV_APPROVAL';
    const developerWaUrl = buildDeveloperWhatsAppUrl(
      `Hi, please approve & unlock player registration for tournament "${tournament.name}" (Code: ${tournament.code}) on LELOM.`
    );
    return (
      <div className="min-h-screen bg-[#0b0d12] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-rose-500/40 bg-[#131722] p-7 text-center shadow-2xl space-y-4">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
            <Lock className="h-8 w-8" />
          </div>
          <h2 className="font-display text-3xl font-black uppercase text-white">
            {needsDevApproval ? 'Developer Approval Required' : 'Registrations Closed'}
          </h2>
          <p className="text-sm text-slate-300">{regStatus.message}</p>
          {needsDevApproval ? (
            <a
              href={developerWaUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 shadow-lg"
            >
              <MessageCircle className="h-4 w-4" /> Contact Developer on WhatsApp
            </a>
          ) : (
            tournament.organiser_whatsapp && (
              <a
                href={`https://wa.me/${tournament.organiser_whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(
                  `Hi, asking about player registration for ${tournament.name} (${tournament.code}).`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400"
              >
                <MessageCircle className="h-4 w-4" /> Contact Organiser on WhatsApp
              </a>
            )
          )}
          <Link
            to={withShareKey(`/t/${tournament.code}`)}
            className="block rounded-xl border border-slate-700 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
          >
            Back to Tournament
          </Link>
          {renderStatusLookupPanel()}
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#0b0d12] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-emerald-500/40 bg-[#131722] p-7 text-center shadow-2xl">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h2 className="font-display text-3xl font-black uppercase text-white">Registration Submitted!</h2>
          <p className="mt-2 text-sm text-slate-300">
            Thank you, <strong className="text-white">{submitted.name}</strong>. Your entry for{' '}
            <strong className="text-amber-400">{tournament.name}</strong> is{' '}
            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs font-bold text-amber-300">PENDING APPROVAL</span>.
          </p>
          <p className="mt-3 text-xs text-slate-400">
            Once approved by the organising panel, your profile enters the live auction pool.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-200 cursor-pointer">
              <span>Include Base Price in Card Image</span>
              <input
                type="checkbox"
                checked={includeBaseInCard}
                onChange={(e) => setIncludeBaseInCard(e.target.checked)}
                className="accent-amber-400 h-4 w-4"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                downloadPlayerCardImage(
                  tournament,
                  {
                    ...form,
                    id: submitted.id,
                    name: submitted.name,
                    category: activeCategory,
                    approval_status: 'PENDING',
                    base_price: tournament.base_bid,
                  },
                  { showBasePrice: includeBaseInCard }
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 py-3 text-xs font-black uppercase text-sky-300 hover:bg-sky-500/25 cursor-pointer"
            >
              <Download className="h-4 w-4" /> Download Player Auction Card
            </button>
            <Link to={withShareKey(`/t/${tournament.code}`)} className="rounded-xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 hover:bg-amber-300">
              View Tournament
            </Link>
            <button
              onClick={() => {
                setSubmitted(null);
                setStep(1);
                setForm(emptyRegForm);
              }}
              className="rounded-xl border border-slate-700 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              Register Another Player
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-16">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b0d12]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <HomeButton />
            <Link to={withShareKey(`/t/${tournament.code}`)} className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-white" title="Back to Tournament">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="text-xs font-bold uppercase text-amber-400">New Player Registration</div>
              <div className="font-display text-lg font-black uppercase text-white truncate">{tournament.name}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeControls tournamentUiTheme={tournament.ui_theme} showPalette={false} />
            {tournament.logo_url && (
              <img src={tournament.logo_url} alt="Logo" className="h-9 w-9 rounded-xl object-contain bg-slate-950 p-0.5 border border-slate-700 shrink-0" />
            )}
          </div>
        </div>

        <div className="mx-auto flex max-w-xl items-center gap-6 px-4 py-2.5 border-t border-slate-800/80 text-xs font-bold">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`inline-flex items-center gap-2 cursor-pointer ${step === 1 ? 'text-amber-400' : 'text-emerald-400'}`}
          >
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black ${step === 1 ? 'bg-amber-400 text-slate-950' : 'bg-emerald-500 text-slate-950'}`}>
              1
            </span>
            Player Details
          </button>

          {showPaymentStep && (
            <div className={`inline-flex items-center gap-2 ${step === 2 ? 'text-amber-400' : 'text-slate-500'}`}>
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black ${step === 2 ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>
                2
              </span>
              Payment ({paymentCompulsory ? 'Compulsory' : 'Optional'})
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pt-5">
        {regStatus?.isOpen && (regStatus.deadline || regStatus.remainingSlots <= 20) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-200">
            <span>
              <strong>{regStatus.remainingSlots}</strong> of {regStatus.maxPlayers} registration spots remaining
            </span>
            {regStatus.deadline && (
              <span className="font-bold">Closes: {new Date(regStatus.deadline).toLocaleString()}</span>
            )}
          </div>
        )}
        <SponsorDisplay tournament={tournament} placement="REGISTRATION" variant="strip" className="mb-4" />
        {renderStatusLookupPanel()}
        {tournament.banner_url && (
          <div className="relative mb-5 aspect-[16/9] overflow-hidden rounded-2xl border border-slate-800 bg-[#090b10]">
            <img src={tournament.banner_url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover blur-md scale-110 opacity-30" />
            <img src={tournament.banner_url} alt={tournament.name} className="relative h-full w-full object-contain" />
          </div>
        )}

        {submitError && (
          <div className="mb-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs font-semibold text-rose-300">
            {submitError}
          </div>
        )}

        {tournament.organiser_whatsapp && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
            <div className="text-xs text-emerald-100">
              <div className="font-extrabold">Need help with registration or payment?</div>
              <div className="text-[11px] text-emerald-300/80">Chat directly with the tournament organiser</div>
            </div>
            <a
              href={`https://wa.me/${String(tournament.organiser_whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(
                `Hi, I have a query regarding player registration for ${tournament.name} (${tournament.code}).`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 transition"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp Organiser
            </a>
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleStep1Next} className="rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4">
            {/* Player Image */}
            {sf.photo_url.enabled && (
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-300 mb-2">
                  {sf.photo_url.label}{' '}
                  {sf.photo_url.required ? (
                    <span className="text-rose-400">* (Necessary)</span>
                  ) : (
                    <span className="text-slate-500 font-normal">(Optional)</span>
                  )}
                </label>
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-700 bg-slate-900/70 p-4 hover:border-amber-400 transition cursor-pointer">
                  {form.photo_url ? (
                    <img src={form.photo_url} alt="Player preview" className="max-h-48 max-w-full rounded-xl object-contain bg-slate-950 p-1 border border-amber-400/50 shadow-lg" />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-800 text-amber-400">
                      <Camera className="h-8 w-8" />
                    </div>
                  )}
                  <span className="text-xs font-bold text-amber-400">
                    {form.photo_url ? 'Tap to change player photo' : 'Upload Player Photo'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageUpload('photo_url', e.target.files?.[0], e)}
                  />
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                {sf.name.label} <span className="text-rose-400">* (Necessary)</span>
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Full Name"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-sm text-white uppercase focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {(sf.phone.enabled || sf.place.enabled) && (
              <div className={`grid gap-3 ${sf.phone.enabled && sf.place.enabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {sf.phone.enabled && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                      {sf.phone.label}{' '}
                      {sf.phone.required ? (
                        <span className="text-rose-400">* (Necessary)</span>
                      ) : (
                        <span className="text-slate-500 font-normal">(Optional)</span>
                      )}
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                      <input
                        required={sf.phone.required}
                        type="tel"
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="+91 9876543210"
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {sf.place.enabled && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                      {sf.place.label}{' '}
                      {sf.place.required && <span className="text-rose-400">* (Necessary)</span>}
                    </label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                      <input
                        required={sf.place.required}
                        value={form.place}
                        onChange={(e) => setForm({ ...form, place: e.target.value })}
                        placeholder="Town / City"
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2.5 text-sm text-white uppercase focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Playing Category */}
            {sf.category.enabled && (
              <div>
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1.5">
                  {sf.category.label} ({tournament.sport}){' '}
                  {sf.category.required ? <span className="text-rose-400">*</span> : <span className="text-slate-500 font-normal">(Optional)</span>}
                </label>
                <div className="flex flex-wrap gap-2">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setForm({ ...form, category: cat })}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold uppercase cursor-pointer transition ${
                        activeCategory === cat
                          ? 'border-amber-400 bg-amber-400 text-slate-950'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Jersey Size, Jersey Name, Jersey Number */}
            {(sf.jersey_size.enabled || sf.jersey_name.enabled || sf.jersey_number.enabled) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {sf.jersey_size.enabled && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                      {sf.jersey_size.label}{' '}
                      {sf.jersey_size.required && <span className="text-rose-400">*</span>}
                    </label>
                    <div className="relative">
                      <Shirt className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                      <select
                        required={sf.jersey_size.required}
                        value={activeJerseySize}
                        onChange={(e) => setForm({ ...form, jersey_size: e.target.value })}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-8 pr-2 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                      >
                        {!sf.jersey_size.required && <option value="">Optional</option>}
                        {jerseySizes.map((sz) => (
                          <option key={sz} value={sz}>{sz}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {sf.jersey_name.enabled && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                      {sf.jersey_name.label}{' '}
                      {sf.jersey_name.required && <span className="text-rose-400">*</span>}
                    </label>
                    <input
                      required={sf.jersey_name.required}
                      value={form.jersey_name}
                      onChange={(e) => setForm({ ...form, jersey_name: e.target.value })}
                      placeholder="Name on back"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs text-white uppercase focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                )}

                {sf.jersey_number.enabled && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold uppercase text-slate-400">
                        {sf.jersey_number.label}{' '}
                        {sf.jersey_number.required && <span className="text-rose-400">*</span>}
                      </label>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, jersey_number: 'NIL' })}
                        className="text-[10px] font-bold uppercase text-amber-400 hover:underline cursor-pointer"
                      >
                        Set NIL
                      </button>
                    </div>
                    <input
                      required={sf.jersey_number.required}
                      value={form.jersey_number}
                      onChange={(e) => setForm({ ...form, jersey_number: e.target.value })}
                      placeholder="07 or NIL"
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Organiser Custom Fields */}
            {customFields.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-800">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400">
                  Additional Tournament Details
                </div>
                {customFields.map((cf) => {
                  const val = form.custom_fields?.[cf.id];
                  const updateCustom = (nextVal) =>
                    setForm((prev) => ({
                      ...prev,
                      custom_fields: { ...(prev.custom_fields || {}), [cf.id]: nextVal },
                    }));

                  if (cf.type === 'checkbox') {
                    return (
                      <label
                        key={cf.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-slate-200">
                          {cf.label}{' '}
                          {cf.required ? (
                            <span className="text-rose-400">* (Necessary)</span>
                          ) : (
                            <span className="text-slate-500 font-normal">(Optional)</span>
                          )}
                        </span>
                        <input
                          type="checkbox"
                          required={cf.required}
                          checked={Boolean(val)}
                          onChange={(e) => updateCustom(e.target.checked)}
                          className="h-5 w-5 accent-amber-400 cursor-pointer shrink-0"
                        />
                      </label>
                    );
                  }

                  return (
                    <div key={cf.id}>
                      <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                        {cf.label}{' '}
                        {cf.required ? (
                          <span className="text-rose-400">* (Necessary)</span>
                        ) : (
                          <span className="text-slate-500 font-normal">(Optional)</span>
                        )}
                      </label>
                      {cf.type === 'select' ? (
                        <select
                          required={cf.required}
                          value={String(val ?? '')}
                          onChange={(e) => updateCustom(e.target.value)}
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        >
                          <option value="">Select {cf.label}...</option>
                          {(cf.options || []).map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : cf.type === 'textarea' ? (
                        <textarea
                          rows={3}
                          required={cf.required}
                          value={String(val ?? '')}
                          onChange={(e) => updateCustom(e.target.value)}
                          placeholder={cf.placeholder || `Enter ${cf.label}`}
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      ) : (
                        <input
                          required={cf.required}
                          type={cf.type === 'number' ? 'number' : cf.type === 'date' ? 'date' : 'text'}
                          value={String(val ?? '')}
                          onChange={(e) => updateCustom(e.target.value)}
                          placeholder={cf.placeholder || `Enter ${cf.label}`}
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-2xl bg-amber-400 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer shadow-lg"
            >
              {showPaymentStep ? 'Next: Player Amount & QR Payment →' : submitting ? 'Submitting...' : 'Submit & Register'}
            </button>
          </form>
        )}

        {step === 2 && showPaymentStep && (
          <form onSubmit={submitRegistration} className="space-y-4">
            <div className="rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4">
              <div className="text-2xl font-black text-amber-400">
                {formatMoney(tournament.registration_fee, tournament.currency_symbol)}
              </div>
              <div className="text-xs font-semibold text-amber-200 mt-0.5">
                Player Registration Amount • {paymentCompulsory ? 'Compulsory Payment' : 'Optional Payment'}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
                <CreditCard className="h-4 w-4 text-amber-400" />
                Scan QR &amp; Upload Payment Screenshot
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-200">
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-400" />
                <span>
                  Scan the QR code with any UPI app and upload your payment screenshot below{' '}
                  <strong>{paymentCompulsory ? '(Necessary)' : '(Optional)'}</strong>.
                </span>
              </div>

              <div className="flex flex-col items-center py-2">
                <div className="rounded-2xl bg-white p-3 shadow-lg">
                  <img src={qrImageSrc} alt="UPI Payment QR" className="h-48 w-48 object-contain" />
                </div>
              </div>

              <div className="space-y-2.5 text-xs border-t border-slate-800 pt-4">
                {tournament.upi_payee_name && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Payee Name</span>
                    <span className="font-extrabold text-white">{tournament.upi_payee_name}</span>
                  </div>
                )}
                {tournament.upi_id && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">UPI ID / VPA</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-white">{tournament.upi_id}</span>
                      <button
                        type="button"
                        onClick={() => copyValue('upi', tournament.upi_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-amber-400 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" /> {copiedField === 'upi' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}
                {tournament.upi_phone && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Phone (UPI)</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-white">{tournament.upi_phone}</span>
                      <button
                        type="button"
                        onClick={() => copyValue('phone', tournament.upi_phone)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-amber-400 cursor-pointer"
                      >
                        <Copy className="h-3 w-3" /> {copiedField === 'phone' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2">
                <label className="block text-xs font-bold uppercase text-slate-300 mb-2">
                  Payment Screenshot {paymentCompulsory && <span className="text-rose-400">*</span>}
                </label>
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-700 bg-slate-900/70 p-4 hover:border-amber-400 transition cursor-pointer">
                  {form.payment_screenshot_url ? (
                    <img src={form.payment_screenshot_url} alt="Payment receipt" className="max-h-52 rounded-xl object-contain" />
                  ) : (
                    <Upload className="h-7 w-7 text-amber-400" />
                  )}
                  <span className="text-xs font-bold text-amber-400">
                    {form.payment_screenshot_url ? 'Tap to replace screenshot' : 'Upload Payment Screenshot'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageUpload('payment_screenshot_url', e.target.files?.[0], e)}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-2xl border border-slate-700 py-3 text-xs font-bold uppercase text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  ← Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-2xl bg-emerald-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Submitting...'
                    : !paymentCompulsory && !form.payment_screenshot_url
                    ? 'Skip Payment & Register'
                    : 'Submit & Register'}
                </button>
              </div>
            </div>
          </form>
        )}

        <AppFooter />
      </main>

      <ImageCropModal
        file={cropJob?.file}
        defaultAspect={cropJob?.aspect || '4:5'}
        title={cropJob?.title || 'Adjust Image'}
        onCancel={() => setCropJob(null)}
        onConfirm={(dataUrl) => {
          if (cropJob?.field) {
            setForm((prev) => ({ ...prev, [cropJob.field]: dataUrl }));
            setSubmitError('');
          }
          setCropJob(null);
        }}
      />
    </div>
  );
}
