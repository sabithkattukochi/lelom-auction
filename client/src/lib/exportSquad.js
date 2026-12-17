import * as XLSX from 'xlsx';
import { formatMoney } from './format.js';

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
  if (team.icon_name) {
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
    rows.push({
      RoleType: 'AUCTION BUY',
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
  const height = Math.max(540, 290 + Math.max(1, rowCount) * 84 + 60);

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

  ctx.fillStyle = '#475569';
  ctx.font = '14px Arial, sans-serif';
  ctx.fillText(`Generated by LELOM • ${tournament.code}`, 40, height - 22);

  canvas.toBlob((blob) => {
    if (blob) triggerBlobDownload(blob, `${tournament.code}-${team.short_name || team.name}-squad.png`);
  }, 'image/png');
}

export async function downloadAllTeamsImage(tournament, teams) {
  const width = 1080;
  const height = Math.max(460, 200 + Math.max(1, teams.length) * 84 + 50);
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

  let y = 140;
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

  canvas.toBlob((blob) => {
    if (blob) triggerBlobDownload(blob, `${tournament.code}-teams-list.png`);
  }, 'image/png');
}
