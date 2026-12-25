import { jsPDF } from 'jspdf';
import { formatMoney, layoutFittedCanvasText } from './format.js';
import { imageToJpegDataUrl, loadLelomHomeQrImage, pickFeaturedSponsor } from './lelomQr.js';

const LAYOUT_SPECS = {
  1: { orientation: 'portrait', cols: 1, rows: 1, cardW: 660, cardH: 920 },
  2: { orientation: 'landscape', cols: 2, rows: 1, cardW: 620, cardH: 850 },
  4: { orientation: 'portrait', cols: 2, rows: 2, cardW: 540, cardH: 740 },
  6: { orientation: 'landscape', cols: 3, rows: 2, cardW: 500, cardH: 540 },
  8: { orientation: 'landscape', cols: 4, rows: 2, cardW: 480, cardH: 650 },
};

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

function drawRoundedRect(ctx, x, y, w, h, r, { fill, stroke, lineWidth = 2 } = {}) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function formatCustomFieldLine(customFields) {
  if (!customFields || typeof customFields !== 'object') return '';
  const pairs = [];
  for (const [k, v] of Object.entries(customFields)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    const cleanKey = String(k).replace(/^cf_/, '').replace(/_/g, ' ').replace(/\d+$/, '').trim();
    const valText = v === true ? 'Yes' : String(v);
    if (cleanKey) pairs.push(`${cleanKey}: ${valText}`);
  }
  return pairs.slice(0, 2).join(' • ');
}

function renderPlayerCardDataUrl(
  canvas,
  tournament,
  player,
  tLogo,
  pImg,
  qrImg,
  { showPhone = false, showStatus = true, showBasePrice = true } = {}
) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const s = w / 540;

  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(0, 0, w, h);

  const pad = Math.round(12 * s);
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;
  const borderColor =
    showStatus && player.auction_status === 'SOLD'
      ? '#34d399'
      : showStatus && player.auction_status === 'UNSOLD'
      ? '#fb7185'
      : '#f5c443';

  drawRoundedRect(ctx, pad, pad, innerW, innerH, Math.round(18 * s), {
    fill: '#131722',
    stroke: borderColor,
    lineWidth: Math.max(2, Math.round(3 * s)),
  });

  // Top Header Bar (auto-fit full tournament name without truncation)
  const textLeft = pad + Math.round(14 * s);
  const logoSize = Math.round(36 * s);
  const titleX = tLogo ? textLeft + logoSize + Math.round(10 * s) : textLeft;
  const badgeW = Math.round(78 * s);
  const badgeH = Math.round(36 * s);
  const badgeX = pad + innerW - badgeW - Math.round(10 * s);
  const maxTitleW = Math.max(Math.round(120 * s), badgeX - titleX - Math.round(10 * s));

  const titleLayout = layoutFittedCanvasText(
    ctx,
    String(tournament?.name || 'LELOM AUCTION').toUpperCase(),
    maxTitleW,
    { maxFont: Math.round(15 * s), minFont: Math.round(11 * s), weight: '900' }
  );
  const isTwoLineTitle = titleLayout.lines.length > 1;
  const headerH = Math.round((isTwoLineTitle ? 68 : 56) * s);

  drawRoundedRect(ctx, pad + 2, pad + 2, innerW - 4, headerH, Math.round(14 * s), {
    fill: '#1b2233',
  });

  if (tLogo) {
    ctx.drawImage(tLogo, textLeft, pad + Math.round((headerH - logoSize) / 2), logoSize, logoSize);
  }

  ctx.fillStyle = '#f5c443';
  ctx.font = `bold ${Math.round(10.5 * s)}px Arial, sans-serif`;
  ctx.fillText(
    String(tournament?.sport || 'LELOM').toUpperCase(),
    titleX,
    pad + Math.round((isTwoLineTitle ? 19 : 23) * s)
  );

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${titleLayout.fontSize}px Arial, sans-serif`;
  if (isTwoLineTitle) {
    const lineStep = Math.round((titleLayout.fontSize + 3) * s);
    ctx.fillText(titleLayout.lines[0], titleX, pad + Math.round(37 * s));
    ctx.fillText(titleLayout.lines[1], titleX, pad + Math.round(37 * s) + lineStep);
  } else {
    ctx.fillText(titleLayout.lines[0], titleX, pad + Math.round(43 * s));
  }

  // Lot Serial Badge
  drawRoundedRect(ctx, badgeX, pad + Math.round((headerH - badgeH) / 2), badgeW, badgeH, Math.round(10 * s), {
    fill: '#e11d48',
  });
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(18 * s)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(`#${player.lot_number || '-'}`, badgeX + badgeW / 2, pad + Math.round((headerH + 13 * s) / 2));
  ctx.textAlign = 'left';

  // Portrait Box
  const photoX = pad + Math.round(18 * s);
  const photoY = pad + headerH + Math.round(14 * s);
  const photoW = innerW - Math.round(36 * s);
  const footerReserve = Math.round((showPhone ? 202 : 172) * s);
  const photoH = Math.max(Math.round(170 * s), innerH - headerH - footerReserve - Math.round(22 * s));

  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, Math.round(14 * s), { fill: '#0b0e16' });
  if (pImg) {
    const ratio = Math.max(photoW / pImg.width, photoH / pImg.height);
    const dw = pImg.width * ratio;
    const dh = pImg.height * ratio;
    const dx = photoX + (photoW - dw) / 2;
    const dy = photoY + Math.min(0, (photoH - dh) * 0.2); // bias top-center so faces/caps are visible
    ctx.save();
    ctx.beginPath();
    ctx.roundRect?.(photoX, photoY, photoW, photoH, Math.round(14 * s));
    if (!ctx.roundRect) ctx.rect(photoX, photoY, photoW, photoH);
    ctx.clip();
    ctx.drawImage(pImg, dx, dy, dw, dh);
    ctx.restore();
  }

  // Status Pill
  if (showStatus) {
    const statusLabel =
      player.auction_status === 'SOLD'
        ? `${player.is_retained ? 'RETAINED' : 'SOLD'}: ${player.sold_team_short || player.sold_team_name || 'TEAM'}`
        : player.auction_status === 'UNSOLD'
        ? 'UNSOLD'
        : player.approval_status === 'PENDING'
        ? 'PENDING APPROVAL'
        : player.approval_status === 'REJECTED'
        ? 'REJECTED'
        : player.auction_set
        ? String(player.auction_set)
        : 'APPROVED';
    const pillBg =
      player.auction_status === 'SOLD'
        ? '#10b981'
        : player.auction_status === 'UNSOLD' || player.approval_status === 'REJECTED'
        ? '#e11d48'
        : '#f5c443';
    const pillText = player.auction_status === 'UNSOLD' || player.approval_status === 'REJECTED' ? '#ffffff' : '#0b0d12';
    ctx.font = `900 ${Math.round(11 * s)}px Arial, sans-serif`;
    const pillW = Math.min(photoW - Math.round(20 * s), ctx.measureText(statusLabel.toUpperCase()).width + Math.round(22 * s));
    drawRoundedRect(ctx, photoX + Math.round(10 * s), photoY + Math.round(10 * s), pillW, Math.round(24 * s), Math.round(12 * s), {
      fill: pillBg,
    });
    ctx.fillStyle = pillText;
    ctx.fillText(statusLabel.toUpperCase().slice(0, 26), photoX + Math.round(21 * s), photoY + Math.round(26 * s));
  }

  // Player Name & Metadata
  let y = photoY + photoH + Math.round(28 * s);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(24 * s)}px Arial, sans-serif`;
  ctx.fillText(String(player.name || 'PLAYER').toUpperCase().slice(0, 22), photoX, y);

  y += Math.round(22 * s);
  ctx.fillStyle = '#f5c443';
  ctx.font = `900 ${Math.round(14 * s)}px Arial, sans-serif`;
  const roleLine = `${String(player.category || 'PLAYER').toUpperCase()}${player.place ? `  •  ${String(player.place).toUpperCase()}` : ''}`;
  ctx.fillText(roleLine.slice(0, 36), photoX, y);

  y += Math.round(20 * s);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `bold ${Math.round(12 * s)}px Arial, sans-serif`;
  const jerseyLine = [
    player.jersey_name ? `Jersey: ${player.jersey_name}` : '',
    player.jersey_size ? `Size: ${player.jersey_size}` : '',
    player.jersey_number ? `#${player.jersey_number}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  ctx.fillText((jerseyLine || 'Official Registered Player').slice(0, 44), photoX, y);

  const extraLine = formatCustomFieldLine(player.custom_fields);
  if (extraLine) {
    y += Math.round(16 * s);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 ${Math.round(11 * s)}px Arial, sans-serif`;
    ctx.fillText(extraLine.slice(0, 48), photoX, y);
  }

  if (showPhone && player.phone) {
    y += Math.round(18 * s);
    ctx.fillStyle = '#38bdf8';
    ctx.font = `bold ${Math.round(13 * s)}px Arial, sans-serif`;
    ctx.fillText(`Phone: ${player.phone}`, photoX, y);
  }

  // Price Footer
  const footerH = Math.round(54 * s);
  const footerY = pad + innerH - footerH - Math.round(14 * s);
  drawRoundedRect(ctx, photoX, footerY, photoW, footerH, Math.round(12 * s), {
    fill: '#0b0e16',
    stroke: '#334155',
    lineWidth: Math.max(1, Math.round(1.5 * s)),
  });

  const isSold = player.auction_status === 'SOLD';
  if (isSold || showBasePrice) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `bold ${Math.round(10 * s)}px Arial, sans-serif`;
    ctx.fillText(isSold ? 'FINAL AUCTION PRICE' : 'BASE PRICE', photoX + Math.round(14 * s), footerY + Math.round(19 * s));

    const amountVal = isSold ? player.sold_price : player.base_price || tournament?.base_bid || 0;
    ctx.fillStyle = isSold ? '#34d399' : '#f5c443';
    ctx.font = `900 ${Math.round(22 * s)}px Arial, sans-serif`;
    ctx.fillText(formatMoney(amountVal, tournament?.currency_symbol), photoX + Math.round(14 * s), footerY + Math.round(43 * s));
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = `bold ${Math.round(10 * s)}px Arial, sans-serif`;
    ctx.fillText(
      String(tournament?.sport || 'LELOM').toUpperCase(),
      photoX + Math.round(14 * s),
      footerY + Math.round(20 * s)
    );
    ctx.fillStyle = '#f5c443';
    ctx.font = `900 ${Math.round(16 * s)}px Arial, sans-serif`;
    ctx.fillText(
      player.player_code ? `PLAYER ID: ${player.player_code}` : 'OFFICIAL PLAYER CARD',
      photoX + Math.round(14 * s),
      footerY + Math.round(41 * s)
    );
  }

  const qrSize = qrImg ? Math.round(40 * s) : 0;
  const qrX = photoX + photoW - qrSize - Math.round(8 * s);
  const qrY = footerY + Math.round((footerH - qrSize) / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = `bold ${Math.round(11 * s)}px Arial, sans-serif`;
  ctx.fillText(
    String(tournament?.code || 'LELOM'),
    qrImg ? qrX - Math.round(8 * s) : photoX + photoW - Math.round(14 * s),
    footerY + Math.round(40 * s)
  );
  ctx.textAlign = 'left';

  if (qrImg) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX - 2, qrY - 2, qrSize + 4, qrSize + 4);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  }

  return canvas.toDataURL('image/jpeg', 0.85);
}

/**
 * Generates and downloads a multi-page A4 PDF containing registered player cards
 * arranged 1, 2, 4, 6, or 8 cards per page.
 */
export async function downloadPlayerCardsPdf(
  tournament,
  players = [],
  {
    cardsPerPage = 4,
    scopeLabel = 'Registered Players',
    showPhone = false,
    showStatus = true,
    showBasePrice = true,
    onProgress = () => {},
  } = {}
) {
  if (!Array.isArray(players) || players.length === 0) {
    throw new Error('No players available in the selected list.');
  }

  const spec = LAYOUT_SPECS[Number(cardsPerPage)] || LAYOUT_SPECS[4];
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: spec.orientation });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 24;
  const headerH = 44;
  const footerH = 22;
  const gapX = spec.cols === 1 ? 0 : 12;
  const gapY = spec.rows === 1 ? 0 : 12;
  const usableW = pageW - marginX * 2 - gapX * (spec.cols - 1);
  const usableH = pageH - headerH - footerH - gapY * (spec.rows - 1);

  const cellW = usableW / spec.cols;
  const cellH = usableH / spec.rows;
  const cardAspect = spec.cardW / spec.cardH;

  let drawW = cellW;
  let drawH = drawW / cardAspect;
  if (drawH > cellH) {
    drawH = cellH;
    drawW = drawH * cardAspect;
  }

  const perPage = spec.cols * spec.rows;
  const totalPages = Math.ceil(players.length / perPage);

  const drawPageChrome = (pageNumber) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 34, 'F');
    doc.setFillColor(245, 196, 67);
    doc.rect(0, 32, pageW, 2, 'F');

    const chromeHeader = `${String(tournament?.name || 'LELOM').toUpperCase()}  •  ${scopeLabel.toUpperCase()} (${players.length})`;
    const maxChromeW = pageW - marginX * 2 - 80;
    let chromeFont = 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(chromeFont);
    while (chromeFont > 6.5 && doc.getTextWidth(chromeHeader) > maxChromeW) {
      chromeFont -= 0.5;
      doc.setFontSize(chromeFont);
    }
    doc.setTextColor(245, 196, 67);
    doc.text(chromeHeader, marginX, 21, { maxWidth: maxChromeW });

    doc.setTextColor(203, 213, 225);
    doc.setFontSize(8.5);
    doc.text(`Page ${pageNumber} / ${totalPages}`, pageW - marginX, 21, { align: 'right' });

    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('LELOM Sports Auction • DEVELOPED BY SABITH KATTUKOCHI', marginX, pageH - 8);
    if (featuredSponsor) {
      const spText = `${String(featuredSponsor.tier || 'TITLE SPONSOR').toUpperCase()}: ${String(featuredSponsor.name || '').toUpperCase()}`.slice(0, 42);
      const centerX = pageW / 2;
      if (sponsorDataUrl) {
        doc.addImage(sponsorDataUrl, 'JPEG', centerX - 75, pageH - 19, 12, 12);
      }
      doc.setTextColor(217, 119, 6);
      doc.setFontSize(7.2);
      doc.text(spText, sponsorDataUrl ? centerX - 59 : centerX, pageH - 9, sponsorDataUrl ? undefined : { align: 'center' });
    }
    doc.setTextColor(148, 163, 184);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`${cardsPerPage} card${cardsPerPage > 1 ? 's' : ''} / page`, pageW - marginX, pageH - 8, { align: 'right' });
  };

  const featuredSponsor = pickFeaturedSponsor(tournament);
  const [tLogo, qrImg, sponsorImg] = await Promise.all([
    loadImgSafe(tournament?.logo_url),
    loadLelomHomeQrImage(),
    featuredSponsor?.logo_url ? loadImgSafe(featuredSponsor.logo_url) : Promise.resolve(null),
  ]);
  const sponsorDataUrl = imageToJpegDataUrl(sponsorImg, 64);
  const canvas = document.createElement('canvas');
  canvas.width = spec.cardW;
  canvas.height = spec.cardH;

  // Fetch player images in modest concurrent batches so 160+ cards stay fast & smooth
  const BATCH = 8;
  const loadedImages = new Array(players.length).fill(null);
  for (let i = 0; i < players.length; i += BATCH) {
    const chunk = players.slice(i, i + BATCH);
    const imgs = await Promise.all(chunk.map((p) => loadImgSafe(p.photo_url)));
    imgs.forEach((img, offset) => {
      loadedImages[i + offset] = img;
    });
    onProgress(Math.min(players.length, i + chunk.length), players.length);
  }

  for (let idx = 0; idx < players.length; idx++) {
    const pageIdx = Math.floor(idx / perPage);
    const slotIdx = idx % perPage;
    if (slotIdx === 0) {
      if (pageIdx > 0) doc.addPage();
      drawPageChrome(pageIdx + 1);
    }

    const col = slotIdx % spec.cols;
    const row = Math.floor(slotIdx / spec.cols);
    const cellX = marginX + col * (cellW + gapX);
    const cellY = headerH + row * (cellH + gapY);
    const x = cellX + (cellW - drawW) / 2;
    const y = cellY + (cellH - drawH) / 2;

    const cardImg = renderPlayerCardDataUrl(canvas, tournament, players[idx], tLogo, loadedImages[idx], qrImg, {
      showPhone,
      showStatus,
      showBasePrice,
    });
    doc.addImage(cardImg, 'JPEG', x, y, drawW, drawH, undefined, 'FAST');
  }

  doc.save(`${tournament?.code || 'LELOM'}-player-cards-${cardsPerPage}perpage.pdf`);
}
