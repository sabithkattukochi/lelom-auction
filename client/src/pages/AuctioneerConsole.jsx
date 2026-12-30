import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Gavel,
  Monitor,
  Smartphone,
  SkipForward,
  Shuffle,
  Sparkles,
  Dices,
  Undo2,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Volume2,
  VolumeX,
  Plus,
  Trash2,
  Upload,
  Lock,
  Wifi,
  Settings,
  Users,
  IdCard,
  RefreshCw,
  Eye,
  X,
  Pencil,
  Copy,
  Download,
  FileText,
  LogIn,
  MessageCircle,
  Trophy,
  Timer,
  Hand,
  ShieldCheck,
  AlertTriangle,
  FileSpreadsheet,
  History,
  Flame,
  ImageDown,
  Share2,
  Globe,
  Link2,
  Unlock,
  CalendarClock,
  Coins,
  BarChart3,
  CreditCard,
  Search,
  Radio,
} from 'lucide-react';
import { apiRequest, useTournamentLive } from '../lib/api.js';
import { getStoredUser } from '../lib/auth.js';
import {
  ASSIGNED_ROLE_OPTIONS,
  buildTournamentPath,
  copyToClipboard,
  formatMoney,
  fromDatetimeLocalValue,
  getAssignedRoleMeta,
  getCategoriesForSport,
  getDefaultCategoryForSport,
  getDefaultJerseySizeForConfig,
  getJerseySizesForConfig,
  SPORTS_LIST,
  toDatetimeLocalValue,
} from '../lib/format.js';
import {
  downloadFilteredPlayersImage,
  downloadFilteredPlayersPdf,
  downloadPlayerCardImage,
  downloadPlayersPaymentsCsv,
  downloadPlayersPaymentsExcel,
  downloadPlayersPaymentsPdf,
  downloadTeamCsv,
  downloadTeamExcel,
  downloadTeamImage,
  downloadTournamentBackupJson,
  downloadTournamentSummaryPoster,
} from '../lib/exportSquad.js';
import { compressImageFile, validateImageFile } from '../lib/image.js';
import { useDebouncedValue } from '../lib/useDebouncedValue.js';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { ConsoleSkeleton } from '../components/PageSkeletons.jsx';
import { playBidBeep, playCoinToss, playDrawTick, playPaddlePing, playSoldGavel, playUnsoldTone } from '../lib/sound.js';
import { PlayerCard } from '../components/PlayerCard.jsx';
import { DrawnPlayersList, getDrawnPlayers } from '../components/DrawnPlayersList.jsx';
import { LastSoldCard } from '../components/LastSoldCard.jsx';
import { SafeImg } from '../components/SafeImg.jsx';
import { StageEffectsOverlay, REVEAL_OVERRIDE_OPTIONS } from '../components/StageEffectsOverlay.jsx';
import { AuthModal } from '../components/AuthModal.jsx';
import { ImageCropModal } from '../components/ImageCropModal.jsx';
import { ShotClockBadge } from '../components/ShotClockBadge.jsx';
import { BulkImportModal } from '../components/BulkImportModal.jsx';
import { RetainPlayerModal } from '../components/RetainPlayerModal.jsx';
import { ShareTournamentModal } from '../components/ShareTournamentModal.jsx';
import { SPONSOR_PLACEMENTS, SponsorDisplay } from '../components/SponsorDisplay.jsx';
import { GroupDrawPanel } from '../components/GroupDrawPanel.jsx';
import { getNormalizedRegForm, RegistrationFormBuilder } from '../components/RegistrationFormBuilder.jsx';
import { ColoredDateTimeInput } from '../components/ColoredDateTimeInput.jsx';
import { PlayerCardsPdfModal } from '../components/PlayerCardsPdfModal.jsx';
import { buildDeveloperWhatsAppUrl } from '../components/AppFooter.jsx';
import { HomeButton, ThemeControls } from '../components/ThemeControls.jsx';
import { TeamStandingsTable } from '../components/TeamStandingsTable.jsx';
import { TeamsFilterExportBar, useFilteredTeams } from '../components/TeamsFilterExportBar.jsx';
import { CARD_THEMES, UI_THEMES } from '../lib/themes.js';

const emptyTeamForm = {
  id: null,
  name: '',
  short_name: '',
  color: '#10b981',
  logo_url: '',
  owner_name: '',
  owner_image_url: '',
  co_owner_name: '',
  co_owner_image_url: '',
  sponsor_name: '',
  sponsor_logo_url: '',
  icon_name: '',
  icon_image_url: '',
  icon_role: '',
  budget: '',
};

const emptyPlayerForm = {
  id: null,
  lot_number: '',
  name: '',
  phone: '',
  place: '',
  category: '',
  jersey_size: '',
  jersey_name: '',
  jersey_number: '',
  auction_set: '',
  base_price: '',
  photo_url: '',
  stats_text: '',
  assigned_role: '',
  auction_status: '',
  custom_fields: {},
};

export function AuctioneerConsole() {
  const { code } = useParams();
  const navigate = useNavigate();
  const { snapshot, setSnapshot, loading, error, connected, refresh } = useTournamentLive(code);

  const [user, setUser] = useState(() => getStoredUser());
  const [showAuth, setShowAuth] = useState(false);

  const [tab, setTab] = useState('STAGE'); // STAGE | PLAYERS | TEAMS | INFO
  const [queueFilter, setQueueFilter] = useState('YET_TO_CALL');
  const [selectedSet, setSelectedSet] = useState('');
  const [queueSearch, setQueueSearch] = useState('');
  const [customBid, setCustomBid] = useState('');
  const [manualTeamId, setManualTeamId] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [consoleRevealMode, setConsoleRevealMode] = useState(() => {
    try {
      return localStorage.getItem(`lelom_console_reveal_${code}`) || 'AUTO';
    } catch {
      return 'AUTO';
    }
  });
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [cropJob, setCropJob] = useState(null);
  const [infoSaved, setInfoSaved] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [retainTarget, setRetainTarget] = useState(null);
  const [copiedPaddleId, setCopiedPaddleId] = useState(null);
  const [playerSetFilter, setPlayerSetFilter] = useState('ALL');
  const [showShare, setShowShare] = useState(false);
  const [showCardsPdfModal, setShowCardsPdfModal] = useState(false);
  const [showBasePriceInCard, setShowBasePriceInCard] = useState(true);
  const [approvalLockModal, setApprovalLockModal] = useState(null);
  const [reopenModal, setReopenModal] = useState(null);
  const [viewerStats, setViewerStats] = useState(null);

  // Players tab state
  const [playerApprovalFilter, setPlayerApprovalFilter] = useState('APPROVED'); // APPROVED | PENDING | REJECTED | ALL
  const [paymentFilter, setPaymentFilter] = useState('ALL'); // ALL | PAID | PENDING | PROOF
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerVisibleCount, setPlayerVisibleCount] = useState(24);
  const debouncedPlayerSearch = useDebouncedValue(playerSearch, 220);
  const debouncedQueueSearch = useDebouncedValue(queueSearch, 180);
  const [playerForm, setPlayerForm] = useState(emptyPlayerForm);
  const [showPlayerModal, setShowPlayerModal] = useState(false);
  const [previewReceipt, setPreviewReceipt] = useState(null);

  // Teams tab state
  const [teamForm, setTeamForm] = useState(emptyTeamForm);
  const [editTeamForm, setEditTeamForm] = useState(null);

  // Tournament Info tab state
  const [infoSection, setInfoSection] = useState('BASIC'); // BASIC | AUCTION | PLAYER_FORM | SPONSORS | PRIVACY | GROUPS
  const [infoForm, setInfoForm] = useState(null);
  const [newSponsor, setNewSponsor] = useState({ name: '', tier: 'TITLE SPONSOR', logo_url: '', placements: [] });
  const [editingSponsorIdx, setEditingSponsorIdx] = useState(null);
  const [newSet, setNewSet] = useState('');
  const [newSetPrice, setNewSetPrice] = useState('');
  const [newCoOrg, setNewCoOrg] = useState({ name: '', phone: '', email: '' });

  const tournament = snapshot?.tournament;
  const teams = snapshot?.teams || [];
  const players = snapshot?.players || [];
  const organizers = snapshot?.organizers || [];
  const auditLogs = snapshot?.auditLogs || [];
  const activePlayer = snapshot?.activePlayer;
  const leadingTeam = snapshot?.leadingTeam;
  const activeBids = snapshot?.activeBids || [];
  const paddleRequests = tournament?.paddle_requests || [];
  const isOrganizer = Boolean(snapshot?.isOrganizer);
  const isCreator = Boolean(snapshot?.isCreator);
  const mostExpensive = snapshot?.highlights?.mostExpensivePlayer || null;

  useEffect(() => {
    const onAuthChanged = () => {
      setUser(getStoredUser());
      refresh();
    };
    window.addEventListener('lelom-auth-changed', onAuthChanged);
    return () => window.removeEventListener('lelom-auth-changed', onAuthChanged);
  }, [refresh]);

  useEffect(() => {
    if (tournament && !infoForm) {
      setInfoForm({
        code: tournament.code,
        name: tournament.name,
        sport: tournament.sport,
        status: tournament.status,
        date_time: tournament.date_time || '',
        auction_date_time: tournament.auction_date_time || '',
        venue: tournament.venue || '',
        currency_symbol: tournament.currency_symbol || '₹',
        max_teams: tournament.max_teams || 12,
        max_players: tournament.max_players || 120,
        budget_per_team: tournament.budget_per_team,
        base_bid: tournament.base_bid,
        bid_increment: tournament.bid_increment,
        min_squad_size: tournament.min_squad_size,
        max_squad_size: tournament.max_squad_size,
        logo_url: tournament.logo_url || '',
        banner_url: tournament.banner_url || '',
        payment_required: Boolean(tournament.payment_required),
        registration_fee: tournament.registration_fee || 0,
        upi_id: tournament.upi_id || '',
        upi_payee_name: tournament.upi_payee_name || '',
        upi_phone: tournament.upi_phone || '',
        upi_qr_url: tournament.upi_qr_url || '',
        auctioneer_name: tournament.auctioneer_name || '',
        auctioneer_image_url: tournament.auctioneer_image_url || '',
        sponsors: Array.isArray(tournament.sponsors) ? tournament.sponsors : [],
        sponsor_config:
          tournament.sponsor_config && typeof tournament.sponsor_config === 'object'
            ? tournament.sponsor_config
            : { mode: 'STATIC', placements: ['INFO'] },
        auction_sets: Array.isArray(tournament.auction_sets) ? tournament.auction_sets : [],
        set_base_prices: tournament.set_base_prices && typeof tournament.set_base_prices === 'object' ? tournament.set_base_prices : {},
        prize_pool: tournament.prize_pool || '',
        match_format: tournament.match_format || '',
        helpline: tournament.helpline || '',
        avail_mode: tournament.avail_mode || 'NEXT',
        shot_clock_seconds: Number(tournament.shot_clock_seconds) || 0,
        paddle_mode: Boolean(tournament.paddle_mode),
        crowd_saver_mode: Boolean(tournament.crowd_saver_mode),
        visibility: tournament.visibility || 'PUBLIC',
        registration_locked: Boolean(tournament.registration_locked),
        registration_deadline: toDatetimeLocalValue(tournament.registration_deadline),
        registration_lock_on_max:
          tournament.registration_lock_on_max === undefined ? true : Boolean(tournament.registration_lock_on_max),
        registration_cap_basis: tournament.registration_cap_basis || 'REGISTERED',
        registration_form: getNormalizedRegForm(tournament.registration_form),
        ui_theme: tournament.ui_theme || 'MIDNIGHT_GOLD',
        card_theme: tournament.card_theme || 'ROYAL_GOLD',
      });
    }
  }, [tournament, infoForm]);

  useEffect(() => {
    if (snapshot?.viewerStats) {
      setViewerStats(snapshot.viewerStats);
    }
  }, [snapshot?.viewerStats]);

  useEffect(() => {
    if (!code || !snapshot?.isOrganizer) return undefined;
    let cancelled = false;
    const pullStats = async () => {
      try {
        const res = await apiRequest(`/tournaments/${encodeURIComponent(code)}/viewer-stats`);
        if (!cancelled && res?.ok) setViewerStats(res);
      } catch {
        // ignore transient errors
      }
    };
    const id = setInterval(pullStats, 20000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [code, snapshot?.isOrganizer]);

  // Sound ping when a team raises digital paddle
  const paddleCount = paddleRequests.length;
  useEffect(() => {
    if (soundOn && paddleCount > 0) {
      playPaddlePing();
    }
  }, [paddleCount, soundOn]);

  const drawnPlayers = useMemo(() => getDrawnPlayers(players, activePlayer), [players, activePlayer]);
  const teamFilterState = useFilteredTeams(teams);

  const queuePlayers = useMemo(() => {
    const q = debouncedQueueSearch.trim().toLowerCase();
    return players.filter((p) => {
      if (p.approval_status !== 'APPROVED') return false;
      if (p.auction_status !== queueFilter) return false;
      if (selectedSet && p.auction_set !== selectedSet) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.player_code.toLowerCase().includes(q) ||
        String(p.lot_number).includes(q)
      );
    });
  }, [players, queueFilter, selectedSet, debouncedQueueSearch]);

  useEffect(() => {
    setPlayerVisibleCount(24);
  }, [playerApprovalFilter, playerSetFilter, paymentFilter, debouncedPlayerSearch]);

  const managedPlayers = useMemo(() => {
    const q = debouncedPlayerSearch.trim().toLowerCase();
    return players.filter((p) => {
      if (playerApprovalFilter !== 'ALL' && p.approval_status !== playerApprovalFilter) return false;
      if (playerSetFilter !== 'ALL' && (p.auction_set || '') !== playerSetFilter) return false;
      const isPaid = String(p.payment_status || '').toUpperCase() === 'PAID';
      if (paymentFilter === 'PAID' && !isPaid) return false;
      if (paymentFilter === 'PENDING' && isPaid) return false;
      if (paymentFilter === 'PROOF' && !p.has_payment_proof && !p.payment_screenshot_url) return false;
      if (q) {
        return (
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.player_code || '').toLowerCase().includes(q) ||
          String(p.lot_number || '').includes(q) ||
          String(p.phone || '').toLowerCase().includes(q) ||
          String(p.place || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [players, playerApprovalFilter, playerSetFilter, paymentFilter, debouncedPlayerSearch]);

  const visibleManagedPlayers = useMemo(
    () => managedPlayers.slice(0, playerVisibleCount),
    [managedPlayers, playerVisibleCount]
  );
  const hasManagedFilters = Boolean(
    playerSetFilter !== 'ALL' || paymentFilter !== 'ALL' || playerSearch.trim() || managedPlayers.length < players.length
  );
  const managedFilterLabel = [
    playerApprovalFilter,
    playerSetFilter !== 'ALL' ? `Set: ${playerSetFilter}` : '',
    paymentFilter !== 'ALL' ? `Payment: ${paymentFilter}` : '',
    playerSearch.trim() ? `Search: ${playerSearch.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' • ');

  const analyticsData = useMemo(() => {
    const approved = players.filter((p) => p.approval_status === 'APPROVED');
    const sold = approved.filter((p) => p.auction_status === 'SOLD');
    const unsold = approved.filter((p) => p.auction_status === 'UNSOLD');
    const topSold = [...sold].sort((a, b) => (Number(b.sold_price) || 0) - (Number(a.sold_price) || 0)).slice(0, 8);
    const maxSoldPrice = Math.max(1, Number(topSold[0]?.sold_price) || 1);
    const totalAuctionSpend = sold.reduce((sum, p) => sum + (Number(p.sold_price) || 0), 0);
    const roleMap = new Map();
    for (const p of approved) {
      const cat = String(p.category || 'OTHER').toUpperCase();
      const entry = roleMap.get(cat) || { category: cat, total: 0, sold: 0, spend: 0 };
      entry.total += 1;
      if (p.auction_status === 'SOLD') {
        entry.sold += 1;
        entry.spend += Number(p.sold_price) || 0;
      }
      roleMap.set(cat, entry);
    }
    return {
      approvedCount: approved.length,
      soldCount: sold.length,
      unsoldCount: unsold.length,
      remainingCount: approved.filter((p) => p.auction_status === 'YET_TO_CALL').length,
      totalAuctionSpend,
      avgSoldPrice: sold.length ? Math.round(totalAuctionSpend / sold.length) : 0,
      topSold,
      maxSoldPrice,
      roles: [...roleMap.values()].sort((a, b) => b.total - a.total),
    };
  }, [players]);

  function promptDeveloperApproval(customMessage = '', customWhatsappUrl = '', kind = 'AUCTION') {
    const tName = tournament?.name || 'Tournament';
    const tCode = tournament?.code || code;
    const isReg = kind === 'REGISTRATION';
    const defaultWa = buildDeveloperWhatsAppUrl(
      isReg
        ? `Hi, please approve & unlock player registration for tournament "${tName}" (Code: ${tCode}) on LELOM.`
        : `Hi, please approve & unlock live auction for tournament "${tName}" (Code: ${tCode}) on LELOM.`
    );
    setApprovalLockModal({
      kind: isReg ? 'REGISTRATION' : 'AUCTION',
      title: isReg ? 'Contact Developer to Unlock Registration' : 'Contact Developer to Start Auction',
      message:
        customMessage ||
        (isReg
          ? 'Player registration is locked until approved by the developer. Please contact the developer on WhatsApp to unlock player registration.'
          : 'Auction bidding and selling are locked until approved by the developer. Please contact the developer on WhatsApp to unlock your live auction.'),
      whatsappUrl: customWhatsappUrl || defaultWa,
    });
  }

  async function apiCall(path, method = 'POST', body = {}) {
    setActionError('');
    setBusy(true);
    try {
      const data = await apiRequest(`/tournaments/${code}${path}`, {
        method,
        body: JSON.stringify(body),
      });
      if (data?.tournament) {
        setSnapshot((prev) => ({ ...data, isOrganizer: prev?.isOrganizer ?? true, isCreator: prev?.isCreator }));
      }
      return data;
    } catch (err) {
      if (err.code === 'AUCTION_APPROVAL_REQUIRED') {
        promptDeveloperApproval(err.message, err.whatsappUrl, 'AUCTION');
      } else if (err.code === 'REGISTRATION_APPROVAL_REQUIRED') {
        promptDeveloperApproval(err.message, err.whatsappUrl, 'REGISTRATION');
      } else {
        setActionError(err.message);
      }
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function handleSuperAdminApproveAuction(approved = true) {
    setActionError('');
    setBusy(true);
    try {
      const data = await apiRequest(`/super-admin/tournaments/${code}/auction-approval`, {
        method: 'POST',
        body: JSON.stringify({ approved }),
      });
      if (data?.snapshot?.tournament) {
        setSnapshot((prev) => ({ ...data.snapshot, isOrganizer: prev?.isOrganizer ?? true, isCreator: prev?.isCreator }));
      }
      if (approved) setApprovalLockModal(null);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSuperAdminApproveRegistration(approved = true) {
    setActionError('');
    setBusy(true);
    try {
      const data = await apiRequest(`/super-admin/tournaments/${code}/registration-approval`, {
        method: 'POST',
        body: JSON.stringify({ approved }),
      });
      if (data?.snapshot?.tournament) {
        setSnapshot((prev) => ({ ...data.snapshot, isOrganizer: prev?.isOrganizer ?? true, isCreator: prev?.isCreator }));
      }
      if (approved) setApprovalLockModal(null);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function pickImage(file, setter, options = {}, event = null) {
    if (event?.target) event.target.value = '';
    if (!file) return;
    const check = validateImageFile(file);
    if (!check.ok) {
      setActionError(check.error);
      return;
    }
    setActionError('');
    setCropJob({
      file,
      setter,
      aspect: options.aspect || '1:1',
      title: options.title || 'Adjust Image',
      maxOutputDim: options.maxOutputDim || 680,
    });
  }

  async function handleSelectPlayer(payload = {}) {
    if (!tournament?.auction_approved) {
      promptDeveloperApproval();
      return;
    }
    try {
      const effectiveMode = String(payload.mode || tournament?.avail_mode || 'NEXT').toUpperCase();
      await apiCall('/auction/select-player', 'POST', { ...payload, auctionSet: selectedSet });
      if (soundOn && effectiveMode === 'TOSS') {
        playCoinToss();
      } else if (soundOn && (effectiveMode === 'DRAW' || effectiveMode === 'CONFETTI')) {
        playDrawTick();
      }
    } catch {
      // handled
    }
  }

  async function handleBidForTeam(teamId, overrideAmount = null) {
    if (!tournament?.auction_approved) {
      promptDeveloperApproval();
      return;
    }
    try {
      await apiCall('/auction/bid', 'POST', {
        teamId,
        amount: overrideAmount ? Number(overrideAmount) : undefined,
      });
      if (soundOn) playBidBeep();
      setCustomBid('');
    } catch {
      // handled
    }
  }

  async function handleSold(options = {}) {
    if (!tournament?.auction_approved) {
      promptDeveloperApproval();
      return;
    }
    try {
      await apiCall('/auction/sold', 'POST', options && options.zeroAmount ? { zeroAmount: true, teamId: options.teamId, assignedRole: options.assignedRole } : undefined);
      if (soundOn) playSoldGavel();
    } catch {
      // handled
    }
  }

  async function handleUnsold() {
    if (!tournament?.auction_approved) {
      promptDeveloperApproval();
      return;
    }
    try {
      await apiCall('/auction/unsold', 'POST');
      if (soundOn) playUnsoldTone();
    } catch {
      // handled
    }
  }

  async function handleUndoSold(playerId = null) {
    if (!tournament?.auction_approved) {
      promptDeveloperApproval();
      return;
    }
    try {
      await apiCall('/auction/undo-sold', 'POST', playerId ? { playerId } : {});
    } catch {
      // handled
    }
  }

  async function handleBulkImport(importedRows) {
    await apiCall('/players/bulk', 'POST', { players: importedRows });
    setPlayerApprovalFilter('APPROVED');
  }

  async function handleRetainPlayer(playerId, teamId, amount, assignedRole = 'RETAINED') {
    await apiCall(`/players/${playerId}/retain`, 'POST', { teamId, amount, assignedRole });
    if (soundOn && activePlayer?.id === playerId) playSoldGavel();
  }

  // Stage keyboard shortcuts: N = Next, S = Sold, U = Unsold, Z = Undo Bid, 1-9 = Bid for Team #1..9
  useEffect(() => {
    if (!isOrganizer || tab !== 'STAGE' || showPlayerModal || editTeamForm || showBulkImport || retainTarget || cropJob || approvalLockModal || showCardsPdfModal) return undefined;
    function onKeyDown(e) {
      const tag = String(e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey || busy) return;
      const k = e.key.toLowerCase();
      if (!tournament?.auction_approved && ['n', 's', 'u'].includes(k)) {
        e.preventDefault();
        promptDeveloperApproval();
        return;
      }
      if (k === 'n') {
        e.preventDefault();
        handleSelectPlayer({});
      } else if (k === 's' && activePlayer && leadingTeam) {
        e.preventDefault();
        handleSold();
      } else if (k === 'u' && activePlayer) {
        e.preventDefault();
        handleUnsold();
      } else if (k === 'z' && activePlayer && activeBids.length > 0) {
        e.preventDefault();
        apiCall('/auction/undo-bid', 'POST').catch(() => {});
      } else if (/^[1-9]$/.test(k) && activePlayer) {
        const tm = teams[Number(k) - 1];
        if (tm && !tm.isSquadFull && tournament.leading_team_id !== tm.id) {
          e.preventDefault();
          handleBidForTeam(tm.id, customBid || null);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function openEditTeam(tm) {
    if (!tm) return;
    const validHexColor = /^#[0-9a-fA-F]{6}$/.test(String(tm.color || '')) ? tm.color : '#10b981';
    setActionError('');
    setEditTeamForm({
      id: tm.id,
      name: tm.name || '',
      short_name: tm.short_name || '',
      color: validHexColor,
      logo_url: tm.logo_url || '',
      owner_name: tm.owner_name || '',
      owner_image_url: tm.owner_image_url || '',
      co_owner_name: tm.co_owner_name || '',
      co_owner_image_url: tm.co_owner_image_url || '',
      sponsor_name: tm.sponsor_name || '',
      sponsor_logo_url: tm.sponsor_logo_url || '',
      icon_name: tm.icon_name || '',
      icon_image_url: tm.icon_image_url || '',
      icon_role: tm.icon_role || '',
      budget: tm.budget ?? tournament?.budget_per_team ?? '',
    });
  }

  async function saveTeamPayload(formState, onReset) {
    const trimmedName = String(formState.name || '').trim();
    if (trimmedName.length < 2) {
      setActionError('Team name must be at least 2 characters.');
      return;
    }
    try {
      const payload = {
        ...formState,
        name: trimmedName,
        budget: formState.budget !== '' && formState.budget !== null && formState.budget !== undefined
          ? Number(formState.budget)
          : tournament.budget_per_team,
      };
      if (formState.id) {
        await apiCall(`/teams/${formState.id}`, 'PATCH', payload);
      } else {
        await apiCall('/teams', 'POST', payload);
      }
      onReset();
    } catch {
      // handled
    }
  }

  function handleSaveTeam(e) {
    e.preventDefault();
    saveTeamPayload(teamForm, () => setTeamForm(emptyTeamForm));
  }

  function handleUpdateTeamModal(e) {
    e.preventDefault();
    if (!editTeamForm) return;
    saveTeamPayload(editTeamForm, () => setEditTeamForm(null));
  }

  function renderTeamFormFields(form, setForm) {
    const setField = (key, value) => setForm((prev) => ({ ...(prev || emptyTeamForm), [key]: value }));
    return (
      <>
        <div className="grid grid-cols-4 gap-2">
          <div className="col-span-2">
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Team Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="e.g. Royal Strikers"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Short</label>
            <input
              maxLength={6}
              value={form.short_name}
              onChange={(e) => setField('short_name', e.target.value.toUpperCase())}
              placeholder="RSK"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm uppercase text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Color</label>
            <input
              type="color"
              value={/^#[0-9a-fA-F]{6}$/.test(String(form.color || '')) ? form.color : '#10b981'}
              onChange={(e) => setField('color', e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-700 bg-slate-900 p-1 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Team Logo</label>
            <div className="flex gap-1.5">
              <input
                value={form.logo_url}
                onChange={(e) => setField('logo_url', e.target.value)}
                placeholder="URL or upload"
                className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
              />
              <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-amber-400 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setField('logo_url', u), { aspect: '1:1', title: 'Adjust Team Logo' }, e)} />
              </label>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Team Purse</label>
            <input
              type="number"
              value={form.budget}
              onChange={(e) => setField('budget', e.target.value)}
              placeholder={String(tournament.budget_per_team)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Owner Name</label>
            <input
              value={form.owner_name}
              onChange={(e) => setField('owner_name', e.target.value)}
              placeholder="Owner Name"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Owner Image (Optional)</label>
            <div className="flex gap-1.5">
              <input
                value={form.owner_image_url}
                onChange={(e) => setField('owner_image_url', e.target.value)}
                placeholder="URL or upload"
                className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
              />
              <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-amber-400 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setField('owner_image_url', u), { aspect: '4:5', title: 'Adjust Owner Photo' }, e)} />
              </label>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Co-Owner Name (Optional)</label>
            <input
              value={form.co_owner_name}
              onChange={(e) => setField('co_owner_name', e.target.value)}
              placeholder="Co-Owner Name"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Co-Owner Image (Optional)</label>
            <div className="flex gap-1.5">
              <input
                value={form.co_owner_image_url}
                onChange={(e) => setField('co_owner_image_url', e.target.value)}
                placeholder="URL or upload"
                className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
              />
              <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-amber-400 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setField('co_owner_image_url', u), { aspect: '4:5', title: 'Adjust Co-Owner Photo' }, e)} />
              </label>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Team Sponsor (Optional)</label>
            <input
              value={form.sponsor_name}
              onChange={(e) => setField('sponsor_name', e.target.value)}
              placeholder="Sponsor Name"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Sponsor Logo (Optional)</label>
            <div className="flex gap-1.5">
              <input
                value={form.sponsor_logo_url}
                onChange={(e) => setField('sponsor_logo_url', e.target.value)}
                placeholder="URL or upload"
                className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
              />
              <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-amber-400 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setField('sponsor_logo_url', u), { aspect: '1:1', title: 'Adjust Sponsor Logo' }, e)} />
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-3 space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
            Icon / Captain (Optional)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={form.icon_name}
              onChange={(e) => setField('icon_name', e.target.value)}
              placeholder="Icon / Captain Name"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <input
              value={form.icon_role}
              onChange={(e) => setField('icon_role', e.target.value)}
              placeholder="Role (e.g. Captain / Allrounder)"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex gap-1.5">
            <input
              value={form.icon_image_url}
              onChange={(e) => setField('icon_image_url', e.target.value)}
              placeholder="Icon / Captain Image URL or upload"
              className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
            />
            <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-amber-400 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setField('icon_image_url', u), { aspect: '4:5', title: 'Adjust Icon / Captain Photo' }, e)} />
            </label>
          </div>
        </div>
      </>
    );
  }

  async function handleSavePlayer(e) {
    e.preventDefault();
    try {
      const payload = {
        ...playerForm,
        lot_number: playerForm.id && playerForm.lot_number ? Math.max(1, Number(playerForm.lot_number)) : undefined,
        category: playerForm.category || getDefaultCategoryForSport(tournament.sport),
        jersey_size: playerForm.jersey_size || getDefaultJerseySizeForConfig(tournament.registration_form),
        base_price:
          playerForm.base_price !== '' && playerForm.base_price !== null && playerForm.base_price !== undefined
            ? Number(playerForm.base_price)
            : '',
      };
      if (playerForm.id) {
        await apiCall(`/players/${playerForm.id}`, 'PATCH', payload);
      } else {
        await apiCall('/players', 'POST', payload);
      }
      setShowPlayerModal(false);
      setPlayerForm(emptyPlayerForm);
    } catch {
      // handled
    }
  }

  async function handleSaveInfo(e) {
    e.preventDefault();
    setInfoSaved(false);
    try {
      let sponsorsToSave = Array.isArray(infoForm?.sponsors) ? infoForm.sponsors : [];
      if (newSponsor.name.trim() || newSponsor.logo_url) {
        sponsorsToSave = [
          ...sponsorsToSave,
          {
            ...newSponsor,
            name: newSponsor.name.trim() || newSponsor.tier || 'Official Sponsor',
          },
        ];
        setNewSponsor({ name: '', tier: 'SPONSOR', logo_url: '', placements: [] });
      }
      const data = await apiCall('', 'PATCH', {
        ...infoForm,
        sponsors: sponsorsToSave,
        registration_deadline: fromDatetimeLocalValue(infoForm.registration_deadline),
      });
      const savedCode = data?.tournament?.code;
      setInfoForm((prev) =>
        prev
          ? {
              ...prev,
              code: savedCode || prev.code,
              sponsors: Array.isArray(data?.tournament?.sponsors) ? data.tournament.sponsors : sponsorsToSave,
              sponsor_config: data?.tournament?.sponsor_config || prev.sponsor_config,
              reset_custom_base_prices: false,
            }
          : prev
      );
      setInfoSaved(true);
      setTimeout(() => setInfoSaved(false), 3000);
      if (savedCode && savedCode !== code) {
        navigate(`/t/${savedCode}/console`, { replace: true });
      }
    } catch {
      // handled
    }
  }

  function handleExportCsv() {
    const customDefs = tournament?.registration_form?.customFields || [];
    const header = [
      'Lot',
      'Name',
      'Phone',
      'Place',
      'Category',
      'Approval',
      'AuctionStatus',
      'Team',
      'SoldPrice',
      'JerseyName',
      'JerseySize',
      ...customDefs.map((f) => `"${String(f.label).replace(/"/g, '""')}"`),
    ];
    const rows = managedPlayers.map((p) => [
      p.lot_number,
      `"${String(p.name || '').replace(/"/g, '""')}"`,
      p.phone || '',
      `"${String(p.place || '').replace(/"/g, '""')}"`,
      p.category,
      p.approval_status,
      p.auction_status,
      `"${String(p.sold_team_name || '').replace(/"/g, '""')}"`,
      p.sold_price || 0,
      `"${String(p.jersey_name || '').replace(/"/g, '""')}"`,
      p.jersey_size || '',
      ...customDefs.map((f) => {
        const val = p.custom_fields?.[f.id];
        const txt = typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val ?? '');
        return `"${txt.replace(/"/g, '""')}"`;
      }),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tournament.code}-auction-data.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return <ConsoleSkeleton />;
  }

  if (!tournament) {
    return (
      <div className="min-h-screen bg-[#0b0d12] flex flex-col items-center justify-center p-6 text-center">
        <div className="text-rose-400 font-bold">{error || 'Tournament not found'}</div>
        <Link to="/" className="mt-4 rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950">Back</Link>
      </div>
    );
  }

  if (!isOrganizer) {
    return (
      <div className="min-h-screen bg-[#0b0d12] flex items-center justify-center p-4">
        <AuthModal open={showAuth} onClose={() => setShowAuth(false)} onSuccess={() => { setUser(getStoredUser()); refresh(); }} />
        <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-[#131722] p-6 text-center shadow-2xl space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-400">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-black uppercase text-white">Organising Panel Access</h1>
          <p className="text-xs text-slate-400">
            {user
              ? `Signed in as ${user.name} (${user.phone}). Ask the creator for an Organising Panel Invite Link to manage ${tournament.name}.`
              : `Log in with your registered Organiser or Panel phone number to manage ${tournament.name}.`}
          </p>
          {!user && (
            <button
              onClick={() => setShowAuth(true)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 cursor-pointer"
            >
              <LogIn className="h-4 w-4" /> Login / Sign Up
            </button>
          )}
          <Link to={`/t/${tournament.code}`} className="block text-xs text-amber-400 hover:underline">
            Open Public Tournament View →
          </Link>
        </div>
      </div>
    );
  }

  const nextBidAmount =
    tournament.leading_team_id && tournament.current_bid > 0
      ? tournament.current_bid + (tournament.nextIncrement || tournament.bid_increment)
      : activePlayer?.base_price || tournament.base_bid;

  const categories = getCategoriesForSport(tournament.sport);
  const jerseySizes = getJerseySizesForConfig(tournament.registration_form);
  const defaultCategory = getDefaultCategoryForSport(tournament.sport);
  const defaultJerseySize = getDefaultJerseySizeForConfig(tournament.registration_form);
  const auctionSets = tournament.auction_sets || [];
  const inviteUrl = tournament.panel_invite_token
    ? `${window.location.origin}/t/${tournament.code}/join-panel?token=${tournament.panel_invite_token}`
    : '';

  return (
    <div className="min-h-screen bg-[#0b0d12] text-slate-100 pb-12">
      <StageEffectsOverlay
        event={snapshot.lastEvent}
        currencySymbol={tournament.currency_symbol}
        tournamentName={tournament.name}
        tournamentLogo={tournament.logo_url}
        revealOverride={consoleRevealMode}
      />

      {/* Top Header */}
      <header className="md:sticky top-0 z-30 border-b border-slate-800 bg-[#0b0d12]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5 sm:py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <HomeButton />
            {tournament.logo_url && (
              <img src={tournament.logo_url} alt="Logo" className="h-9 w-9 rounded-xl object-contain bg-slate-950 p-0.5 border border-slate-700" />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-black uppercase text-white truncate">{tournament.name}</span>
                <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-300">
                  {tournament.sport}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Wifi className={`h-3 w-3 ${connected ? 'text-emerald-400' : 'text-amber-400'}`} />
                  {connected ? 'Live Sync' : 'Reconnecting'}
                </span>
                <span>Code: <strong className="text-slate-200 font-mono">{tournament.code}</strong></span>
                {viewerStats && (
                  <button
                    type="button"
                    onClick={() => setTab('ANALYTICS')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-black text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                    title="Organiser-only live audience & visitor counts (click for Analytics)"
                  >
                    <Eye className="h-3 w-3" />
                    <span>{viewerStats.liveViewers ?? 0} Live</span>
                    <span className="text-slate-400">•</span>
                    <span className="text-amber-300">{viewerStats.totalVisitors ?? 0} Visitors</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemeControls tournamentUiTheme={tournament.ui_theme} />
            {user?.isSuperAdmin && (
              <span className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-black uppercase text-rose-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Super Admin
              </span>
            )}
            <button
              onClick={() => setSoundOn((s) => !s)}
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:text-amber-400 cursor-pointer"
              title="Toggle Sound"
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShowShare(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 p-2 sm:px-3 sm:py-1.5 text-xs font-black text-amber-300 hover:bg-amber-400/25 cursor-pointer"
              title="Share Link"
            >
              <Share2 className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Share Link</span>
            </button>
            <Link
              to={`/t/${tournament.code}/projector`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 p-2 sm:px-3 sm:py-1.5 text-xs font-bold text-white hover:bg-slate-700"
              title="Projector"
            >
              <Monitor className="h-3.5 w-3.5 text-amber-400" /> <span className="hidden sm:inline">Projector</span>
            </Link>
            <Link
              to={`/t/${tournament.code}/overlay?bg=transparent&layout=lower`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 p-2 sm:px-3 sm:py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
              title="Open OBS / YouTube Broadcast Overlay"
            >
              <Radio className="h-3.5 w-3.5 text-rose-400" /> <span className="hidden sm:inline">OBS Overlay</span>
            </Link>
            <Link
              to={`/t/${tournament.code}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 p-2 sm:px-3 sm:py-1.5 text-xs font-bold text-white hover:bg-slate-700"
              title="Public View"
            >
              <Smartphone className="h-3.5 w-3.5 text-emerald-400" /> <span className="hidden sm:inline">Public View</span>
            </Link>
          </div>
        </div>

        {/* Console Navigation */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
          {[
            { key: 'STAGE', label: 'Live Auction', icon: Gavel },
            {
              key: 'PLAYERS',
              label: `Players (${snapshot.counts.pendingApproval ? `${snapshot.counts.pendingApproval} pending • ` : ''}${players.length})`,
              icon: IdCard,
            },
            { key: 'TEAMS', label: `Teams (${teams.length}/${tournament.max_teams})`, icon: Users },
            { key: 'ANALYTICS', label: 'Analytics', icon: BarChart3 },
            { key: 'INFO', label: 'Tournament Info & Panel', icon: Settings },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider cursor-pointer transition ${
                tab === key ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-5">
        {error && (
          <div className="mb-3 flex items-center justify-between rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
            <span>Temporary sync interruption ({error}) — auto-reconnecting...</span>
            <button type="button" onClick={() => refresh()} className="underline ml-4 cursor-pointer shrink-0">
              Retry Now
            </button>
          </div>
        )}
        {actionError && (
          <div className="mb-4 flex items-center justify-between rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-semibold text-rose-200">
            <span>{actionError}</span>
            <button onClick={() => setActionError('')} className="underline ml-4 cursor-pointer">Dismiss</button>
          </div>
        )}

        {/* TAB 1: LIVE STAGE (WITH CONFETTI, DRAW, RANDOM & MANUAL PLAYER SELECTION) */}
        {tab === 'STAGE' && (
          <div className="space-y-4">
            {!tournament.auction_approved && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/45 bg-gradient-to-r from-rose-500/15 via-amber-500/10 to-[#131722] px-4 py-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <Lock className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black uppercase tracking-wider text-rose-200">
                      Auction Locked — Developer Approval Required
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      You can manage players, teams &amp; settings now. Bidding and selling stay locked until approved by the developer.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildDeveloperWhatsAppUrl(
                      `Hi, please approve & unlock live auction for tournament "${tournament.name}" (Code: ${tournament.code}) on LELOM.`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 shadow"
                  >
                    <MessageCircle className="h-4 w-4" /> Contact Developer on WhatsApp
                  </a>
                  {user?.isSuperAdmin && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSuperAdminApproveAuction(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                    >
                      <Unlock className="h-3.5 w-3.5" /> Super Admin: Approve &amp; Unlock
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-400/10 px-4 py-2.5 text-xs">
              {mostExpensive ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="font-black uppercase tracking-wider text-amber-300 shrink-0">Top Buy:</span>
                  <span className="font-extrabold text-white truncate">#{mostExpensive.lot_number} {mostExpensive.name}</span>
                  <span className="text-slate-400 hidden sm:inline">({mostExpensive.category}{mostExpensive.sold_team_name ? ` • ${mostExpensive.sold_team_name}` : ''})</span>
                  <span className="font-display text-base font-black text-emerald-400 shrink-0">
                    {formatMoney(mostExpensive.sold_price, tournament.currency_symbol)}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-slate-300 font-bold">
                  <Trophy className="h-4 w-4 text-amber-400" />
                  <span>Sold: {snapshot.counts.sold}/{snapshot.counts.approved} • Total Spent: {formatMoney(snapshot.highlights?.totalSpent || 0, tournament.currency_symbol)}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {snapshot.counts.sold > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleUndoSold()}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
                    title="Revert the most recent player sale"
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo Last Sale
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => downloadTournamentSummaryPoster(tournament, teams, snapshot.highlights, snapshot.counts)}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-slate-800 cursor-pointer"
                >
                  <ImageDown className="h-3.5 w-3.5" /> Summary Poster
                </button>
              </div>
            </div>
            <div className="grid gap-5 lg:grid-cols-12">
            {/* Queue & Next Player Controls */}
            <section className="lg:col-span-3 flex flex-col rounded-3xl border border-slate-800 bg-[#131722] p-4 max-h-[82vh]">
              <div className="mb-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">Next Player</h2>
                  <div className="flex items-center gap-1">
                    <select
                      value={consoleRevealMode}
                      onChange={(e) => {
                        const val = e.target.value;
                        setConsoleRevealMode(val);
                        try {
                          localStorage.setItem(`lelom_console_reveal_${code}`, val);
                        } catch {
                          // ignore
                        }
                      }}
                      className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-200 focus:outline-none cursor-pointer"
                      title="Console Spin Popup (does not affect Projector spin override)"
                    >
                      {REVEAL_OVERRIDE_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key} className="bg-[#0b0d12]">
                          Console: {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setTab('INFO')}
                      className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300 hover:bg-amber-400/20 cursor-pointer"
                    >
                      Mode
                    </button>
                  </div>
                </div>
                <button
                  disabled={busy}
                  onClick={() => handleSelectPlayer({})}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer shadow-lg"
                >
                  {tournament.avail_mode === 'TOSS' ? (
                    <Coins className="h-4 w-4" />
                  ) : tournament.avail_mode === 'CONFETTI' ? (
                    <Sparkles className="h-4 w-4" />
                  ) : tournament.avail_mode === 'DRAW' ? (
                    <Dices className="h-4 w-4" />
                  ) : tournament.avail_mode === 'RANDOM' ? (
                    <Shuffle className="h-4 w-4" />
                  ) : (
                    <SkipForward className="h-4 w-4" />
                  )}
                  Next Player
                </button>
                <div className="text-[10px] text-slate-400 text-center">
                  Tap any player below to pick manually • Mode editable in Tournament Info
                </div>
              </div>

              {auctionSets.length > 0 && (
                <select
                  value={selectedSet}
                  onChange={(e) => setSelectedSet(e.target.value)}
                  className="mb-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-amber-300 font-bold"
                >
                  <option value="">All Auction Sets</option>
                  {auctionSets.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}

              <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-900 p-1 mb-2 text-[10px] font-extrabold">
                {[
                  { key: 'YET_TO_CALL', label: `Pending (${snapshot.counts.yetToCall})` },
                  { key: 'DRAWN', label: `Drawn (${drawnPlayers.length})` },
                  { key: 'UNSOLD', label: `Unsold (${snapshot.counts.unsold})` },
                  { key: 'SOLD', label: `Sold (${snapshot.counts.sold})` },
                ].map((qTab) => (
                  <button
                    key={qTab.key}
                    onClick={() => setQueueFilter(qTab.key)}
                    className={`rounded-lg py-1.5 cursor-pointer ${
                      queueFilter === qTab.key ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    {qTab.label}
                  </button>
                ))}
              </div>

              {queueFilter !== 'DRAWN' && (
                <input
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  placeholder="Manual pick / filter..."
                  className="mb-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-white"
                />
              )}

              {queueFilter === 'UNSOLD' && snapshot.counts.unsold > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setReopenModal({
                      basePriceMode: 'KEEP',
                      customBasePrice: String(tournament.base_bid || 500),
                    })
                  }
                  className="mb-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 py-1.5 text-xs font-black text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Re-Open All Unsold (Round 2)
                </button>
              )}

              <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                {queueFilter === 'DRAWN' ? (
                  <DrawnPlayersList
                    players={players}
                    activePlayer={activePlayer}
                    mode="inline"
                  />
                ) : queuePlayers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">No players in this list</div>
                ) : (
                  queuePlayers.map((p) => (
                    <div
                      key={p.id}
                      className={`w-full flex items-center justify-between rounded-xl border p-2.5 text-left transition ${
                        activePlayer?.id === p.id
                          ? 'border-amber-400 bg-amber-400/10'
                          : p.auction_status === 'SOLD'
                          ? 'border-slate-800/60 bg-slate-900/40'
                          : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={p.auction_status === 'SOLD' || busy}
                        onClick={() => handleSelectPlayer({ playerId: p.id, mode: 'MANUAL' })}
                        className="min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default"
                      >
                        <div className="text-xs font-extrabold text-white truncate">#{p.lot_number} {p.name}</div>
                        <div className="text-[10px] font-bold text-amber-400 truncate">
                          {p.category}{p.auction_set ? ` • ${p.auction_set}` : ''}{(p.assigned_role || p.is_retained) ? ` • ${getAssignedRoleMeta(p.assigned_role, p.is_retained).badge}` : ''}
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0 ml-2">
                        <span className="text-[10px] font-bold text-slate-300">
                          {formatMoney(p.auction_status === 'SOLD' ? p.sold_price : p.base_price, tournament.currency_symbol)}
                        </span>
                        {p.auction_status === 'SOLD' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUndoSold(p.id)}
                            title="Undo Sale / Return to Pool"
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Undo2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Center: Active Player & Hammer Controls */}
            <section className="lg:col-span-4 space-y-4">
              {activePlayer ? (
                <>
                  <PlayerCard
                    player={activePlayer}
                    currencySymbol={tournament.currency_symbol}
                    variant="card"
                    cardThemeKey={tournament.card_theme}
                    cardLayout={tournament.sponsor_config?.cardLayout || 'VERTICAL'}
                  />

                  <div className="rounded-3xl border border-amber-500/30 bg-[#131722] p-4 space-y-4">
                    {tournament.shot_clock_seconds > 0 && (
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <ShotClockBadge
                            deadlineAt={tournament.bid_deadline_at}
                            totalSeconds={tournament.shot_clock_seconds}
                            soundOn={soundOn}
                            compact
                          />
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => apiCall('/auction/extend-clock', 'POST', { seconds: 10 })}
                          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-black text-amber-300 hover:border-amber-400 cursor-pointer"
                          title="Add 10 seconds"
                        >
                          +10s
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {leadingTeam ? 'Current Bid' : 'Base Bid'}
                        </div>
                        <div className="font-display text-4xl font-black text-amber-400">
                          {formatMoney(leadingTeam ? tournament.current_bid : activePlayer.base_price, tournament.currency_symbol)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Leading Team</div>
                        <div className="mt-1 text-sm font-black text-white">
                          {leadingTeam ? leadingTeam.name : '— None —'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        disabled={busy || (Boolean(tournament.auction_approved) && !leadingTeam)}
                        onClick={() => handleSold()}
                        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 text-sm font-black uppercase text-slate-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
                      >
                        <CheckCircle2 className="h-5 w-5" /> Sold
                      </button>
                      <button
                        disabled={busy}
                        onClick={handleUnsold}
                        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 py-3.5 text-sm font-black uppercase text-white hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
                      >
                        <XCircle className="h-5 w-5" /> Unsold
                      </button>
                    </div>
                    {teams.length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (!tournament?.auction_approved) {
                              promptDeveloperApproval();
                              return;
                            }
                            if (leadingTeam) {
                              handleSold({ zeroAmount: true, teamId: leadingTeam.id });
                            } else {
                              setRetainTarget({ ...activePlayer, _initialAmount: 0, _initialRole: 'RETAINED' });
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-[11px] font-black uppercase text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40 cursor-pointer"
                          title={leadingTeam ? `Sell at ${tournament.currency_symbol || '₹'}0 to ${leadingTeam.name}` : 'Pick a team to sell at 0 amount'}
                        >
                          Sell at {tournament.currency_symbol || '₹'}0
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (!tournament?.auction_approved) {
                              promptDeveloperApproval();
                              return;
                            }
                            setRetainTarget({ ...activePlayer, _initialAmount: 0, _initialRole: 'ICON', _initialTeamId: leadingTeam?.id || '' });
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 py-2 text-[11px] font-black uppercase text-amber-300 hover:bg-amber-400/20 disabled:opacity-40 cursor-pointer"
                          title="Assign as Team Icon, Captain, Vice Captain, Owner or Retained (₹0 or custom amount)"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" /> Icon / Capt / VC
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        disabled={busy || activeBids.length === 0}
                        onClick={() => apiCall('/auction/undo-bid', 'POST')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-bold text-slate-200 disabled:opacity-40 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" /> Undo Bid
                      </button>
                      <button
                        disabled={busy || activeBids.length === 0}
                        onClick={() => apiCall('/auction/reset-lot', 'POST')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-bold text-slate-200 disabled:opacity-40 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Reset Lot
                      </button>
                    </div>
                    <div className="text-[10px] text-slate-500 text-center font-mono">
                      Keys: [N] Next · [1-9] Team Bid · [Z] Undo · [S] Sold · [U] Unsold
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-3xl border border-slate-800 bg-[#131722] p-10 text-center space-y-3">
                  <Gavel className="mx-auto h-10 w-10 text-amber-400" />
                  <h3 className="text-lg font-black uppercase text-white">Draw the Next Player</h3>
                  <p className="text-xs text-slate-400">
                    Spin, Draw, Toss, or select any player from the queue to bring them onto the stage.
                  </p>
                </div>
              )}

              {snapshot.highlights?.lastSoldPlayer && (
                <LastSoldCard
                  player={snapshot.highlights.lastSoldPlayer}
                  currencySymbol={tournament.currency_symbol}
                  variant="compact"
                />
              )}
            </section>

            {/* Right: Team Bidding Pads + Manual Amount Entry */}
            <section className="lg:col-span-5 space-y-4">
              {/* Dedicated Manual Amount Entry */}
              <div className="rounded-3xl border border-amber-500/30 bg-[#131722] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                    Manual Amount Entry
                  </div>
                  {customBid && (
                    <button onClick={() => setCustomBid('')} className="text-[11px] text-slate-400 hover:text-white cursor-pointer">
                      Reset to Auto ({formatMoney(nextBidAmount, tournament.currency_symbol)})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-12 gap-2">
                  <select
                    value={manualTeamId}
                    onChange={(e) => setManualTeamId(e.target.value)}
                    disabled={!activePlayer || teams.length === 0}
                    className="col-span-5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="">Select Team...</option>
                    {teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name} ({formatMoney(tm.maxAllowedBid, tournament.currency_symbol)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={customBid}
                    onChange={(e) => setCustomBid(e.target.value)}
                    placeholder={`Amount (${nextBidAmount})`}
                    className="col-span-4 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={tournament.auction_approved ? (busy || !activePlayer || !manualTeamId || !customBid) : busy}
                    onClick={() => handleBidForTeam(Number(manualTeamId), Number(customBid))}
                    className="col-span-3 rounded-xl bg-amber-400 px-2 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-40 cursor-pointer"
                  >
                    Place Bid
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500 mr-1">Quick Add:</span>
                  {[500, 1000, 2000, 5000].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      disabled={!activePlayer}
                      onClick={() => {
                        const base = customBid ? Number(customBid) : (leadingTeam ? tournament.current_bid : activePlayer?.base_price || 0);
                        setCustomBid(String(base + delta));
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-amber-300 hover:border-amber-400 cursor-pointer"
                    >
                      +{formatMoney(delta, tournament.currency_symbol)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-slate-800 bg-[#131722] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-white">Team Bidding Pads</h2>
                    <p className="text-[11px] text-slate-400">
                      Click any team to bid{' '}
                      <strong className="text-amber-400">
                        {formatMoney(customBid ? Number(customBid) : nextBidAmount, tournament.currency_symbol)}
                      </strong>
                    </p>
                  </div>
                </div>

                {paddleRequests.length > 0 && (
                  <div className="mb-3 rounded-2xl border border-amber-400/60 bg-amber-400/15 p-3 space-y-2 animate-pulse">
                    <div className="flex items-center justify-between text-xs font-black uppercase text-amber-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Hand className="h-4 w-4" /> Digital Paddle Raised!
                      </span>
                      <button
                        type="button"
                        onClick={() => apiCall('/auction/clear-paddles', 'POST')}
                        className="text-[10px] underline text-slate-300 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {paddleRequests.map((pr) => (
                        <button
                          key={pr.teamId}
                          type="button"
                          disabled={busy}
                          onClick={() => handleBidForTeam(pr.teamId)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300 cursor-pointer"
                        >
                          <Hand className="h-3.5 w-3.5" /> Accept {pr.teamName} ({formatMoney(nextBidAmount, tournament.currency_symbol)})
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {teams.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">Add teams in the Teams module first.</div>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {teams.map((tm, idx) => {
                      const targetAmount = customBid ? Number(customBid) : nextBidAmount;
                      const isLeading = tournament.leading_team_id === tm.id;
                      const hasPaddle = paddleRequests.some((pr) => Number(pr.teamId) === tm.id);
                      const cannotAfford = targetAmount > tm.maxAllowedBid;
                      const lockedMode = !tournament.auction_approved;
                      const disabled = lockedMode ? busy : busy || !activePlayer || isLeading || tm.isSquadFull || cannotAfford;
                      const rb = tm.roleBreakdown || {};
                      const sportKey = String(tournament.sport || '').toLowerCase();
                      const keyRole =
                        sportKey === 'cricket'
                          ? 'WK'
                          : sportKey === 'football'
                          ? 'GOALKEEPER'
                          : sportKey === 'volleyball'
                          ? 'LIBERO'
                          : '';
                      const missingKeyRole = Boolean(
                        keyRole && tm.playersNeeded > 0 && tm.playersNeeded <= 3 && !(Number(rb[keyRole]) > 0)
                      );
                      const roleSummary = Object.entries(rb)
                        .slice(0, 3)
                        .map(([r, c]) => `${r.slice(0, 3)}:${c}`)
                        .join(' • ');
                      return (
                        <button
                          key={tm.id}
                          disabled={disabled}
                          onClick={() => handleBidForTeam(tm.id, customBid || null)}
                          className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                            isLeading
                              ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/30'
                              : hasPaddle
                              ? 'border-amber-400 bg-amber-400/15 ring-2 ring-amber-400/40'
                              : disabled
                              ? 'border-slate-800/80 bg-slate-900/50 opacity-50 cursor-not-allowed'
                              : 'border-slate-700 bg-[#0d1018] hover:border-amber-400 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <div className="flex items-center gap-2 min-w-0">
                              {idx < 9 && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-mono font-bold text-slate-400 shrink-0">
                                  {idx + 1}
                                </span>
                              )}
                              {tm.logo_url ? (
                                <img src={tm.logo_url} alt={tm.name} className="h-6 w-6 rounded object-cover shrink-0" />
                              ) : (
                                <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: tm.color }} />
                              )}
                              <span className="font-extrabold text-sm text-white truncate">{tm.name}</span>
                            </div>
                            <span className="text-[11px] font-bold text-slate-400 shrink-0">{tm.playersCount}/{tm.maxSquad}</span>
                          </div>
                          {(roleSummary || missingKeyRole) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                              {roleSummary && <span className="text-slate-400 font-semibold">{roleSummary}</span>}
                              {missingKeyRole && (
                                <span className="rounded bg-amber-400/15 border border-amber-400/40 px-1.5 py-0.5 font-black uppercase text-amber-300">
                                  Needs {keyRole === 'GOALKEEPER' ? 'GK' : keyRole}
                                </span>
                              )}
                            </div>
                          )}
                          <div className="mt-2 flex items-end justify-between w-full">
                            <div className="text-[11px] text-slate-400">
                              <div>Purse: <span className="font-bold text-emerald-400">{formatMoney(tm.remainingPurse, tournament.currency_symbol)}</span></div>
                              <div>Max: <span className="font-bold text-slate-200">{formatMoney(tm.maxAllowedBid, tournament.currency_symbol)}</span></div>
                            </div>
                            <span className={`rounded-xl px-2.5 py-1 text-xs font-black ${isLeading ? 'bg-emerald-500 text-slate-950' : 'bg-amber-400 text-slate-950'}`}>
                              {isLeading ? 'LEADING' : hasPaddle ? 'PADDLE!' : tm.isSquadFull ? 'FULL' : cannotAfford ? 'LOW PURSE' : `+ ${formatMoney(targetAmount, tournament.currency_symbol)}`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {activeBids.length > 0 && (
                <div className="rounded-3xl border border-slate-800 bg-[#131722] p-4">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Live Bid History ({activeBids.length})
                    </div>
                    {activeBids.length >= 4 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-black uppercase text-rose-300">
                        <Flame className="h-3 w-3" /> Bidding War!
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {activeBids.map((b, idx) => (
                      <div key={b.id} className="flex items-center justify-between text-xs py-1 border-b border-slate-800/60 last:border-0">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.team_color }} />
                          <span className={idx === 0 ? 'font-bold text-white' : 'text-slate-300'}>{b.team_name}</span>
                        </div>
                        <span className="font-bold text-amber-400">{formatMoney(b.amount, tournament.currency_symbol)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
            </div>
          </div>
        )}

        {/* TAB 2: PLAYERS MODULE (APPROVE / REJECT / ADD / EDIT / DELETE / BULK / RETAIN) */}
        {tab === 'PLAYERS' && (
          <div className="space-y-4">
            {!tournament.registration_approved && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/45 bg-gradient-to-r from-rose-500/15 via-amber-500/10 to-[#131722] px-4 py-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <Lock className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black uppercase tracking-wider text-rose-200">
                      Player Registration Locked — Developer Approval Required
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      You can set up teams, sponsors &amp; tournament info now. Player registrations &amp; adding players stay locked until approved by the developer.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildDeveloperWhatsAppUrl(
                      `Hi, please approve & unlock player registration for tournament "${tournament.name}" (Code: ${tournament.code}) on LELOM.`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 shadow"
                  >
                    <MessageCircle className="h-4 w-4" /> Contact Developer on WhatsApp
                  </a>
                  {user?.isSuperAdmin && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSuperAdminApproveRegistration(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                    >
                      <Unlock className="h-3.5 w-3.5" /> Super Admin: Approve Registration
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Quick Registration Lock & Status Bar */}
            {tournament.registrationStatus && (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                  tournament.registrationStatus.isOpen
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-100'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-100'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {tournament.registrationStatus.isOpen ? (
                    <Unlock className="h-4 w-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="h-4 w-4 text-rose-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-black uppercase tracking-wider">
                      {tournament.registrationStatus.isOpen ? 'Player Registrations Open' : 'Player Registrations Locked'}
                    </div>
                    <div className="text-[11px] opacity-85 truncate">
                      {tournament.registrationStatus.isOpen
                        ? `${tournament.registrationStatus.usedCount}/${tournament.registrationStatus.maxPlayers} spots used (${tournament.registrationStatus.remainingSlots} left)${
                            tournament.registration_deadline
                              ? ` • Closes ${new Date(tournament.registration_deadline).toLocaleString()}`
                              : ''
                          }`
                        : tournament.registrationStatus.message}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const nextLocked = !Boolean(tournament.registration_locked);
                      await apiCall('', 'PATCH', { registration_locked: nextLocked });
                      setInfoForm((f) => (f ? { ...f, registration_locked: nextLocked } : f));
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black uppercase cursor-pointer ${
                      tournament.registration_locked
                        ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        : 'bg-rose-600 text-white hover:bg-rose-500'
                    }`}
                  >
                    {tournament.registration_locked ? (
                      <>
                        <Unlock className="h-3.5 w-3.5" /> Unlock Registrations
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" /> Lock Manually
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('INFO')}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-[11px] font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
                  >
                    Lock Rules
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 rounded-2xl border border-slate-800 bg-[#131722] p-3 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Verified Paid</div>
                <div className="font-black text-emerald-400 text-sm">
                  {snapshot.counts.paidVerifiedCount || 0} / {snapshot.counts.totalRegistered || 0}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Proofs Uploaded</div>
                <div className="font-black text-sky-400 text-sm">
                  {snapshot.counts.paidProofCount || 0}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Fees Collected</div>
                <div className="font-black text-white text-sm">
                  {formatMoney(snapshot.counts.collectedRegistrationFees || 0, tournament.currency_symbol)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Pending Fees ({snapshot.counts.pendingPaymentCount || 0})</div>
                <div className="font-black text-amber-300 text-sm">
                  {formatMoney(snapshot.counts.pendingRegistrationFees || 0, tournament.currency_symbol)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Phone Conflicts</div>
                <div className={`font-black text-sm ${(snapshot.counts.phoneConflicts || 0) > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                  {snapshot.counts.phoneConflicts || 0}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">Jersey # Conflicts</div>
                <div className={`font-black text-sm ${(snapshot.counts.jerseyConflicts || 0) > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                  {snapshot.counts.jerseyConflicts || 0}
                </div>
              </div>
            </div>

            {/* Search Players & Payment Status Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Search player name, phone, lot #, place..."
                  className="w-full rounded-xl border border-slate-800 bg-[#131722] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'ALL', label: 'All Payments' },
                  { key: 'PAID', label: `Paid (${snapshot.counts.paidVerifiedCount || 0})` },
                  { key: 'PENDING', label: `Pending (${snapshot.counts.pendingPaymentCount || 0})` },
                  { key: 'PROOF', label: `Proof (${snapshot.counts.paidProofCount || 0})` },
                ].map((pf) => (
                  <button
                    key={pf.key}
                    type="button"
                    onClick={() => setPaymentFilter(pf.key)}
                    className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                      paymentFilter === pf.key
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-800 bg-[#131722] text-slate-400 hover:text-white'
                    }`}
                  >
                    {pf.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: 'PENDING', label: `Pending (${snapshot.counts.pendingApproval})` },
                  { key: 'APPROVED', label: `Approved (${snapshot.counts.approved})` },
                  { key: 'REJECTED', label: `Rejected (${snapshot.counts.rejected})` },
                  { key: 'ALL', label: `All (${snapshot.counts.totalRegistered})` },
                ].map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setPlayerApprovalFilter(f.key)}
                    className={`rounded-full px-4 py-1.5 text-xs font-extrabold uppercase cursor-pointer ${
                      playerApprovalFilter === f.key ? 'bg-amber-400 text-slate-950' : 'border border-slate-800 bg-[#131722] text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                {auctionSets.length > 0 && (
                  <select
                    value={playerSetFilter}
                    onChange={(e) => setPlayerSetFilter(e.target.value)}
                    className="rounded-full border border-slate-800 bg-[#131722] px-3 py-1.5 text-xs font-bold text-amber-300"
                  >
                    <option value="ALL">All Sets</option>
                    {auctionSets.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    if (!tournament.registration_approved) {
                      promptDeveloperApproval('', '', 'REGISTRATION');
                      return;
                    }
                    setPlayerForm(emptyPlayerForm);
                    setShowPlayerModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Player
                </button>
                <button
                  onClick={() => {
                    if (!tournament.registration_approved) {
                      promptDeveloperApproval('', '', 'REGISTRATION');
                      return;
                    }
                    setShowBulkImport(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Bulk CSV / Excel
                </button>
                <Link
                  to={`/t/${tournament.code}/register`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200"
                >
                  Registration Link →
                </Link>
                {players.length > 0 && (
                  <>
                    <label
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 cursor-pointer"
                      title="Include Base Price on single player card PNG downloads"
                    >
                      <input
                        type="checkbox"
                        checked={showBasePriceInCard}
                        onChange={(e) => setShowBasePriceInCard(e.target.checked)}
                        className="accent-amber-400 h-3.5 w-3.5"
                      />
                      <span>Base Price on Card PNG</span>
                    </label>
                    <button
                      type="button"
                      disabled={managedPlayers.length === 0}
                      onClick={() =>
                        downloadFilteredPlayersPdf(tournament, managedPlayers, { filterLabel: managedFilterLabel })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-40 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" /> Players PDF ({managedPlayers.length})
                    </button>
                    <button
                      type="button"
                      disabled={managedPlayers.length === 0}
                      onClick={() =>
                        downloadFilteredPlayersImage(tournament, managedPlayers, { filterLabel: managedFilterLabel })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer"
                    >
                      <ImageDown className="h-3.5 w-3.5" /> Players Image ({managedPlayers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCardsPdfModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" /> Player Cards PDF
                    </button>
                    <button
                      onClick={handleExportCsv}
                      disabled={managedPlayers.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-amber-400 disabled:opacity-40 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> Players CSV ({managedPlayers.length})
                    </button>
                    <button
                      type="button"
                      disabled={managedPlayers.length === 0}
                      onClick={() => downloadPlayersPaymentsExcel(tournament, managedPlayers)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300 disabled:opacity-40 cursor-pointer"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" /> Payments Excel
                    </button>
                    <button
                      type="button"
                      disabled={managedPlayers.length === 0}
                      onClick={() => downloadPlayersPaymentsCsv(tournament, managedPlayers)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-300 disabled:opacity-40 cursor-pointer"
                    >
                      <CreditCard className="h-3.5 w-3.5" /> Payments CSV
                    </button>
                    <button
                      type="button"
                      disabled={managedPlayers.length === 0}
                      onClick={() => downloadPlayersPaymentsPdf(tournament, managedPlayers)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 disabled:opacity-40 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" /> Payments PDF
                    </button>
                  </>
                )}
              </div>
            </div>

            {managedPlayers.length === 0 ? (
              <div className="rounded-3xl border border-slate-800 bg-[#131722] p-10 text-center text-sm text-slate-400">
                No players in {playerApprovalFilter.toLowerCase()} list matching filters.
              </div>
            ) : (
              <ErrorBoundary onReset={() => setPlayerVisibleCount(24)}>
              <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                <span>
                  Showing <strong className="text-white">{visibleManagedPlayers.length}</strong> of{' '}
                  <strong className="text-white">{managedPlayers.length}</strong> player(s)
                </span>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {visibleManagedPlayers.map((p) => {
                  const isFeePaid = String(p.payment_status || '').toUpperCase() === 'PAID';
                  return (
                  <div key={p.id} className="rounded-3xl border border-slate-800 bg-[#131722] p-4 flex flex-col justify-between gap-3">
                    <div className="flex gap-4">
                      <SafeImg
                        src={p.photo_url}
                        alt={p.name}
                        name={p.name}
                        className="h-28 w-24 shrink-0 rounded-2xl object-contain bg-slate-950 p-0.5 border border-slate-700"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-base font-black text-white truncate">#{p.lot_number} {p.name}</div>
                            <div className="text-xs font-bold text-amber-400">
                              {p.category}{p.auction_set ? ` • ${p.auction_set}` : ''}
                            </div>
                          </div>
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            p.approval_status === 'APPROVED'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : p.approval_status === 'REJECTED'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}>
                            {p.approval_status}
                          </span>
                        </div>
                        <div className="mt-2 space-y-1 text-xs text-slate-300">
                          <div>Place: <strong className="text-white">{p.place || '-'}</strong> • Phone: <strong className="text-white">{p.phone || '-'}</strong></div>
                          <div>Jersey: <strong className="text-white">{p.jersey_name || '-'}</strong> ({p.jersey_size || '-'}{p.jersey_number ? ` #${p.jersey_number}` : ''})</div>
                          {(tournament.registration_form?.customFields || []).some(
                            (cf) => p.custom_fields && p.custom_fields[cf.id] !== undefined && p.custom_fields[cf.id] !== ''
                          ) && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {(tournament.registration_form?.customFields || []).map((cf) => {
                                const val = p.custom_fields?.[cf.id];
                                if (val === undefined || val === '') return null;
                                const formatted = typeof val === 'boolean' ? (val ? 'Yes' : 'No') : String(val);
                                return (
                                  <span key={cf.id} className="rounded-lg bg-slate-800/90 border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">
                                    {cf.label}: <strong className="text-amber-300">{formatted}</strong>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[11px] text-slate-400">
                              Serial <strong className="text-amber-400">#{p.lot_number}</strong> • Base: <strong className="text-white">{formatMoney(p.base_price, tournament.currency_symbol)}</strong>
                            </span>
                            {p.auction_status === 'SOLD' && (
                              <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                {getAssignedRoleMeta(p.assigned_role, p.is_retained).badge}: {p.sold_team_name} ({formatMoney(p.sold_price, tournament.currency_symbol)})
                              </span>
                            )}
                            {p.has_phone_conflict && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                <AlertTriangle className="h-2.5 w-2.5" /> Dup Phone
                              </span>
                            )}
                            {p.has_jersey_conflict && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                <AlertTriangle className="h-2.5 w-2.5" /> Dup Jersey #{p.jersey_number}
                              </span>
                            )}
                            {p.payment_screenshot_url ? (
                              <>
                                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                  Payment Proof Uploaded ✓
                                </span>
                                <button
                                  onClick={() => setPreviewReceipt(p)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-sky-300 cursor-pointer"
                                >
                                  <Eye className="h-3 w-3" /> View Proof
                                </button>
                              </>
                            ) : (
                              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
                                No Payment Proof
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                apiCall(`/players/${p.id}`, 'PATCH', {
                                  payment_status: isFeePaid ? 'PENDING' : 'PAID',
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase cursor-pointer ${
                                isFeePaid
                                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                  : 'border-amber-400/50 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25'
                              }`}
                              title="Click to toggle fee Paid / Pending"
                            >
                              <CreditCard className="h-2.5 w-2.5" />
                              {isFeePaid ? 'Fee: Paid ✓' : 'Fee: Pending'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
                      <button
                        disabled={busy || p.approval_status === 'APPROVED'}
                        onClick={() => apiCall(`/players/${p.id}`, 'PATCH', { approval_status: 'APPROVED' })}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500 py-2 text-xs font-black text-slate-950 disabled:opacity-40 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        disabled={busy || p.approval_status === 'REJECTED'}
                        onClick={() => apiCall(`/players/${p.id}`, 'PATCH', { approval_status: 'REJECTED' })}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-rose-600 py-2 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadPlayerCardImage(tournament, p, { showBasePrice: showBasePriceInCard })}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-sky-300 hover:text-sky-200 cursor-pointer"
                        title="Download Player Card"
                      >
                        <IdCard className="h-3.5 w-3.5" />
                      </button>
                      {p.auction_status === 'SOLD' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUndoSold(p.id)}
                          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          title="Undo Sale / Release Player"
                        >
                          Undo Sale
                        </button>
                      ) : (
                        teams.length > 0 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setRetainTarget(p)}
                            className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-2.5 py-2 text-[11px] font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer"
                            title="Assign as Team Owner / Icon / Retained (₹0 or Custom)"
                          >
                            <ShieldCheck className="h-3.5 w-3.5 inline mr-1" />Assign / Retain
                          </button>
                        )
                      )}
                      <button
                        onClick={() => {
                          setPlayerForm({
                            id: p.id,
                            lot_number: p.lot_number,
                            name: p.name,
                            phone: p.phone || '',
                            place: p.place || '',
                            category: p.category,
                            jersey_size: p.jersey_size || defaultJerseySize,
                            jersey_name: p.jersey_name || '',
                            jersey_number: p.jersey_number || '',
                            auction_set: p.auction_set || '',
                            base_price: p.has_custom_base_price ? p.base_price : '',
                            photo_url: p.photo_url,
                            stats_text: p.stats_text || '',
                            assigned_role: p.assigned_role || '',
                            auction_status: p.auction_status || '',
                            custom_fields: p.custom_fields || {},
                          });
                          setShowPlayerModal(true);
                        }}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:text-amber-400 cursor-pointer"
                        title="Edit Player"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete player #${p.lot_number} ${p.name}? This cannot be undone.`)) {
                            apiCall(`/players/${p.id}`, 'DELETE');
                          }
                        }}
                        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        title="Delete Player"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
              {playerVisibleCount < managedPlayers.length && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setPlayerVisibleCount((c) => c + 24)}
                    className="inline-flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/15 px-6 py-3 text-xs font-black uppercase text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                  >
                    Load More Players ({managedPlayers.length - playerVisibleCount} remaining)
                  </button>
                </div>
              )}
              </ErrorBoundary>
            )}
          </div>
        )}

        {/* TAB 3: TEAMS MODULE (ADD / EDIT / DELETE WITH OWNER, CO-OWNER & TEAM SPONSOR) */}
        {tab === 'TEAMS' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleSaveTeam} className="lg:col-span-5 rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-3 h-fit">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-xl font-black uppercase text-white">
                    Add Team
                  </h3>
                  <div className="text-[10px] font-bold uppercase text-emerald-400">
                    Organiser Panel Only • Works Before &amp; During Live Auction
                  </div>
                </div>
              </div>

              {renderTeamFormFields(teamForm, setTeamForm)}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                <Plus className="h-4 w-4" /> Add Team
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3 h-fit">
              {teams.length > 0 && (
                <TeamsFilterExportBar
                  tournament={tournament}
                  filteredTeams={teamFilterState.filteredTeams}
                  totalCount={teams.length}
                  filterState={teamFilterState}
                  compact
                />
              )}

              {teams.length > 0 && teamFilterState.filteredTeams.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-[#131722] p-8 text-center space-y-2">
                  <div className="text-sm font-bold text-slate-300">No teams match your current filters.</div>
                  <button
                    type="button"
                    onClick={teamFilterState.resetFilters}
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-300 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> Clear Team Filters
                  </button>
                </div>
              ) : teams.length > 0 && (
                <TeamStandingsTable
                  tournament={tournament}
                  teams={teamFilterState.filteredTeams}
                  showExports
                  onEditTeam={openEditTeam}
                  cardThemeKey={tournament.card_theme}
                />
              )}

              <div className="grid gap-3 sm:grid-cols-2">
              {teams.map((tm) => (
                <div key={tm.id} className="rounded-2xl border border-slate-800 bg-[#131722] p-4 flex flex-col justify-between space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {tm.logo_url ? (
                        <img src={tm.logo_url} alt={tm.name} className="h-12 w-12 rounded-xl object-cover border border-slate-700 shrink-0" />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-black text-white" style={{ backgroundColor: tm.color }}>
                          {tm.short_name}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-extrabold text-white truncate">{tm.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {tm.owner_name ? `Owner: ${tm.owner_name}` : 'No owner listed'}
                          {tm.co_owner_name ? ` • Co: ${tm.co_owner_name}` : ''}
                        </div>
                        {tm.sponsor_name && (
                          <div className="text-[11px] text-amber-400 truncate">Sponsor: {tm.sponsor_name}</div>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTeam(tm)}
                        title="Edit Team"
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-black text-amber-300 hover:bg-amber-400/20 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete team "${tm.name}" and release its ${tm.playersCount || 0} player(s) back to pool?`)) {
                            apiCall(`/teams/${tm.id}`, 'DELETE');
                          }
                        }}
                        title="Delete Team"
                        className="rounded-xl border border-slate-800 p-1.5 text-slate-400 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const leaders = (tm.squad || []).filter((p) =>
                      ['ICON', 'CAPTAIN', 'VC', 'OWNER'].includes(String(p.assigned_role || '').toUpperCase())
                    );
                    const hasIconRow = leaders.some((p) => String(p.assigned_role || '').toUpperCase() === 'ICON');
                    if (leaders.length === 0 && !tm.icon_name) return null;
                    return (
                      <div className="space-y-1.5">
                        {tm.icon_name && !hasIconRow && (
                          <div className="flex items-center gap-2 rounded-xl border border-amber-400/20 bg-amber-400/10 px-2.5 py-1.5">
                            {tm.icon_image_url && (
                              <img src={tm.icon_image_url} alt={tm.icon_name} className="h-7 w-7 rounded-lg object-cover border border-amber-400/40 shrink-0" />
                            )}
                            <div className="min-w-0 text-[11px]">
                              <div className="font-extrabold text-amber-300 truncate">Icon: {tm.icon_name}</div>
                              {tm.icon_role && <div className="text-[10px] text-slate-300 truncate">{tm.icon_role}</div>}
                            </div>
                          </div>
                        )}
                        {leaders.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {leaders.map((lp) => (
                              <span
                                key={lp.id}
                                className="inline-flex items-center gap-1 rounded-xl border border-amber-400/25 bg-amber-400/10 px-2 py-1 text-[10px] font-bold text-amber-200"
                              >
                                <span className="font-black text-amber-400">
                                  {getAssignedRoleMeta(lp.assigned_role).badge}:
                                </span>
                                <span className="truncate max-w-[130px]">{lp.name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#0d1018] p-2.5 text-center text-xs">
                    <div>
                      <div className="text-[10px] text-slate-400">Remaining</div>
                      <div className="font-bold text-emerald-400">{formatMoney(tm.remainingPurse, tournament.currency_symbol)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Max Bid</div>
                      <div className="font-bold text-amber-400">{formatMoney(tm.maxAllowedBid, tournament.currency_symbol)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Squad</div>
                      <div className="font-bold text-white">{tm.playersCount}/{tm.maxSquad}</div>
                    </div>
                  </div>

                  {tm.roleBreakdown && Object.keys(tm.roleBreakdown).length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {Object.entries(tm.roleBreakdown).map(([role, cnt]) => (
                        <span key={role} className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                          {role}: <strong className="text-amber-300">{cnt}</strong>
                        </span>
                      ))}
                      {tm.playersNeeded > 0 && (
                        <span className="rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          Needs {tm.playersNeeded}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800/80 pt-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Export</span>
                      {tm.paddle_token && (
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/t/${tournament.code}/paddle/${tm.id}?token=${tm.paddle_token}`;
                            copyToClipboard(url);
                            setCopiedPaddleId(tm.id);
                            setTimeout(() => setCopiedPaddleId(null), 1800);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[10px] font-bold text-amber-300 cursor-pointer"
                          title="Copy private Digital Paddle link for this team owner"
                        >
                          <Hand className="h-3 w-3" /> {copiedPaddleId === tm.id ? 'Copied!' : 'Paddle Link'}
                        </button>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => downloadTeamExcel(tournament, tm)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:border-emerald-400 cursor-pointer"
                      >
                        Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadTeamCsv(tournament, tm)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-sky-300 hover:border-sky-400 cursor-pointer"
                      >
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadTeamImage(tournament, tm)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-amber-300 hover:border-amber-400 cursor-pointer"
                      >
                        Image
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: ORGANISER ANALYTICS DASHBOARD */}
        {tab === 'ANALYTICS' && (
          <div className="space-y-6">
            {/* Organiser-Only Audience & Live Viewers Card */}
            <div className="rounded-3xl border border-emerald-500/35 bg-gradient-to-r from-emerald-500/10 via-[#131722] to-[#131722] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <Eye className="h-4 w-4" /> Audience &amp; Live Visitors (Organiser Only)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Hidden from public viewers • Tracks active viewers (last 60s), unique visitors, and total views
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiRequest(`/tournaments/${encodeURIComponent(code)}/viewer-stats`);
                      if (res?.ok) setViewerStats(res);
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Live Viewers Now</div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-emerald-400">
                    {viewerStats?.liveViewers ?? snapshot.viewerStats?.liveViewers ?? 0}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Unique Visitors</div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-amber-400">
                    {viewerStats?.totalVisitors ?? snapshot.viewerStats?.totalVisitors ?? 0}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Total Page Views</div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-sky-400">
                    {viewerStats?.totalViews ?? snapshot.viewerStats?.totalViews ?? 0}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Approved Players', val: analyticsData.approvedCount, sub: `${analyticsData.remainingCount} in pool`, color: 'text-white' },
                { label: 'Players Sold', val: analyticsData.soldCount, sub: `Avg ${formatMoney(analyticsData.avgSoldPrice, tournament.currency_symbol)}`, color: 'text-emerald-400' },
                { label: 'Unsold Count', val: analyticsData.unsoldCount, sub: `${teams.length}/${tournament.max_teams} teams active`, color: 'text-rose-400' },
                {
                  label: 'Money Collected (Fees)',
                  val: formatMoney(snapshot.counts.collectedRegistrationFees || 0, tournament.currency_symbol),
                  sub: `${snapshot.counts.paidVerifiedCount || 0} Paid • Auction Spend ${formatMoney(analyticsData.totalAuctionSpend, tournament.currency_symbol)}`,
                  color: 'text-amber-400',
                },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-2xl border border-slate-800 bg-[#131722] p-4 space-y-1">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{kpi.label}</div>
                  <div className={`font-display text-2xl sm:text-3xl font-black ${kpi.color}`}>{kpi.val}</div>
                  <div className="text-[11px] text-slate-400 truncate">{kpi.sub}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Top Sold Players Bar Chart */}
              <div className="lg:col-span-7 rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-xl font-black uppercase text-white flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-amber-400" /> Top Sold Players Chart
                    </h3>
                    <p className="text-[11px] text-slate-400">Highest winning auction bids across franchises</p>
                  </div>
                </div>
                {analyticsData.topSold.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No players sold yet. Charts populate automatically as lots hammer SOLD.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {analyticsData.topSold.map((p, idx) => {
                      const pct = Math.max(8, Math.round(((Number(p.sold_price) || 0) / analyticsData.maxSoldPrice) * 100));
                      return (
                        <div key={p.id} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[10px] font-black text-amber-400 w-5 shrink-0">#{idx + 1}</span>
                              <span className="font-bold text-white truncate">#{p.lot_number} {p.name}</span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 shrink-0">
                                {p.sold_team_short || p.sold_team_name}
                              </span>
                            </div>
                            <span className="font-black text-emerald-400 shrink-0">
                              {formatMoney(p.sold_price, tournament.currency_symbol)}
                            </span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: p.sold_team_color || '#f59e0b',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Team Purse & Role Breakdown */}
              <div className="lg:col-span-5 space-y-5">
                <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-3">
                  <h3 className="font-display text-xl font-black uppercase text-white">Team Purse Utilisation</h3>
                  {teams.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">No teams added yet.</div>
                  ) : (
                    <div className="space-y-2.5">
                      {teams.map((tm) => {
                        const spentPct = tm.budget > 0 ? Math.min(100, Math.round((tm.spent / tm.budget) * 100)) : 0;
                        return (
                          <div key={tm.id} className="space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white truncate">{tm.name} ({tm.playersCount}/{tm.maxSquad})</span>
                              <span className="text-[11px] font-bold text-emerald-400 shrink-0">
                                {formatMoney(tm.remainingPurse, tournament.currency_symbol)} left
                              </span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500"
                                style={{ width: `${spentPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-3">
                  <h3 className="font-display text-xl font-black uppercase text-white">Role Pool Breakdown</h3>
                  {analyticsData.roles.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-400">No approved players yet.</div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {analyticsData.roles.map((r) => (
                        <div key={r.category} className="rounded-2xl border border-slate-800 bg-[#0d1018] p-3">
                          <div className="text-[10px] font-black uppercase text-amber-400 truncate">{r.category}</div>
                          <div className="mt-1 font-black text-white">
                            {r.sold} <span className="text-[10px] font-normal text-slate-400">/ {r.total} sold</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: TOURNAMENT INFO & ORGANISING PANEL */}
        {tab === 'INFO' && infoForm && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8 space-y-5">
              {/* Settings Category Tabs */}
              <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-[#131722] p-2">
                {[
                  { key: 'BASIC', label: 'Basic Info', icon: Settings },
                  { key: 'AUCTION', label: 'Auction Settings', icon: Gavel },
                  { key: 'PLAYER_FORM', label: 'Player Form Info', icon: IdCard },
                  { key: 'SPONSORS', label: 'Sponsors Settings', icon: Sparkles },
                  { key: 'PRIVACY', label: 'Privacy & Access', icon: Lock },
                  { key: 'GROUPS', label: 'Groups & Match Draw', icon: Dices },
                ].map(({ key, label, icon: Icon }) => {
                  const active = infoSection === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setInfoSection(key)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black uppercase transition cursor-pointer ${
                        active
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>

              {infoSection === 'GROUPS' ? (
                <GroupDrawPanel
                  tournament={tournament}
                  teams={teams}
                  canManage={isOrganizer}
                  busy={busy}
                  soundOn={soundOn}
                  onApiCall={apiCall}
                />
              ) : (
                <form onSubmit={handleSaveInfo} className="rounded-3xl border border-slate-800 bg-[#131722] p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-2xl font-black uppercase text-white">
                      {infoSection === 'BASIC' && 'Basic Tournament & Venue Info'}
                      {infoSection === 'AUCTION' && 'Auction Rules & Stage Settings'}
                      {infoSection === 'PLAYER_FORM' && 'Player Registration Form & Payment'}
                      {infoSection === 'SPONSORS' && 'Tournament Sponsors Settings'}
                      {infoSection === 'PRIVACY' && 'Tournament Privacy & Access'}
                    </h3>
                    <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[10px] font-bold uppercase text-slate-400">
                      Save when done
                    </span>
                  </div>

                  {/* CATEGORY 1: BASIC INFO */}
                  {infoSection === 'BASIC' && (
                    <div className="space-y-4">
                      <div className="grid sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Tournament Name</label>
                          <input value={infoForm.name} onChange={(e) => setInfoForm({ ...infoForm, name: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Sport</label>
                          <select value={infoForm.sport} onChange={(e) => setInfoForm({ ...infoForm, sport: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                            {SPORTS_LIST.map((sp) => <option key={sp.key} value={sp.key}>{sp.label}</option>)}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                          Tournament Code (Unique URL Code)
                        </label>
                        <input
                          required
                          minLength={3}
                          maxLength={40}
                          value={infoForm.code || ''}
                          onChange={(e) =>
                            setInfoForm({
                              ...infoForm,
                              code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '-'),
                            })
                          }
                          placeholder="e.g. NPL-2027"
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-mono uppercase text-amber-300"
                        />
                        <p className="mt-1 text-[11px] text-slate-400">
                          Must be at least 3 characters (A-Z, 0-9, -, _). Changing the code updates your share, player registration, and projector links.
                        </p>
                      </div>

                      <ColoredDateTimeInput
                        value={infoForm.date_time}
                        onChange={(nextVal) => setInfoForm({ ...infoForm, date_time: nextVal })}
                        dateLabel="Tournament Date"
                        timeLabel="Tournament Time"
                      />

                      <ColoredDateTimeInput
                        value={infoForm.auction_date_time}
                        onChange={(nextVal) => setInfoForm({ ...infoForm, auction_date_time: nextVal })}
                        dateLabel="Auction Date"
                        timeLabel="Auction Time"
                      />

                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Venue</label>
                          <input value={infoForm.venue} onChange={(e) => setInfoForm({ ...infoForm, venue: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Tournament Status</label>
                          <select value={infoForm.status || 'UPCOMING'} onChange={(e) => setInfoForm({ ...infoForm, status: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                            <option value="UPCOMING">UPCOMING</option>
                            <option value="LIVE">LIVE</option>
                            <option value="COMPLETED">PAST / COMPLETED</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Organiser WhatsApp / Helpline Number</label>
                          <input value={infoForm.helpline} onChange={(e) => setInfoForm({ ...infoForm, helpline: e.target.value })} placeholder="+91 9876543210 (used for WhatsApp support on Player Registration)" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Prize Pool (Optional)</label>
                          <input value={infoForm.prize_pool} onChange={(e) => setInfoForm({ ...infoForm, prize_pool: e.target.value })} placeholder="e.g. ₹2 Lakh Trophy" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Match Format (Optional)</label>
                          <input value={infoForm.match_format} onChange={(e) => setInfoForm({ ...infoForm, match_format: e.target.value })} placeholder="e.g. 5 Overs / 7-a-side" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                      </div>

                      {/* Logo & Banner */}
                      <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Tournament Logo</label>
                          <div className="flex gap-2">
                            <input value={infoForm.logo_url} onChange={(e) => setInfoForm({ ...infoForm, logo_url: e.target.value })} className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                            <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-3 text-amber-400 cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setInfoForm((s) => ({ ...s, logo_url: u })), { aspect: '1:1', title: 'Adjust Tournament Logo' }, e)} />
                            </label>
                          </div>
                          {infoForm.logo_url && (
                            <img src={infoForm.logo_url} alt="Logo preview" className="mt-2 h-14 w-14 rounded-xl border border-slate-700 bg-slate-950 object-contain p-1" />
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Tournament Banner</label>
                          <div className="flex gap-2">
                            <input value={infoForm.banner_url} onChange={(e) => setInfoForm({ ...infoForm, banner_url: e.target.value })} className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                            <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-3 text-amber-400 cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setInfoForm((s) => ({ ...s, banner_url: u })), { aspect: '16:9', title: 'Adjust Tournament Banner', maxOutputDim: 1200 }, e)} />
                            </label>
                          </div>
                          {infoForm.banner_url && (
                            <img src={infoForm.banner_url} alt="Banner preview" className="mt-2 aspect-[16/9] max-h-24 w-full rounded-xl border border-slate-700 bg-slate-950 object-contain" />
                          )}
                        </div>
                      </div>

                      {/* Tournament UI & Card Themes */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                        <div className="text-xs font-extrabold uppercase text-amber-300">
                          Tournament Appearance — Interface &amp; Card Themes
                        </div>
                        <div className="grid sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">Interface Background Theme</label>
                            <div className="grid grid-cols-2 gap-1.5">
                              {Object.values(UI_THEMES).map((th) => {
                                const selected = (infoForm.ui_theme || 'MIDNIGHT_GOLD') === th.key;
                                return (
                                  <button
                                    key={th.key}
                                    type="button"
                                    onClick={() => setInfoForm({ ...infoForm, ui_theme: th.key })}
                                    className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition cursor-pointer ${
                                      selected
                                        ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                    }`}
                                  >
                                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: th.swatch }} />
                                    <span className="truncate">{th.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">Player Card &amp; Team Squad Theme</label>
                            <div className="grid grid-cols-2 gap-1.5">
                              {Object.values(CARD_THEMES).map((ct) => {
                                const selected = (infoForm.card_theme || 'ROYAL_GOLD') === ct.key;
                                return (
                                  <button
                                    key={ct.key}
                                    type="button"
                                    onClick={() => setInfoForm({ ...infoForm, card_theme: ct.key })}
                                    className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition cursor-pointer ${
                                      selected
                                        ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                    }`}
                                  >
                                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: ct.swatch }} />
                                    <span className="truncate">{ct.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-800/80">
                          <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                            Player Card Layout (Stage, Cards Tab &amp; PNG Download)
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            {[
                              { key: 'VERTICAL', label: 'Vertical (Portrait)', sub: 'Photo on top, details below' },
                              { key: 'HORIZONTAL', label: 'Horizontal (Landscape)', sub: 'Photo left, details right' },
                            ].map((opt) => {
                              const currentLayout = (infoForm.sponsor_config?.cardLayout || 'VERTICAL').toUpperCase();
                              const selected = currentLayout === opt.key;
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={() =>
                                    setInfoForm({
                                      ...infoForm,
                                      sponsor_config: {
                                        ...(infoForm.sponsor_config || {}),
                                        cardLayout: opt.key,
                                      },
                                    })
                                  }
                                  className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                                    selected
                                      ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                  }`}
                                >
                                  <div className="text-xs font-black uppercase">{opt.label}</div>
                                  <div className="text-[10px] opacity-80 mt-0.5">{opt.sub}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* CATEGORY 2: AUCTION SETTINGS */}
                  {infoSection === 'AUCTION' && (
                    <div className="space-y-4">
                      <ColoredDateTimeInput
                        value={infoForm.auction_date_time}
                        onChange={(nextVal) => setInfoForm({ ...infoForm, auction_date_time: nextVal })}
                        dateLabel="Auction Date"
                        timeLabel="Auction Time"
                      />

                      <div className="grid sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Number of Teams</label>
                          <input type="number" value={infoForm.max_teams} onChange={(e) => setInfoForm({ ...infoForm, max_teams: Number(e.target.value) })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Max Squad / Team</label>
                          <input type="number" value={infoForm.max_squad_size} onChange={(e) => setInfoForm({ ...infoForm, max_squad_size: Number(e.target.value) })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Currency Symbol</label>
                          <input value={infoForm.currency_symbol} onChange={(e) => setInfoForm({ ...infoForm, currency_symbol: e.target.value })} placeholder="₹ or PTS" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Auction Purse / Team</label>
                          <input type="number" value={infoForm.budget_per_team} onChange={(e) => setInfoForm({ ...infoForm, budget_per_team: Number(e.target.value) })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Minimum Bid</label>
                          <input type="number" value={infoForm.base_bid} onChange={(e) => setInfoForm({ ...infoForm, base_bid: Number(e.target.value) })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                          <p className="mt-1 text-[10px] text-slate-400">
                            Automatically updates all unsold players using the default base price.
                          </p>
                          <label className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-amber-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(infoForm.reset_custom_base_prices)}
                              onChange={(e) =>
                                setInfoForm({ ...infoForm, reset_custom_base_prices: e.target.checked })
                              }
                              className="accent-amber-400 h-3.5 w-3.5"
                            />
                            Also reset custom player base prices
                          </label>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Increasing Bid</label>
                          <input type="number" value={infoForm.bid_increment} onChange={(e) => setInfoForm({ ...infoForm, bid_increment: Number(e.target.value) })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                      </div>

                      {/* Next Player Avail / Reveal Mode */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
                        <div className="text-xs font-extrabold uppercase text-white">
                          Next Player Mode (Auction Stage Reveal)
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                          {[
                            { key: 'NEXT', label: 'Sequential', sub: 'By serial lot #', icon: SkipForward },
                            { key: 'RANDOM', label: 'Random', sub: 'Instant random pick', icon: Shuffle },
                            { key: 'DRAW', label: 'Lucky Draw', sub: 'Draw popup reveal', icon: Dices },
                            { key: 'CONFETTI', label: 'Confetti', sub: 'Confetti + reveal', icon: Sparkles },
                            { key: 'TOSS', label: 'Coin Toss', sub: '3D coin flip reveal', icon: Coins },
                          ].map(({ key, label, sub, icon: Icon }) => {
                            const active = (infoForm.avail_mode || 'NEXT') === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setInfoForm({ ...infoForm, avail_mode: key })}
                                className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                                  active
                                    ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 text-xs font-black uppercase">
                                  <Icon className="h-3.5 w-3.5" /> {label}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5">{sub}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Shot Clock & Digital Team Paddle */}
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-white">
                            <Timer className="h-3.5 w-3.5 text-amber-400" /> Shot Clock Timer
                          </div>
                          <select
                            value={infoForm.shot_clock_seconds || 0}
                            onChange={(e) => setInfoForm({ ...infoForm, shot_clock_seconds: Number(e.target.value) })}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                          >
                            <option value={0}>Off (Manual Pacing)</option>
                            <option value={15}>15 Seconds per Bid</option>
                            <option value={20}>20 Seconds per Bid</option>
                            <option value={30}>30 Seconds per Bid</option>
                            <option value={45}>45 Seconds per Bid</option>
                            <option value={60}>60 Seconds per Bid</option>
                          </select>
                        </div>

                        <label className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
                          <div>
                            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-white">
                              <Hand className="h-3.5 w-3.5 text-amber-400" /> Digital Team Paddle Mode
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Let team owners raise a digital paddle from their phone
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={Boolean(infoForm.paddle_mode)}
                            onChange={(e) => setInfoForm({ ...infoForm, paddle_mode: e.target.checked })}
                            className="h-5 w-5 accent-amber-400 cursor-pointer shrink-0"
                          />
                        </label>
                      </div>

                      <label className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center justify-between gap-3 cursor-pointer">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-emerald-300">
                            <Wifi className="h-3.5 w-3.5" /> Crowd-Saver Mode (9s Viewer Sync)
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">
                            Recommended for 150+ concurrent viewers on free plans — slows public viewer polling from 4s to 9s while keeping Console fast.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(infoForm.crowd_saver_mode)}
                          onChange={(e) => setInfoForm({ ...infoForm, crowd_saver_mode: e.target.checked })}
                          className="h-5 w-5 accent-emerald-400 cursor-pointer shrink-0"
                        />
                      </label>

                      {/* Auctioneer Details */}
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Auctioneer Name</label>
                          <input value={infoForm.auctioneer_name} onChange={(e) => setInfoForm({ ...infoForm, auctioneer_name: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Auctioneer Image</label>
                          <div className="flex gap-2">
                            <input value={infoForm.auctioneer_image_url} onChange={(e) => setInfoForm({ ...infoForm, auctioneer_image_url: e.target.value })} className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                            <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-3 text-amber-400 cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setInfoForm((s) => ({ ...s, auctioneer_image_url: u })), { aspect: '4:5', title: 'Adjust Auctioneer Photo' }, e)} />
                            </label>
                          </div>
                        </div>
                      </div>

                      <label className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 px-4 py-2.5 cursor-pointer">
                        <div>
                          <div className="text-xs font-extrabold uppercase text-amber-300">
                            Show Official Auctioneer on Home &amp; Live View
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Enable or disable displaying auctioneer name &amp; photo on the home card and tournament LIVE page.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={infoForm.sponsor_config?.showAuctioneerOnHome !== false}
                          onChange={(e) =>
                            setInfoForm({
                              ...infoForm,
                              sponsor_config: {
                                ...(infoForm.sponsor_config || { mode: 'STATIC', placements: ['INFO'] }),
                                showAuctioneerOnHome: e.target.checked,
                              },
                            })
                          }
                          className="h-5 w-5 accent-amber-400 cursor-pointer shrink-0"
                        />
                      </label>

                      {/* Auction Sets Builder */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
                        <div className="text-xs font-extrabold uppercase text-white">Auction Sets &amp; Optional Set Base Price</div>
                        <div className="flex flex-wrap gap-2">
                          <input
                            value={newSet}
                            onChange={(e) => setNewSet(e.target.value)}
                            placeholder="e.g. Marquee Set, Set A - Batters"
                            className="flex-1 min-w-[160px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                          />
                          <input
                            type="number"
                            min="50"
                            value={newSetPrice}
                            onChange={(e) => setNewSetPrice(e.target.value)}
                            placeholder="Set Base Bid (optional)"
                            className="w-40 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const trimmed = newSet.trim();
                              if (!trimmed) return;
                              const nextPrices = { ...(infoForm.set_base_prices || {}) };
                              if (newSetPrice && Number(newSetPrice) >= 50) {
                                nextPrices[trimmed] = Number(newSetPrice);
                              }
                              setInfoForm((s) => ({
                                ...s,
                                auction_sets: s.auction_sets?.includes(trimmed) ? s.auction_sets : [...(s.auction_sets || []), trimmed],
                                set_base_prices: nextPrices,
                              }));
                              setNewSet('');
                              setNewSetPrice('');
                            }}
                            className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 cursor-pointer"
                          >
                            + Add Set
                          </button>
                        </div>
                        {(infoForm.auction_sets || []).length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {infoForm.auction_sets.map((setName, i) => {
                              const customPrice = infoForm.set_base_prices?.[setName];
                              return (
                                <span key={i} className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1 text-xs">
                                  <span>{setName}</span>
                                  {customPrice && (
                                    <span className="text-[10px] font-bold text-amber-300">
                                      ({formatMoney(customPrice, infoForm.currency_symbol)})
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextPrices = { ...(infoForm.set_base_prices || {}) };
                                      delete nextPrices[setName];
                                      setInfoForm((s) => ({
                                        ...s,
                                        auction_sets: s.auction_sets.filter((_, idx) => idx !== i),
                                        set_base_prices: nextPrices,
                                      }));
                                    }}
                                    className="text-rose-400 cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* CATEGORY 3: PLAYER FORM INFO & PAYMENT */}
                  {infoSection === 'PLAYER_FORM' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Total Players Cap</label>
                        <input
                          type="number"
                          min="2"
                          value={infoForm.max_players}
                          onChange={(e) => setInfoForm({ ...infoForm, max_players: Number(e.target.value) })}
                          className="w-full sm:w-64 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                        />
                      </div>

                      <RegistrationFormBuilder
                        value={infoForm.registration_form}
                        onChange={(nextForm) => setInfoForm((s) => ({ ...s, registration_form: nextForm }))}
                      />

                      {/* Payment Config */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                        <label className="flex items-center justify-between cursor-pointer">
                          <div>
                            <div className="text-xs font-extrabold uppercase text-white">Player Registration Payment Compulsory</div>
                            <div className="text-[11px] text-slate-400">Turn off to make payment screenshot optional</div>
                          </div>
                          <input type="checkbox" checked={infoForm.payment_required} onChange={(e) => setInfoForm({ ...infoForm, payment_required: e.target.checked })} className="h-5 w-5 accent-amber-400 cursor-pointer" />
                        </label>
                        <div className="grid sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Registration Fee</label>
                            <input type="number" value={infoForm.registration_fee} onChange={(e) => setInfoForm({ ...infoForm, registration_fee: Number(e.target.value) })} placeholder="Fee" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">UPI ID / VPA</label>
                            <input value={infoForm.upi_id} onChange={(e) => setInfoForm({ ...infoForm, upi_id: e.target.value })} placeholder="UPI ID" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Payee Name</label>
                            <input value={infoForm.upi_payee_name} onChange={(e) => setInfoForm({ ...infoForm, upi_payee_name: e.target.value })} placeholder="Payee Name" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                          </div>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">UPI Phone Number</label>
                            <input value={infoForm.upi_phone} onChange={(e) => setInfoForm({ ...infoForm, upi_phone: e.target.value })} placeholder="Phone for UPI" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Custom Payment QR (Optional)</label>
                            <div className="flex gap-2">
                              <input value={infoForm.upi_qr_url} onChange={(e) => setInfoForm({ ...infoForm, upi_qr_url: e.target.value })} placeholder="Auto-generated from UPI ID if blank" className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                              <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-3 text-amber-400 cursor-pointer">
                                <Upload className="h-3.5 w-3.5" />
                                <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setInfoForm((s) => ({ ...s, upi_qr_url: u })), { aspect: '1:1', title: 'Adjust UPI QR Image' }, e)} />
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Player Registration Lock & Auto-Close Conditions */}
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-white">
                          <CalendarClock className="h-4 w-4 text-amber-400" /> Player Registration Lock &amp; Limits
                        </div>

                        <label className="flex items-center justify-between gap-3 cursor-pointer rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                          <div>
                            <div className="text-xs font-extrabold text-white">Lock Registrations Manually</div>
                            <div className="text-[11px] text-slate-400">Immediately disable new public player signups regardless of date or slots</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={Boolean(infoForm.registration_locked)}
                            onChange={(e) => setInfoForm({ ...infoForm, registration_locked: e.target.checked })}
                            className="h-5 w-5 accent-rose-500 cursor-pointer shrink-0"
                          />
                        </label>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase text-slate-400">Registration Last Date &amp; Time</span>
                            {infoForm.registration_deadline && (
                              <button
                                type="button"
                                onClick={() => setInfoForm({ ...infoForm, registration_deadline: '' })}
                                className="text-[10px] text-amber-400 underline cursor-pointer"
                              >
                                Clear Deadline
                              </button>
                            )}
                          </div>
                          <ColoredDateTimeInput
                            compact
                            value={infoForm.registration_deadline || ''}
                            onChange={(nextVal) => setInfoForm({ ...infoForm, registration_deadline: nextVal })}
                            dateLabel="Close Date"
                            timeLabel="Close Time"
                          />
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">Count Max Limit Based On</label>
                            <select
                              value={infoForm.registration_cap_basis || 'REGISTERED'}
                              onChange={(e) => setInfoForm({ ...infoForm, registration_cap_basis: e.target.value })}
                              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                            >
                              <option value="REGISTERED">Total Registered (Pending + Approved)</option>
                              <option value="APPROVED">Approved Players Only</option>
                            </select>
                          </div>

                          <label className="flex items-center justify-between gap-3 cursor-pointer rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                            <div>
                              <div className="text-xs font-extrabold text-white">Auto-Lock at Max ({infoForm.max_players})</div>
                              <div className="text-[10px] text-slate-400">Close when capacity is reached</div>
                            </div>
                            <input
                              type="checkbox"
                              checked={Boolean(infoForm.registration_lock_on_max)}
                              onChange={(e) => setInfoForm({ ...infoForm, registration_lock_on_max: e.target.checked })}
                              className="h-5 w-5 accent-amber-400 cursor-pointer shrink-0"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* CATEGORY 4: SPONSORS SETTINGS */}
                  {infoSection === 'SPONSORS' && (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-extrabold uppercase text-white">Tournament Sponsors &amp; Display Settings</div>
                        <div className="inline-flex rounded-xl border border-slate-700 bg-slate-950 p-0.5 text-[11px] font-extrabold">
                          {[
                            { key: 'STATIC', label: 'Static' },
                            { key: 'DYNAMIC', label: 'Dynamic (Marquee / Spotlight)' },
                          ].map((opt) => {
                            const active = (infoForm.sponsor_config?.mode || 'STATIC') === opt.key;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() =>
                                  setInfoForm((s) => ({
                                    ...s,
                                    sponsor_config: { ...(s.sponsor_config || { placements: ['INFO'] }), mode: opt.key },
                                  }))
                                }
                                className={`rounded-lg px-3 py-1 cursor-pointer transition ${
                                  active ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Custom Placements */}
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold uppercase text-amber-300">Where to Show Sponsors (Custom Locations)</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setInfoForm((s) => ({
                                  ...s,
                                  sponsor_config: { ...(s.sponsor_config || { mode: 'STATIC' }), placements: SPONSOR_PLACEMENTS.map((p) => p.key) },
                                }))
                              }
                              className="text-[10px] font-bold text-sky-300 hover:underline cursor-pointer"
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setInfoForm((s) => ({
                                  ...s,
                                  sponsor_config: { ...(s.sponsor_config || { mode: 'STATIC' }), placements: ['INFO'] },
                                }))
                              }
                              className="text-[10px] font-bold text-slate-400 hover:underline cursor-pointer"
                            >
                              Only Info
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {SPONSOR_PLACEMENTS.map((pl) => {
                            const selected = (infoForm.sponsor_config?.placements || []).includes(pl.key);
                            return (
                              <button
                                key={pl.key}
                                type="button"
                                onClick={() => {
                                  const curr = infoForm.sponsor_config?.placements || [];
                                  const next = selected ? curr.filter((x) => x !== pl.key) : [...curr, pl.key];
                                  setInfoForm((s) => ({
                                    ...s,
                                    sponsor_config: { ...(s.sponsor_config || { mode: 'STATIC' }), placements: next },
                                  }));
                                }}
                                className={`rounded-full px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer ${
                                  selected
                                    ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {selected ? '✓ ' : ''}
                                {pl.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Add New Sponsor */}
                      <div className="grid sm:grid-cols-4 gap-2">
                        <input value={newSponsor.name} onChange={(e) => setNewSponsor({ ...newSponsor, name: e.target.value })} placeholder="Sponsor Name *" className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                        <input value={newSponsor.tier} onChange={(e) => setNewSponsor({ ...newSponsor, tier: e.target.value })} placeholder="Tier (e.g. Title Sponsor)" className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                        <div className="flex gap-1">
                          <input value={newSponsor.logo_url} onChange={(e) => setNewSponsor({ ...newSponsor, logo_url: e.target.value })} placeholder="Logo URL / Upload" className="flex-1 min-w-0 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white" />
                          <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-amber-400 cursor-pointer" title="Upload Logo">
                            <Upload className="h-3.5 w-3.5" />
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setNewSponsor((ns) => ({ ...ns, logo_url: u })), { aspect: '1:1', title: 'Adjust Sponsor Logo' }, e)} />
                          </label>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (!newSponsor.name.trim() && !newSponsor.logo_url) return;
                            const entry = {
                              ...newSponsor,
                              name: newSponsor.name.trim() || newSponsor.tier || 'Official Sponsor',
                            };
                            setInfoForm((s) => ({ ...s, sponsors: [...(s.sponsors || []), entry] }));
                            setNewSponsor({ name: '', tier: 'SPONSOR', logo_url: '', placements: [] });
                          }}
                          className="rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 cursor-pointer"
                        >
                          + Add Sponsor
                        </button>
                      </div>

                      {(infoForm.sponsors || []).length > 0 && (
                        <div className="space-y-2">
                          {infoForm.sponsors.map((sp, idx) => {
                            const customList = Array.isArray(sp.placements) ? sp.placements : [];
                            const effectivePlaces = customList.length > 0 ? customList : infoForm.sponsor_config?.placements || ['INFO'];
                            const isEditingPlaces = editingSponsorIdx === idx;
                            return (
                              <div key={idx} className="rounded-2xl border border-slate-700/80 bg-slate-950 p-3 text-xs space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {sp.logo_url && <img src={sp.logo_url} alt={sp.name} className="h-9 w-9 rounded-lg object-contain bg-white p-1 shrink-0" />}
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-black uppercase tracking-wider text-amber-400">{sp.tier || 'SPONSOR'}</div>
                                      <strong className="text-white text-sm truncate block">{sp.name}</strong>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        Showing in: {effectivePlaces.length > 0 ? effectivePlaces.join(', ') : 'None selected'}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingSponsorIdx(isEditingPlaces ? null : idx)}
                                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-sky-300 hover:border-sky-400 cursor-pointer"
                                    >
                                      {customList.length > 0 ? `Custom (${customList.length} places)` : 'Using Default Places'} ▾
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (editingSponsorIdx === idx) setEditingSponsorIdx(null);
                                        setInfoForm((s) => ({ ...s, sponsors: s.sponsors.filter((_, i) => i !== idx) }));
                                      }}
                                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-rose-300 font-bold hover:bg-rose-500/20 cursor-pointer"
                                    >
                                      ×
                                    </button>
                                  </div>
                                </div>
                                {isEditingPlaces && (
                                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                                      <span>Override locations for {sp.name} (leave empty to use tournament default)</span>
                                      {customList.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setInfoForm((s) => ({
                                              ...s,
                                              sponsors: s.sponsors.map((item, i) => (i === idx ? { ...item, placements: [] } : item)),
                                            }))
                                          }
                                          className="text-amber-300 underline cursor-pointer"
                                        >
                                          Reset to Default
                                        </button>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {SPONSOR_PLACEMENTS.map((pl) => {
                                        const on = customList.includes(pl.key);
                                        return (
                                          <button
                                            key={pl.key}
                                            type="button"
                                            onClick={() => {
                                              const next = on ? customList.filter((x) => x !== pl.key) : [...customList, pl.key];
                                              setInfoForm((s) => ({
                                                ...s,
                                                sponsors: s.sponsors.map((item, i) => (i === idx ? { ...item, placements: next } : item)),
                                              }));
                                            }}
                                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                                              on
                                                ? 'border-sky-400 bg-sky-400/20 text-sky-200'
                                                : 'border-slate-700 bg-slate-900 text-slate-400'
                                            }`}
                                          >
                                            {on ? '✓ ' : ''}
                                            {pl.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(infoForm.sponsors || []).length > 0 && (
                        <div className="space-y-3 pt-2 border-t border-slate-800/80">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Live Showcase Preview ({infoForm.sponsors.length} sponsor{infoForm.sponsors.length > 1 ? 's' : ''})
                            </div>
                            <button
                              type="submit"
                              disabled={busy}
                              className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-[11px] font-black uppercase text-slate-950 hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
                            >
                              Save Sponsors &amp; Locations
                            </button>
                          </div>
                          <SponsorDisplay
                            tournament={{
                              ...tournament,
                              sponsors: infoForm.sponsors.map((sp) => ({ ...sp, placements: ['__PREVIEW__'] })),
                              sponsor_config: { mode: infoForm.sponsor_config?.mode || 'STATIC', placements: ['__PREVIEW__'] },
                            }}
                            placement="__PREVIEW__"
                            variant="grid"
                            title="Tournament Sponsors Preview"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* CATEGORY 5: PRIVACY & ACCESS */}
                  {infoSection === 'PRIVACY' && (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                      <div className="text-xs font-extrabold uppercase text-white">Who Can View This Tournament / Auction?</div>
                      <div className="grid sm:grid-cols-3 gap-2">
                        {[
                          { key: 'PUBLIC', label: 'Public (Anyone)', desc: 'Listed on Home; anyone can view', icon: Globe },
                          { key: 'UNLISTED', label: 'Only With Shareable Link', desc: 'Hidden from Home; requires secret link', icon: Link2 },
                          { key: 'PRIVATE', label: 'Private (Only Me)', desc: 'Blocked for viewers; organiser panel only', icon: Lock },
                        ].map(({ key, label, desc, icon: Icon }) => {
                          const active = (infoForm.visibility || 'PUBLIC') === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setInfoForm({ ...infoForm, visibility: key })}
                              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                                active
                                  ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 text-xs font-black uppercase">
                                <Icon className="h-3.5 w-3.5 text-amber-400 shrink-0" /> {label}
                              </div>
                              <div className="text-[10px] text-slate-400 mt-1">{desc}</div>
                            </button>
                          );
                        })}
                      </div>
                      {(infoForm.visibility === 'UNLISTED' || tournament.visibility === 'UNLISTED') && tournament.share_access_token && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-black/40 p-2.5 text-xs">
                          <div className="min-w-0 flex-1 truncate font-mono text-[11px] text-amber-200">
                            {`${window.location.origin}${buildTournamentPath(tournament, '', tournament.share_access_token)}`}
                          </div>
                          <div className="flex gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setShowShare(true)}
                              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-black text-slate-950 cursor-pointer"
                            >
                              Share / QR
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => apiCall('/regenerate-share-link', 'POST')}
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-300 hover:text-white cursor-pointer"
                            >
                              Rotate Link
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {infoSaved && (
                    <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-300">
                      ✓ Tournament Info saved!
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
                    <button type="submit" disabled={busy} className="rounded-xl bg-amber-400 px-6 py-3 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 cursor-pointer">
                      Save Tournament Info
                    </button>
                    <span className="text-[11px] text-slate-400">
                      Changes across all settings categories are saved together.
                    </span>
                  </div>

                  {/* Backup & Storage Maintenance Tools */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2.5">
                    <div className="text-xs font-extrabold uppercase text-white">Backup &amp; Storage Maintenance</div>
                    <p className="text-[11px] text-slate-400">
                      Download a complete JSON backup before live rounds, or clear heavy screenshots/photos after the event to keep your free database under 1 GB.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => downloadTournamentBackupJson(tournament.code).catch((err) => setActionError(err.message))}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" /> Download Backup (.json)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!window.confirm('Clear all uploaded payment screenshots for this tournament? Player photos & auction data stay intact.')) return;
                          await apiCall('/storage/cleanup', 'POST', { mode: 'PAYMENT_PROOFS' });
                        }}
                        className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-40 cursor-pointer"
                      >
                        Clear Payment Screenshots
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!window.confirm('Archive all player photos into lightweight avatars? Recommended only AFTER the auction ends.')) return;
                          await apiCall('/storage/cleanup', 'POST', { mode: 'ARCHIVE_MEDIA' });
                        }}
                        className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
                      >
                        Archive Player Photos
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>

            {/* Right: Organising Panel & Invite Link */}
            <aside className="lg:col-span-4 space-y-4">
              <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-3">
                <h3 className="font-display text-xl font-black uppercase text-white">Organising Panel</h3>
                <p className="text-xs text-slate-400">
                  Share the Panel Invite Link below to add co-organisers, or add them by their verified account email.
                </p>

                {isCreator && inviteUrl && (
                  <div className="rounded-2xl border border-amber-400/30 bg-black/40 p-3 space-y-2">
                    <div className="text-[10px] font-bold uppercase text-amber-400">Panel Invite Link</div>
                    <div className="text-[11px] font-mono text-slate-300 break-all">{inviteUrl}</div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          copyToClipboard(inviteUrl);
                          setCopiedInvite(true);
                          setTimeout(() => setCopiedInvite(false), 1800);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-amber-400 py-1.5 text-xs font-black text-slate-950 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" /> {copiedInvite ? 'Copied!' : 'Copy Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => apiCall('/panel/regenerate-invite', 'POST')}
                        className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 cursor-pointer"
                      >
                        Rotate
                      </button>
                    </div>
                  </div>
                )}

                {isCreator && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <div className="text-xs font-bold uppercase text-slate-400">Add Member Manually</div>
                    <input value={newCoOrg.name} onChange={(e) => setNewCoOrg({ ...newCoOrg, name: e.target.value })} placeholder="Name *" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                    <input value={newCoOrg.phone} onChange={(e) => setNewCoOrg({ ...newCoOrg, phone: e.target.value })} placeholder="Phone Number (optional)" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                    <input type="email" value={newCoOrg.email} onChange={(e) => setNewCoOrg({ ...newCoOrg, email: e.target.value })} placeholder="Verified Email Address *" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (!newCoOrg.name.trim() || !newCoOrg.email.trim()) return;
                        await apiCall('/panel/members', 'POST', newCoOrg);
                        setNewCoOrg({ name: '', phone: '', email: '' });
                      }}
                      className="w-full rounded-xl bg-slate-800 border border-slate-700 py-2 text-xs font-bold text-amber-400 cursor-pointer"
                    >
                      + Add to Organising Panel
                    </button>
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-slate-800">
                  {organizers.map((org) => (
                    <div key={org.id} className="flex items-center justify-between rounded-xl bg-[#0d1018] px-3 py-2 text-xs">
                      <div>
                        <div className="font-bold text-white">{org.name}</div>
                        <div className="text-[11px] text-slate-400">{org.phone} • {org.role}</div>
                      </div>
                      {isCreator && org.role !== 'CREATOR' && (
                        <button onClick={() => apiCall(`/panel/members/${org.id}`, 'DELETE')} className="text-rose-400 cursor-pointer">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {isCreator && (
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    {user?.isSuperAdmin && Number(tournament.owner_user_id) !== Number(user?.id) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!window.confirm(`Set yourself (${user.phone}) as the official creator/organiser of "${tournament.name}"?`)) return;
                          await apiRequest(`/super-admin/tournaments/${tournament.code}/claim-organizer`, {
                            method: 'POST',
                            body: JSON.stringify({ removeOldOrganizers: false }),
                          });
                          await refresh();
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25 cursor-pointer"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Claim Creator Ownership
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (!window.confirm(`Permanently delete "${tournament.name}"? This cannot be undone.`)) return;
                        await apiCall('', 'DELETE');
                        window.location.href = '/';
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete Tournament
                    </button>
                  </div>
                )}
              </div>

              {/* Co-Organiser Audit Log */}
              <div className="rounded-3xl border border-slate-800 bg-[#131722] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-lg font-black uppercase text-white">Organiser Activity Log</h3>
                  </div>
                  {auditLogs.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (!window.confirm('Clear all entries from Organiser Activity Log?')) return;
                        await apiCall('/audit-logs', 'DELETE');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold uppercase text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Clear
                    </button>
                  )}
                </div>
                {auditLogs.length === 0 ? (
                  <div className="text-xs text-slate-500">No logged actions yet.</div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="rounded-xl border border-slate-800/80 bg-[#0d1018] p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-amber-300">{log.action}</span>
                          <span className="text-[10px] text-slate-500">{log.actor_name}</span>
                        </div>
                        {log.details && <div className="text-[11px] text-slate-300 mt-0.5">{log.details}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Edit Team Modal */}
      {editTeamForm && (
        <div
          onClick={() => setEditTeamForm(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleUpdateTeamModal}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl border border-slate-800 bg-[#131722] p-5 sm:p-6 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-2xl font-black uppercase text-white">Edit Team</h3>
                <div className="text-[10px] font-bold uppercase text-amber-400">
                  Update Team Name, Purse, Owner, Sponsor &amp; Icon
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditTeamForm(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {renderTeamFormFields(editTeamForm, setEditTeamForm)}

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Update Team'}
              </button>
              <button
                type="button"
                onClick={() => setEditTeamForm(null)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Player Modal */}
      {showPlayerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <form onSubmit={handleSavePlayer} className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#131722] p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-black uppercase text-white">
                {playerForm.id ? 'Edit Player' : 'Add Player'}
              </h3>
              <button type="button" onClick={() => setShowPlayerModal(false)} className="text-slate-400 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1">
                Player Image {tournament.registration_form?.standardFields?.photo_url?.required !== false ? '*' : '(Optional)'}
              </label>
              <div className="flex items-center gap-2">
                {playerForm.photo_url && (
                  <img
                    src={playerForm.photo_url}
                    alt="Player preview"
                    className="h-11 w-11 rounded-xl object-contain bg-slate-950 border border-slate-700 p-0.5 shrink-0"
                  />
                )}
                <input
                  required={tournament.registration_form?.standardFields?.photo_url?.required !== false}
                  value={playerForm.photo_url}
                  onChange={(e) => setPlayerForm({ ...playerForm, photo_url: e.target.value })}
                  placeholder="URL or upload (auto-optimized)"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                />
                <label className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-amber-400 cursor-pointer" title="Upload & Crop Image">
                  <Upload className="h-3.5 w-3.5" />
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0], (u) => setPlayerForm((p) => ({ ...p, photo_url: u })), { aspect: 'free', title: 'Adjust Player Photo' }, e)} />
                </label>
              </div>
            </div>

            <div className={`grid gap-2 ${playerForm.id ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {playerForm.id && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Serial No.</label>
                  <input type="number" min="1" value={playerForm.lot_number} onChange={(e) => setPlayerForm({ ...playerForm, lot_number: e.target.value })} placeholder="Auto" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-white font-mono" />
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Name *</label>
                <input required value={playerForm.name} onChange={(e) => setPlayerForm({ ...playerForm, name: e.target.value })} placeholder="Name *" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white uppercase" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Phone</label>
                <input value={playerForm.phone} onChange={(e) => setPlayerForm({ ...playerForm, phone: e.target.value })} placeholder="Phone" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Place</label>
                <input value={playerForm.place} onChange={(e) => setPlayerForm({ ...playerForm, place: e.target.value })} placeholder="Town / City" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white uppercase" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Playing Category *</label>
                <select value={playerForm.category || defaultCategory} onChange={(e) => setPlayerForm({ ...playerForm, category: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Jersey Size *</label>
                <select
                  value={playerForm.jersey_size || defaultJerseySize}
                  onChange={(e) => setPlayerForm({ ...playerForm, jersey_size: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white"
                >
                  {playerForm.jersey_size && !jerseySizes.includes(playerForm.jersey_size) && (
                    <option value={playerForm.jersey_size}>{playerForm.jersey_size}</option>
                  )}
                  {jerseySizes.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Jersey Name</label>
                <input value={playerForm.jersey_name} onChange={(e) => setPlayerForm({ ...playerForm, jersey_name: e.target.value })} placeholder="Name on back" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white uppercase" />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase text-slate-400">Jersey No.</label>
                  <button type="button" onClick={() => setPlayerForm({ ...playerForm, jersey_number: 'NIL' })} className="text-[10px] font-bold text-amber-400 hover:underline cursor-pointer">
                    NIL
                  </button>
                </div>
                <input value={playerForm.jersey_number} onChange={(e) => setPlayerForm({ ...playerForm, jersey_number: e.target.value })} placeholder="07 or NIL" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white" />
              </div>
            </div>

            <div className={`grid gap-2 ${auctionSets.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[10px] font-bold uppercase text-slate-400">Custom Base Bid (Optional)</label>
                  {playerForm.base_price !== '' && (
                    <button
                      type="button"
                      onClick={() => setPlayerForm({ ...playerForm, base_price: '' })}
                      className="text-[10px] font-bold text-amber-400 hover:underline cursor-pointer"
                    >
                      Use Default
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  value={playerForm.base_price}
                  onChange={(e) => setPlayerForm({ ...playerForm, base_price: e.target.value })}
                  placeholder={`Tournament default (${formatMoney(
                    (playerForm.auction_set && tournament.set_base_prices?.[playerForm.auction_set]) || tournament.base_bid,
                    tournament.currency_symbol
                  )})`}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                />
              </div>
              {auctionSets.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Auction Set</label>
                  <select value={playerForm.auction_set} onChange={(e) => setPlayerForm({ ...playerForm, auction_set: e.target.value })} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
                    <option value="">No Auction Set</option>
                    {auctionSets.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              )}
            </div>

            {playerForm.id && playerForm.auction_status === 'SOLD' && (
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Team Role (Icon / Captain / VC / Owner)
                </label>
                <select
                  value={playerForm.assigned_role || ''}
                  onChange={(e) => setPlayerForm({ ...playerForm, assigned_role: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">Regular Squad / Auction Buy</option>
                  {ASSIGNED_ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            )}

            {(tournament.registration_form?.customFields || []).length > 0 && (
              <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/50 p-3">
                <div className="text-[10px] font-extrabold uppercase text-amber-400">Custom Fields</div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {tournament.registration_form.customFields.map((cf) => {
                    const val = playerForm.custom_fields?.[cf.id];
                    const updateCustom = (nextVal) =>
                      setPlayerForm((prev) => ({
                        ...prev,
                        custom_fields: { ...(prev.custom_fields || {}), [cf.id]: nextVal },
                      }));
                    if (cf.type === 'checkbox') {
                      return (
                        <label key={cf.id} className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) => updateCustom(e.target.checked)}
                            className="h-4 w-4 accent-amber-400 cursor-pointer"
                          />
                          <span>{cf.label}</span>
                        </label>
                      );
                    }
                    return (
                      <div key={cf.id} className={cf.type === 'textarea' ? 'sm:col-span-2' : ''}>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">{cf.label}</label>
                        {cf.type === 'select' ? (
                          <select value={String(val ?? '')} onChange={(e) => updateCustom(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white">
                            <option value="">Select...</option>
                            {(cf.options || []).map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : cf.type === 'textarea' ? (
                          <textarea rows={2} value={String(val ?? '')} onChange={(e) => updateCustom(e.target.value)} placeholder={cf.placeholder || ''} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white" />
                        ) : (
                          <input
                            type={cf.type === 'number' ? 'number' : cf.type === 'date' ? 'date' : 'text'}
                            value={String(val ?? '')}
                            onChange={(e) => updateCustom(e.target.value)}
                            placeholder={cf.placeholder || ''}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <button type="submit" disabled={busy} className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-black uppercase text-slate-950 cursor-pointer">
              {playerForm.id ? 'Save Changes' : 'Add Player'}
            </button>
          </form>
        </div>
      )}

      {previewReceipt && (
        <div onClick={() => setPreviewReceipt(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 cursor-pointer">
          <div onClick={(e) => e.stopPropagation()} className="max-w-md w-full rounded-3xl border border-slate-700 bg-[#131722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-black text-white">{previewReceipt.name} — Payment Receipt</div>
              <button onClick={() => setPreviewReceipt(null)} className="text-slate-400 cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            <img src={previewReceipt.payment_screenshot_url} alt="Receipt" className="w-full max-h-[70vh] object-contain rounded-2xl bg-black" />
          </div>
        </div>
      )}
      <ImageCropModal
        file={cropJob?.file}
        defaultAspect={cropJob?.aspect || '1:1'}
        title={cropJob?.title || 'Adjust Image'}
        maxOutputDim={cropJob?.maxOutputDim || 1000}
        onCancel={() => setCropJob(null)}
        onConfirm={(dataUrl) => {
          if (cropJob?.setter) cropJob.setter(dataUrl);
          setCropJob(null);
        }}
      />
      <BulkImportModal
        open={showBulkImport}
        onClose={() => setShowBulkImport(false)}
        tournament={tournament}
        existingPlayers={players}
        onImport={handleBulkImport}
      />
      <RetainPlayerModal
        player={retainTarget}
        teams={teams}
        currencySymbol={tournament.currency_symbol}
        initialTeamId={retainTarget?._initialTeamId ?? ''}
        initialAmount={retainTarget?._initialAmount ?? null}
        initialRole={retainTarget?._initialRole ?? 'RETAINED'}
        onClose={() => setRetainTarget(null)}
        onConfirm={handleRetainPlayer}
      />
      <ShareTournamentModal
        tournament={showShare ? tournament : null}
        onClose={() => setShowShare(false)}
      />
      <PlayerCardsPdfModal
        open={showCardsPdfModal}
        onClose={() => setShowCardsPdfModal(false)}
        tournament={tournament}
        allPlayers={players}
        filteredPlayers={managedPlayers}
        isOrganizer
        defaultToFiltered={hasManagedFilters}
        filterLabel={managedFilterLabel}
      />
      {reopenModal && (
        <div
          onClick={() => setReopenModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-amber-400/35 bg-[#131722] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-black uppercase text-white">
                Re-Open Unsold Players ({snapshot.counts.unsold})
              </h3>
              <button type="button" onClick={() => setReopenModal(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <XCircle className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Move all <strong>{snapshot.counts.unsold}</strong> unsold players back into the auction queue for Round 2 and choose their base price:
            </p>
            <div className="space-y-2 text-xs">
              {[
                { key: 'KEEP', label: 'Keep Existing Base Price', sub: 'Each player keeps their current base bid' },
                { key: 'HALF', label: '50% Discounted Base Price', sub: 'Halves each unsold player’s base bid (min 50)' },
                { key: 'TOURNAMENT_BASE', label: 'Reset to Tournament / Set Base', sub: `Uses default ${formatMoney(tournament.base_bid, tournament.currency_symbol)} (or set price)` },
                { key: 'CUSTOM', label: 'Set Custom Base Bid for All', sub: 'Apply one fixed Round 2 base amount to all unsold players' },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className={`flex items-start gap-2.5 rounded-2xl border p-3 cursor-pointer ${
                    reopenModal.basePriceMode === opt.key
                      ? 'border-amber-400 bg-amber-400/15'
                      : 'border-slate-800 bg-slate-900/70'
                  }`}
                >
                  <input
                    type="radio"
                    name="reopenBaseMode"
                    checked={reopenModal.basePriceMode === opt.key}
                    onChange={() => setReopenModal((m) => ({ ...m, basePriceMode: opt.key }))}
                    className="mt-0.5 accent-amber-400"
                  />
                  <div>
                    <div className="font-bold text-white">{opt.label}</div>
                    <div className="text-[11px] text-slate-400">{opt.sub}</div>
                  </div>
                </label>
              ))}
              {reopenModal.basePriceMode === 'CUSTOM' && (
                <input
                  type="number"
                  min="50"
                  value={reopenModal.customBasePrice}
                  onChange={(e) => setReopenModal((m) => ({ ...m, customBasePrice: e.target.value }))}
                  placeholder="Custom Round 2 Base Price"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    await apiCall('/auction/requeue-unsold', 'POST', {
                      basePriceMode: reopenModal.basePriceMode,
                      customBasePrice: reopenModal.customBasePrice,
                    });
                    setReopenModal(null);
                    setQueueFilter('YET_TO_CALL');
                  } catch {
                    // handled
                  }
                }}
                className="flex-1 rounded-2xl bg-amber-400 py-3 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Re-Opening...' : 'Confirm Round 2 Re-Open'}
              </button>
              <button
                type="button"
                onClick={() => setReopenModal(null)}
                className="rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {approvalLockModal && (
        <div
          onClick={() => setApprovalLockModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-rose-500/40 bg-[#131722] p-6 shadow-2xl space-y-4 text-center"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-400">
              <Lock className="h-7 w-7" />
            </div>
            <div>
              <h3 className="font-display text-2xl font-black uppercase text-white">
                {approvalLockModal.title || 'Contact Developer to Start Auction'}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                {approvalLockModal.message}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-2.5 text-xs text-slate-300">
              Tournament: <strong className="text-white">{tournament.name}</strong> ({tournament.code})
            </div>
            <div className="space-y-2 pt-1">
              <a
                href={approvalLockModal.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 shadow-lg"
              >
                <MessageCircle className="h-4 w-4" /> Contact Developer on WhatsApp
              </a>
              {user?.isSuperAdmin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    approvalLockModal.kind === 'REGISTRATION'
                      ? handleSuperAdminApproveRegistration(true)
                      : handleSuperAdminApproveAuction(true)
                  }
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
                >
                  <Unlock className="h-4 w-4" />{' '}
                  {approvalLockModal.kind === 'REGISTRATION'
                    ? 'Super Admin: Approve & Unlock Registration'
                    : 'Super Admin: Approve & Unlock Now'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setApprovalLockModal(null)}
                className="w-full rounded-2xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
