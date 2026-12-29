import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import { formatMoney, getAssignedRoleMeta, layoutFittedCanvasText, resolveScheduleAndVenues } from './format.js';
import { getAuthToken } from './auth.js';
import { getLelomHomeQrDataUrl, imageToJpegDataUrl, loadLelomHomeQrImage, pickFeaturedSponsor } from './lelomQr.js';

function drawBottomLelomQr(ctx, qrImg, x, y, size) {
  if (!qrImg) return;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - 3, y - 3, size + 6, size + 6);
  ctx.drawImage(qrImg, x, y, size, size);
}

function drawFeaturedSponsorStrip(ctx, sponsor, sponsorImg, x, y) {
  if (!sponsor) return;
  const label = `${String(sponsor.tier || 'TITLE SPONSOR').toUpperCase()}: ${String(sponsor.name || '').toUpperCase()}`;
  let textX = x;
  if (sponsorImg) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y - 24, 34, 34);
    ctx.drawImage(sponsorImg, x + 2, y - 22, 30, 30);
    textX += 44;
  }
  ctx.fillStyle = '#f5c443';
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText(label.slice(0, 46), textX, y - 3);
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildSquadRows(tournament, team) {
  const rows = [];
  const hasAssignedIcon = (team.squad || []).some(
    (p) =>
      p.assigned_role === 'ICON' &&
      String(p.name || '').trim().toLowerCase() === String(team.icon_name || '').trim().toLowerCase()
  );
  if (team.icon_name && !hasAssignedIcon) {
    rows.push({
      RoleType: 'ICON / CAPTAIN',
      SerialNo: 'ICON',
      Name: team.icon_name,
      Category: team.icon_role || 'ICON',
      Place: '-',
      JerseyName: '-',
      JerseySize: '-',
      JerseyNo: '-',
      Price: 'ICON',
    });
  }
  for (const p of team.squad || []) {
    const meta = getAssignedRoleMeta(p.assigned_role, p.is_retained);
    rows.push({
      RoleType: meta.code || 'AUCTION BUY',
      SerialNo: p.lot_number,
      Name: p.name,
      Category: p.category,
      Place: p.place || '-',
      JerseyName: p.jersey_name || '-',
      JerseySize: p.jersey_size || '-',
      JerseyNo: p.jersey_number || '-',
      Price: p.sold_price || 0,
    });
  }
  return rows;
}

export function downloadTeamCsv(tournament, team) {
  const rows = buildSquadRows(tournament, team);
  const header = ['Type', 'SerialNo', 'Name', 'Category', 'Place', 'JerseyName', 'JerseySize', 'JerseyNo', 'Amount'];
  const lines = [
    header.join(','),
    ...rows.map((r) =>
      [
        r.RoleType,
        r.SerialNo,
        `"${String(r.Name).replace(/"/g, '""')}"`,
        `"${String(r.Category).replace(/"/g, '""')}"`,
        `"${String(r.Place).replace(/"/g, '""')}"`,
        `"${String(r.JerseyName).replace(/"/g, '""')}"`,
        r.JerseySize,
        `"${String(r.JerseyNo).replace(/"/g, '""')}"`,
        r.Price,
      ].join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `${tournament.code}-${team.short_name || team.name}-squad.csv`);
}

export function downloadTeamExcel(tournament, team) {
  const rows = buildSquadRows(tournament, team);
  const sheetData = rows.length > 0 ? rows : [{ Info: 'No players bought yet' }];
  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, (team.short_name || 'Squad').slice(0, 31));
  XLSX.writeFile(wb, `${tournament.code}-${team.short_name || team.name}-squad.xlsx`);
}

export function downloadAllTeamsCsv(tournament, teams) {
  const header = ['Team', 'Short', 'Owner', 'CoOwner', 'Sponsor', 'IconCaptain', 'PlayersCount', 'Budget', 'Spent', 'RemainingPurse'];
  const lines = [
    header.join(','),
    ...teams.map((tm) =>
      [
        `"${String(tm.name).replace(/"/g, '""')}"`,
        tm.short_name,
        `"${String(tm.owner_name || '').replace(/"/g, '""')}"`,
        `"${String(tm.co_owner_name || '').replace(/"/g, '""')}"`,
        `"${String(tm.sponsor_name || '').replace(/"/g, '""')}"`,
        `"${String(tm.icon_name || '').replace(/"/g, '""')}"`,
        tm.playersCount,
        tm.budget,
        tm.spent,
        tm.remainingPurse,
      ].join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `${tournament.code}-teams-list.csv`);
}

export function downloadAllTeamsExcel(tournament, teams) {
  const rows = teams.map((tm) => ({
    Team: tm.name,
    Short: tm.short_name,
    Owner: tm.owner_name || '-',
    CoOwner: tm.co_owner_name || '-',
    Sponsor: tm.sponsor_name || '-',
    IconCaptain: tm.icon_name ? `${tm.icon_name} (${tm.icon_role || 'ICON'})` : '-',
    Players: `${tm.playersCount}/${tm.maxSquad}`,
    Budget: tm.budget,
    Spent: tm.spent,
    RemainingPurse: tm.remainingPurse,
  }));
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'No teams' }]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Teams');
  XLSX.writeFile(wb, `${tournament.code}-teams-list.xlsx`);
}

function loadImgSafe(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function downloadTeamImage(tournament, team) {
  const squad = team.squad || [];
  const hasIcon = Boolean(team.icon_name);
  const rowCount = squad.length + (hasIcon ? 1 : 0);
  const width = 1080;
  const height = Math.max(560, 290 + Math.max(1, rowCount) * 84 + 92);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, width, height);

  // Header Banner
  const accent = team.color || '#eab308';
  ctx.fillStyle = '#131722';
  ctx.fillRect(32, 28, width - 64, 170);
  ctx.fillStyle = accent;
  ctx.fillRect(32, 28, 12, 170);

  const teamLogo = await loadImgSafe(team.logo_url);
  if (teamLogo) {
    ctx.drawImage(teamLogo, 64, 52, 120, 120);
  } else {
    ctx.fillStyle = accent;
    ctx.fillRect(64, 52, 120, 120);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(team.short_name || team.name.slice(0, 3).toUpperCase(), 124, 126);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#f5c443';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText(String(tournament.name || '').toUpperCase(), 208, 72);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px Arial, sans-serif';
  ctx.fillText(String(team.name || '').toUpperCase(), 208, 120);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px Arial, sans-serif';
  const subParts = [
    team.owner_name ? `Owner: ${team.owner_name}` : '',
    team.co_owner_name ? `Co-Owner: ${team.co_owner_name}` : '',
    team.sponsor_name ? `Sponsor: ${team.sponsor_name}` : '',
  ].filter(Boolean);
  ctx.fillText(subParts.join('  •  ') || `Squad: ${team.playersCount}/${team.maxSquad}`, 208, 152);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText(
    `Remaining Purse: ${formatMoney(team.remainingPurse, tournament.currency_symbol)}  •  Players: ${team.playersCount}/${team.maxSquad}`,
    208,
    182
  );

  // Table Title
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText('OFFICIAL TEAM SQUAD', 40, 238);

  let y = 260;

  // Icon / Captain row
  if (hasIcon) {
    ctx.fillStyle = '#1e2433';
    ctx.fillRect(32, y, width - 64, 72);
    const iconImg = await loadImgSafe(team.icon_image_url);
    if (iconImg) ctx.drawImage(iconImg, 48, y + 10, 52, 52);

    ctx.fillStyle = '#f5c443';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('ICON / CAPTAIN', 116, y + 26);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText(String(team.icon_name).toUpperCase(), 116, y + 52);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#f5c443';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText(String(team.icon_role || 'CAPTAIN').toUpperCase(), width - 56, y + 44);
    ctx.textAlign = 'left';
    y += 84;
  }

  if (squad.length === 0 && !hasIcon) {
    ctx.fillStyle = '#64748b';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('No players bought yet.', 40, y + 40);
  } else {
    for (const p of squad) {
      ctx.fillStyle = '#131722';
      ctx.fillRect(32, y, width - 64, 72);
      const pImg = await loadImgSafe(p.photo_url);
      if (pImg) ctx.drawImage(pImg, 48, y + 10, 52, 52);

      ctx.fillStyle = '#f43f5e';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText(`#${p.lot_number}`, 114, y + 32);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.fillText(String(p.name).toUpperCase(), 168, y + 32);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '15px Arial, sans-serif';
      ctx.fillText(
        `${p.category}${p.place ? ` • ${p.place}` : ''} • Jersey: ${p.jersey_name || '-'} (${p.jersey_size || '-'})`,
        114,
        y + 56
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 24px Arial, sans-serif';
      ctx.fillText(formatMoney(p.sold_price, tournament.currency_symbol), width - 56, y + 44);
      ctx.textAlign = 'left';
      y += 84;
    }
  }

  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [qrImg, sponsorImg] = await Promise.all([
    loadLelomHomeQrImage(),
    featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
  ]);
  drawFeaturedSponsorStrip(ctx, featuredSponsor, sponsorImg, 40, height - 46);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText(`Generated by LELOM • ${tournament.code}`, 40, height - 22);
  if (qrImg) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('SCAN FOR LELOM', width - 104, height - 38);
    ctx.textAlign = 'left';
    drawBottomLelomQr(ctx, qrImg, width - 92, height - 74, 56);
  }

  canvas.toBlob((blob) => {
    if (blob) triggerBlobDownload(blob, `${tournament.code}-${team.short_name || team.name}-squad.png`);
  }, 'image/png');
}

export async function downloadAllTeamsImage(tournament, teams, { filterLabel = '' } = {}) {
  const width = 1080;
  const height = Math.max(480, 210 + Math.max(1, teams.length) * 84 + 92);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#f5c443';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText(String(tournament.name || '').toUpperCase(), 40, 56);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px Arial, sans-serif';
  ctx.fillText(`TEAMS SUMMARY (${teams.length})`, 40, 102);

  if (filterLabel) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(`Filter: ${String(filterLabel).slice(0, 80)}`, 40, 128);
  }

  let y = 148;
  for (const tm of teams) {
    ctx.fillStyle = '#131722';
    ctx.fillRect(32, y, width - 64, 72);
    const logo = await loadImgSafe(tm.logo_url);
    if (logo) {
      ctx.drawImage(logo, 48, y + 10, 52, 52);
    } else {
      ctx.fillStyle = tm.color || '#eab308';
      ctx.fillRect(48, y + 10, 52, 52);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText(String(tm.name).toUpperCase(), 116, y + 32);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText(
      `Players: ${tm.playersCount}/${tm.maxSquad}${tm.icon_name ? ` • Icon: ${tm.icon_name}` : ''}${tm.owner_name ? ` • Owner: ${tm.owner_name}` : ''}`,
      116,
      y + 56
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText(`${formatMoney(tm.remainingPurse, tournament.currency_symbol)} left`, width - 56, y + 44);
    ctx.textAlign = 'left';
    y += 84;
  }

  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [qrImg, sponsorImg] = await Promise.all([
    loadLelomHomeQrImage(),
    featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
  ]);
  drawFeaturedSponsorStrip(ctx, featuredSponsor, sponsorImg, 40, height - 46);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText(`Generated by LELOM • ${tournament.code}`, 40, height - 22);
  if (qrImg) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('SCAN FOR LELOM', width - 104, height - 38);
    ctx.textAlign = 'left';
    drawBottomLelomQr(ctx, qrImg, width - 92, height - 74, 56);
  }

  canvas.toBlob((blob) => {
    if (blob) triggerBlobDownload(blob, `${tournament.code}-teams-list.png`);
  }, 'image/png');
}

async function stampPdfFooters(doc, tournament, { margin = 36 } = {}) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [qrDataUrl, sponsorDataUrl] = await Promise.all([
    getLelomHomeQrDataUrl(),
    featuredSponsor?.logo_url ? imageToJpegDataUrl(featuredSponsor.logo_url) : Promise.resolve(''),
  ]);
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    if (featuredSponsor) {
      let spX = margin;
      if (sponsorDataUrl) {
        doc.addImage(sponsorDataUrl, 'JPEG', spX, pageH - 42, 18, 18);
        spX += 24;
      }
      doc.setTextColor(180, 83, 9);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(
        `${String(featuredSponsor.tier || 'TITLE SPONSOR').toUpperCase()}: ${String(featuredSponsor.name || '').toUpperCase()}`.slice(0, 48),
        spX,
        pageH - 30
      );
    }
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(
      `Generated by LELOM Sports Auction • Page ${p}/${totalPages} • ${new Date().toLocaleDateString()}`,
      margin,
      pageH - 14
    );
    if (qrDataUrl) {
      doc.setFontSize(7);
      doc.text('SCAN FOR LELOM', pageW - margin - 38, pageH - 20, { align: 'right' });
      doc.addImage(qrDataUrl, 'PNG', pageW - margin - 32, pageH - 44, 32, 32);
    }
  }
}

export async function downloadTeamPdf(tournament, team) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const currency = tournament?.currency_symbol || '₹';

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 92, 'F');
  doc.setFillColor(245, 196, 67);
  doc.rect(0, 88, pageW, 4, 'F');

  doc.setTextColor(245, 196, 67);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(String(tournament?.name || 'LELOM AUCTION').toUpperCase().slice(0, 68), margin, 26);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(String(team?.name || 'TEAM SQUAD').toUpperCase().slice(0, 38), margin, 52);

  doc.setTextColor(203, 213, 225);
  doc.setFontSize(9);
  doc.text(
    [
      `Squad: ${team?.playersCount || 0}/${team?.maxSquad || 0}`,
      `Spent: ${formatMoney(team?.spent || 0, currency)}`,
      `Balance: ${formatMoney(team?.remainingPurse || 0, currency)}`,
      `Max Bid: ${formatMoney(team?.maxAllowedBid || 0, currency)}`,
    ].join('   |   '),
    margin,
    72
  );

  let y = 114;
  if (team?.owner_name || team?.co_owner_name || team?.sponsor_name || team?.icon_name) {
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    const subParts = [
      team.owner_name ? `Owner: ${team.owner_name}` : '',
      team.co_owner_name ? `Co-Owner: ${team.co_owner_name}` : '',
      team.sponsor_name ? `Sponsor: ${team.sponsor_name}` : '',
      team.icon_name ? `Icon/Capt: ${team.icon_name}` : '',
    ].filter(Boolean);
    doc.text(subParts.join('  •  ').slice(0, 96), margin, y);
    y += 18;
  }

  const drawHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, pageW - margin * 2, 22, 'F');
    doc.setTextColor(245, 196, 67);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('#', margin + 8, y + 14);
    doc.text('PLAYER NAME', margin + 38, y + 14);
    doc.text('ROLE / CATEGORY', margin + 225, y + 14);
    doc.text('JERSEY', margin + 345, y + 14);
    doc.text('PRICE', pageW - margin - 10, y + 14, { align: 'right' });
    y += 24;
  };

  drawHeader();
  const rows = buildSquadRows(tournament, team);
  if (rows.length === 0) {
    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('No players acquired yet.', margin + 8, y + 18);
  } else {
    for (let i = 0; i < rows.length; i += 1) {
      if (y > pageH - 64) {
        doc.addPage();
        y = 40;
        drawHeader();
      }
      const r = rows[i];
      if (i % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, pageW - margin * 2, 22, 'F');
      }
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(`#${r.SerialNo}`, margin + 8, y + 14);
      doc.text(String(r.Name || '').slice(0, 28), margin + 38, y + 14);
      doc.setFont('helvetica', 'normal');
      doc.text(String(r.Category || '').slice(0, 18), margin + 225, y + 14);
      doc.text(`${r.JerseySize || '-'}${r.JerseyNo && r.JerseyNo !== '-' ? ` #${r.JerseyNo}` : ''}`.slice(0, 16), margin + 345, y + 14);
      doc.setTextColor(4, 120, 87);
      doc.setFont('helvetica', 'bold');
      const priceLabel = typeof r.Price === 'number' && r.Price > 0 ? formatMoney(r.Price, currency) : String(r.RoleType || 'ASSIGNED');
      doc.text(priceLabel, pageW - margin - 10, y + 14, { align: 'right' });
      y += 22;
    }
  }

  await stampPdfFooters(doc, tournament, { margin });
  doc.save(`${tournament?.code || 'LELOM'}-${team?.short_name || team?.name || 'team'}-squad.pdf`);
}

export async function downloadAllTeamsPdf(tournament, teams = [], { filterLabel = '' } = {}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const currency = tournament?.currency_symbol || '₹';

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 88, 'F');
  doc.setFillColor(245, 196, 67);
  doc.rect(0, 84, pageW, 4, 'F');
  doc.setTextColor(245, 196, 67);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`LELOM TEAMS REPORT • ${tournament?.code || ''}`, margin, 26);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(String(tournament?.name || 'TOURNAMENT').toUpperCase().slice(0, 44), margin, 50);
  doc.setTextColor(203, 213, 225);
  doc.setFontSize(9);
  doc.text(
    `Teams: ${teams.length}${filterLabel ? `   |   Filter: ${filterLabel}` : ''}`.slice(0, 96),
    margin,
    70
  );

  let y = 110;
  const drawTableHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, pageW - margin * 2, 22, 'F');
    doc.setTextColor(245, 196, 67);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('TEAM', margin + 8, y + 14);
    doc.text('SQUAD', margin + 210, y + 14);
    doc.text('NEEDED', margin + 265, y + 14);
    doc.text('SPENT', margin + 355, y + 14, { align: 'right' });
    doc.text('BALANCE', margin + 438, y + 14, { align: 'right' });
    doc.text('MAX BID', pageW - margin - 8, y + 14, { align: 'right' });
    y += 24;
  };

  drawTableHeader();
  for (let i = 0; i < teams.length; i += 1) {
    if (y > pageH - 64) {
      doc.addPage();
      y = 40;
      drawTableHeader();
    }
    const tm = teams[i];
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, pageW - margin * 2, 24, 'F');
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(String(tm.name || '').slice(0, 30), margin + 8, y + 15);
    doc.setFont('helvetica', 'normal');
    doc.text(`${tm.playersCount || 0}/${tm.maxSquad || 0}`, margin + 210, y + 15);
    doc.text(tm.playersNeeded === 0 ? 'FULL' : String(tm.playersNeeded ?? 0), margin + 265, y + 15);
    doc.setTextColor(190, 18, 60);
    doc.text(formatMoney(tm.spent || 0, currency), margin + 355, y + 15, { align: 'right' });
    doc.setTextColor(4, 120, 87);
    doc.setFont('helvetica', 'bold');
    doc.text(formatMoney(tm.remainingPurse || 0, currency), margin + 438, y + 15, { align: 'right' });
    doc.setTextColor(180, 83, 9);
    doc.text(formatMoney(tm.maxAllowedBid || 0, currency), pageW - margin - 8, y + 15, { align: 'right' });
    y += 24;
  }

  await stampPdfFooters(doc, tournament, { margin });
  doc.save(`${tournament?.code || 'LELOM'}-teams-list.pdf`);
}

export async function downloadFilteredPlayersPdf(tournament, players = [], { filterLabel = '' } = {}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const currency = tournament?.currency_symbol || '₹';

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 88, 'F');
  doc.setFillColor(245, 196, 67);
  doc.rect(0, 84, pageW, 4, 'F');
  doc.setTextColor(245, 196, 67);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`LELOM PLAYERS LIST • ${tournament?.code || ''}`, margin, 26);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(String(tournament?.name || 'TOURNAMENT').toUpperCase().slice(0, 44), margin, 50);
  doc.setTextColor(203, 213, 225);
  doc.setFontSize(9);
  doc.text(
    `Players: ${players.length}${filterLabel ? `   |   Filter: ${filterLabel}` : ''}`.slice(0, 96),
    margin,
    70
  );

  let y = 110;
  const drawTableHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, pageW - margin * 2, 22, 'F');
    doc.setTextColor(245, 196, 67);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('SL #', margin + 6, y + 14);
    doc.text('PLAYER NAME', margin + 40, y + 14);
    doc.text('ROLE / SET', margin + 195, y + 14);
    doc.text('TEAM', margin + 295, y + 14);
    doc.text('STATUS', margin + 410, y + 14);
    doc.text('PRICE', pageW - margin - 6, y + 14, { align: 'right' });
    y += 24;
  };

  drawTableHeader();
  for (let i = 0; i < players.length; i += 1) {
    if (y > pageH - 64) {
      doc.addPage();
      y = 40;
      drawTableHeader();
    }
    const p = players[i];
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, pageW - margin * 2, 21, 'F');
    }
    const isSold = p.auction_status === 'SOLD';
    const amount = isSold ? p.sold_price || 0 : p.base_price || 0;
    const statusText = isSold
      ? Number(p.sold_price || 0) > 0
        ? 'SOLD'
        : getAssignedRoleMeta(p.assigned_role, p.is_retained).badge || 'ASSIGNED'
      : p.auction_status === 'UNSOLD'
        ? 'UNSOLD'
        : 'UPCOMING';

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(`#${p.lot_number || i + 1}`, margin + 6, y + 14);
    doc.text(String(p.name || '').slice(0, 25), margin + 40, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.text(`${p.category || ''}${p.auction_set ? ` • ${p.auction_set}` : ''}`.slice(0, 18), margin + 195, y + 14);
    doc.text(String(p.sold_team_short || p.sold_team_name || '-').slice(0, 18), margin + 295, y + 14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(isSold ? 4 : p.auction_status === 'UNSOLD' ? 190 : 71, isSold ? 120 : p.auction_status === 'UNSOLD' ? 18 : 85, isSold ? 87 : p.auction_status === 'UNSOLD' ? 60 : 105);
    doc.text(statusText.slice(0, 12), margin + 410, y + 14);
    doc.setTextColor(15, 23, 42);
    doc.text(formatMoney(amount, currency), pageW - margin - 6, y + 14, { align: 'right' });
    y += 21;
  }

  await stampPdfFooters(doc, tournament, { margin });
  doc.save(`${tournament?.code || 'LELOM'}-players-list.pdf`);
}

export async function downloadFilteredPlayersImage(tournament, players = [], { filterLabel = '' } = {}) {
  const compact = players.length > 55;
  const rowH = compact ? 54 : 74;
  const rowGap = compact ? 8 : 10;
  const maxRows = Math.min(players.length, Math.floor((14500 - 280) / (rowH + rowGap)));
  const renderPlayers = players.slice(0, maxRows);
  const width = 1080;
  const height = Math.max(480, 180 + Math.max(1, renderPlayers.length) * (rowH + rowGap) + 100);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#f5c443';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText(String(tournament?.name || '').toUpperCase(), 40, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px Arial, sans-serif';
  ctx.fillText(`PLAYERS LIST (${players.length})`, 40, 96);

  if (filterLabel) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(`Filter: ${String(filterLabel).slice(0, 82)}`, 40, 122);
  }
  if (renderPlayers.length < players.length) {
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(`Showing first ${renderPlayers.length} of ${players.length} players (use PDF for full multi-page list)`, 40, 144);
  }

  let y = 160;
  const currency = tournament?.currency_symbol || '₹';

  for (const p of renderPlayers) {
    ctx.fillStyle = '#131722';
    ctx.fillRect(32, y, width - 64, rowH);

    ctx.fillStyle = '#dc2626';
    ctx.fillRect(42, y + Math.round((rowH - 28) / 2), 62, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`#${p.lot_number}`, 73, y + Math.round(rowH / 2) + 5);
    ctx.textAlign = 'left';

    let textX = 120;
    if (!compact && p.photo_url) {
      const pImg = await loadImgSafe(p.photo_url);
      if (pImg) {
        ctx.drawImage(pImg, 118, y + 8, 56, 56);
        textX = 188;
      }
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = compact ? 'bold 18px Arial, sans-serif' : 'bold 21px Arial, sans-serif';
    ctx.fillText(String(p.name || '').toUpperCase().slice(0, 32), textX, y + (compact ? 25 : 33));

    ctx.fillStyle = '#94a3b8';
    ctx.font = compact ? '13px Arial, sans-serif' : '15px Arial, sans-serif';
    const sub = [p.category, p.place, p.auction_set].filter(Boolean).join(' • ');
    ctx.fillText(sub.slice(0, 52), textX, y + (compact ? 44 : 56));

    const isSold = p.auction_status === 'SOLD';
    const amount = isSold ? p.sold_price || 0 : p.base_price || 0;
    ctx.textAlign = 'right';
    ctx.fillStyle = isSold ? '#34d399' : p.auction_status === 'UNSOLD' ? '#fb7185' : '#cbd5e1';
    ctx.font = compact ? 'bold 16px Arial, sans-serif' : 'bold 19px Arial, sans-serif';
    const rightLabel = isSold
      ? `${p.sold_team_short || p.sold_team_name || 'SOLD'} • ${Number(p.sold_price || 0) > 0 ? formatMoney(amount, currency) : 'ASSIGNED'}`
      : `${p.auction_status === 'UNSOLD' ? 'UNSOLD' : 'BASE'} • ${formatMoney(amount, currency)}`;
    ctx.fillText(rightLabel, width - 52, y + Math.round(rowH / 2) + 6);
    ctx.textAlign = 'left';

    y += rowH + rowGap;
  }

  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [qrImg, sponsorImg] = await Promise.all([
    loadLelomHomeQrImage(),
    featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
  ]);
  drawFeaturedSponsorStrip(ctx, featuredSponsor, sponsorImg, 40, height - 46);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText(`Generated by LELOM • ${tournament?.code || ''}`, 40, height - 22);
  if (qrImg) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('SCAN FOR LELOM', width - 104, height - 38);
    ctx.textAlign = 'left';
    drawBottomLelomQr(ctx, qrImg, width - 92, height - 74, 56);
  }

  canvas.toBlob((blob) => {
    if (blob) triggerBlobDownload(blob, `${tournament?.code || 'LELOM'}-players-list.png`);
  }, 'image/png');
}

export async function renderPlayerCardBlob(tournament, player, { showBasePrice = true, cardLayout = '' } = {}) {
  const isHorizontal =
    String(cardLayout || tournament?.sponsor_config?.cardLayout || 'VERTICAL').toUpperCase() === 'HORIZONTAL';

  if (isHorizontal) {
    const width = 1120;
    const height = 620;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#131722';
    ctx.fillRect(24, 24, width - 48, height - 48);
    ctx.strokeStyle = player.auction_status === 'SOLD' ? '#34d399' : '#f5c443';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, width - 48, height - 48);

    const tLogo = await loadImgSafe(tournament?.logo_url);
    ctx.fillStyle = '#1b2233';
    ctx.fillRect(26, 26, width - 52, 82);
    if (tLogo) ctx.drawImage(tLogo, 44, 38, 56, 56);
    const titleX = tLogo ? 114 : 46;
    ctx.fillStyle = '#f5c443';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(String(tournament?.sport || 'LELOM').toUpperCase(), titleX, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px Arial, sans-serif';
    ctx.fillText(String(tournament?.name || 'LELOM AUCTION').toUpperCase().slice(0, 44), titleX, 84);

    // Large SL# badge in header (never covering portrait)
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(width - 196, 39, 150, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SL #${player.lot_number || '-'}`, width - 121, 76);
    ctx.textAlign = 'left';

    // Left Portrait Frame
    const photo = await loadImgSafe(player.photo_url);
    ctx.fillStyle = '#07090e';
    ctx.fillRect(46, 130, 360, 430);
    if (photo) {
      const ratio = Math.min(344 / photo.width, 414 / photo.height);
      const drawW = photo.width * ratio;
      const drawH = photo.height * ratio;
      ctx.drawImage(photo, 46 + (360 - drawW) / 2, 130 + (430 - drawH) / 2, drawW, drawH);
    }

    // Right Panel
    const rx = 434;
    const roleBadgeLabel = getAssignedRoleMeta(player.assigned_role, player.is_retained).badge;
    const statusLabel =
      player.auction_status === 'SOLD'
        ? Number(player.sold_price || 0) > 0
          ? `${roleBadgeLabel}: ${player.sold_team_name || 'TEAM'}`
          : `${roleBadgeLabel} ASSIGNED: ${player.sold_team_name || 'TEAM'}`
        : player.auction_status === 'UNSOLD'
          ? 'UNSOLD'
          : player.auction_set || 'OFFICIAL AUCTION CARD';
    ctx.fillStyle = player.auction_status === 'SOLD' ? '#10b981' : '#f5c443';
    ctx.fillRect(rx, 134, Math.min(width - rx - 46, Math.max(220, statusLabel.length * 13 + 36)), 38);
    ctx.fillStyle = '#0b0d12';
    ctx.font = '900 16px Arial, sans-serif';
    ctx.fillText(statusLabel.toUpperCase(), rx + 16, 159);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px Arial, sans-serif';
    ctx.fillText(String(player.name || 'PLAYER').toUpperCase().slice(0, 24), rx, 228);

    ctx.fillStyle = '#f5c443';
    ctx.font = '900 22px Arial, sans-serif';
    ctx.fillText(
      `${String(player.category || '').toUpperCase()}${player.place ? `  •  ${String(player.place).toUpperCase()}` : ''}`,
      rx,
      268
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 18px Arial, sans-serif';
    const jerseyLine = [
      player.jersey_name ? `Jersey: ${player.jersey_name}` : '',
      player.jersey_size ? `Size: ${player.jersey_size}` : '',
      player.jersey_number ? `#${player.jersey_number}` : '',
    ]
      .filter(Boolean)
      .join('   •   ');
    ctx.fillText(jerseyLine || 'Official Registered Player', rx, 308);

    if (player.phone) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 18px Arial, sans-serif';
      ctx.fillText(`Phone: ${player.phone}`, rx, 340);
    }

    // Price Box
    ctx.fillStyle = '#0d1018';
    ctx.fillRect(rx, 376, width - rx - 46, 108);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, 376, width - rx - 46, 108);

    const isSold = player.auction_status === 'SOLD';
    if (isSold || showBasePrice) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText(isSold ? 'FINAL AUCTION PRICE' : 'BASE PRICE', rx + 24, 412);
      ctx.fillStyle = isSold ? '#34d399' : '#f5c443';
      ctx.font = '900 42px Arial, sans-serif';
      const amountVal = isSold ? player.sold_price : player.base_price || tournament?.base_bid || 0;
      ctx.fillText(formatMoney(amountVal, tournament?.currency_symbol), rx + 24, 460);
    } else {
      ctx.fillStyle = '#f5c443';
      ctx.font = '900 28px Arial, sans-serif';
      ctx.fillText(player.player_code ? `PLAYER ID: ${player.player_code}` : 'OFFICIAL PLAYER CARD', rx + 24, 444);
    }

    const featuredSponsor = pickFeaturedSponsor(tournament);
    const [qrImg, sponsorImg] = await Promise.all([
      loadLelomHomeQrImage(),
      featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
    ]);
    if (featuredSponsor) drawFeaturedSponsorStrip(ctx, featuredSponsor, sponsorImg, rx, 540);
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(`LELOM • ${tournament?.code || ''}`, rx, 566);
    if (qrImg) drawBottomLelomQr(ctx, qrImg, width - 134, 395, 70);

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  }

  const width = 720;
  const height = 960;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Background
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  ctx.fillStyle = '#131722';
  ctx.fillRect(28, 28, width - 56, height - 56);
  ctx.strokeStyle = player.auction_status === 'SOLD' ? '#34d399' : '#f5c443';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, width - 56, height - 56);

  const tLogo = await loadImgSafe(tournament?.logo_url);
  const titleX = tLogo ? 122 : 52;
  const maxTitleW = width - 170 - titleX;
  const titleLayout = layoutFittedCanvasText(
    ctx,
    String(tournament?.name || 'LELOM AUCTION').toUpperCase(),
    maxTitleW,
    { maxFont: 26, minFont: 16, weight: '900' }
  );
  const isTwoLine = titleLayout.lines.length > 1;
  const bannerH = isTwoLine ? 98 : 86;

  // Top banner bar
  ctx.fillStyle = '#1b2233';
  ctx.fillRect(30, 30, width - 60, bannerH);

  if (tLogo) ctx.drawImage(tLogo, 50, isTwoLine ? 50 : 44, 58, 58);

  ctx.fillStyle = '#f5c443';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText(String(tournament?.sport || 'LELOM').toUpperCase(), titleX, isTwoLine ? 58 : 66);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${titleLayout.fontSize}px Arial, sans-serif`;
  if (isTwoLine) {
    ctx.fillText(titleLayout.lines[0], titleX, 86);
    ctx.fillText(titleLayout.lines[1], titleX, 86 + titleLayout.fontSize + 4);
  } else {
    ctx.fillText(titleLayout.lines[0], titleX, 98);
  }

  // Lot serial corner badge
  ctx.fillStyle = '#e11d48';
  ctx.fillRect(width - 155, 30 + Math.round((bannerH - 56) / 2), 110, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 28px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`#${player.lot_number || '-'}`, width - 100, 30 + Math.round((bannerH + 20) / 2));
  ctx.textAlign = 'left';

  // Player portrait
  const photo = await loadImgSafe(player.photo_url);
  ctx.fillStyle = '#0d1018';
  ctx.fillRect(60, 140, width - 120, 480);
  if (photo) {
    const ratio = Math.min((width - 120) / photo.width, 480 / photo.height);
    const drawW = photo.width * ratio;
    const drawH = photo.height * ratio;
    const dx = 60 + (width - 120 - drawW) / 2;
    const dy = 140 + (480 - drawH) / 2;
    ctx.drawImage(photo, dx, dy, drawW, drawH);
  }

  // Status pill overlay
  const roleBadgeLabel = getAssignedRoleMeta(player.assigned_role, player.is_retained).badge;
  const statusLabel =
    player.auction_status === 'SOLD'
      ? Number(player.sold_price || 0) > 0
        ? `${roleBadgeLabel}: ${player.sold_team_name || 'TEAM'}`
        : `${roleBadgeLabel} ASSIGNED: ${player.sold_team_name || 'TEAM'}`
      : player.auction_status === 'UNSOLD'
      ? 'UNSOLD'
      : player.approval_status === 'PENDING'
      ? 'REGISTERED • PENDING APPROVAL'
      : player.auction_set || 'OFFICIAL AUCTION CARD';
  ctx.fillStyle = player.auction_status === 'SOLD' ? '#10b981' : '#f5c443';
  ctx.fillRect(76, 156, Math.min(width - 152, Math.max(220, statusLabel.length * 13 + 36)), 38);
  ctx.fillStyle = '#0b0d12';
  ctx.font = '900 16px Arial, sans-serif';
  ctx.fillText(statusLabel.toUpperCase(), 92, 181);

  // Player Name & Details
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px Arial, sans-serif';
  ctx.fillText(String(player.name || 'PLAYER').toUpperCase().slice(0, 22), 60, 680);

  ctx.fillStyle = '#f5c443';
  ctx.font = '900 22px Arial, sans-serif';
  ctx.fillText(
    `${String(player.category || '').toUpperCase()}${player.place ? `  •  ${String(player.place).toUpperCase()}` : ''}`,
    60,
    716
  );

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 18px Arial, sans-serif';
  const jerseyLine = [
    player.jersey_name ? `Jersey: ${player.jersey_name}` : '',
    player.jersey_size ? `Size: ${player.jersey_size}` : '',
    player.jersey_number ? `#${player.jersey_number}` : '',
  ]
    .filter(Boolean)
    .join('   •   ');
  ctx.fillText(jerseyLine || 'Official Registered Player', 60, 748);

  if (player.phone) {
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 19px Arial, sans-serif';
    ctx.fillText(`Phone: ${player.phone}`, 60, 774);
  }

  // Price / Card Footer Box
  ctx.fillStyle = '#0d1018';
  ctx.fillRect(60, 794, width - 120, 96);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(60, 794, width - 120, 96);

  const isSold = player.auction_status === 'SOLD';
  if (isSold || showBasePrice) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText(isSold ? 'FINAL AUCTION PRICE' : 'BASE PRICE', 84, 826);

    ctx.fillStyle = isSold ? '#34d399' : '#f5c443';
    ctx.font = '900 40px Arial, sans-serif';
    const amountVal = isSold ? player.sold_price : player.base_price || tournament?.base_bid || 0;
    ctx.fillText(formatMoney(amountVal, tournament?.currency_symbol), 84, 872);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText(String(tournament?.sport || 'LELOM').toUpperCase(), 84, 826);

    ctx.fillStyle = '#f5c443';
    ctx.font = '900 28px Arial, sans-serif';
    ctx.fillText(player.player_code ? `PLAYER ID: ${player.player_code}` : 'OFFICIAL PLAYER CARD', 84, 868);
  }

  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [qrImg, sponsorImg] = await Promise.all([
    loadLelomHomeQrImage(),
    featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
  ]);
  const codeAnchorX = qrImg ? width - 158 : width - 84;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillText(`LELOM • ${tournament?.code || ''}`, codeAnchorX, 868);
  ctx.textAlign = 'left';
  if (qrImg) {
    drawBottomLelomQr(ctx, qrImg, width - 144, 807, 70);
  }
  if (featuredSponsor) {
    drawFeaturedSponsorStrip(ctx, featuredSponsor, sponsorImg, 60, 922);
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function downloadPlayerCardImage(tournament, player, opts = {}) {
  const blob = await renderPlayerCardBlob(tournament, player, opts);
  if (blob) {
    triggerBlobDownload(blob, `${tournament?.code || 'LELOM'}-player-${player.lot_number || player.name}.png`);
  }
}

export async function sharePlayerCardOnWhatsApp(tournament, player, { showBasePrice = true, shareUrl = '' } = {}) {
  const blob = await renderPlayerCardBlob(tournament, player, { showBasePrice });
  const filename = `${tournament?.code || 'LELOM'}-player-${player.lot_number || player.name}.png`;
  const priceText =
    player.auction_status === 'SOLD'
      ? Number(player.sold_price || 0) > 0
        ? `Sold to ${player.sold_team_name || 'Team'} for ${formatMoney(player.sold_price, tournament?.currency_symbol)}`
        : `Captain/Icon Assigned to ${player.sold_team_name || 'Team'}`
      : player.auction_status === 'UNSOLD'
      ? 'UNSOLD'
      : `Base Price: ${formatMoney(player.base_price || tournament?.base_bid || 0, tournament?.currency_symbol)}`;
  const targetUrl = shareUrl || (typeof window !== 'undefined' ? window.location.href : 'https://lelom-complete-auction.vercel.app');
  const shareText = `*#${player.lot_number || '-'} ${String(player.name || '').toUpperCase()}* (${player.category || ''})\n${tournament?.name || 'LELOM Auction'}\n${priceText}\nView live on LELOM:\n${targetUrl}`;

  if (blob && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${player.name} — ${tournament?.name || 'LELOM Auction'}`,
          text: shareText,
          files: [file],
        });
        return { method: 'native' };
      }
    } catch {
      // Fall back to downloading PNG + opening WhatsApp link
    }
  }

  if (blob) {
    triggerBlobDownload(blob, filename);
  }
  const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  if (typeof window !== 'undefined') {
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }
  return { method: 'whatsapp_download' };
}

export async function downloadTournamentSummaryPoster(tournament, teams = [], highlights = {}, counts = {}) {
  const width = 1080;
  const teamRows = Math.max(1, teams.length);
  const height = Math.max(850, 520 + teamRows * 72 + 104);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.fillStyle = '#131722';
  ctx.fillRect(32, 28, width - 64, 148);
  ctx.fillStyle = '#f5c443';
  ctx.fillRect(32, 28, 12, 148);

  const logo = await loadImgSafe(tournament.logo_url);
  if (logo) ctx.drawImage(logo, 64, 48, 108, 108);

  ctx.fillStyle = '#f5c443';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText(`TOURNAMENT SUMMARY & AWARDS • ${String(tournament.sport || '').toUpperCase()}`, logo ? 196 : 64, 70);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px Arial, sans-serif';
  ctx.fillText(String(tournament.name || '').toUpperCase().slice(0, 28), logo ? 196 : 64, 118);

  const scheduleInfo = resolveScheduleAndVenues(tournament);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 17px Arial, sans-serif';
  const summaryStats =
    (highlights.totalSpent || 0) > 0
      ? `Sold: ${counts.sold || 0}/${counts.approved || 0}  •  Total Spent: ${formatMoney(highlights.totalSpent || 0, tournament.currency_symbol)}  •  Avg: ${formatMoney(highlights.averageSoldPrice || 0, tournament.currency_symbol)}`
      : scheduleInfo.auctionLine
      ? `Auction: ${scheduleInfo.auctionLine}`
      : `Teams: ${teams.length}  •  Players Pool: ${counts.approved || 0}`;
  ctx.fillText(summaryStats, logo ? 196 : 64, 152);

  // 4 Award Tiles
  const awards = [
    {
      label: 'MOST EXPENSIVE PLAYER',
      title: highlights.mostExpensivePlayer ? `#${highlights.mostExpensivePlayer.lot_number} ${highlights.mostExpensivePlayer.name}` : 'TBD',
      sub: highlights.mostExpensivePlayer
        ? `${formatMoney(highlights.mostExpensivePlayer.sold_price, tournament.currency_symbol)} • ${highlights.mostExpensivePlayer.sold_team_name || ''}`
        : 'No sales yet',
      color: '#f5c443',
    },
    {
      label: 'BIGGEST BIDDING WAR',
      title: highlights.biggestBiddingWar ? `#${highlights.biggestBiddingWar.lot_number} ${highlights.biggestBiddingWar.name}` : 'TBD',
      sub: highlights.biggestBiddingWar
        ? `${highlights.biggestBiddingWar.bidsCount} bids • ${formatMoney(highlights.biggestBiddingWar.sold_price || 0, tournament.currency_symbol)}`
        : 'No bids recorded yet',
      color: '#fb7185',
    },
    {
      label: 'TOP SPENDING TEAM',
      title: highlights.topSpendingTeam?.name || 'TBD',
      sub: highlights.topSpendingTeam
        ? `Spent ${formatMoney(highlights.topSpendingTeam.spent, tournament.currency_symbol)} (${highlights.topSpendingTeam.playersCount} players)`
        : '—',
      color: '#38bdf8',
    },
    {
      label: 'BIGGEST PURSE LEFT',
      title: highlights.biggestPurseLeftTeam?.name || 'TBD',
      sub: highlights.biggestPurseLeftTeam
        ? `${formatMoney(highlights.biggestPurseLeftTeam.remainingPurse, tournament.currency_symbol)} left`
        : '—',
      color: '#34d399',
    },
  ];

  awards.forEach((aw, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 32 + col * 516;
    const y = 200 + row * 124;
    ctx.fillStyle = '#131722';
    ctx.fillRect(x, y, 500, 108);
    ctx.fillStyle = aw.color;
    ctx.fillRect(x, y, 8, 108);
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(aw.label, x + 24, y + 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px Arial, sans-serif';
    ctx.fillText(String(aw.title).toUpperCase().slice(0, 26), x + 24, y + 64);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillText(String(aw.sub).slice(0, 44), x + 24, y + 90);
  });

  // Teams leaderboard
  ctx.fillStyle = '#f5c443';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText(`FRANCHISE STANDINGS (${teams.length})`, 40, 476);

  let y = 500;
  for (const tm of teams) {
    ctx.fillStyle = '#131722';
    ctx.fillRect(32, y, width - 64, 60);
    ctx.fillStyle = tm.color || '#eab308';
    ctx.fillRect(32, y, 8, 60);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(String(tm.name).toUpperCase(), 56, y + 28);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText(
      `Squad: ${tm.playersCount}/${tm.maxSquad}  •  Spent: ${formatMoney(tm.spent, tournament.currency_symbol)}`,
      56,
      y + 50
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(`${formatMoney(tm.remainingPurse, tournament.currency_symbol)} left`, width - 54, y + 38);
    ctx.textAlign = 'left';
    y += 72;
  }

  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [qrImg, sponsorImg] = await Promise.all([
    loadLelomHomeQrImage(),
    featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
  ]);
  drawFeaturedSponsorStrip(ctx, featuredSponsor, sponsorImg, 40, height - 46);
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText(`Generated by LELOM • ${tournament.code}`, 40, height - 22);
  if (qrImg) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('SCAN FOR LELOM', width - 104, height - 38);
    ctx.textAlign = 'left';
    drawBottomLelomQr(ctx, qrImg, width - 92, height - 74, 56);
  }

  canvas.toBlob((blob) => {
    if (blob) triggerBlobDownload(blob, `${tournament.code}-summary-poster.png`);
  }, 'image/png');
}

export function downloadBulkImportTemplateCsv(tournament) {
  const sampleRows = [
    ['Lot', 'Name', 'Phone', 'Place', 'Category', 'JerseySize', 'JerseyName', 'JerseyNumber', 'AuctionSet', 'BasePrice', 'Stats'],
    ['', 'ARJUN MENON', '9876543210', 'KOCHI', 'ALLROUNDER', 'Large', 'ARJUN', '7', tournament?.auction_sets?.[0] || '', String(tournament?.base_bid || 1000), 'Right-hand bat / Medium pace'],
    ['', 'RAHUL DAS', '9876500001', 'CALICUT', 'BATTER', 'Medium', 'RAHUL', '18', tournament?.auction_sets?.[0] || '', String(tournament?.base_bid || 1000), 'Opening batter'],
  ];
  const csv = sampleRows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${tournament?.code || 'lelom'}-players-template.csv`);
}

export async function downloadGroupsPdf(tournament, groupsData) {
  if (!groupsData?.groups?.length) return;
  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [qrDataUrl, sponsorImg] = await Promise.all([
    getLelomHomeQrDataUrl(),
    featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
  ]);
  const sponsorDataUrl = imageToJpegDataUrl(sponsorImg, 72);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = 44;

  const ensureSpace = (needed = 40) => {
    if (y + needed > pageH - 60) {
      doc.addPage();
      y = 44;
    }
  };

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 92, 'F');
  doc.setFillColor(245, 196, 67);
  doc.rect(0, 88, pageW, 4, 'F');

  doc.setTextColor(245, 196, 67);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`LELOM SPORTS • ${String(tournament?.sport || '').toUpperCase()} • ${tournament?.code || ''}`, margin, 32);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(String(tournament?.name || 'TOURNAMENT').toUpperCase(), margin, 58);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(10);
  const sub = [
    tournament?.venue ? `Venue: ${tournament.venue}` : '',
    tournament?.date_time ? `Date: ${tournament.date_time}` : '',
    `Groups: ${groupsData.groups.length}`,
    `Mode: ${groupsData.config?.mode || 'RANDOM'}`,
  ]
    .filter(Boolean)
    .join('   •   ');
  doc.text(sub, margin, 76);

  y = 118;

  // Groups Grid (2 columns on A4)
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('OFFICIAL TOURNAMENT GROUPS', margin, y);
  y += 16;

  const colW = (pageW - margin * 2 - 16) / 2;
  for (let i = 0; i < groupsData.groups.length; i += 2) {
    const leftGrp = groupsData.groups[i];
    const rightGrp = groupsData.groups[i + 1];
    const maxTeamsInPair = Math.max(leftGrp.teams.length, rightGrp ? rightGrp.teams.length : 0);
    const boxH = 34 + maxTeamsInPair * 20 + 12;
    ensureSpace(boxH + 14);

    [leftGrp, rightGrp].forEach((grp, colIdx) => {
      if (!grp) return;
      const x = margin + colIdx * (colW + 16);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(x, y, colW, boxH, 6, 6, 'FD');

      doc.setFillColor(15, 23, 42);
      doc.roundedRect(x, y, colW, 28, 6, 6, 'F');
      doc.setTextColor(245, 196, 67);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(`${grp.name.toUpperCase()} (${grp.teams.length})`, x + 12, y + 18);

      grp.teams.forEach((tm, ti) => {
        const ty = y + 48 + ti * 20;
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.text(`${ti + 1}.`, x + 12, ty);

        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(String(tm.name || '').slice(0, 30), x + 28, ty);
      });
    });

    y += boxH + 14;
  }

  // First Match Draw Section
  const matches = groupsData.firstMatchDraw?.matches || [];
  if (matches.length > 0) {
    ensureSpace(70);
    y += 8;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('OPENING / FIRST MATCH FIXTURES BY GROUP', margin, y);
    y += 16;

    for (const m of matches) {
      ensureSpace(44);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, y, pageW - margin * 2, 34, 5, 5, 'FD');

      doc.setTextColor(180, 83, 9);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`MATCH ${m.matchNumber} • ${String(m.groupName || '').toUpperCase()}`, margin + 12, y + 13);

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(`${m.teamA?.name || ''}   VS   ${m.teamB?.name || ''}`, margin + 12, y + 27);
      y += 42;
    }
  }

  // Subsequent / Next Match Draw Rounds Section
  const nextDraws = Array.isArray(groupsData.nextMatchDraws) ? groupsData.nextMatchDraws : [];
  for (const roundDraw of nextDraws) {
    const rMatches = roundDraw?.matches || [];
    if (rMatches.length === 0) continue;
    ensureSpace(70);
    y += 8;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(String(roundDraw.label || `NEXT MATCH ROUND ${roundDraw.roundNumber || ''}`).toUpperCase(), margin, y);
    y += 16;

    for (const m of rMatches) {
      ensureSpace(44);
      doc.setFillColor(240, 249, 255);
      doc.setDrawColor(125, 211, 252);
      doc.roundedRect(margin, y, pageW - margin * 2, 34, 5, 5, 'FD');

      doc.setTextColor(3, 105, 161);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`MATCH ${m.matchNumber} • ${String(m.groupName || '').toUpperCase()}`, margin + 12, y + 13);

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(`${m.teamA?.name || ''}   VS   ${m.teamB?.name || ''}`, margin + 12, y + 27);
      y += 42;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    if (featuredSponsor) {
      let spX = margin;
      if (sponsorDataUrl) {
        doc.addImage(sponsorDataUrl, 'JPEG', spX, pageH - 44, 20, 20);
        spX += 26;
      }
      doc.setTextColor(180, 83, 9);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(
        `${String(featuredSponsor.tier || 'TITLE SPONSOR').toUpperCase()}: ${String(featuredSponsor.name || '').toUpperCase()}`.slice(0, 48),
        spX,
        pageH - 32
      );
    }
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(`Generated by LELOM Sports Auction • ${new Date().toLocaleString()}`, margin, pageH - 16);
    if (qrDataUrl) {
      doc.setFontSize(7);
      doc.text('SCAN FOR LELOM', pageW - margin - 40, pageH - 22, { align: 'right' });
      doc.addImage(qrDataUrl, 'PNG', pageW - margin - 34, pageH - 46, 34, 34);
    }
  }

  doc.save(`${tournament?.code || 'LELOM'}-groups-draw.pdf`);
}

export async function downloadTournamentBackupJson(code) {
  const token = getAuthToken();
  const res = await fetch(`/api/tournaments/${encodeURIComponent(code)}/backup`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to download backup.');
  }
  const blob = await res.blob();
  triggerBlobDownload(blob, `${code}-backup.json`);
}

function buildPaymentExportRows(tournament, players = []) {
  const fee = Number(tournament?.registration_fee) || 0;
  return players.map((p) => {
    const isPaid = String(p.payment_status || '').toUpperCase() === 'PAID';
    return {
      Lot: p.lot_number || '',
      Code: p.player_code || '',
      Name: p.name || '',
      Phone: p.phone || '',
      Place: p.place || '',
      Category: p.category || '',
      Approval: p.approval_status || '',
      PaymentStatus: isPaid ? 'PAID' : 'PENDING',
      RawStatus: p.payment_status || 'PENDING',
      ProofUploaded: p.has_payment_proof || p.payment_screenshot_url ? 'Yes' : 'No',
      RegistrationFee: fee,
      AmountPaid: isPaid ? fee : 0,
      AuctionStatus: p.auction_status || '',
      SoldTeam: p.sold_team_name || '',
      SoldPrice: p.sold_price || 0,
    };
  });
}

export function downloadPlayersPaymentsCsv(tournament, players = []) {
  const rows = buildPaymentExportRows(tournament, players);
  const headers = [
    'Lot',
    'Code',
    'Name',
    'Phone',
    'Place',
    'Category',
    'Approval',
    'PaymentStatus',
    'ProofUploaded',
    'RegistrationFee',
    'AmountPaid',
    'AuctionStatus',
    'SoldTeam',
    'SoldPrice',
  ];
  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const val = r[h];
          return typeof val === 'number' ? String(val) : `"${String(val ?? '').replace(/"/g, '""')}"`;
        })
        .join(',')
    ),
  ];
  triggerBlobDownload(
    new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }),
    `${tournament?.code || 'LELOM'}-players-payments.csv`
  );
}

export function downloadPlayersPaymentsExcel(tournament, players = []) {
  const rows = buildPaymentExportRows(tournament, players);
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'No players registered' }]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Players & Payments');
  XLSX.writeFile(wb, `${tournament?.code || 'LELOM'}-players-payments.xlsx`);
}

export async function downloadPlayersPaymentsPdf(tournament, players = []) {
  const rows = buildPaymentExportRows(tournament, players);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const currency = tournament?.currency_symbol || '₹';

  const paidRows = rows.filter((r) => r.PaymentStatus === 'PAID');
  const pendingRows = rows.filter((r) => r.Approval !== 'REJECTED' && r.PaymentStatus !== 'PAID');
  const feeTotal = paidRows.reduce((s, r) => s + r.AmountPaid, 0);
  const pendingTotal = pendingRows.reduce((s, r) => s + r.RegistrationFee, 0);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 84, 'F');
  doc.setFillColor(245, 196, 67);
  doc.rect(0, 80, pageW, 4, 'F');
  doc.setTextColor(245, 196, 67);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`LELOM PLAYERS & PAYMENTS REPORT • ${tournament?.code || ''}`, margin, 28);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(String(tournament?.name || 'TOURNAMENT').toUpperCase(), margin, 52);
  doc.setTextColor(203, 213, 225);
  doc.setFontSize(9);
  doc.text(
    `Total: ${rows.length}   |   Paid: ${paidRows.length} (${formatMoney(feeTotal, currency)})   |   Pending: ${pendingRows.length} (${formatMoney(pendingTotal, currency)})`,
    margin,
    70
  );

  let y = 108;
  const drawTableHeader = () => {
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, y, pageW - margin * 2, 22, 'F');
    doc.setTextColor(245, 196, 67);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('#', margin + 6, y + 14);
    doc.text('PLAYER NAME', margin + 32, y + 14);
    doc.text('PHONE', margin + 175, y + 14);
    doc.text('ROLE', margin + 260, y + 14);
    doc.text('APPROVAL', margin + 340, y + 14);
    doc.text('PROOF', margin + 408, y + 14);
    doc.text('PAYMENT', margin + 458, y + 14);
    y += 24;
  };

  drawTableHeader();
  for (let i = 0; i < rows.length; i += 1) {
    if (y > pageH - 48) {
      doc.addPage();
      y = 40;
      drawTableHeader();
    }
    const r = rows[i];
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, pageW - margin * 2, 20, 'F');
    }
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(String(r.Lot || '-'), margin + 6, y + 13);
    doc.text(String(r.Name || '').slice(0, 24), margin + 32, y + 13);
    doc.setFont('helvetica', 'normal');
    doc.text(String(r.Phone || '-').slice(0, 14), margin + 175, y + 13);
    doc.text(String(r.Category || '').slice(0, 14), margin + 260, y + 13);
    doc.text(String(r.Approval || ''), margin + 340, y + 13);
    doc.text(String(r.ProofUploaded || 'No'), margin + 408, y + 13);
    if (r.PaymentStatus === 'PAID') {
      doc.setTextColor(4, 120, 87);
    } else {
      doc.setTextColor(180, 83, 9);
    }
    doc.setFont('helvetica', 'bold');
    doc.text(r.PaymentStatus, margin + 458, y + 13);
    y += 20;
  }

  doc.save(`${tournament?.code || 'LELOM'}-players-payments.pdf`);
}
