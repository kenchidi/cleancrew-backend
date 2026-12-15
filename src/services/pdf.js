'use strict';

function hexToRgb(hex) {
    const h = String(hex || '').replace('#', '').trim();
    if (h.length === 6 && /^[0-9a-fA-F]+$/.test(h)) {
        return {
            r: parseInt(h.slice(0, 2), 16),
            g: parseInt(h.slice(2, 4), 16),
            b: parseInt(h.slice(4, 6), 16)
        };
    }
    return { r: 26, g: 109, b: 219 };
}

async function generateInvoicePdfBuffer({ invoice, settings, branchLocation, body = {} }) {
    const { jsPDF } = require('jspdf');
    const invoiceTemplate = String(
        body.invoice_template || (settings && settings.invoice_template) || 'classic'
    ).toLowerCase();
    const accentHex = String(
        body.invoice_accent || (settings && (settings.invoice_accent || settings.accent_color)) || '#1a6ddb'
    );
    const accent = hexToRgb(accentHex);
    const customTitle = String(
        body.invoice_title || (settings && settings.invoice_title) || ''
    ).trim();

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 18;
    const contentW = pageWidth - margin * 2;
    let y = margin;

    const businessName = (settings && settings.business_name) || 'Your Business';
    const tagline = String(
        body.invoice_tagline || (settings && (settings.invoice_tagline || settings.tagline)) || ''
    ).trim();
    const address = (branchLocation && branchLocation.address) || (settings && settings.business_address) || '';
    const phone = (branchLocation && branchLocation.phone) || (settings && settings.phone) || '';
    const email = (settings && settings.email) || '';
    const website = String(body.website || (settings && settings.website) || '').trim();
    const logoUrl = body.logo_url || (settings && settings.logo_url) || '';

    const bankName = (settings && settings.bank_name) || '';
    const accountName = (settings && settings.account_name) || '';
    const accountNumber = (settings && settings.account_number) || '';
    const paymentWhatsapp = (settings && settings.payment_whatsapp) || '';

    const bodyOpts = body.invoice_options || {};
    let setOpts = (settings && settings.invoice_options) || {};
    if (typeof setOpts === 'string') {
        try { setOpts = JSON.parse(setOpts); } catch (e) { setOpts = {}; }
    }
    if (!setOpts || typeof setOpts !== 'object') setOpts = {};

    function optOn(key, def) {
        if (bodyOpts[key] !== undefined) return !!bodyOpts[key];
        if (setOpts[key] !== undefined) return !!setOpts[key];
        if (settings && settings['show_' + key] !== undefined && settings['show_' + key] !== null) {
            return !!settings['show_' + key];
        }
        return def;
    }

    const showLogo = optOn('logo', true);
    const showAddress = optOn('address', true);
    const showPhone = optOn('phone', true);
    const showEmail = optOn('email', true);
    const showWebsite = optOn('website', true);
    const showPayment = optOn('payment', true);
    const showTerms = optOn('terms', true);
    const showThankYou = optOn('thankyou', true);

    const isQuote = invoice.doc_type === 'quotation' ||
        String(invoice.status || '').toLowerCase() === 'quotation';
    const docLabel = customTitle || (isQuote ? 'QUOTATION' : 'INVOICE');
    const invoiceNumber = invoice.number || invoice.invoice_numb || invoice.id || '';
    const invDate = invoice.date ? new Date(invoice.date) : (invoice.created_at ? new Date(invoice.created_at) : new Date());
    const dueDate = invoice.due_date || invoice.valid_until || null;
    const amountDue = Number(invoice.amount_due != null ? invoice.amount_due : invoice.amount) || 0;
    const amountPaid = Number(invoice.amount_paid) || 0;
    let statusRaw = String(invoice.status || 'unpaid').toLowerCase();
    if (!isQuote) {
        if (amountPaid <= 0) statusRaw = 'unpaid';
        else if (amountDue > 0 && amountPaid >= amountDue) statusRaw = 'paid';
        else if (amountPaid > 0) statusRaw = 'partial';
    }
    const statusLabel = isQuote
        ? String(invoice.quote_status || invoice.status || 'draft').toUpperCase()
        : statusRaw.toUpperCase();

    function fmtDate(d) {
        try {
            const dt = d instanceof Date ? d : new Date(d);
            if (isNaN(dt.getTime())) return '—';
            return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        } catch (e) { return '—'; }
    }
    function money(n) {
        const v = Math.round(Number(n) || 0);
        return 'NGN ' + v.toLocaleString('en-NG');
    }
    function ensureSpace(need) {
        if (y + need > pageHeight - 22) {
            doc.addPage();
            y = margin;
        }
    }

    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    const headerIsDark = invoiceTemplate === 'bold';
    if (invoiceTemplate === 'bold') {
        doc.setFillColor(accent.r, accent.g, accent.b);
        doc.rect(0, 0, pageWidth, 52, 'F');
    } else if (invoiceTemplate === 'modern') {
        doc.setFillColor(accent.r, accent.g, accent.b);
        doc.rect(0, 0, 5, pageHeight, 'F');
    }

    const cursorY = 16;
    let brandX = margin;
    const logoSize = 20;
    if (showLogo && logoUrl) {
        try {
            let fmt = 'JPEG';
            let b64 = null;
            const raw = String(logoUrl).trim();
            const dataMatch = raw.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([\s\S]+)$/i);
            if (dataMatch) {
                if (String(dataMatch[1]).toLowerCase().indexOf('png') !== -1) fmt = 'PNG';
                b64 = dataMatch[2].replace(/\s/g, '');
            } else if (/^https?:\/\//i.test(raw)) {
                const imgRes = await fetch(raw);
                if (imgRes.ok) {
                    const buf = Buffer.from(await imgRes.arrayBuffer());
                    b64 = buf.toString('base64');
                    if (raw.toLowerCase().indexOf('.png') !== -1) fmt = 'PNG';
                }
            }
            if (b64) {
                doc.addImage(b64, fmt, brandX, cursorY, logoSize, logoSize);
                brandX = margin + logoSize + 7;
            }
        } catch (logoErr) {
            console.warn('Invoice logo skip', logoErr && logoErr.message);
        }
    }

    const textOnDark = headerIsDark;
    const primaryR = textOnDark ? 255 : accent.r;
    const primaryG = textOnDark ? 255 : accent.g;
    const primaryB = textOnDark ? 255 : accent.b;
    const bodyR = textOnDark ? 235 : 55;
    const bodyG = textOnDark ? 240 : 65;
    const bodyB = textOnDark ? 250 : 80;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(primaryR, primaryG, primaryB);
    doc.text(String(businessName).substring(0, 42), brandX, cursorY + 7);

    let leftMetaY = cursorY + 13;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(bodyR, bodyG, bodyB);
    if (tagline) {
        doc.text(String(tagline).substring(0, 55), brandX, leftMetaY);
        leftMetaY += 4.5;
    }
    const contactLine = [];
    if (showPhone && phone) contactLine.push(String(phone));
    if (showEmail && email) contactLine.push(String(email));
    if (showWebsite && website) contactLine.push(String(website));
    if (contactLine.length) {
        doc.text(contactLine.join('  ·  ').substring(0, 85), brandX, leftMetaY);
        leftMetaY += 4.5;
    }
    if (showAddress && address) {
        const addrLines = doc.splitTextToSize(String(address), contentW * 0.5);
        addrLines.slice(0, 2).forEach(function (ln) {
            doc.text(ln, brandX, leftMetaY);
            leftMetaY += 4;
        });
    }

    const rightEdge = pageWidth - margin;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(primaryR, primaryG, primaryB);
    doc.text(String(docLabel).toUpperCase().substring(0, 22), rightEdge, cursorY + 7, { align: 'right' });

    let rightMetaY = cursorY + 14;
    doc.setFontSize(10);
    doc.setTextColor(textOnDark ? 255 : 30, textOnDark ? 255 : 35, textOnDark ? 255 : 45);
    if (invoiceNumber) {
        doc.setFont('helvetica', 'bold');
        doc.text('#' + String(invoiceNumber).replace(/^#/, ''), rightEdge, rightMetaY, { align: 'right' });
        rightMetaY += 5.5;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(bodyR, bodyG, bodyB);
    doc.text('Invoice date: ' + fmtDate(invDate), rightEdge, rightMetaY, { align: 'right' });
    rightMetaY += 5;
    if (dueDate) {
        doc.text((isQuote ? 'Valid until: ' : 'Due date: ') + fmtDate(dueDate), rightEdge, rightMetaY, { align: 'right' });
        rightMetaY += 5;
    }

    let stR = 160, stG = 110, stB = 20;
    if (statusRaw === 'paid') { stR = 5; stG = 140; stB = 90; }
    else if (statusRaw === 'partial') { stR = 30; stG = 90; stB = 200; }
    else if (statusRaw === 'overdue') { stR = 200; stG = 40; stB = 40; }
    else if (isQuote) { stR = 110; stG = 50; stB = 200; }

    if (textOnDark) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(255, 255, 255);
        doc.text('Status: ' + statusLabel, rightEdge, rightMetaY, { align: 'right' });
    } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(stR, stG, stB);
        doc.text(statusLabel, rightEdge, rightMetaY, { align: 'right' });
    }
    rightMetaY += 4;

    y = Math.max(leftMetaY, rightMetaY, cursorY + logoSize) + 8;
    if (invoiceTemplate === 'bold') y = Math.max(y, 58);

    doc.setDrawColor(accent.r, accent.g, accent.b);
    doc.setLineWidth(invoiceTemplate === 'minimal' ? 0.4 : 1.0);
    doc.line(margin, y, pageWidth - margin, y);
    y += 12;

    ensureSpace(36);
    const colW = (contentW - 10) / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(accent.r, accent.g, accent.b);
    doc.text('FROM', margin, y);
    doc.text('BILL TO', margin + colW + 10, y);
    y += 5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 35, 45);
    doc.text(String(businessName).substring(0, 40), margin, y);
    const clientName = String(invoice.client || invoice.client_name || 'Customer').substring(0, 40);
    doc.text(clientName, margin + colW + 10, y);
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90, 100, 115);
    let leftY = y;
    let rightY = y;
    if (showAddress && address) {
        doc.splitTextToSize(String(address), colW).slice(0, 3).forEach(function (ln) {
            doc.text(ln, margin, leftY);
            leftY += 4;
        });
    }
    if (showPhone && phone) { doc.text(String(phone), margin, leftY); leftY += 4; }
    if (showEmail && email) { doc.text(String(email), margin, leftY); leftY += 4; }

    const clientPhone = invoice.phone || invoice.client_phone || '';
    const clientEmail = invoice.client_email || invoice.email || '';
    const clientAddr = invoice.client_address || invoice.address || '';
    if (clientAddr) {
        doc.splitTextToSize(String(clientAddr), colW).slice(0, 3).forEach(function (ln) {
            doc.text(ln, margin + colW + 10, rightY);
            rightY += 4;
        });
    }
    if (clientPhone) { doc.text(String(clientPhone), margin + colW + 10, rightY); rightY += 4; }
    if (clientEmail) { doc.text(String(clientEmail), margin + colW + 10, rightY); rightY += 4; }

    y = Math.max(leftY, rightY) + 10;

    ensureSpace(40);
    let items = [];
    if (Array.isArray(invoice.line_items) && invoice.line_items.length) {
        items = invoice.line_items.map(function (it) {
            const qty = Number(it.qty != null ? it.qty : it.quantity) || 1;
            const rate = Number(it.rate != null ? it.rate : it.unit_price != null ? it.unit_price : it.amount) || 0;
            const amt = Number(it.amount != null ? it.amount : qty * rate) || 0;
            return {
                service: String(it.service || it.name || it.description || 'Service').substring(0, 48),
                desc: String(it.description || it.notes || '').substring(0, 48),
                qty,
                rate,
                amount: amt
            };
        });
    } else {
        const svcLabel = String(
            invoice.service || invoice.description || invoice.notes || (isQuote ? 'Quoted work' : 'Professional service')
        ).trim() || 'Professional service';
        items = [{
            service: svcLabel.substring(0, 48),
            desc: String(invoice.description && invoice.service ? invoice.description : '').substring(0, 48),
            qty: 1,
            rate: amountDue,
            amount: amountDue
        }];
    }

    const rowH = 7;
    doc.setFillColor(
        Math.min(255, accent.r + 200),
        Math.min(255, accent.g + 200),
        Math.min(255, accent.b + 200)
    );
    doc.roundedRect(margin, y - 4, contentW, rowH + 2, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(50, 60, 75);
    const c1 = margin + 2;
    const c2 = margin + contentW * 0.38;
    const c3 = margin + contentW * 0.62;
    const c4 = margin + contentW * 0.74;
    const c5 = margin + contentW - 2;
    doc.text('SERVICE', c1, y + 1);
    doc.text('DESCRIPTION', c2, y + 1);
    doc.text('QTY', c3, y + 1);
    doc.text('RATE', c4, y + 1);
    doc.text('AMOUNT', c5, y + 1, { align: 'right' });
    y += rowH + 3;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    items.forEach(function (it, idx) {
        ensureSpace(12);
        if (idx % 2 === 1) {
            doc.setFillColor(248, 249, 251);
            doc.rect(margin, y - 4, contentW, rowH + 1, 'F');
        }
        doc.setTextColor(30, 35, 45);
        doc.text(String(it.service).substring(0, 28), c1, y);
        doc.setTextColor(110, 118, 130);
        doc.text(String(it.desc || '—').substring(0, 22), c2, y);
        doc.setTextColor(30, 35, 45);
        doc.text(String(it.qty), c3, y);
        doc.text(money(it.rate), c4, y);
        doc.text(money(it.amount), c5, y, { align: 'right' });
        y += rowH + 2;
    });

    y += 4;
    doc.setDrawColor(220, 225, 232);
    doc.setLineWidth(0.3);
    doc.line(margin + contentW * 0.55, y, pageWidth - margin, y);
    y += 8;

    ensureSpace(28);
    const totalsX = margin + contentW * 0.58;
    const totalsValX = pageWidth - margin;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(90, 100, 115);
    doc.text('Subtotal', totalsX, y);
    doc.text(money(amountDue), totalsValX, y, { align: 'right' });
    y += 6;
    if (amountPaid > 0 && amountPaid < amountDue) {
        doc.text('Amount paid', totalsX, y);
        doc.text(money(amountPaid), totalsValX, y, { align: 'right' });
        y += 6;
    }

    ensureSpace(18);
    const totalLabel = isQuote ? 'QUOTE TOTAL' : (statusRaw === 'paid' ? 'TOTAL PAID' : 'TOTAL DUE');
    const totalVal = statusRaw === 'paid' ? amountDue : Math.max(amountDue - amountPaid, 0);
    const totalText = money(statusRaw === 'paid' ? amountDue : (amountPaid > 0 ? totalVal : amountDue));
    const boxX = totalsX - 4;
    const boxW = (pageWidth - margin) - boxX;
    const boxH = 16;
    doc.setFillColor(accent.r, accent.g, accent.b);
    doc.roundedRect(boxX, y - 5, boxW, boxH, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    const pad = 8;
    doc.text(totalLabel, boxX + pad, y + 4);
    doc.text(totalText, boxX + boxW - pad, y + 4, { align: 'right' });
    y += 20;

    if (showPayment && (bankName || accountName || accountNumber || paymentWhatsapp)) {
        ensureSpace(32);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(accent.r, accent.g, accent.b);
        doc.text('PAYMENT INFORMATION', margin, y);
        y += 6;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(40, 45, 55);
        if (accountName) { doc.text('Account name: ' + accountName, margin, y); y += 5; }
        if (bankName) { doc.text('Bank: ' + bankName, margin, y); y += 5; }
        if (accountNumber) { doc.text('Account number: ' + accountNumber, margin, y); y += 5; }
        if (invoiceNumber) { doc.text('Payment reference: ' + String(invoiceNumber), margin, y); y += 5; }
        if (paymentWhatsapp) { doc.text('Send payment proof to: ' + paymentWhatsapp, margin, y); y += 5; }
        y += 4;
    }

    const bodyTerms = (body.terms_and_conditions || body.terms)
        ? String(body.terms_and_conditions || body.terms).trim()
        : '';
    const termsRaw = ((settings && (settings.terms_and_conditions || settings.terms)) || bodyTerms || '').toString().trim();
    if (showTerms && termsRaw) {
        ensureSpace(28);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(accent.r, accent.g, accent.b);
        doc.text('TERMS & CONDITIONS', margin, y);
        y += 5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(80, 90, 100);
        const termsLines = termsRaw.split(/\r?\n/).map((l) => String(l || '').trim()).filter(Boolean);
        const blocks = termsLines.length ? termsLines : [termsRaw];
        blocks.forEach(function (line) {
            doc.splitTextToSize(line, contentW).forEach(function (wline) {
                ensureSpace(6);
                doc.text(wline, margin, y);
                y += 4;
            });
            y += 1;
        });
        y += 4;
    }

    ensureSpace(16);
    if (showThankYou) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(70, 80, 95);
        doc.text('Thank you for choosing ' + String(businessName).substring(0, 40) + '.', margin, y);
        y += 8;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(170, 175, 185);
    doc.text('Document generated with CleanCrew', margin, Math.min(y + 4, pageHeight - 12));

    return doc.output('arraybuffer');
}

module.exports = {
    generateInvoicePdfBuffer,
    hexToRgb
};
