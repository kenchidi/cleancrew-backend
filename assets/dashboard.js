        // ─── ──────────────────────────────────────────────────────
        // ─── CONFIG ──────────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        const API_URL = 'https://cleancrew-backend.onrender.com/api';
        var MASCOT_SRC = '';
        function mascotHtml(size) { return ''; }

        var creditBalance = 0;

        // ─── Country / currency (Nigeria / Naira only) ───
        var USER_COUNTRY = 'NG';
        var CREDIT_UI_CONFIG = {
            NG: { nairaPerJobTopup: 200, minTopupNaira: 3000, stepNaira: 200, minTopupJobs: 15 }
        };
        var PACKS_BY_COUNTRY = {
            NG: {
                topup:   { jobs: 15,  price: 3000,  per: 200, label: 'Minimum top-up', kind: 'topup' },
                starter: { jobs: 25,  price: 5000,  per: 200, label: '25 jobs', kind: 'pack' },
                growth:  { jobs: 50,  price: 10000, per: 200, label: '50 jobs', kind: 'pack' },
                scale:   { jobs: 100, price: 20000, per: 200, label: '100 jobs', kind: 'pack' }
            }
        };
        var UNLIMITED_PRICE = { NG: 7500, annualNG: 75000 };

        function getUserCountry() {
            return 'NG';
        }
        function setUserCountry() {
            USER_COUNTRY = 'NG';
            try { localStorage.setItem('cleancrew_country', 'NG'); } catch (e) {}
            var sel = document.getElementById('settingsCountry');
            if (sel) sel.value = 'NG';
            var selBiz = document.getElementById('settingsCountryBiz');
            if (selBiz) selBiz.value = 'NG';
            var curLab = document.getElementById('settingsCurrencyLabel');
            if (curLab) curLab.value = '₦ Nigerian Naira';
            var tz = document.getElementById('settingsTimezone');
            if (tz && !tz.dataset.userSet) tz.value = 'Africa/Lagos';
            document.querySelectorAll('.currency-symbol').forEach(function(el) {
                el.textContent = moneySymbol();
            });
            var qcLab = document.getElementById('qcAmountLabel');
            if (qcLab) qcLab.innerHTML = 'Amount (' + moneySymbol() + ') optional';
            if (typeof renderCreditPacksUI === 'function') renderCreditPacksUI();
            if (typeof refreshBillingUsagePanel === 'function') refreshBillingUsagePanel();
        }

        var _settingsSnapshot = '';
        function getSettingsFormSnapshot() {
            var form = document.getElementById('invoiceSettingsForm');
            if (!form) return '';
            var parts = [];
            try {
                var els = form.querySelectorAll('input, select, textarea');
                for (var i = 0; i < els.length; i++) {
                    var el = els[i];
                    if (!el.id || el.type === 'file' || el.type === 'submit' || el.type === 'button') continue;
                    if (el.type === 'checkbox' || el.type === 'radio') parts.push(el.id + '=' + (el.checked ? '1' : '0'));
                    else parts.push(el.id + '=' + String(el.value || ''));
                }
            } catch (e) {}
            return parts.join('&');
        }
        function markSettingsDirty() {
            var bar = document.getElementById('settingsSaveBar');
            var st = document.getElementById('settingsSaveStatus');
            var disc = document.getElementById('settingsDiscardBtn');
            if (bar) { bar.classList.add('is-dirty'); bar.classList.remove('is-saved'); }
            if (st) st.textContent = 'Unsaved changes';
            if (disc) disc.style.display = '';
        }
        function markSettingsClean(msg) {
            _settingsSnapshot = getSettingsFormSnapshot();
            var bar = document.getElementById('settingsSaveBar');
            var st = document.getElementById('settingsSaveStatus');
            var disc = document.getElementById('settingsDiscardBtn');
            if (bar) { bar.classList.remove('is-dirty'); bar.classList.add('is-saved'); }
            if (st) st.textContent = msg || 'All changes saved';
            if (disc) disc.style.display = 'none';
            setTimeout(function() {
                if (bar && !bar.classList.contains('is-dirty')) {
                    bar.classList.remove('is-saved');
                    if (st) st.textContent = 'All changes saved';
                }
            }, 2500);
        }
        function discardSettingsChanges() {
            try {
                if (typeof loadInvoiceSettings === 'function') loadInvoiceSettings();
            } catch (e) {}
            try {
                var selBiz = document.getElementById('settingsCountryBiz');
                if (selBiz) selBiz.value = 'NG';
                var curLab = document.getElementById('settingsCurrencyLabel');
                if (curLab) curLab.value = '₦ Nigerian Naira';
                var tz = localStorage.getItem('cleancrew_timezone');
                var tzEl = document.getElementById('settingsTimezone');
                if (tzEl) tzEl.value = tz || 'Africa/Lagos';
            } catch (e2) {}
            markSettingsClean('Changes discarded');
            if (typeof showToast === 'function') showToast('Changes discarded', '');
        }
        function bindSettingsDirtyTracking() {
            var form = document.getElementById('invoiceSettingsForm');
            if (!form || form.dataset.dirtyBound === '1') return;
            form.dataset.dirtyBound = '1';
            form.addEventListener('input', function() { markSettingsDirty(); });
            form.addEventListener('change', function() { markSettingsDirty(); });
            setTimeout(function() { _settingsSnapshot = getSettingsFormSnapshot(); markSettingsClean(); }, 400);
        }
        function refreshBillingUsagePanel() {
            var freeEl = document.getElementById('billingFreeJobs');
            var credEl = document.getElementById('billingCredits');
            var planEl = document.getElementById('billingPlan');
            var planSub = document.getElementById('billingPlanSub');
            var ctryEl = document.getElementById('billingCountry');
            var curSub = document.getElementById('billingCurrencySub');
            var free = 0, cred = 0, unlimited = false;
            try {
                if (typeof freeJobsRemaining === 'number') free = freeJobsRemaining;
                else {
                    var b = document.getElementById('freeJobsBadge');
                    if (b) {
                        var m = String(b.textContent || '').match(/(\d+)/);
                        if (m) free = parseInt(m[1], 10);
                    }
                }
            } catch (e) {}
            try {
                if (typeof creditBalance === 'number') cred = creditBalance;
                else if (typeof window.creditsBalance === 'number') cred = window.creditsBalance;
                else {
                    var cb = document.getElementById('creditBadge');
                    if (cb) {
                        var m2 = String(cb.textContent || '').match(/(\d+)/);
                        if (m2) cred = parseInt(m2[1], 10);
                    }
                }
            } catch (e2) {}
            try {
                unlimited = !!(window.isUnlimited === true || window.subscriptionActive === true);
            } catch (e3) {}
            if (freeEl) freeEl.textContent = String(free);
            if (credEl) credEl.textContent = String(cred);
            if (planEl) planEl.textContent = unlimited ? 'Unlimited' : 'Free';
            if (planSub) planSub.textContent = unlimited ? 'All jobs included' : '₦200/job after 25 free';
            if (ctryEl) ctryEl.textContent = 'Nigeria';
            if (curSub) curSub.textContent = '₦ (NGN)';
        }
        function moneySymbol() {
            return '₦';
        }
        function formatMoney(n) {
            var num = Number(n);
            if (isNaN(num)) num = 0;
            var abs = Math.abs(num);
            var opts = { maximumFractionDigits: abs >= 1000 ? 0 : 2 };
            return '₦' + num.toLocaleString(undefined, opts);
        }
        function getPacks() {
            return PACKS_BY_COUNTRY.NG;
        }
        function getUnlimitedPrice() {
            return UNLIMITED_PRICE.NG;
        }
        function updateFlexibleCreditPreview() {
            var inp = document.getElementById('flexCreditAmount');
            var info = document.getElementById('flexCreditPreview');
            var btn = document.getElementById('flexCreditPayBtn');
            if (!inp || !info) return;
            var amt = Number(inp.value);
            var valid = isFinite(amt) && amt >= 3000 && amt % 200 === 0;
            var jobs = valid ? (amt / 200) : Math.floor((isFinite(amt) && amt > 0 ? amt : 0) / 200);
            if (!isFinite(amt) || amt < 3000) {
                info.textContent = 'Minimum top-up is ₦3,000 (15 job credits at ₦200/job).';
                info.style.color = '#B45309';
            } else if (amt % 200 !== 0) {
                var nearest = Math.ceil(amt / 200) * 200;
                info.textContent = 'Enter a multiple of ₦200 (e.g. ₦' + nearest.toLocaleString() + ' for ' + (nearest / 200) + ' credits).';
                info.style.color = '#B45309';
            } else {
                info.textContent = 'You will get ' + jobs + ' job credits (₦200 per job).';
                info.style.color = 'var(--ink)';
            }
            if (btn) {
                btn.disabled = !valid;
                btn.textContent = valid ? ('Pay ' + formatMoney(amt) + ' (' + jobs + ' credits)') : 'Enter valid amount';
            }
            document.querySelectorAll('.flex-preset-btn').forEach(function(b) {
                b.classList.toggle('active', Number(b.getAttribute('data-amt')) === amt);
            });
        }
        function setFlexibleCreditAmount(amt) {
            var inp = document.getElementById('flexCreditAmount');
            if (inp) {
                inp.value = String(amt);
                updateFlexibleCreditPreview();
            }
        }
        function renderCreditPacksUI() {
            var topEl = document.getElementById('creditTopupCard');
            if (topEl) {
                var presets = [3000, 5000, 10000, 20000];
                topEl.innerHTML =
                    '<div class="flex-topup-box">' +
                    '<div><p class="topup-title">Flexible job credits top-up</p>' +
                    '<p class="topup-sub">₦200 per job · Minimum ₦3,000 (15 jobs). Enter any multiple of ₦200.</p></div>' +
                    '<div class="flex-topup-presets">' +
                    presets.map(function(a) {
                        return '<button type="button" class="flex-preset-btn' + (a === 3000 ? ' active' : '') + '" data-amt="' + a + '" onclick="setFlexibleCreditAmount(' + a + ')">₦' + a.toLocaleString() + ' · ' + (a / 200) + ' jobs</button>';
                    }).join('') +
                    '</div>' +
                    '<div class="flex-topup-row">' +
                    '<div class="flex-topup-input-wrap"><span>₦</span><input type="number" id="flexCreditAmount" min="3000" step="200" value="3000" oninput="updateFlexibleCreditPreview()" aria-label="Credit top-up amount in Naira" /></div>' +
                    '<button type="button" class="btn btn-primary btn-sm" id="flexCreditPayBtn" onclick="buyFlexibleCredits()">Pay ₦3,000 (15 credits)</button>' +
                    '</div>' +
                    '<p id="flexCreditPreview" style="margin:0;font-size:12px;font-weight:600;color:var(--ink);">You will get 15 job credits (₦200 per job).</p>' +
                    '</div>';
            }
            var hint = document.getElementById('creditsUnlimitedHint');
            if (hint) {
                hint.innerHTML = 'Or go unlimited — <strong>₦7,500/month</strong> or <strong>₦75,000/year</strong> (2 months free)';
            }
        }


        function collapseCreditsManager() {
            var panel = document.getElementById('creditsManagerPanel');
            var btn = document.getElementById('manageCreditsBtn');
            if (panel) {
                panel.hidden = true;
                panel.classList.add('is-collapsed');
            }
            if (btn) btn.textContent = 'Manage credits';
        }

        function openCreditsManager() {
            var panel = document.getElementById('creditsManagerPanel');
            var btn = document.getElementById('manageCreditsBtn');
            if (!panel) return;
            panel.hidden = false;
            panel.classList.remove('is-collapsed');
            if (btn) btn.textContent = 'Hide options';
            if (typeof renderCreditPacksUI === 'function') renderCreditPacksUI();
            try {
                document.getElementById('creditsSection').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (e) {}
        }

        function toggleCreditsManager() {
            var panel = document.getElementById('creditsManagerPanel');
            var btn = document.getElementById('manageCreditsBtn');
            if (!panel) return;
            if (panel.hidden || panel.classList.contains('is-collapsed')) {
                openCreditsManager();
            } else {
                collapseCreditsManager();
            }
        }

        function goToCredits(highlight) {
            switchTab('overview');
            setTimeout(function() {
                var el = document.getElementById('creditsSection');
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    if (highlight) {
                        el.classList.add('credits-section-highlight');
                        setTimeout(function() { el.classList.remove('credits-section-highlight'); }, 2800);
                    }
                }
                if (typeof openCreditsManager === 'function') openCreditsManager();
            }, 80);
        }

        function showOutOfJobsModal(message) {
            var msg = document.getElementById('outOfJobsMessage');
            if (msg && message) msg.textContent = message;
            var overlay = document.getElementById('outOfJobsOverlay');
            if (overlay) overlay.classList.add('active');
        }

        function isPlanLimitError(err) {
            if (!err) return false;
            if (err.code === 'LIMIT_REACHED') return true;
            return /plan limit|limit reached|free accounts?|upgrade to|go unlimited/i.test(String(err.message || ''));
        }

        function showPlanLimitModal(err, kind) {
            var msg = document.getElementById('planLimitMessage');
            if (msg) msg.textContent = (err && err.message) || 'You have reached the limit of your Free plan.';
            // Job credits only lift the inventory limit; the others need Unlimited
            var creditsBtn = document.getElementById('planLimitCreditsBtn');
            if (creditsBtn) creditsBtn.style.display = (kind === 'inventory') ? '' : 'none';
            var overlay = document.getElementById('planLimitOverlay');
            if (overlay) overlay.classList.add('active');
        }

        function closePlanLimitModal() {
            var overlay = document.getElementById('planLimitOverlay');
            if (overlay) overlay.classList.remove('active');
        }

        function loadPlanUsage() {
            var block = document.getElementById('planUsageBlock');
            var list = document.getElementById('planUsageList');
            if (!block || !list) return;
            apiFetch('/usage/limits')
                .then(function(res) { return res.ok ? res.json() : null; })
                .then(function(data) {
                    if (!data || !data.usage) { block.hidden = true; return; }
                    var rows = [
                        ['jobs', 'Free jobs used'],
                        ['clients', 'Clients'],
                        ['staff', 'Staff'],
                        ['invoices', 'Invoices this month'],
                        ['inventory', 'Inventory items']
                    ];
                    while (list.firstChild) list.removeChild(list.firstChild);
                    var shown = 0;
                    rows.forEach(function(r) {
                        var u = data.usage[r[0]];
                        if (!u || u.limit == null) return;   // unlimited on this plan
                        shown++;
                        var used = Number(u.used) || 0, limit = Number(u.limit) || 1;
                        var pct = Math.min(100, Math.round((used / limit) * 100));
                        var row = document.createElement('div');
                        row.className = 'pu-row' + (pct >= 100 ? ' full' : (pct >= 80 ? ' warn' : ''));
                        var head = document.createElement('div');
                        head.className = 'pu-row-head';
                        var a = document.createElement('span'); a.textContent = r[1];
                        var b = document.createElement('span'); b.textContent = Math.min(used, limit) + ' / ' + limit;
                        head.appendChild(a); head.appendChild(b);
                        var bar = document.createElement('div'); bar.className = 'pu-bar';
                        var fill = document.createElement('i'); fill.style.width = pct + '%';
                        bar.appendChild(fill);
                        row.appendChild(head); row.appendChild(bar);
                        list.appendChild(row);
                    });
                    block.hidden = shown === 0;
                })
                .catch(function() { block.hidden = true; });
        }

        function closeOutOfJobsModal() {
            var overlay = document.getElementById('outOfJobsOverlay');
            if (overlay) overlay.classList.remove('active');
        }

        function updateOutOfJobsBanner(freeLeft, credits) {
            var banner = document.getElementById('outOfJobsBanner');
            if (!banner) return;
            var free = Number(freeLeft);
            var cred = Number(credits);
            if (isNaN(free)) free = 0;
            if (isNaN(cred)) cred = creditBalance || 0;
            // Show when no free jobs left (credits may still be > 0 — still nudge packs)
            if (free <= 0) {
                banner.classList.add('show');
                if (cred <= 0) {
                    banner.innerHTML = '<strong>No free jobs left and no credits.</strong> ' +
                        'Top up from ₦3,000 (15 jobs at ₦200/job), or go unlimited for ₦7,500/month (₦75,000/yr).' +
                        '<div class="banner-actions">' +
                        '<button type="button" class="btn btn-primary btn-sm" onclick="openCreditsManager()">Top up credits</button>' +
                        '<button type="button" class="btn btn-secondary btn-sm" onclick="subscribeToPlan(\'monthly\')">Monthly · ₦7,500</button>' +
                        '<button type="button" class="btn btn-outline btn-sm" onclick="subscribeToPlan(\'annual\')">Annual · ₦75,000</button>' +
                        '</div>';
                } else {
                    banner.innerHTML = '<strong>Free jobs used up.</strong> You still have <strong>' + cred +
                        ' credit(s)</strong>. Top up anytime from ₦3,000 or go unlimited.' +
                        '<div class="banner-actions">' +
                        '<button type="button" class="btn btn-primary btn-sm" onclick="openCreditsManager()">Top up credits</button>' +
                        '<button type="button" class="btn btn-secondary btn-sm" onclick="subscribeToPlan(\'monthly\')">Go Unlimited</button>' +
                        '</div>';
                }
            } else {
                banner.classList.remove('show');
            }
        }

                function applyFreeJobsUI(left, credits) {
            left = Number(left);
            if (isNaN(left)) left = 0;
            left = Math.max(0, left);
            var el = document.getElementById('freeJobsLabel');
            var badge = document.getElementById('freeJobsBadge');
            var badgeOld = document.getElementById('freeJobsBadgeOld');
            var unlim = (window.isUnlimited === true || window.subscriptionActive === true);
            if (unlim) {
                if (el) el.textContent = 'Unlimited';
                if (badge) badge.textContent = 'Unlimited';
                if (badgeOld) badgeOld.textContent = 'Unlimited';
            } else {
                if (el) el.textContent = String(left);
                if (badge) badge.textContent = 'Free jobs: ' + left;
                if (badgeOld) badgeOld.textContent = 'Free jobs: ' + left;
            }
            if (typeof credits === 'number') {
                creditBalance = credits;
                var cb = document.getElementById('creditBadge');
                var cl = document.getElementById('creditBalanceLabel');
                if (cb) cb.textContent = 'Credits: ' + creditBalance;
                if (cl) cl.textContent = String(creditBalance);
            }
            try { updateOutOfJobsBanner(left, typeof credits === 'number' ? credits : creditBalance); } catch (e) {}
            try { if (typeof refreshBillingUsagePanel === 'function') refreshBillingUsagePanel(); } catch (eB) {}
        }

        function refreshFreeJobs() {
            var headers = getHeaders();
            if (!headers.Authorization || headers.Authorization === 'Bearer ') {
                // Token not ready yet — retry shortly (common right after signup/login redirect)
                setTimeout(function() { refreshFreeJobs(); }, 400);
                return Promise.resolve();
            }
            return fetch(API_URL + '/jobs/quota', { headers: headers })
                .then(function(res) {
                    return res.json().then(function(body) {
                        if (!res.ok) {
                            console.warn('quota failed', res.status, body);
                            if (res.status === 401) {
                                // retry once after token refresh
                                return refreshAccessToken().then(function(ok) {
                                    if (!ok) return null;
                                    return fetch(API_URL + '/jobs/quota', { headers: getHeaders() })
                                        .then(function(r2) { return r2.ok ? r2.json() : null; });
                                });
                            }
                            return null;
                        }
                        return body;
                    }).catch(function() { return null; });
                })
                .then(function(q) {
                    if (q) {
                        // Only trust explicit unlimited from quota API (active paid sub)
                        if (q.unlimited === true) {
                            window.isUnlimited = true;
                            window.subscriptionActive = true;
                            try {
                                localStorage.setItem('cleancrew_unlimited', '1');
                                localStorage.setItem('cleancrew_plan', q.plan || 'starter');
                            } catch (eU) {}
                        } else {
                            window.isUnlimited = false;
                            window.subscriptionActive = false;
                            try {
                                localStorage.removeItem('cleancrew_unlimited');
                                if (q.plan) localStorage.setItem('cleancrew_plan', q.plan);
                                else localStorage.setItem('cleancrew_plan', 'free');
                            } catch (eU2) {}
                        }
                        var left = Number(q.free_jobs_remaining);
                        if (isNaN(left)) left = Math.max(0, 25 - Number(q.jobs_used || q.used || 0));
                        applyFreeJobsUI(left, typeof q.credits === 'number' ? q.credits : undefined);
                        return q;
                    }
                    return null;
                })
                .catch(function(err) {
                    console.warn('refreshFreeJobs', err);
                });
        }


        function refreshCredits() {
            return fetch(API_URL + '/credits/balance', { headers: getHeaders() })
                .then(function(res) { return res.ok ? res.json() : { balance: 0 }; })
                .then(function(d) {
                    creditBalance = Number(d.balance || 0);
                    var badge = document.getElementById('creditBadge');
                    var label = document.getElementById('creditBalanceLabel');
                    if (badge) badge.textContent = 'Credits: ' + creditBalance;
                    if (label) label.textContent = String(creditBalance);
                    var freeEl = document.getElementById('freeJobsLabel');
                    if (freeEl && typeof updateOutOfJobsBanner === 'function') {
                        var fl = parseInt(freeEl.textContent, 10);
                        if (!isNaN(fl)) updateOutOfJobsBanner(fl, creditBalance);
                    }
                    return creditBalance;
                })
                .catch(function() {
                    creditBalance = 0;
                });
        }

        function startCreditPayment(payload) {
            showToast('Opening payment...', '');
            apiFetch('/credits/initialize', {
                method: 'POST',
                body: JSON.stringify(payload)
            })
            .then(function(res) { return res.json().then(function(d) { return { ok: res.ok, d: d }; }); })
            .then(function(r) {
                if (r.ok && r.d.authorization_url) {
                    window.location.href = r.d.authorization_url;
                } else {
                    showToast((r.d && r.d.error) || 'Could not start credit purchase', 'error');
                }
            })
            .catch(function() {
                showToast('Payment failed to start. Is the API live?', 'error');
            });
        }

        function buyFlexibleCredits() {
            var inp = document.getElementById('flexCreditAmount');
            var amt = inp ? Number(inp.value) : 3000;
            if (!isFinite(amt) || amt < 3000 || amt % 200 !== 0) {
                showToast('Enter at least ₦3,000 in multiples of ₦200.', 'error');
                return;
            }
            startCreditPayment({ amount_naira: amt });
        }

        function buyCredits(pack) {
            var packs = getPacks();
            var pk = packs[pack];
            if (!pk) {
                showToast('Unknown credit pack', 'error');
                return;
            }
            startCreditPayment({ amount_naira: pk.price, pack: pack });
        }

        const SUPPORT_WHATSAPP = localStorage.getItem('cleancrew_support_wa') || '2347057295546';
        var laundryPriceMap = {};
        var revenueUnlocked = false; // stay false until PIN verify or no-PIN confirmed
        var hasOwnerPin = true; // assume PIN until lock-status returns (avoids revenue flash)
        var realRevenueValue = 0;
        var revenueLocked = true;

        let TOKEN = localStorage.getItem('cleancrew_token');

        try {
            var _sel = document.getElementById('settingsCountry');
            if (_sel) _sel.value = getUserCountry();
            document.querySelectorAll('.currency-symbol').forEach(function(el) {
                el.textContent = moneySymbol();
            });
            var qcLab = document.getElementById('qcAmountLabel');
            if (qcLab) qcLab.innerHTML = 'Amount (' + moneySymbol() + ') optional';
            renderCreditPacksUI();
            // Overview should not look like a pricing page — packs stay collapsed
            if (typeof collapseCreditsManager === 'function') collapseCreditsManager();
        } catch (e) {}

        if (!TOKEN) {
            window.location.href = 'login.html';
        }

        // ─── TOKEN REFRESH ──────────────────────────────────────
        // Supabase access tokens expire after ~1 hour. Without this, a
        // dashboard tab left open past that point starts failing every
        // request with "Invalid token" (PDF generation, saving jobs, etc).
        // This silently renews the token in the background using the
        // refresh_token saved at login.
        //
        // NOTE: login.html must save the refresh_token it gets back from
        // POST /api/auth/login as localStorage 'cleancrew_refresh_token'
        // (alongside the existing 'cleancrew_token') for this to work.
        async function refreshAccessToken() {
            var refreshToken = localStorage.getItem('cleancrew_refresh_token');
            if (!refreshToken) return false;
            try {
                var res = await fetch(`${API_URL}/auth/refresh`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ refresh_token: refreshToken })
                });
                var data = await res.json();
                if (res.ok && data.token) {
                    TOKEN = data.token;
                    localStorage.setItem('cleancrew_token', data.token);
                    TOKEN = data.token;
                    if (data.refresh_token) {
                        localStorage.setItem('cleancrew_refresh_token', data.refresh_token);
                    }
                    return true;
                }
            } catch (e) {
                console.error('Token refresh failed:', e);
            }
            return false;
        }

        // Refresh every 50 minutes, ahead of the ~60 minute expiry.
        setInterval(refreshAccessToken, 50 * 60 * 1000);

        let currentServiceType = (function() {
            try {
                var saved = localStorage.getItem('cleancrew_mode');
                return (saved === 'laundry' || saved === 'cleaning') ? saved : 'cleaning';
            } catch (e) { return 'cleaning'; }
        })();
        let currentUserPlan = 'free';

        function getHeaders() {
            var token = TOKEN;
            try {
                token = localStorage.getItem('cleancrew_token') || TOKEN;
                if (token) TOKEN = token;
            } catch (e) {}
            return {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + (token || '')
            };
        }

        var sessionRedirecting = false;

        function forceReLogin(reason) {
            if (sessionRedirecting) return;
            sessionRedirecting = true;
            try {
                localStorage.removeItem('cleancrew_token');
                localStorage.removeItem('cleancrew_refresh_token');
                localStorage.removeItem('cleancrew_user');
            } catch (e) {}
            var msg = reason || 'Your session has expired. Please log in again.';
            try {
                sessionStorage.setItem('cleancrew_login_msg', msg);
            } catch (e2) {}
            showToast(msg, 'error');
            setTimeout(function() {
                window.location.href = 'login.html?session=expired';
            }, 900);
        }

        /** Fetch with one automatic token refresh on 401, then prompt login */
        function apiFetch(path, options) {
            options = options || {};
            options.headers = Object.assign({}, getHeaders(), options.headers || {});
            return fetch(API_URL + path, options).then(function(res) {
                if (res.status !== 401) return res;
                return refreshAccessToken().then(function(ok) {
                    if (!ok) {
                        forceReLogin('Your session has expired. Please log in again to continue.');
                        var err = new Error('Session expired');
                        err.status = 401;
                        throw err;
                    }
                    options.headers = Object.assign({}, getHeaders(), options.headers || {});
                    return fetch(API_URL + path, options).then(function(res2) {
                        if (res2.status === 401) {
                            forceReLogin('Your session has expired. Please log in again to continue.');
                            var err2 = new Error('Session expired');
                            err2.status = 401;
                            throw err2;
                        }
                        return res2;
                    });
                });
            });
        }


        // ─── ──────────────────────────────────────────────────────
        // ─── TOAST ────────────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        function showToast(msg, type) {
            type = type || '';
            try {
                const toast = document.getElementById('toast');
                const toastMessage = document.getElementById('toastMessage');
                const toastIcon = document.getElementById('toastIcon');
                if (!toast || !toastMessage) {
                    console.log('[toast]', type, msg);
                    return;
                }
                if (toastIcon) {
                    var useEl = toastIcon.querySelector('use');
                    if (useEl) useEl.setAttribute('href', type === 'error' ? '#ic-alert' : '#ic-check');
                }
                toastMessage.textContent = msg;
                toast.className = 'toast ' + type;
                toast.classList.add('show');
                clearTimeout(toast._timer);
                toast._timer = setTimeout(function() {
                    toast.classList.remove('show');
                }, 4000);
            } catch (e) { console.log('[toast]', msg); }
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── USER INFO ────────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        async function loadUserInfo() {
            try {
                const res = await apiFetch('/user');
                if (res.status === 401) {
                    forceReLogin('Your session has expired. Please log in again to continue.');
                    return;
                }
                const data = await res.json();
                if (res.ok) {
                    window.currentActor = data.actor || { isStaff: false, accessRole: 'owner', permissions: [] };
                    window.currentShopCode = data.shop_code || '';
                    var scEl = document.getElementById('staffShopCode');
                    if (scEl && window.currentShopCode) scEl.textContent = window.currentShopCode;
                    var uEl = document.getElementById('userEmail');
                    if (uEl) {
                        if (window.currentActor && window.currentActor.isStaff) {
                            uEl.textContent = (window.currentActor.staffName || 'Staff') + ' (' + (window.currentActor.accessRole || 'staff') + ')';
                        } else {
                            uEl.textContent = data.email || 'User';
                        }
                    }
                    applyActorPermissions(window.currentActor);
                    if (data.plan) {
                        currentUserPlan = data.plan;
                        applyFeatureRestrictions(data.plan);
                    }
                }
            } catch (e) {
                if (e && e.status === 401) return;
                console.error('Failed to load user info');
            }
        }

        function logout() {
            localStorage.removeItem('cleancrew_token');
            localStorage.removeItem('cleancrew_user');
            window.location.href = 'index.html';
        }

        function actorHasPerm(perm) {
            var a = window.currentActor;
            if (!a || !a.isStaff) return true;
            return Array.isArray(a.permissions) && a.permissions.indexOf(perm) !== -1;
        }

        function applyActorPermissions(actor) {
            var isStaff = !!(actor && actor.isStaff);
            var staffBtn = document.querySelector('[data-tab="staff"]');
            if (staffBtn) staffBtn.style.display = actorHasPerm('manage_staff') ? '' : 'none';
            var settingsBtn = document.querySelector('[data-tab="settings"]');
            if (settingsBtn) settingsBtn.style.display = actorHasPerm('manage_settings') ? '' : 'none';
            var exBtn = document.querySelector('[onclick*="openExceptionsModal"]');
            if (exBtn) exBtn.style.display = actorHasPerm('view_exceptions') ? '' : 'none';
            var auBtn = document.querySelector('[onclick*="openAuditLogModal"]');
            if (auBtn) auBtn.style.display = actorHasPerm('view_audit_logs') ? '' : 'none';
            var tillCtrl = document.getElementById('tillControlsCard');
            if (tillCtrl) tillCtrl.style.display = (actorHasPerm('view_exceptions') || actorHasPerm('view_audit_logs')) ? '' : 'none';
            if (isStaff && !actorHasPerm('view_revenue')) {
                var revLockBtn = document.getElementById('revLockBtn');
                if (revLockBtn) revLockBtn.style.display = 'none';
            }
        }

        function copyShopCode() {
            var code = window.currentShopCode || (document.getElementById('staffShopCode') || {}).textContent || '';
            if (!code || code === '—') return;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(code).then(function() { showToast('Shop code copied: ' + code, 'success'); });
            } else {
                showToast('Shop code: ' + code, 'success');
            }
        }

        function openStaffSwitchModal() {
            var existing = document.getElementById('staffSwitchOverlay');
            if (existing) existing.remove();
            var eligible = (staffListCache || []).filter(function(s) { return s.login_enabled && s.has_pin; });
            var ov = document.createElement('div');
            ov.id = 'staffSwitchOverlay';
            ov.className = 'modal-overlay active';
            ov.innerHTML =
                '<div class="modal-card" style="max-width:420px;">' +
                '<div class="modal-header"><h3>🔄 Switch to Staff Account</h3>' +
                '<button type="button" class="modal-close" onclick="document.getElementById(\'staffSwitchOverlay\').remove()">×</button></div>' +
                '<div style="padding:16px 20px;">' +
                (eligible.length
                    ? '<div class="form-group"><label>Staff Member</label><select id="swStaffId">' +
                      eligible.map(function(s) {
                          return '<option value="' + escJsAttr(s.id) + '">' + opsEsc(s.name) + ' (' + opsEsc(s.access_role || 'attendant') + ')</option>';
                      }).join('') + '</select></div>' +
                      '<div class="form-group"><label>Staff PIN</label><input type="password" id="swStaffPin" inputmode="numeric" maxlength="6" placeholder="4-6 digit PIN" /></div>' +
                      '<p style="font-size:12px;color:var(--slate);margin:0 0 12px;">Switching locks Owner-only tabs (Staff, Settings, Billing, Revenue). To return to Owner, log out and sign back in.</p>' +
                      '<button type="button" class="btn btn-primary" style="width:100%;" onclick="submitStaffSwitch()">Switch Session</button>'
                    : '<p style="color:var(--slate);font-size:13px;margin:0;">No staff members have a login PIN set yet. Edit a staff member and set a 4–6 digit PIN first.</p>'
                ) +
                '</div></div>';
            document.body.appendChild(ov);
        }

        function submitStaffSwitch() {
            var sid = (document.getElementById('swStaffId') || {}).value;
            var pin = String((document.getElementById('swStaffPin') || {}).value || '').trim();
            if (!sid || !pin) { showToast('Select staff and enter PIN', 'error'); return; }
            fetch(API_URL + '/staff/switch', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ staff_id: sid, pin: pin })
            }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
            .then(function(res) {
                if (!res.ok) throw new Error((res.d && res.d.error) || 'Could not switch');
                localStorage.setItem('cleancrew_token', res.d.token);
                localStorage.setItem('cleancrew_user', JSON.stringify(res.d.user || {}));
                showToast('Switched to ' + (res.d.actor && res.d.actor.staffName), 'success');
                setTimeout(function() { window.location.reload(); }, 500);
            }).catch(function(err) {
                showToast(err.message || 'Incorrect PIN', 'error');
            });
        }

        function openEditStaffAccess(staffId) {
            var s = (staffListCache || []).find(function(x) { return String(x.id) === String(staffId); });
            if (!s) return;
            var existing = document.getElementById('staffAccessOverlay');
            if (existing) existing.remove();
            var ov = document.createElement('div');
            ov.id = 'staffAccessOverlay';
            ov.className = 'modal-overlay active';
            ov.innerHTML =
                '<div class="modal-card" style="max-width:420px;">' +
                '<div class="modal-header"><h3>🔐 Staff Login &amp; Role — ' + opsEsc(s.name) + '</h3>' +
                '<button type="button" class="modal-close" onclick="document.getElementById(\'staffAccessOverlay\').remove()">×</button></div>' +
                '<div style="padding:16px 20px;">' +
                '<div class="form-group"><label>Access Level</label><select id="esAccessRole">' +
                '<option value="attendant"' + (s.access_role === 'attendant' ? ' selected' : '') + '>Attendant / Cashier (Jobs, Payments, Cash Close)</option>' +
                '<option value="manager"' + (s.access_role === 'manager' ? ' selected' : '') + '>Manager (+ Revenue, Exceptions, Audit Log)</option>' +
                '<option value="cleaner"' + (s.access_role === 'cleaner' ? ' selected' : '') + '>Cleaner / Washer (Jobs &amp; Status only)</option>' +
                '</select></div>' +
                '<div class="form-group"><label>' + (s.has_pin ? 'New PIN (leave blank to keep current)' : 'Set Login PIN (4–6 digits)') + '</label>' +
                '<input type="password" id="esPin" inputmode="numeric" maxlength="6" placeholder="4-6 digits" /></div>' +
                '<label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:8px 0 14px;cursor:pointer;">' +
                '<input type="checkbox" id="esEnabled"' + (s.login_enabled ? ' checked' : '') + ' /> Enable staff login</label>' +
                '<button type="button" class="btn btn-primary" style="width:100%;" onclick="saveStaffAccess(\'' + escJsAttr(s.id) + '\')">Save Access</button>' +
                '</div></div>';
            document.body.appendChild(ov);
        }

        function saveStaffAccess(staffId) {
            var access_role = (document.getElementById('esAccessRole') || {}).value || 'attendant';
            var pin = String((document.getElementById('esPin') || {}).value || '').trim();
            var login_enabled = !!(document.getElementById('esEnabled') || {}).checked;
            var payload = { access_role: access_role, login_enabled: login_enabled };
            if (pin) payload.pin = pin;
            fetch(API_URL + '/staff/' + encodeURIComponent(staffId), {
                method: 'PUT',
                headers: getHeaders(),
                body: JSON.stringify(payload)
            }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
            .then(function(res) {
                if (!res.ok) throw new Error((res.d && res.d.error) || 'Failed to update access');
                var ov = document.getElementById('staffAccessOverlay');
                if (ov) ov.remove();
                showToast('Staff access updated', 'success');
                renderStaff();
            }).catch(function(err) {
                showToast(err.message || 'Could not update access', 'error');
            });
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── SERVICE TYPE ────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        function getJobMode(job) {
            return (job && (job.mode || job.service_type)) || 'cleaning';
        }

        function modeLabel(type) {
            if (type === 'laundry') return 'Laundry';
            if (type === 'auto') return 'Auto';
            return 'Cleaning';
        }

        function isValidMode(type) {
            return type === 'cleaning' || type === 'laundry' || type === 'auto';
        }

        function syncServiceTypeUI(type) {
            if (!isValidMode(type)) type = 'cleaning';
            try {
                document.body.classList.remove('mode-cleaning', 'mode-laundry', 'mode-auto');
                document.body.classList.add('mode-' + type);
            } catch (e) {}

            document.querySelectorAll('.service-toggle button').forEach(function(btn) {
                var isMatch = btn.classList.contains(type);
                btn.classList.toggle('active', isMatch);
                btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
            });
            ['modeCleaning', 'modeCleaningOld'].forEach(function(id) {
                var el = document.getElementById(id);
                if (el) {
                    el.classList.toggle('active', type === 'cleaning');
                    el.setAttribute('aria-pressed', type === 'cleaning' ? 'true' : 'false');
                }
            });
            ['modeLaundry', 'modeLaundryOld'].forEach(function(id) {
                var el = document.getElementById(id);
                if (el) {
                    el.classList.toggle('active', type === 'laundry');
                    el.setAttribute('aria-pressed', type === 'laundry' ? 'true' : 'false');
                }
            });
            ['modeAuto', 'modeAutoOld'].forEach(function(id) {
                var el = document.getElementById(id);
                if (el) {
                    el.classList.toggle('active', type === 'auto');
                    el.setAttribute('aria-pressed', type === 'auto' ? 'true' : 'false');
                }
            });
            var label = modeLabel(type);
            var recentEl = document.getElementById('recentJobsTitle');
            var jobsEl = document.getElementById('jobsTitle');
            var invEl = document.getElementById('inventoryTitle');
            if (recentEl) recentEl.innerHTML = '<svg class="icon"><use href="#ic-clipboard"/></svg> Recent ' + label + ' Jobs';
            if (jobsEl) jobsEl.innerHTML = '<svg class="icon"><use href="#ic-clipboard"/></svg> All ' + label + ' Jobs';
            if (invEl) invEl.innerHTML = '<svg class="icon"><use href="#ic-box"/></svg> ' + label + ' Inventory';
        }

        function getActiveServiceType() {
            if (isValidMode(currentServiceType)) return currentServiceType;
            var active = document.querySelector('.service-toggle button.active');
            if (active && active.classList.contains('auto')) return 'auto';
            if (active && active.classList.contains('laundry')) return 'laundry';
            if (active && active.classList.contains('cleaning')) return 'cleaning';
            try {
                var saved = localStorage.getItem('cleancrew_mode');
                if (isValidMode(saved)) return saved;
            } catch (e) {}
            return 'cleaning';
        }

        function setServiceType(type, opts) {
            opts = opts || {};
            if (!isValidMode(type)) type = 'cleaning';
            var prev = currentServiceType;
            currentServiceType = type;
            try { localStorage.setItem('cleancrew_mode', type); } catch (e) {}
            syncServiceTypeUI(type);
            // Rebuild open job form if mode changed while modal is open
            var overlay = document.getElementById('modalOverlay');
            if (overlay && overlay.classList.contains('active') && (modalType === 'job' || modalType === 'editJob')) {
                if (prev !== type && modalType === 'job') {
                    openModal('job');
                }
            }
            if (opts.skipRender) return;
            // Instant UI from cache (mode filter) — do NOT block on network
            try {
                if (typeof renderOverview === 'function') renderOverview(jobsData || [], clientsData || []);
            } catch (e1) {}
            try {
                if (typeof renderJobs === 'function') renderJobs(jobsData || []);
            } catch (e2) {}
            try {
                if (typeof renderInventory === 'function') renderInventory();
            } catch (e3) {}
            // If we never loaded data, fetch now
            if (!jobsData || !jobsData.length) {
                if (typeof renderAll === 'function') renderAll();
            }
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── NAVIGATION ──────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────

        function switchSettingsPanel(id) {
            try {
                if (id === 'billing' && typeof refreshBillingUsagePanel === 'function') refreshBillingUsagePanel();
                if (id === 'billing' && typeof loadPlanUsage === 'function') loadPlanUsage();
                if (id === 'orders' && typeof loadOrderSettingsForm === 'function') loadOrderSettingsForm();
                if (id === 'prices' && typeof loadPriceListForm === 'function') loadPriceListForm();
                if (id === 'prices' && typeof loadAutoPriceListForm === 'function') loadAutoPriceListForm();
                if (id === 'preferences' && typeof refreshPushUI === 'function') refreshPushUI();
                if (typeof bindSettingsDirtyTracking === 'function') bindSettingsDirtyTracking();
            } catch (eSw) {}
            id = id || 'business';
            document.querySelectorAll('.settings-panel').forEach(function(p) {
                p.classList.toggle('active', p.id === 'settingsPanel-' + id);
            });
            document.querySelectorAll('#settingsNav button').forEach(function(b) {
                b.classList.toggle('active', b.getAttribute('data-settings-panel') === id);
            });
            // Public page: load data when opened
            if (id === 'public') {
                try { loadBusinessPage(); } catch (e) {}
            }
            if (id === 'locations' && typeof loadLocations === 'function') {
                try { loadLocations(); } catch (e2) {}
            }
            try { window.scrollTo(0, 0); } catch (e3) {}
        }

        
        // ─── PRICING COACH ───────────────────────────────────────
        var PC_STORAGE = 'cleancrew_pricing_profile';
        var pcState = {
            step: 0,
            service: 'Standard Cleaning',
            bedrooms: 3,
            bathrooms: 2,
            condition: 'normal',
            cleaners: 2,
            hours: 3,
            travelMin: 30,
            labourRate: 1500,
            supplies: 2000,
            transport: 1500,
            overhead: 1000,
            margin: 30,
            result: null
        };

        function defaultPricingProfile() {
            return {
                labourRate: 1500,
                supplies: 2000,
                transport: 1500,
                overhead: 1000,
                margin: 30
            };
        }

        function loadPricingProfile() {
            var d = defaultPricingProfile();
            try {
                var raw = localStorage.getItem(PC_STORAGE);
                if (raw) {
                    var o = JSON.parse(raw);
                    Object.keys(d).forEach(function(k) {
                        if (o[k] != null && !isNaN(Number(o[k]))) d[k] = Number(o[k]);
                    });
                }
            } catch (e) {}
            return d;
        }

        function savePricingProfile(p) {
            try { localStorage.setItem(PC_STORAGE, JSON.stringify(p)); } catch (e) {}
            try {
                var el;
                el = document.getElementById('pcProfLabour'); if (el) el.value = p.labourRate;
                el = document.getElementById('pcProfSupplies'); if (el) el.value = p.supplies;
                el = document.getElementById('pcProfTransport'); if (el) el.value = p.transport;
                el = document.getElementById('pcProfOverhead'); if (el) el.value = p.overhead;
                el = document.getElementById('pcProfMargin'); if (el) el.value = p.margin;
            } catch (e2) {}
        }

        function savePricingProfileFromSettings() {
            var p = {
                labourRate: Number(document.getElementById('pcProfLabour').value) || 1500,
                supplies: Number(document.getElementById('pcProfSupplies').value) || 0,
                transport: Number(document.getElementById('pcProfTransport').value) || 0,
                overhead: Number(document.getElementById('pcProfOverhead').value) || 0,
                margin: Math.min(60, Math.max(5, Number(document.getElementById('pcProfMargin').value) || 30))
            };
            savePricingProfile(p);
            showToast('Pricing defaults saved', 'success');
        }

        function fillPricingProfileSettings() {
            var p = loadPricingProfile();
            var el;
            el = document.getElementById('pcProfLabour'); if (el) el.value = p.labourRate;
            el = document.getElementById('pcProfSupplies'); if (el) el.value = p.supplies;
            el = document.getElementById('pcProfTransport'); if (el) el.value = p.transport;
            el = document.getElementById('pcProfOverhead'); if (el) el.value = p.overhead;
            el = document.getElementById('pcProfMargin'); if (el) el.value = p.margin;
        }

        function pcMoney(n) {
            n = Math.round(Number(n) || 0);
            try {
                if (typeof formatMoney === 'function') return formatMoney(n);
            } catch (e) {}
            return '₦' + n.toLocaleString('en-NG');
        }

        function pcRoundNice(n) {
            n = Math.max(0, Number(n) || 0);
            if (n < 5000) return Math.round(n / 100) * 100;
            if (n < 50000) return Math.round(n / 500) * 500;
            return Math.round(n / 1000) * 1000;
        }

        
        function getInvoiceOptionsFromForm() {
            return {
                logo: !(document.getElementById('invShowLogo') && !document.getElementById('invShowLogo').checked),
                address: !(document.getElementById('invShowAddress') && !document.getElementById('invShowAddress').checked),
                phone: !(document.getElementById('invShowPhone') && !document.getElementById('invShowPhone').checked),
                email: !(document.getElementById('invShowEmail') && !document.getElementById('invShowEmail').checked),
                website: true,
                payment: !(document.getElementById('invShowPayment') && !document.getElementById('invShowPayment').checked),
                terms: !(document.getElementById('invShowTerms') && !document.getElementById('invShowTerms').checked),
                thankyou: !(document.getElementById('invShowThankyou') && !document.getElementById('invShowThankyou').checked)
            };
        }

        function refreshInvoicePreview() {
            var el = document.getElementById('invoiceLivePreview');
            if (!el) return;
            var name = (document.getElementById('settingsBusinessName') && document.getElementById('settingsBusinessName').value) || 'Your Business';
            var tagline = (document.getElementById('settingsInvoiceTagline') && document.getElementById('settingsInvoiceTagline').value) || '';
            var accent = (document.getElementById('settingsInvoiceAccentHex') && document.getElementById('settingsInvoiceAccentHex').value) || '#0f4fa8';
            var tmpl = (document.getElementById('settingsInvoiceTemplate') && document.getElementById('settingsInvoiceTemplate').value) || 'classic';
            var title = (document.getElementById('settingsInvoiceTitle') && document.getElementById('settingsInvoiceTitle').value) || 'INVOICE';
            var opts = getInvoiceOptionsFromForm();
            var phone = (document.getElementById('settingsPhone') && document.getElementById('settingsPhone').value) || '';
            var email = (document.getElementById('settingsEmail') && document.getElementById('settingsEmail').value) || '';
            var addr = (document.getElementById('settingsBusinessAddress') && document.getElementById('settingsBusinessAddress').value) || '';
            var borderTop = tmpl === 'bold' ? '28px solid ' + accent : (tmpl === 'modern' ? 'none' : '3px solid ' + accent);
            var padLeft = tmpl === 'modern' ? '10px' : '0';
            var bar = tmpl === 'modern' ? '4px solid ' + accent : 'none';
            var html = '';
            html += '<div style="border-left:' + bar + ';padding-left:' + padLeft + ';border-top:' + borderTop + ';">';
            if (tmpl === 'bold') html += '<div style="background:' + accent + ';color:#fff;margin:-14px -14px 10px;padding:10px 14px;border-radius:12px 12px 0 0;">';
            html += '<div style="display:flex;justify-content:space-between;gap:8px;">';
            html += '<div><div style="font-weight:800;font-size:13px;color:' + (tmpl === 'bold' ? '#fff' : accent) + ';">' + name.replace(/</g,'') + '</div>';
            if (tagline) html += '<div style="opacity:0.75;margin-top:2px;">' + tagline.replace(/</g,'') + '</div>';
            if (opts.phone && phone) html += '<div style="opacity:0.7;margin-top:2px;">' + phone.replace(/</g,'') + '</div>';
            if (opts.email && email) html += '<div style="opacity:0.7;">' + email.replace(/</g,'') + '</div>';
            html += '</div>';
            html += '<div style="text-align:right;"><div style="font-weight:800;font-size:14px;color:' + (tmpl === 'bold' ? '#fff' : accent) + ';">' + title.replace(/</g,'') + '</div>';
            html += '<div style="opacity:0.75;">#CC-000000</div><div style="opacity:0.75;">Sample preview</div></div></div>';
            if (tmpl === 'bold') html += '</div>';
            html += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;">';
            html += '<div><div style="font-size:9px;font-weight:800;color:' + accent + ';">FROM</div><div style="font-weight:700;">' + name.replace(/</g,'') + '</div>';
            if (opts.address && addr) html += '<div style="opacity:0.7;">' + addr.replace(/</g,'').substring(0,48) + '</div>';
            html += '</div><div><div style="font-size:9px;font-weight:800;color:' + accent + ';">BILL TO</div><div style="font-weight:700;">Sample Client</div><div style="opacity:0.7;">Client address</div></div></div>';
            html += '<div style="margin-top:10px;border-top:1px solid #e2e8f0;padding-top:6px;">';
            html += '<div style="display:flex;justify-content:space-between;font-weight:700;color:#64748b;font-size:9px;"><span>SERVICE</span><span>AMOUNT</span></div>';
            html += '<div style="display:flex;justify-content:space-between;margin-top:4px;"><span>Sample service</span><span>₦45,000</span></div></div>';
            html += '<div style="margin-top:10px;text-align:right;"><span style="background:' + accent + ';color:#fff;padding:4px 10px;border-radius:6px;font-weight:800;">TOTAL DUE  ₦45,000</span></div>';
            if (opts.payment) html += '<div style="margin-top:10px;font-size:10px;opacity:0.75;">Payment information (from your bank details)</div>';
            if (opts.terms) html += '<div style="margin-top:6px;font-size:10px;opacity:0.75;">Terms & conditions</div>';
            if (opts.thankyou) html += '<div style="margin-top:8px;font-style:italic;opacity:0.7;">Thank you for choosing ' + name.replace(/</g,'') + '.</div>';
            html += '</div>';
            el.innerHTML = html;
        }

        function openPricingCoach() {
            var p = loadPricingProfile();
            pcState = {
                step: 0,
                service: (typeof currentMode !== 'undefined' && currentMode === 'laundry') ? 'Wash & fold' : 'Standard Cleaning',
                bedrooms: 3,
                bathrooms: 2,
                condition: 'normal',
                cleaners: 2,
                hours: 3,
                travelMin: 30,
                labourRate: p.labourRate,
                supplies: p.supplies,
                transport: p.transport,
                overhead: p.overhead,
                margin: p.margin,
                unit: 'job',
                visitsPerMonth: 12,
                hoursPerDay: 8,
                result: null
            };
            var ov = document.getElementById('pcOverlay');
            if (ov) {
                ov.classList.add('open');
                ov.setAttribute('aria-hidden', 'false');
            }
            renderPricingCoach();
        }

        function closePricingCoach() {
            var ov = document.getElementById('pcOverlay');
            if (ov) {
                ov.classList.remove('open');
                ov.setAttribute('aria-hidden', 'true');
            }
        }

        function pcSetUnit(u) {
            pcState.unit = u || 'job';
            pcCalculate();
            renderPricingCoach();
        }

        function pcSetStep(s) {

            pcState.step = s;
            renderPricingCoach();
        }

        function pcCollectStep() {
            var s = pcState.step;
            if (s === 0) {
                // chips already set service
            } else if (s === 1) {
                var br = document.getElementById('pcBedrooms');
                var ba = document.getElementById('pcBathrooms');
                if (br) pcState.bedrooms = Math.max(0, Number(br.value) || 0);
                if (ba) pcState.bathrooms = Math.max(0, Number(ba.value) || 0);
            } else if (s === 2) {
                var c = document.getElementById('pcCleaners');
                var h = document.getElementById('pcHours');
                var tr = document.getElementById('pcTravel');
                if (c) pcState.cleaners = Math.max(1, Number(c.value) || 1);
                if (h) pcState.hours = Math.max(0.5, Number(h.value) || 1);
                if (tr) pcState.travelMin = Math.max(0, Number(tr.value) || 0);
            } else if (s === 3) {
                var lr = document.getElementById('pcLabourRate');
                var su = document.getElementById('pcSupplies');
                var tp = document.getElementById('pcTransport');
                var oh = document.getElementById('pcOverhead');
                var mg = document.getElementById('pcMargin');
                if (lr) pcState.labourRate = Math.max(0, Number(lr.value) || 0);
                if (su) pcState.supplies = Math.max(0, Number(su.value) || 0);
                if (tp) pcState.transport = Math.max(0, Number(tp.value) || 0);
                if (oh) pcState.overhead = Math.max(0, Number(oh.value) || 0);
                if (mg) pcState.margin = Math.min(60, Math.max(5, Number(mg.value) || 30));
                savePricingProfile({
                    labourRate: pcState.labourRate,
                    supplies: pcState.supplies,
                    transport: pcState.transport,
                    overhead: pcState.overhead,
                    margin: pcState.margin
                });
            }
        }

        function pcConditionMult() {
            if (pcState.condition === 'light') return 0.85;
            if (pcState.condition === 'heavy') return 1.3;
            return 1;
        }

        function pcUnitLabel(u) {
            u = u || pcState.unit || 'job';
            if (u === 'hour') return 'per hour';
            if (u === 'day') return 'per day';
            if (u === 'month') return 'per month';
            return 'per job';
        }

        function pcCalculate() {
            var mult = pcConditionMult();
            var hoursAdj = pcState.hours * mult;
            var labourHours = pcState.cleaners * hoursAdj;
            var travelHours = (pcState.travelMin / 60) * pcState.cleaners * 0.5;
            var labourCost = (labourHours + travelHours) * pcState.labourRate;
            var supplies = pcState.supplies;
            var transport = pcState.transport;
            var overhead = pcState.overhead;
            var totalCost = labourCost + supplies + transport + overhead;
            var margin = (pcState.margin || 30) / 100;
            if (margin >= 0.9) margin = 0.3;
            // Base = one visit / one job
            var jobRec = totalCost / (1 - margin);
            var jobMin = totalCost / (1 - margin * 0.55);
            var sizeFactor = 1 + Math.max(0, (pcState.bedrooms - 2) * 0.04) + Math.max(0, (pcState.bathrooms - 1) * 0.03);
            jobRec *= sizeFactor;
            jobMin *= sizeFactor;
            var jobPrem = jobRec * 1.15;

            var unit = pcState.unit || 'job';
            var visits = Math.max(1, Number(pcState.visitsPerMonth) || 12);
            var dayHours = Math.max(1, Number(pcState.hoursPerDay) || 8);
            // Full-day cost: scale labour to day length if quoted hours differ
            var dayLabourHours = pcState.cleaners * dayHours * mult;
            var dayTravel = travelHours;
            var dayLabourCost = (dayLabourHours + dayTravel) * pcState.labourRate;
            var dayCost = dayLabourCost + supplies + transport + overhead;
            var dayRec = (dayCost / (1 - margin)) * sizeFactor;
            var dayMin = (dayCost / (1 - margin * 0.55)) * sizeFactor;
            var dayPrem = dayRec * 1.15;

            var recommended, minimum, premium, totalCostShow, profit, unitHint, labourHoursShow, labourCostShow;
            if (unit === 'hour') {
                var hrs = Math.max(0.5, labourHours);
                recommended = jobRec / hrs;
                minimum = jobMin / hrs;
                premium = jobPrem / hrs;
                totalCostShow = totalCost / hrs;
                profit = recommended - totalCostShow;
                labourHoursShow = 1;
                labourCostShow = labourCost / hrs;
                unitHint = 'Based on this job’s labour hours. Quote the client an hourly rate.';
            } else if (unit === 'day') {
                recommended = dayRec;
                minimum = dayMin;
                premium = dayPrem;
                totalCostShow = dayCost;
                profit = recommended - totalCostShow;
                labourHoursShow = dayLabourHours;
                labourCostShow = dayLabourCost;
                unitHint = 'Full team day (~' + dayHours + 'h each). Common for day-rate cleaning crews.';
            } else if (unit === 'month') {
                recommended = jobRec * visits;
                minimum = jobMin * visits;
                premium = jobPrem * visits;
                totalCostShow = totalCost * visits;
                profit = recommended - totalCostShow;
                labourHoursShow = labourHours * visits;
                labourCostShow = labourCost * visits;
                unitHint = visits + ' visits/month × per-visit price. Adjust visits below if needed.';
            } else {
                recommended = jobRec;
                minimum = jobMin;
                premium = jobPrem;
                totalCostShow = totalCost;
                profit = recommended - totalCostShow;
                labourHoursShow = labourHours;
                labourCostShow = labourCost;
                unitHint = 'One visit / one-off job.';
            }

            pcState.result = {
                labourHours: labourHoursShow,
                labourCost: pcRoundNice(labourCostShow),
                supplies: pcRoundNice(unit === 'month' ? supplies * visits : supplies),
                transport: pcRoundNice(unit === 'month' ? transport * visits : transport),
                overhead: pcRoundNice(unit === 'month' ? overhead * visits : overhead),
                totalCost: pcRoundNice(totalCostShow),
                profit: pcRoundNice(profit),
                margin: pcState.margin,
                minimum: pcRoundNice(minimum),
                recommended: pcRoundNice(recommended),
                premium: pcRoundNice(premium),
                service: pcState.service,
                cleaners: pcState.cleaners,
                hours: hoursAdj,
                unit: unit,
                unitLabel: pcUnitLabel(unit),
                unitHint: unitHint,
                visitsPerMonth: visits,
                jobEquivalent: pcRoundNice(jobRec)
            };
            try {
                localStorage.setItem('cleancrew_pc_last', JSON.stringify({
                    price: pcState.result.recommended,
                    service: pcState.service,
                    unit: unit,
                    at: Date.now()
                }));
                var lab = document.getElementById('pcLastLabel');
                if (lab) lab.textContent = 'Last: ' + pcMoney(pcState.result.recommended) + ' ' + pcUnitLabel(unit) + ' · ' + pcState.service;
            } catch (e) {}
            return pcState.result;
        }

        function renderPricingCoach() {
            var body = document.getElementById('pcBody');
            var foot = document.getElementById('pcFoot');
            var dots = document.getElementById('pcStepDots');
            if (!body || !foot) return;
            var step = pcState.step;
            if (dots) {
                var ds = dots.querySelectorAll('.pc-step-dot');
                for (var i = 0; i < ds.length; i++) {
                    ds[i].className = 'pc-step-dot' + (i < step ? ' done' : (i === step ? ' on' : ''));
                }
            }
            var laundry = (typeof currentMode !== 'undefined' && currentMode === 'laundry');
            var html = '';
            if (step === 0) {
                html += '<p class="pc-step-label">Step 1 of 4</p><p class="pc-title">What are you pricing?</p><div class="pc-chips">';
                var services = laundry
                    ? ['Wash & fold', 'Wash & iron', 'Dry clean', 'Duvet / bulky', 'Commercial laundry', 'Other']
                    : ['Standard Cleaning', 'Deep Cleaning', 'Move-in / Move-out', 'Office Cleaning', 'Post-Construction', 'Airbnb / Short-let', 'After-Party / Event', 'Sofa / Upholstery', 'Carpet & Rug', 'Floor Polishing', 'Pressure Washing', 'Water Tank / Pool', 'Fumigation', 'Other'];
                services.forEach(function(s) {
                    html += '<button type="button" class="pc-chip' + (pcState.service === s ? ' selected' : '') + '" onclick="pcState.service=\'' + s.replace(/'/g, "\\'") + '\';renderPricingCoach()">' + s + '</button>';
                });
                html += '</div>';
                if (!laundry) {
                    html += '<p class="pc-step-label" style="margin-top:8px;">Condition</p><div class="pc-cond">';
                    [['light','Light','Quick tidy'],['normal','Normal','Typical home'],['heavy','Heavy','Neglected / deep']].forEach(function(row) {
                        html += '<button type="button" class="' + (pcState.condition === row[0] ? 'selected' : '') + '" onclick="pcState.condition=\'' + row[0] + '\';renderPricingCoach()"><strong>' + row[1] + '</strong><span>' + row[2] + '</span></button>';
                    });
                    html += '</div>';
                }
            } else if (step === 1) {
                html += '<p class="pc-step-label">Step 2 of 4</p><p class="pc-title">' + (laundry ? 'Rough job size' : 'How big is the job?') + '</p>';
                html += '<div class="pc-grid">';
                if (laundry) {
                    html += '<div class="pc-field"><label>Bags / loads (est.)</label><input type="number" id="pcBedrooms" min="1" value="' + (pcState.bedrooms || 2) + '" /></div>';
                    html += '<div class="pc-field"><label>Delicate items (est.)</label><input type="number" id="pcBathrooms" min="0" value="' + (pcState.bathrooms || 0) + '" /></div>';
                } else {
                    html += '<div class="pc-field"><label>Bedrooms</label><input type="number" id="pcBedrooms" min="0" value="' + pcState.bedrooms + '" /></div>';
                    html += '<div class="pc-field"><label>Bathrooms</label><input type="number" id="pcBathrooms" min="0" value="' + pcState.bathrooms + '" /></div>';
                }
                html += '</div>';
                html += '<p style="font-size:12px;color:rgba(255,255,255,0.4);margin-top:12px;">Size gently adjusts the final range — your costs still drive the price.</p>';
            } else if (step === 2) {
                html += '<p class="pc-step-label">Step 3 of 4</p><p class="pc-title">How much work will it take?</p>';
                html += '<div class="pc-grid">';
                html += '<div class="pc-field"><label>Cleaners / staff</label><input type="number" id="pcCleaners" min="1" value="' + pcState.cleaners + '" /></div>';
                html += '<div class="pc-field"><label>Hours each</label><input type="number" id="pcHours" min="0.5" step="0.5" value="' + pcState.hours + '" /></div>';
                html += '<div class="pc-field"><label>Travel (minutes)</label><input type="number" id="pcTravel" min="0" value="' + pcState.travelMin + '" /></div>';
                html += '</div>';
                html += '<p style="font-size:12px;color:rgba(255,255,255,0.4);margin-top:12px;">2 people × 3 hours = <strong style="color:#fde68a;">6 labour hours</strong>. That is what you are really paying for.</p>';
            } else if (step === 3) {
                html += '<p class="pc-step-label">Step 4 of 4</p><p class="pc-title">Your business costs</p>';
                html += '<div class="pc-grid">';
                html += '<div class="pc-field"><label>₦ / hour per cleaner</label><input type="number" id="pcLabourRate" min="0" step="50" value="' + pcState.labourRate + '" /></div>';
                html += '<div class="pc-field"><label>Supplies / job</label><input type="number" id="pcSupplies" min="0" step="50" value="' + pcState.supplies + '" /></div>';
                html += '<div class="pc-field"><label>Transport / job</label><input type="number" id="pcTransport" min="0" step="50" value="' + pcState.transport + '" /></div>';
                html += '<div class="pc-field"><label>Overhead / job</label><input type="number" id="pcOverhead" min="0" step="50" value="' + pcState.overhead + '" /></div>';
                html += '<div class="pc-field"><label>Target margin %</label><input type="number" id="pcMargin" min="5" max="60" value="' + pcState.margin + '" /></div>';
                html += '</div>';
                html += '<p style="font-size:12px;color:rgba(255,255,255,0.4);margin-top:12px;">Saved for next time. Change anytime in Settings → Preferences.</p>';
            } else if (step === 4) {
                var r = pcState.result || pcCalculate();
                html += '<p class="pc-step-label">Quote as</p>';
                html += '<div class="pc-units">';
                [['job','Per job'],['hour','Per hour'],['day','Per day'],['month','Per month']].forEach(function(u) {
                    html += '<button type="button" class="' + (pcState.unit === u[0] ? 'selected' : '') + '" data-pc-unit="' + u[0] + '">' + u[1] + '</button>';
                });

                html += '</div>';
                if (pcState.unit === 'month') {
                    html += '<div class="pc-grid" style="margin-bottom:12px;"><div class="pc-field"><label>Visits / month</label><input type="number" id="pcVisitsMonth" min="1" value="' + (pcState.visitsPerMonth || 12) + '" onchange="pcState.visitsPerMonth=Math.max(1,Number(this.value)||12);pcCalculate();renderPricingCoach()" /></div>';
                    html += '<div class="pc-field"><label>≈ per visit</label><input type="text" readonly value="' + pcMoney(r.jobEquivalent || 0) + '" style="opacity:0.8" /></div></div>';
                }
                if (pcState.unit === 'day') {
                    html += '<div class="pc-field" style="margin-bottom:12px;"><label>Hours in a work day</label><input type="number" id="pcDayHours" min="4" max="12" value="' + (pcState.hoursPerDay || 8) + '" onchange="pcState.hoursPerDay=Math.max(4,Number(this.value)||8);pcCalculate();renderPricingCoach()" /></div>';
                }
                html += '<p class="pc-unit-hint">' + (r.unitHint || '') + '</p>';
                html += '<div class="pc-result-hero">';
                html += '<div class="pc-rec-label">Recommended · ' + (r.unitLabel || 'per job') + '</div>';
                html += '<div class="pc-rec-price">' + pcMoney(r.recommended) + '</div>';
                html += '<div class="pc-rec-sub">Cost ' + pcMoney(r.totalCost) + ' · Keep ~' + pcMoney(r.profit) + ' (' + r.margin + '%)</div>';
                html += '</div>';
                html += '<div class="pc-range">';
                html += '<div class="min"><span>Minimum</span><strong>' + pcMoney(r.minimum) + '</strong></div>';
                html += '<div class="rec"><span>Recommended</span><strong>' + pcMoney(r.recommended) + '</strong></div>';
                html += '<div class="prem"><span>Premium</span><strong>' + pcMoney(r.premium) + '</strong></div>';
                html += '</div>';
                html += '<p class="pc-step-label">How we got this</p>';
                html += '<table class="pc-table"><thead><tr><th>Cost</th><th>Amount</th></tr></thead><tbody>';
                html += '<tr><td>Labour (' + r.labourHours.toFixed(1) + ' hrs)</td><td>' + pcMoney(r.labourCost) + '</td></tr>';
                html += '<tr><td>Supplies</td><td>' + pcMoney(r.supplies) + '</td></tr>';
                html += '<tr><td>Transport</td><td>' + pcMoney(r.transport) + '</td></tr>';
                html += '<tr><td>Overhead share</td><td>' + pcMoney(r.overhead) + '</td></tr>';
                html += '<tr class="total"><td>Recommended price</td><td>' + pcMoney(r.recommended) + '</td></tr>';
                html += '</tbody></table>';
                html += '<div class="pc-why">You are not only charging for time on site. Price must cover people, supplies, transport and the business behind the job — or the work costs you money.</div>';
            }
            body.innerHTML = html;
            try {
                body.querySelectorAll('[data-pc-unit]').forEach(function(btn) {
                    btn.addEventListener('click', function() {
                        pcSetUnit(btn.getAttribute('data-pc-unit'));
                    });
                });
            } catch (eBind) {}

            var fh = '';

            if (step === 0) {
                fh = '<button type="button" class="btn btn-sm btn-ghost" onclick="closePricingCoach()">Close</button>';
                fh += '<button type="button" class="btn btn-sm btn-next" onclick="pcCollectStep();pcSetStep(1)">Continue</button>';
            } else if (step < 4) {
                fh = '<button type="button" class="btn btn-sm btn-ghost" onclick="pcSetStep(' + (step - 1) + ')">Back</button>';
                if (step === 3) {
                    fh += '<button type="button" class="btn btn-sm btn-next" onclick="pcCollectStep();pcCalculate();pcSetStep(4)">See price</button>';
                } else {
                    fh += '<button type="button" class="btn btn-sm btn-next" onclick="pcCollectStep();pcSetStep(' + (step + 1) + ')">Continue</button>';
                }
            } else {
                fh = '<button type="button" class="btn btn-sm btn-ghost" onclick="pcSetStep(3)">Edit costs</button>';
                fh += '<button type="button" class="btn btn-sm btn-use" onclick="usePricingCoachPrice()">Create job at this price</button>';
            }
            foot.innerHTML = fh;
        }

        function usePricingCoachPrice() {
            var r = pcState.result || pcCalculate();
            closePricingCoach();
            try {
                if (typeof openModal === 'function') openModal('job');
            } catch (e) {
                showToast('Open New Job and enter ' + pcMoney(r.recommended), 'success');
                return;
            }
            setTimeout(function() {
                try {
                    var amount = document.getElementById('jobAmount') || document.querySelector('#modalForm input[name="amount"]') || document.getElementById('amount');
                    var service = document.getElementById('jobService') || document.getElementById('service');
                    var notes = document.getElementById('jobNotes') || document.getElementById('notes');
                    var staffCost = document.getElementById('jobStaffCost') || document.getElementById('staff_cost');
                    if (amount) {
                        amount.value = r.recommended;
                        try { amount.dispatchEvent(new Event('input', { bubbles: true })); } catch (e2) {}
                    }
                    if (service) {
                        service.value = r.service;
                        try { service.dispatchEvent(new Event('change', { bubbles: true })); } catch (e3) {}
                    }
                    if (notes) {
                        var line = 'Pricing Coach: ' + pcMoney(r.recommended) + ' ' + (r.unitLabel || 'per job') + ' · ' + r.service + ' · ' + r.cleaners + ' staff · cost ~' + pcMoney(r.totalCost) + ' · margin ' + r.margin + '%';
                        notes.value = (notes.value ? notes.value + '\n' : '') + line;
                    }
                    if (staffCost) staffCost.value = r.labourCost;
                    showToast('Job form filled at ' + pcMoney(r.recommended) + ' ' + (r.unitLabel || ''), 'success');
                } catch (err) {
                    console.error(err);
                    showToast('Price: ' + pcMoney(r.recommended) + ' — enter it on the job form', 'success');
                }
            }, 200);
        }

        (function pcInitLast() {
            try {
                var raw = localStorage.getItem('cleancrew_pc_last');
                if (!raw) return;
                var o = JSON.parse(raw);
                var lab = document.getElementById('pcLastLabel');
                if (lab && o.price) lab.textContent = 'Last: ₦' + Number(o.price).toLocaleString('en-NG') + (o.service ? ' · ' + o.service : '');
            } catch (e) {}
        })();


        function switchTab(tab) {
            try {
                var panels = document.querySelectorAll('.tab-content');
                for (var pi = 0; pi < panels.length; pi++) {
                    var el = panels[pi];
                    el.classList.remove('active');
                    try { el.style.setProperty('display', 'none', 'important'); } catch (e1) { el.style.display = 'none'; }
                    try { el.setAttribute('hidden', 'hidden'); } catch (eH) {}
                }
                var target = document.getElementById('tab-' + tab);
                if (target) {
                    target.classList.add('active');
                    try { target.style.setProperty('display', 'block', 'important'); } catch (e2) { target.style.display = 'block'; }
                    try { target.removeAttribute('hidden'); } catch (eH2) {}
                    try { window.scrollTo(0, 0); } catch (eS) {}
                } else {
                    console.warn('Missing tab panel:', tab);
                    if (typeof showToast === 'function') showToast('Could not open ' + tab, 'error');
                }

                document.querySelectorAll('#sidebarNav button').forEach(function(btn) {
                    btn.classList.toggle('active', btn.getAttribute('data-tab') === tab);
                });
                try { closeSidebar(); } catch (eClose) {}

                if (tab === 'settings') {
                    try { loadInvoiceSettings(); } catch (e) {}
                    try { loadBusinessPage(); } catch (e2) {}
                    try { fillPricingProfileSettings(); } catch (ePc) {}
                }
                if (tab === 'overview') {
                    try { loadBusinessPage(); } catch (e3) {}
                    try { loadWebsiteBookings(); } catch (e4) {}
                    try { refreshFreeJobs(); } catch (e5) {}
                    try { if (jobsData) renderOverview(jobsData, clientsData || []); } catch (e6) {}
                }
                if (tab === 'jobs') {
                    try { if (typeof renderJobs === 'function') renderJobs(jobsData || []); } catch (eJ) { console.error(eJ); }
                }
                if (tab === 'clients') {
                    try { if (typeof renderClients === 'function') renderClients(clientsData || []); } catch (eC) { console.error(eC); }
                }
                if (tab === 'till') {
                    try { if (typeof loadTillTab === 'function') loadTillTab(); } catch (eT) { console.error(eT); }
                }
                if (tab === 'inventory') {
                    try { if (typeof renderInventory === 'function') renderInventory(); } catch (eI) { console.error(eI); }
                }
                if (tab === 'staff') {
                    try { if (typeof renderStaff === 'function') renderStaff(); } catch (eSt) { console.error(eSt); }
                }
                if (tab === 'invoices') {
                    try { if (typeof renderInvoices === 'function') renderInvoices(); } catch (eV) { console.error(eV); }
                }
                if (tab === 'messages') {
                    try { populateMessageRecipients(); } catch (eM) {}
                    try { renderMessageHistory(); } catch (eH) {}
                    try { if (typeof renderMessages === 'function') renderMessages(); } catch (eM2) {}
                }
            } catch (err) {
                console.error('switchTab error', err);
                showToast('Navigation error — refresh the page', 'error');
            }
        }

        function openSidebar() {
            var sb = document.querySelector('.sidebar');
            var bd = document.querySelector('.sidebar-backdrop');
            if (sb) sb.classList.add('open');
            if (bd) bd.classList.add('show');
        }
        function toggleSidebar() {
            var sb = document.getElementById('sidebar');
            var bd = document.getElementById('sidebarBackdrop');
            if (!sb) return;
            sb.classList.toggle('open');
            if (bd) bd.classList.toggle('show', sb.classList.contains('open'));
        }
        function closeSidebar() {
            var sb = document.getElementById('sidebar');
            var bd = document.getElementById('sidebarBackdrop');
            if (sb) sb.classList.remove('open');
            if (bd) bd.classList.remove('show');
        }

        function goToPlans(e) {
            if (e && e.preventDefault) e.preventDefault();
            switchTab('overview');
            setTimeout(function() {
                var el = document.getElementById('creditsSection');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── API FUNCTIONS ────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        function fetchJsonWithTimeout(path, ms) {
            ms = ms || 20000;
            var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            var timer = setTimeout(function() {
                try { if (ctrl) ctrl.abort(); } catch (e) {}
            }, ms);
            var opts = { method: 'GET' };
            if (ctrl) opts.signal = ctrl.signal;
            return apiFetch(path, opts)
                .then(function(res) {
                    clearTimeout(timer);
                    if (!res.ok) {
                        if (res.status === 401) return parseApiError(res);
                        throw new Error('Request failed (' + res.status + ') ' + path);
                    }
                    return res.json();
                })
                .catch(function(err) {
                    clearTimeout(timer);
                    throw err;
                });
        }

        function getJobs() {
            return fetchJsonWithTimeout('/jobs', 20000);
        }

        function getClients() {
            return fetchJsonWithTimeout('/clients', 20000);
        }

        function getStaff() {
            return apiFetch('/staff').then(function(res) {
                if (!res.ok) {
                    if (res.status === 401) return parseApiError(res);
                    throw new Error('Failed to fetch staff');
                }
                return res.json();
            });
        }

        function getInvoices() {
            return apiFetch('/invoices').then(function(res) {
                if (!res.ok) {
                    if (res.status === 401) return parseApiError(res);
                    throw new Error('Failed to fetch invoices');
                }
                return res.json();
            });
        }

        function getInventory() {
            return apiFetch('/inventory').then(function(res) {
                if (!res.ok) {
                    if (res.status === 401) return parseApiError(res);
                    throw new Error('Failed to fetch inventory');
                }
                return res.json();
            });
        }

        function parseApiError(res) {
            if (res && res.status === 401) {
                forceReLogin('Your session has expired. Please log in again to continue.');
                var e401 = new Error('Session expired');
                e401.status = 401;
                return Promise.reject(e401);
            }
            return res.json().then(function(data) {
                var msg = (data && data.error) || ('Request failed (' + res.status + ')');
                var err = new Error(msg);
                err.code = data && data.code;
                err.status = res.status;
                throw err;
            }).catch(function(e) {
                if (e.status) throw e;
                throw new Error('Request failed (' + res.status + ')');
            });
        }

        function createJob(job) {
            var cleanPhone = (job.phone && !/^(n\/a|na|none|-)$/i.test(String(job.phone).trim())) ? String(job.phone).trim() : null;
            var payload = {
                client: job.client,
                phone: cleanPhone,
                service: job.service || 'Service',
                amount: Number(job.amount) || 0,
                date: job.date,
                status: job.status || 'pending',
                notes: job.notes || null,
                mode: job.mode || currentServiceType || 'cleaning',
                items: Array.isArray(job.items) ? job.items : [],
                staff_assignments: job.staff_assignments || []
            };
            if (job.rooms) payload.rooms = job.rooms;
            if (job.property_size) payload.property_size = job.property_size;
            if (job.location_id) payload.location_id = job.location_id;
            if (job.location) payload.location = job.location;
            if (job.vehicle_plate) payload.vehicle_plate = job.vehicle_plate;
            if (job.vehicle_type) payload.vehicle_type = job.vehicle_type;
            if (job.vehicle_make) payload.vehicle_make = job.vehicle_make;
            if (job.vehicle_colour) payload.vehicle_colour = job.vehicle_colour;
            if (job.service_location) payload.service_location = job.service_location;
            if (job.subtotal != null) payload.subtotal = job.subtotal;
            if (job.turnaround) payload.turnaround = job.turnaround;
            if (job.discount_type !== undefined) payload.discount_type = job.discount_type;
            if (job.discount_value != null) payload.discount_value = job.discount_value;
            if (job.pin_token) payload.pin_token = job.pin_token;
            if (job.owner_pin) payload.owner_pin = job.owner_pin;
            if (Array.isArray(job.before_photos) && job.before_photos.length) payload.before_photos = job.before_photos;
            if (Array.isArray(job.after_photos) && job.after_photos.length) payload.after_photos = job.after_photos;
            if (Array.isArray(job.tool_checklist) && job.tool_checklist.length) payload.tool_checklist = job.tool_checklist;

            return apiFetch('/jobs', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                })
                .then(function(res) {
                    if (!res.ok) {
                        return res.json().catch(function() { return {}; }).then(function(body) {
                            var err = new Error((body && body.error) || ('Failed to save job (' + res.status + ')'));
                            err.code = body && body.code;
                            err.status = res.status;
                            throw err;
                        });
                    }
                    return res.json();
                });
        }

        function createClient(client) {
            return apiFetch('/clients', {
                    method: 'POST',
                    body: JSON.stringify(client)
                })
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    return res.json();
                });
        }


        function normalizeClientPhoneKey(phone) {
            var raw = String(phone || '').trim();
            if (!raw || /^(n\/a|na|none|-)$/i.test(raw)) return '';
            var digits = raw.replace(/\D/g, '');
            if (!digits) return '';
            if (digits.indexOf('00') === 0) digits = digits.substring(2);
            if (digits.charAt(0) === '0' && digits.length === 11) {
                digits = '234' + digits.substring(1);
            } else if (digits.length === 10 && /^[789]/.test(digits)) {
                digits = '234' + digits;
            }
            return digits;
        }

        function attachClientAutocomplete(nameInputId, phoneInputId, locationInputId) {
            var nameEl = document.getElementById(nameInputId);
            if (!nameEl) return;
            if ((!Array.isArray(clientsData) || clientsData.length === 0) && typeof getClients === 'function') {
                getClients().then(function(c) { if (Array.isArray(c)) clientsData = c; }).catch(function() {});
            }
            var wrap = nameEl.parentElement;
            if (!wrap) return;
            wrap.classList.add('client-ac-wrap');
            var oldList = wrap.querySelector('.client-ac-list');
            if (oldList) oldList.remove();

            var listEl = document.createElement('div');
            listEl.className = 'client-ac-list';
            listEl.setAttribute('role', 'listbox');
            wrap.appendChild(listEl);

            function closeList() {
                listEl.classList.remove('open');
                listEl.innerHTML = '';
            }

            function selectClient(c) {
                nameEl.value = c.name || '';
                var phoneEl = phoneInputId ? document.getElementById(phoneInputId) : null;
                if (phoneEl) {
                    var cleanPhone = (c.phone && !/^(n\/a|na|none)$/i.test(String(c.phone).trim())) ? String(c.phone).trim() : '';
                    phoneEl.value = cleanPhone;
                }
                var locEl = locationInputId ? document.getElementById(locationInputId) : null;
                if (locEl && c.location && !String(locEl.value || '').trim()) {
                    locEl.value = String(c.location).trim();
                }
                closeList();
            }

            function renderMatches() {
                var q = String(nameEl.value || '').trim().toLowerCase();
                if (!q) { closeList(); return; }
                var list = Array.isArray(clientsData) ? clientsData : [];
                var qDigits = q.replace(/\D/g, '');
                var matches = list.filter(function(c) {
                    var n = String(c.name || '').toLowerCase();
                    var p = String(c.phone || '').toLowerCase();
                    var pNorm = normalizeClientPhoneKey(c.phone);
                    if (n.indexOf(q) !== -1) return true;
                    if (p && !/^(n\/a|na|none)$/.test(p) && p.indexOf(q) !== -1) return true;
                    if (qDigits && pNorm && pNorm.indexOf(qDigits) !== -1) return true;
                    return false;
                }).sort(function(a, b) {
                    var an = String(a.name || '').toLowerCase();
                    var bn = String(b.name || '').toLowerCase();
                    var as = an.indexOf(q) === 0 ? 0 : 1;
                    var bs = bn.indexOf(q) === 0 ? 0 : 1;
                    return as - bs || an.localeCompare(bn);
                }).slice(0, 8);

                if (!matches.length) { closeList(); return; }
                listEl.innerHTML = '';
                matches.forEach(function(c) {
                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'client-ac-item';
                    var title = document.createElement('span');
                    title.className = 'client-ac-name';
                    title.textContent = c.name || 'Unnamed';
                    var meta = document.createElement('span');
                    meta.className = 'client-ac-meta';
                    var parts = [];
                    if (c.phone && !/^(n\/a|na|none)$/i.test(String(c.phone).trim())) parts.push(c.phone);
                    else parts.push('No phone');
                    if (c.location) parts.push(c.location);
                    meta.textContent = parts.join(' · ');
                    btn.appendChild(title);
                    btn.appendChild(meta);
                    btn.addEventListener('pointerdown', function(ev) {
                        ev.preventDefault();
                        selectClient(c);
                    });
                    listEl.appendChild(btn);
                });
                listEl.classList.add('open');
            }

            if (nameEl.dataset.acBound !== '1') {
                nameEl.dataset.acBound = '1';
                nameEl.setAttribute('autocomplete', 'off');
                nameEl.addEventListener('input', renderMatches);
                nameEl.addEventListener('focus', function() {
                    if (String(nameEl.value || '').trim()) renderMatches();
                });
                nameEl.addEventListener('blur', function() {
                    setTimeout(closeList, 160);
                });
            }
        }

        function upsertClientFromJobFields(name, phone, location) {
            name = (name || '').trim();
            if (!name) return Promise.resolve();
            phone = (phone || '').trim();
            if (/^(n\/a|na|none|-)$/i.test(phone)) phone = '';
            var phoneKey = normalizeClientPhoneKey(phone);
            location = (location || '').trim();
            // Phone number is the unique identifier so clients sharing a name are never merged.
            return getClients().then(function(clients) {
                clients = clients || [];
                var found = null;
                if (phoneKey) {
                    found = clients.find(function(c) {
                        var ck = normalizeClientPhoneKey(c.phone);
                        return (ck && ck === phoneKey) || String(c.phone || '').trim() === phone;
                    });
                } else {
                    // Only match by name when neither record has a phone number
                    found = clients.find(function(c) {
                        return !normalizeClientPhoneKey(c.phone) &&
                            String(c.name || '').trim().toLowerCase() === name.toLowerCase();
                    });
                }
                if (found) {
                    var hasLoc = found.location && String(found.location).trim();
                    if (location && !hasLoc && found.id) {
                        return apiFetch('/clients/' + encodeURIComponent(found.id), {
                            method: 'PUT',
                            body: JSON.stringify({ location: location })
                        }).then(function(res) {
                            if (!res.ok) return found;
                            return res.json().catch(function() { return found; });
                        }).catch(function() { return found; });
                    }
                    return found;
                }
                return createClient({
                    name: name,
                    phone: phone || null,
                    email: '',
                    location: location || '',
                    notes: ''
                }).then(function(created) {
                    if (created && Array.isArray(clientsData)) clientsData.unshift(created);
                    return created;
                }).catch(function(e) {
                    console.warn('Auto client create skipped:', e && e.message);
                });
            }).catch(function() {});
        }

        function createStaff(staff) {
            return fetch(API_URL + '/staff', {
                    method: 'POST',
                    headers: getHeaders(),
                    body: JSON.stringify(staff)
                })
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    return res.json();
                });
        }

        function createInvoice(invoice) {
            return fetch(API_URL + '/invoices', {
                    method: 'POST',
                    headers: getHeaders(),
                    body: JSON.stringify(invoice)
                })
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    return res.json();
                });
        }

        function updateInvoice(id, data) {
            return fetch(API_URL + '/invoices/' + id, {
                    method: 'PUT',
                    headers: getHeaders(),
                    body: JSON.stringify(data)
                })
                .then(function(res) {
                    return res.json().then(function(body) {
                        if (!res.ok) {
                            throw new Error((body && body.error) || 'Failed to update invoice');
                        }
                        return body;
                    });
                });
        }


        function deriveInvoiceStatus(amountDue, amountPaid) {
            var due = parseFloat(amountDue) || 0;
            var paid = parseFloat(amountPaid) || 0;
            if (paid <= 0) return 'unpaid';
            if (paid >= due) return 'paid';
            return 'partial';
        }

        function createInventoryItem(item) {
            var payload = {
                name: item.name,
                category: item.category || 'cleaning',
                quantity: item.quantity,
                min_stock: item.min_stock,
                unit: item.unit,
                notes: item.notes
            };
            // Only send location_id if user actually set a branch (column may not exist yet)
            if (item.location_id) payload.location_id = item.location_id;
            if (item.photo_url) payload.photo_url = item.photo_url;
            Object.keys(payload).forEach(function(k) {
                if (payload[k] === undefined || payload[k] === null || payload[k] === '') delete payload[k];
            });
            payload.name = item.name;
            payload.quantity = item.quantity;
            return apiFetch('/inventory', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                })
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    return res.json();
                });
        }

        function updateJob(id, data) {
            return fetch(API_URL + '/jobs/' + id, {
                    method: 'PUT',
                    headers: getHeaders(),
                    body: JSON.stringify(data)
                })
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    return res.json();
                });
        }

        function updateInventoryItem(id, data) {
            return fetch(API_URL + '/inventory/' + id, {
                    method: 'PUT',
                    headers: getHeaders(),
                    body: JSON.stringify(data)
                })
                .then(function(res) {
                    if (!res.ok) throw new Error('Failed to update inventory item');
                    return res.json();
                });
        }

        function deleteJob(id) {
            return fetch(API_URL + '/jobs/' + id, {
                    method: 'DELETE',
                    headers: getHeaders()
                })
                .then(function(res) {
                    if (!res.ok) throw new Error('Failed to delete job');
                    return res.json();
                });
        }

        function updateClient(id, data) {
            return fetch(API_URL + '/clients/' + id, {
                    method: 'PUT',
                    headers: getHeaders(),
                    body: JSON.stringify(data)
                })
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    return res.json();
                });
        }

        function deleteClient(id) {
            return fetch(API_URL + '/clients/' + id, {
                    method: 'DELETE',
                    headers: getHeaders()
                })
                .then(function(res) {
                    if (!res.ok) throw new Error('Failed to delete client');
                    return res.json();
                });
        }

        function deleteInventoryItem(id) {
            return fetch(API_URL + '/inventory/' + id, {
                    method: 'DELETE',
                    headers: getHeaders()
                })
                .then(function(res) {
                    if (!res.ok) throw new Error('Failed to delete inventory item');
                    return res.json();
                });
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── REVENUE LOCK (Server-Side Sync) ─────────────────────
        // ─── ──────────────────────────────────────────────────────

        function applyRevenueDisplay() {
            var el = document.getElementById('ovRevenue');
            var card = document.getElementById('revenueStatCard');
            var btn = document.getElementById('unlockRevenueBtn');
            if (el) {
                if (!hasOwnerPin) {
                    el.textContent = formatMoney(realRevenueValue || 0);
                    if (card) card.classList.remove('revenue-locked');
                    if (btn) {
                        btn.style.display = 'inline-flex';
                        btn.textContent = 'Set PIN to lock';
                    }
                } else if (revenueUnlocked) {
                    el.textContent = formatMoney(realRevenueValue || 0);
                    if (card) card.classList.remove('revenue-locked');
                    if (btn) {
                        btn.style.display = 'inline-flex';
                        btn.textContent = '🔒 Lock revenue';
                    }
                } else {
                    el.textContent = '₦••••';
                    if (card) card.classList.add('revenue-locked');
                    if (btn) {
                        btn.style.display = 'inline-flex';
                        btn.textContent = '🔓 Unlock with PIN';
                    }
                }
            }
            if (typeof renderProfitReport === 'function') {
                renderProfitReport(typeof jobsData !== 'undefined' ? jobsData : []);
            }
            if (typeof refreshControlsDashboard === 'function') {
                refreshControlsDashboard();
            }
        }

        async function initRevenueLock() {
            try {
                const res = await fetch(`${API_URL}/revenue/lock-status`, { headers: getHeaders() });
                const data = await res.json();
                hasOwnerPin = data.has_pin || false;
                revenueLocked = data.locked !== undefined ? data.locked : true;
                revenueUnlocked = !revenueLocked;
                if (!hasOwnerPin) {
                    revenueUnlocked = true;
                    if (typeof renderProfitReport === 'function') renderProfitReport(jobsData || []);
                }
                applyRevenueDisplay();
            } catch (e) {
                console.error('Failed to get revenue lock status:', e);
                hasOwnerPin = true;
                revenueUnlocked = false;
                applyRevenueDisplay();
            }
        }

        async function lockRevenue() {
            try {
                const res = await fetch(`${API_URL}/revenue/lock`, {
                    method: 'POST',
                    headers: getHeaders(),
                    body: JSON.stringify({ lock: true })
                });
                const data = await res.json();
                if (data.locked !== undefined) {
                    revenueUnlocked = false;
                    revenueLocked = true;
                    applyRevenueDisplay();
                    showToast('🔒 Revenue locked on all devices', 'success');
                } else {
                    showToast('Failed to lock revenue', 'error');
                }
            } catch (e) {
                showToast('Failed to lock revenue', 'error');
            }
        }

        function promptUnlockRevenue() {
            if (!hasOwnerPin) {
                var pin = prompt('Set a 4–6 digit owner PIN to lock revenue on all devices:');
                if (!pin) return;
                if (!/^\d{4,6}$/.test(pin)) {
                    showToast('PIN must be 4–6 digits', 'error');
                    return;
                }
                fetch(API_URL + '/owner-pin/set', {
                    method: 'POST',
                    headers: getHeaders(),
                    body: JSON.stringify({ pin: pin })
                }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
                    .then(function(res) {
                        if (!res.ok) {
                            var msg = (res.d && res.d.error) || 'Could not set PIN';
                            showToast(msg, 'error');
                            return;
                        }
                        hasOwnerPin = true;
                        revenueUnlocked = false;
                        applyRevenueDisplay();
                        showToast('🔒 Revenue locked on all devices. Unlock with PIN when needed.', 'success');
                    }).catch(function() { showToast('Could not set PIN — is the API live?', 'error'); });
                return;
            }
            if (revenueUnlocked) {
                lockRevenue();
                return;
            }
            var pin = prompt('Enter owner PIN to view revenue:');
            if (pin == null) return;
            fetch(API_URL + '/owner-pin/verify', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ pin: pin })
            }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
                .then(function(res) {
                    if (!res.ok) { showToast((res.d && res.d.error) || 'Incorrect PIN', 'error'); return; }
                    revenueUnlocked = true;
                    applyRevenueDisplay();
                    showToast('🔓 Revenue unlocked for this session', 'success');
                }).catch(function() { showToast('Could not verify PIN', 'error'); });
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── INVOICE SETTINGS ─────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────



        function timeOfDayGreeting() {
            var h = new Date().getHours();
            if (h < 12) return 'Good morning';
            if (h < 17) return 'Good afternoon';
            return 'Good evening';
        }

        function updateDashGreeting(businessName) {
            var title = document.getElementById('dashGreetingTitle');
            var sub = document.getElementById('dashGreetingSub');
            if (!title) return;
            var name = (businessName || '').trim();
            if (!name) {
                try { name = localStorage.getItem('cleancrew_business_name') || ''; } catch (e) {}
            }
            name = (name || '').trim();
            var hello = timeOfDayGreeting();
            if (name) {
                title.textContent = hello + ', ' + name;
                sub.textContent = "Here's what's happening with your business today.";
            } else {
                title.textContent = hello;
                sub.innerHTML = 'Set your business name in <button type="button" class="linkish" onclick="switchTab(\'settings\')">Settings</button> to personalise this.';
            }
        }


        // ─── LOCATIONS ───────────────────────────────────────────
        var locationsData = [];
        var currentLocationFilter = 'all';
        var editingLocationId = null;

        function getLocations() {
            return apiFetch('/locations').then(function(res) {
                if (!res.ok) throw new Error('Failed to load locations');
                return res.json();
            });
        }

        function loadLocations() {
            return getLocations()
                .then(function(rows) {
                    locationsData = rows || [];
                    syncLocationSelects();
                    renderLocationsList();
                    return locationsData;
                })
                .catch(function(e) {
                    console.warn('locations', e);
                    locationsData = [];
                    var list = document.getElementById('locationsList');
                    if (list) list.innerHTML = '<p style="color:var(--slate);font-size:13px;">Add your branches here (optional).</p>';
                    return [];
                });
        }

        function syncLocationSelects() {
            var opts = '<option value="all">All locations</option>';
            locationsData.forEach(function(loc) {
                opts += '<option value="' + loc.id + '">' + (loc.name || 'Location') +
                    (loc.is_default ? ' (default)' : '') + '</option>';
            });
            ['locationFilter', 'overviewLocationFilter'].forEach(function(id) {
                var el = document.getElementById(id);
                if (!el) return;
                var prev = el.value || currentLocationFilter || 'all';
                el.innerHTML = opts;
                if ([].some.call(el.options, function(o) { return o.value === prev; })) el.value = prev;
                else el.value = 'all';
            });
            var row = document.getElementById('overviewLocRow');
            if (row) row.hidden = !locationsData.length;
        }

        function locationOptionsHtml(selectedId) {
            var html = '<option value="">No location</option>';
            var def = null;
            locationsData.forEach(function(loc) {
                if (loc.is_default) def = loc.id;
            });
            var sel = selectedId || def || '';
            locationsData.forEach(function(loc) {
                html += '<option value="' + loc.id + '"' + (String(loc.id) === String(sel) ? ' selected' : '') + '>' +
                    (loc.name || 'Location') + '</option>';
            });
            return html;
        }

        function locationNameById(id) {
            if (!id) return '';
            var loc = locationsData.find(function(l) { return String(l.id) === String(id); });
            return loc ? (loc.name || '') : '';
        }

        function jobMatchesLocationFilter(job) {
            if (!currentLocationFilter || currentLocationFilter === 'all') return true;
            return String((job && job.location_id) || '') === String(currentLocationFilter);
        }

        function invMatchesLocationFilter(item) {
            if (!currentLocationFilter || currentLocationFilter === 'all') return true;
            return String((item && item.location_id) || '') === String(currentLocationFilter);
        }

        function matchesJobContext(job) {
            var modeOk = typeof getJobMode === 'function' ? getJobMode(job) === currentServiceType : true;
            return modeOk && jobMatchesLocationFilter(job);
        }

        function onLocationFilterChange(val) {
            if (val == null) {
                var el = document.getElementById('locationFilter') || document.getElementById('overviewLocationFilter');
                val = el ? el.value : 'all';
            }
            currentLocationFilter = val || 'all';
            ['locationFilter', 'overviewLocationFilter'].forEach(function(id) {
                var el = document.getElementById(id);
                if (el) el.value = currentLocationFilter;
            });
            try { localStorage.setItem('cleancrew_location_filter', currentLocationFilter); } catch (e) {}
            if (typeof renderJobs === 'function') renderJobs();
            if (typeof renderInventory === 'function') renderInventory();
            if (typeof renderAll === 'function') renderAll();
        }

        function renderLocationsList() {
            var list = document.getElementById('locationsList');
            if (!list) return;
            if (!locationsData.length) {
                list.innerHTML = '<p style="color:var(--slate);font-size:13px;">No locations yet. Add a branch if you operate more than one place.</p>';
                return;
            }
            list.innerHTML = locationsData.map(function(loc) {
                return '<div class="loc-list-item" data-id="' + loc.id + '">' +
                    '<div><strong>' + (loc.name || '') + '</strong>' +
                    (loc.is_default ? '<span class="loc-badge">Default</span>' : '') +
                    (loc.address ? '<div style="color:var(--slate);font-size:12px;margin-top:2px;">' + loc.address + '</div>' : '') +
                    (loc.phone ? '<div style="color:var(--slate);font-size:12px;">' + loc.phone + '</div>' : '') +
                    '</div>' +
                    '<div style="display:flex;gap:6px;">' +
                    '<button type="button" class="btn btn-outline btn-sm" onclick="editLocation(\'' + loc.id + '\')">Edit</button>' +
                    '<button type="button" class="btn btn-danger btn-sm" onclick="deleteLocation(\'' + loc.id + '\')">Delete</button>' +
                    '</div></div>';
            }).join('');
        }

        function openLocationForm(id) {
            editingLocationId = id || null;
            var form = document.getElementById('locationForm');
            if (form) form.hidden = false;
            var loc = id ? locationsData.find(function(l) { return String(l.id) === String(id); }) : null;
            var n = document.getElementById('locName');
            var ph = document.getElementById('locPhone');
            var ad = document.getElementById('locAddress');
            var def = document.getElementById('locDefault');
            if (n) n.value = loc ? (loc.name || '') : '';
            if (ph) ph.value = loc ? (loc.phone || '') : '';
            if (ad) ad.value = loc ? (loc.address || '') : '';
            if (def) def.checked = loc ? !!loc.is_default : locationsData.length === 0;
        }

        function closeLocationForm() {
            editingLocationId = null;
            var form = document.getElementById('locationForm');
            if (form) form.hidden = true;
        }

        function editLocation(id) { openLocationForm(id); }

        function saveLocationForm() {
            var nameEl = document.getElementById('locName');
            var name = nameEl ? nameEl.value.trim() : '';
            if (!name) { showToast('Location name is required', 'error'); return; }
            var payload = {
                name: name,
                phone: (document.getElementById('locPhone') && document.getElementById('locPhone').value || '').trim(),
                address: (document.getElementById('locAddress') && document.getElementById('locAddress').value || '').trim(),
                is_default: !!(document.getElementById('locDefault') && document.getElementById('locDefault').checked)
            };
            var url = API_URL + '/locations';
            var method = 'POST';
            if (editingLocationId) {
                url += '/' + editingLocationId;
                method = 'PUT';
            }
            fetch(url, { method: method, headers: getHeaders(), body: JSON.stringify(payload) })
                .then(function(res) {
                    return res.json().then(function(body) {
                        if (!res.ok) throw new Error((body && body.error) || 'Failed to save location');
                        return body;
                    });
                })
                .then(function() {
                    showToast('Location saved', 'success');
                    closeLocationForm();
                    return loadLocations();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Failed to save location', 'error');
                });
        }

        function deleteLocation(id) {
            if (!confirm('Remove this location? Existing jobs stay; they will just have no branch tag.')) return;
            fetch(API_URL + '/locations/' + id, { method: 'DELETE', headers: getHeaders() })
                .then(function(res) {
                    if (!res.ok) throw new Error('Failed to delete');
                    showToast('Location removed', 'success');
                    return loadLocations();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Failed to delete location', 'error');
                });
        }

        function applyBusinessProfile(name, logoUrl) {
            name = (name || '').trim();
            logoUrl = (logoUrl != null ? String(logoUrl) : '').trim();
            var el = document.getElementById('sidebarBusinessName');
            var hint = document.getElementById('sidebarNameHint');
            if (el) {
                el.textContent = name || 'Your business';
                el.classList.toggle('is-placeholder', !name);
            }
            if (hint) hint.style.display = name ? 'none' : '';
            updateDashGreeting(name);

            var img = document.getElementById('sidebarLogo');
            var wrap = document.getElementById('sidebarLogoWrap');
            var fb = document.getElementById('sidebarLogoFallback');
            if (img && wrap) {
                if (logoUrl) {
                    img.onload = function() {
                        img.style.display = 'block';
                        wrap.classList.add('has-logo');
                        if (fb) fb.style.display = 'none';
                    };
                    img.onerror = function() {
                        console.warn('Logo failed to load');
                        img.style.display = 'none';
                        wrap.classList.remove('has-logo');
                        if (fb) fb.style.display = '';
                    };
                    img.removeAttribute('hidden');
                    img.src = logoUrl;
                    img.style.display = 'block';
                    wrap.classList.add('has-logo');
                    if (fb) fb.style.display = 'none';
                } else {
                    img.removeAttribute('src');
                    img.setAttribute('hidden', '');
                    img.style.display = 'none';
                    wrap.classList.remove('has-logo');
                    if (fb) fb.style.display = '';
                }
            }

            var prev = document.getElementById('settingsLogoPreview');
            var ph = document.getElementById('settingsLogoPlaceholder');
            var hidden = document.getElementById('settingsLogoUrl');
            var clearBtn = document.getElementById('settingsLogoClearBtn');
            if (hidden) hidden.value = logoUrl || '';
            if (prev && ph) {
                if (logoUrl) {
                    prev.src = logoUrl;
                    prev.hidden = false;
                    ph.hidden = true;
                } else {
                    prev.removeAttribute('src');
                    prev.hidden = true;
                    ph.hidden = false;
                }
            }
            if (clearBtn) clearBtn.style.display = logoUrl ? '' : 'none';

            try {
                if (name) localStorage.setItem('cleancrew_business_name', name);
                else localStorage.removeItem('cleancrew_business_name');
                if (logoUrl) localStorage.setItem('cleancrew_business_logo', logoUrl);
                else localStorage.removeItem('cleancrew_business_logo');
            } catch (e) {}
        }

        function clearBusinessLogo() {
            applyBusinessProfile(
                (document.getElementById('settingsBusinessName') || {}).value || '',
                ''
            );
        }


        function setHeroPreview(dataUrl) {
            var prev = document.getElementById('bpHeroPreview');
            var ph = document.getElementById('bpHeroPlaceholder');
            var hidden = document.getElementById('bpHero');
            var clearBtn = document.getElementById('bpHeroClearBtn');
            if (hidden) hidden.value = dataUrl || '';
            if (dataUrl) {
                if (prev) { prev.src = dataUrl; prev.hidden = false; }
                if (ph) ph.style.display = 'none';
                if (clearBtn) clearBtn.style.display = '';
            } else {
                if (prev) { prev.removeAttribute('src'); prev.hidden = true; }
                if (ph) ph.style.display = '';
                if (clearBtn) clearBtn.style.display = 'none';
            }
        }

        function clearHeroPhoto() {
            setHeroPreview('');
            showToast('Hero photo removed — save the page to apply', 'success');
        }

        function compressHeroFile(file) {
            return new Promise(function(resolve, reject) {
                if (!file || !file.type || file.type.indexOf('image/') !== 0) {
                    reject(new Error('Choose a photo'));
                    return;
                }
                if (file.size > 8 * 1024 * 1024) {
                    reject(new Error('Photo must be under 8MB'));
                    return;
                }
                var reader = new FileReader();
                reader.onerror = function() { reject(new Error('Could not read photo')); };
                reader.onload = function() {
                    var image = new Image();
                    image.onload = function() {
                        var maxW = 1200;
                        var w = image.width || 1;
                        var h = image.height || 1;
                        var scale = w > maxW ? maxW / w : 1;
                        var cw = Math.max(1, Math.round(w * scale));
                        var ch = Math.max(1, Math.round(h * scale));
                        var canvas = document.createElement('canvas');
                        canvas.width = cw;
                        canvas.height = ch;
                        var ctx = canvas.getContext('2d');
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, cw, ch);
                        ctx.drawImage(image, 0, 0, cw, ch);
                        var quals = [0.78, 0.65, 0.52, 0.4];
                        var dataUrl = '';
                        for (var i = 0; i < quals.length; i++) {
                            dataUrl = canvas.toDataURL('image/jpeg', quals[i]);
                            if (dataUrl.length <= 700000) break;
                        }
                        if (dataUrl.length > 900000) {
                            // shrink further
                            canvas.width = Math.round(cw * 0.7);
                            canvas.height = Math.round(ch * 0.7);
                            ctx = canvas.getContext('2d');
                            ctx.fillStyle = '#ffffff';
                            ctx.fillRect(0, 0, canvas.width, canvas.height);
                            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
                            dataUrl = canvas.toDataURL('image/jpeg', 0.55);
                        }
                        if (dataUrl.length > 1200000) {
                            reject(new Error('Photo is still too large — try a smaller image'));
                            return;
                        }
                        resolve(dataUrl);
                    };
                    image.onerror = function() { reject(new Error('Invalid image')); };
                    image.src = reader.result;
                };
                reader.readAsDataURL(file);
            });
        }

        function compressLogoFile(file) {
            return new Promise(function(resolve, reject) {
                if (!file || !file.type || file.type.indexOf('image/') !== 0) {
                    reject(new Error('Choose an image file'));
                    return;
                }
                if (file.size > 4 * 1024 * 1024) {
                    reject(new Error('Image must be under 4MB'));
                    return;
                }
                var reader = new FileReader();
                reader.onerror = function() { reject(new Error('Could not read image')); };
                reader.onload = function() {
                    var image = new Image();
                    image.onload = function() {
                        var max = 180;
                        var w = image.width;
                        var h = image.height;
                        var scale = Math.min(1, max / Math.max(w, h));
                        var cw = Math.max(1, Math.round(w * scale));
                        var ch = Math.max(1, Math.round(h * scale));
                        var canvas = document.createElement('canvas');
                        canvas.width = cw;
                        canvas.height = ch;
                        var ctx = canvas.getContext('2d');
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, cw, ch);
                        ctx.drawImage(image, 0, 0, cw, ch);
                        // Always JPEG — jsPDF embeds this reliably on invoices
                        var dataUrl = canvas.toDataURL('image/jpeg', 0.8);
                        if (dataUrl.length > 220000) {
                            dataUrl = canvas.toDataURL('image/jpeg', 0.65);
                        }
                        resolve(dataUrl);
                    };
                    image.onerror = function() { reject(new Error('Invalid image')); };
                    image.src = reader.result;
                };
                reader.readAsDataURL(file);
            });
        }

        document.addEventListener('change', function(e) {
            if (!e.target) return;
            if (e.target.id === 'settingsLogoFile') {
                var file = e.target.files && e.target.files[0];
                if (!file) return;
                compressLogoFile(file)
                    .then(function(dataUrl) {
                        var name = (document.getElementById('settingsBusinessName') || {}).value || '';
                        applyBusinessProfile(name, dataUrl);
                        showToast('Logo ready — tap Save Settings to keep it', 'success');
                    })
                    .catch(function(err) {
                        showToast((err && err.message) || 'Could not use image', 'error');
                    })
                    .finally(function() {
                        e.target.value = '';
                    });
                return;
            }
            if (e.target.id === 'bpHeroFile') {
                var hfile = e.target.files && e.target.files[0];
                if (!hfile) return;
                compressHeroFile(hfile)
                    .then(function(dataUrl) {
                        setHeroPreview(dataUrl);
                        showToast('Photo ready — tap Save public page', 'success');
                    })
                    .catch(function(err) {
                        showToast((err && err.message) || 'Could not use photo', 'error');
                    })
                    .finally(function() {
                        e.target.value = '';
                    });
            }
        });

        try { applyBusinessProfile(localStorage.getItem('cleancrew_business_name') || '', localStorage.getItem('cleancrew_business_logo') || ''); } catch (e) {}

        function loadBusinessPage() {
            return apiFetch('/business-page').then(function(res) {
                return res.json().then(function(body) {
                    if (!res.ok) throw new Error((body && body.error) || 'Could not load business page');
                    return body;
                });
            }).then(function(pg) {
                var set = function(id, v) {
                    var el = document.getElementById(id);
                    if (el) el.value = v != null ? v : '';
                };
                set('bpSlug', pg.slug);
                set('bpName', pg.business_name);
                set('bpTagline', pg.tagline);
                set('bpWhatsapp', pg.whatsapp || pg.phone);
                set('bpServices', pg.services);
                set('bpAreas', pg.areas);
                set('bpAbout', pg.about);
                var pub = document.getElementById('bpPublished');
                if (pub) pub.checked = pg.is_published !== false;
                var book = document.getElementById('bpBooking');
                if (book) book.checked = pg.booking_enabled !== false;
                var col = document.getElementById('bpColor');
                if (col && pg.primary_color) col.value = pg.primary_color;
                var tpl = (pg.template_id || 'modern').toLowerCase();
                document.querySelectorAll('input[name="bpTemplate"]').forEach(function(r){ r.checked = (r.value === tpl); });
                if (typeof setHeroPreview === 'function') {
                    setHeroPreview(pg.hero_image_url || '');
                } else {
                    var hero = document.getElementById('bpHero');
                    if (hero) hero.value = pg.hero_image_url || '';
                }
                var tm = document.getElementById('bpTestimonials');
                if (tm) tm.value = pg.testimonials || '';
                var link = document.getElementById('bpPreviewLink');
                if (link && pg.slug) link.href = 'b.html?s=' + encodeURIComponent(pg.slug);
                var openBtn = document.getElementById('websiteOpenBtn');
                if (openBtn && pg.slug) openBtn.href = 'b.html?s=' + encodeURIComponent(pg.slug);
                var st = document.getElementById('bpStatus');
                if (st && pg.slug) {
                    var trial = '';
                    if (pg.trial_ends_at) {
                        try {
                            var days = Math.ceil((new Date(pg.trial_ends_at) - new Date()) / 86400000);
                            if (days > 0) trial = ' · Website free trial: ' + days + ' days left';
                            else trial = ' · Website trial ended — page still works with CleanCrew branding';
                        } catch (e) {}
                    }
                    st.innerHTML = 'Public URL: <strong>cleancrewapp.com/b.html?s=' + pg.slug + '</strong>' + trial;
                }
                var cardSt = document.getElementById('websiteCardStatus');
                var bar = document.getElementById('websiteProgressBar');
                var lab = document.getElementById('websiteProgressLabel');
                var editBtn = document.getElementById('websiteEditBtn');
                var heading = document.getElementById('websiteCardHeading');
                var score = 0;
                if (pg.business_name) score += 25;
                if (pg.slug) score += 15;
                if (pg.whatsapp || pg.phone) score += 20;
                if (pg.services || (pg.services_json && pg.services_json.length)) score += 20;
                if (pg.is_published !== false) score += 20;
                if (bar) bar.style.width = score + '%';
                if (lab) lab.textContent = score >= 100 ? 'Setup complete' : (score + '% complete');
                if (cardSt) {
                    if (pg.is_published !== false && pg.slug && score >= 80) {
                        cardSt.innerHTML = 'Live at <strong>b.html?s=' + pg.slug + '</strong> — share with customers.';
                        if (editBtn) editBtn.textContent = 'Edit';
                        if (heading) heading.textContent = 'Your booking page';
                        var wcard = document.getElementById('websiteCard');
                        if (wcard) wcard.classList.add('is-compact');
                    } else {
                        cardSt.textContent = "Your page isn't fully ready yet. Add services and publish so customers can book you.";
                        if (editBtn) editBtn.textContent = 'Complete setup';
                        var wcard2 = document.getElementById('websiteCard');
                        if (wcard2) wcard2.classList.remove('is-compact');
                        if (heading) heading.textContent = 'Your booking page';
                    }
                }
                window._businessPage = pg;
                return pg;
            }).catch(function(e) {
                var st = document.getElementById('bpStatus');
                if (st) st.textContent = (e && e.message) || 'Business page not loaded';
            });
        }

        function saveBusinessPage() {
            var name = ((document.getElementById('bpName') || {}).value || '').trim();
            if (!name) {
                showToast('Enter a display name', 'error');
                return;
            }
            var logo = '';
            try { logo = (document.getElementById('settingsLogoUrl') || {}).value || ''; } catch (e) {}
            var logoImg = document.getElementById('settingsLogoPreview') || document.getElementById('sidebarLogo');
            if (!logo && logoImg && logoImg.src && (logoImg.src.indexOf('http') === 0 || logoImg.src.indexOf('data:') === 0)) {
                logo = logoImg.src;
            }
            // Build services_json from lines: "Name | min | max" or plain name
            var servicesText = ((document.getElementById('bpServices') || {}).value || '').trim();
            var servicesJson = servicesText.split(/\n+/).map(function(line) {
                line = line.trim();
                if (!line) return null;
                var parts = line.split('|').map(function(p) { return p.trim(); });
                var item = { name: parts[0] };
                if (parts[1] && !isNaN(Number(parts[1]))) item.price_min = Number(parts[1]);
                if (parts[2] && !isNaN(Number(parts[2]))) item.price_max = Number(parts[2]);
                return item;
            }).filter(Boolean);

            var payload = {
                business_name: name,
                slug: ((document.getElementById('bpSlug') || {}).value || '').trim(),
                tagline: ((document.getElementById('bpTagline') || {}).value || '').trim(),
                whatsapp: ((document.getElementById('bpWhatsapp') || {}).value || '').trim(),
                phone: ((document.getElementById('bpWhatsapp') || {}).value || '').trim(),
                services: servicesText,
                services_json: servicesJson,
                areas: ((document.getElementById('bpAreas') || {}).value || '').trim(),
                about: ((document.getElementById('bpAbout') || {}).value || '').trim(),
                logo_url: logo || null,
                primary_color: ((document.getElementById('bpColor') || {}).value || '#1A6DDB'),
                template_id: (document.querySelector('input[name="bpTemplate"]:checked') || {}).value || 'modern',
                hero_image_url: ((document.getElementById('bpHero') || {}).value || '').trim() || null,
                testimonials: ((document.getElementById('bpTestimonials') || {}).value || '').trim() || null,
                booking_enabled: !!(document.getElementById('bpBooking') && document.getElementById('bpBooking').checked),
                is_published: !!(document.getElementById('bpPublished') && document.getElementById('bpPublished').checked)
            };

            // Guard: huge base64 can fail the request
            if (payload.hero_image_url && payload.hero_image_url.length > 1500000) {
                showToast('Hero photo is too large — choose a smaller image', 'error');
                return;
            }

            fetch(API_URL + '/business-page', {
                method: 'PUT',
                headers: getHeaders(),
                body: JSON.stringify(payload)
            })
                .then(function(res) {
                    return res.json().then(function(body) {
                        if (!res.ok) throw new Error((body && body.error) || 'Save failed');
                        return body;
                    });
                })
                .then(function(pg) {
                    showToast('Public page saved', 'success');
                    if (pg && pg.hero_image_url && typeof setHeroPreview === 'function') {
                        setHeroPreview(pg.hero_image_url);
                    }
                    loadBusinessPage();
                    loadWebsiteBookings();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Could not save page', 'error');
                });
        }

        function loadWebsiteBookings() {
            return apiFetch('/website/bookings').then(function(res) {
                return res.json().then(function(body) {
                    if (!res.ok) throw new Error((body && body.error) || 'Failed');
                    return body;
                });
            }).then(function(list) {
                var box = document.getElementById('websiteBookingsBox');
                var el = document.getElementById('websiteBookingsList');
                if (!el) return;
                list = list || [];
                if (!list.length) {
                    if (box) box.style.display = 'none';
                    el.innerHTML = '';
                    return;
                }
                if (box) box.style.display = 'block';
                el.innerHTML = list.slice(0, 8).map(function(b) {
                    var when = b.booking_date || (b.created_at ? String(b.created_at).slice(0, 10) : '');
                    var converted = b.converted_to_job_id
                        ? '<span class="website-booking-converted">→ Job created</span>'
                        : '<button type="button" class="btn btn-primary btn-sm" onclick="convertWebsiteBooking(\'' + b.id + '\')">Convert to job</button>';
                    return '<div class="website-booking-row">' +
                        '<div class="website-booking-row-inner">' +
                        '<div><strong class="website-booking-name">' + (b.client_name || '') + '</strong> · ' + (b.service_type || '') +
                        '<br><span class="website-booking-meta">' + (b.client_phone || '') +
                        (when ? ' · ' + when : '') + ' · ' + (b.status || 'pending') + '</span></div>' +
                        '<div>' + converted + '</div></div></div>';
                }).join('');
            }).catch(function() {});
        }

        function convertWebsiteBooking(id) {
            fetch(API_URL + '/website/bookings/' + id + '/convert', {
                method: 'POST',
                headers: getHeaders()
            })
                .then(function(res) {
                    return res.json().then(function(body) {
                        if (!res.ok) throw new Error((body && body.error) || 'Convert failed');
                        return body;
                    });
                })
                .then(function() {
                    showToast('Booking converted to job', 'success');
                    loadWebsiteBookings();
                    if (typeof loadJobs === 'function') loadJobs();
                    else if (typeof renderJobs === 'function') {
                        getJobs().then(function(j) { jobsData = j; renderJobs(); }).catch(function() {});
                    }
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Could not convert booking', 'error');
                });
        }


        async function loadInvoiceSettings() {
            try {
                var localName = '';
                var localLogo = '';
                try {
                    localName = localStorage.getItem('cleancrew_business_name') || '';
                    localLogo = localStorage.getItem('cleancrew_business_logo') || '';
                } catch (e0) {}

                const res = await fetch(`${API_URL}/invoice-settings`, { headers: getHeaders() });
                const data = await res.json().catch(function() { return {}; });
                if (!res.ok) {
                    console.warn('invoice-settings load failed', data);
                    applyBusinessProfile(localName, localLogo);
                    return;
                }
                if (data) {
                    var name = data.business_name || localName || '';
                    var logo = data.logo_url || localLogo || '';
                    var set = function(id, val) {
                        var el = document.getElementById(id);
                        if (el) el.value = val || '';
                    };
                    set('settingsBusinessName', name);
                    try {
                        var desc = localStorage.getItem('cleancrew_business_desc') || '';
                        var dEl = document.getElementById('settingsBusinessDesc');
                        if (dEl) dEl.value = desc;
                        var tz = localStorage.getItem('cleancrew_timezone') || 'Africa/Lagos';
                        var tzEl = document.getElementById('settingsTimezone');
                        if (tzEl) tzEl.value = tz;
                        var selBiz = document.getElementById('settingsCountryBiz');
                        if (selBiz) selBiz.value = 'NG';
                        var curLab = document.getElementById('settingsCurrencyLabel');
                        if (curLab) curLab.value = '₦ Nigerian Naira';
                        setTimeout(function() { try { markSettingsClean(); bindSettingsDirtyTracking(); refreshBillingUsagePanel(); } catch (e0) {} }, 300);
                    } catch (eLd) {}
                    set('settingsBusinessAddress', data.business_address);
                    set('settingsPhone', data.phone);
                    set('settingsEmail', data.email);
                    set('settingsBankName', data.bank_name);
                    set('settingsAccountName', data.account_name);
                    set('settingsAccountNumber', data.account_number);
                    set('settingsPaymentWhatsapp', data.payment_whatsapp);
                    set('settingsTerms', data.terms_and_conditions || data.terms || (function(){ try { return localStorage.getItem('cleancrew_service_terms') || ''; } catch(e){ return ''; } })());
                    var accent = data.invoice_accent || data.accent_color || (function(){ try { return localStorage.getItem('cleancrew_invoice_accent') || '#1a6ddb'; } catch(e){ return '#1a6ddb'; } })();
                    var tmpl = data.invoice_template || (function(){ try { return localStorage.getItem('cleancrew_invoice_template') || 'classic'; } catch(e){ return 'classic'; } })();
                    var invTitle = data.invoice_title || (function(){ try { return localStorage.getItem('cleancrew_invoice_title') || ''; } catch(e){ return ''; } })();
                    set('settingsInvoiceAccentHex', accent);
                    try { var cp = document.getElementById('settingsInvoiceAccent'); if (cp) cp.value = accent; } catch(eA) {}
                    try { var sel = document.getElementById('settingsInvoiceTemplate'); if (sel) sel.value = tmpl; } catch(eT) {}
                    set('settingsInvoiceTitle', invTitle);
                    try {
                        var tagEl = document.getElementById('settingsInvoiceTagline');
                        if (tagEl) tagEl.value = data.invoice_tagline || localStorage.getItem('cleancrew_invoice_tagline') || '';
                    } catch (eTag) {}
                    try {
                        var opts = data.invoice_options || {};
                        try { opts = Object.assign(opts, JSON.parse(localStorage.getItem('cleancrew_invoice_options') || '{}')); } catch (eO) {}
                        function setChk(id, key, def) {
                            var el = document.getElementById(id);
                            if (!el) return;
                            var v = opts[key];
                            el.checked = v === undefined ? def : !!v;
                        }
                        setChk('invShowLogo', 'logo', true);
                        setChk('invShowAddress', 'address', true);
                        setChk('invShowPhone', 'phone', true);
                        setChk('invShowEmail', 'email', true);
                        setChk('invShowPayment', 'payment', true);
                        setChk('invShowTerms', 'terms', true);
                        setChk('invShowThankyou', 'thankyou', true);
                    } catch (eOpts) {}
                    try { refreshInvoicePreview(); } catch (ePrev) {}

                    try {
                        var colorPick = document.getElementById('settingsInvoiceAccent');
                        if (colorPick) colorPick.oninput = function() {
                            var hx = document.getElementById('settingsInvoiceAccentHex');
                            if (hx) hx.value = colorPick.value;
                        };
                    } catch(eC) {}

                    applyBusinessProfile(name, logo);
                } else {
                    applyBusinessProfile(localName, localLogo);
                }
            } catch (e) {
                console.error('Failed to load invoice settings:', e);
                try {
                    applyBusinessProfile(
                        localStorage.getItem('cleancrew_business_name') || '',
                        localStorage.getItem('cleancrew_business_logo') || ''
                    );
                } catch (e2) {}
            }
        }

        async function saveInvoiceSettings(e) {
            e.preventDefault();
            const payload = {
                business_name: document.getElementById('settingsBusinessName').value.trim(),
                business_address: document.getElementById('settingsBusinessAddress').value.trim(),
                phone: document.getElementById('settingsPhone').value.trim(),
                email: document.getElementById('settingsEmail').value.trim(),
                bank_name: document.getElementById('settingsBankName').value.trim(),
                account_name: document.getElementById('settingsAccountName').value.trim(),
                account_number: document.getElementById('settingsAccountNumber').value.trim(),
                payment_whatsapp: document.getElementById('settingsPaymentWhatsapp').value.trim(),
                terms_and_conditions: (document.getElementById('settingsTerms') && document.getElementById('settingsTerms').value) || '',
                invoice_accent: (function(){ var h=document.getElementById('settingsInvoiceAccentHex'); var c=document.getElementById('settingsInvoiceAccent'); var v=(h&&h.value)||(c&&c.value)||'#1a6ddb'; return /^#[0-9A-Fa-f]{6}$/.test(v)?v:'#1a6ddb'; })(),
                invoice_template: (document.getElementById('settingsInvoiceTemplate') && document.getElementById('settingsInvoiceTemplate').value) || 'classic',
                invoice_title: (document.getElementById('settingsInvoiceTitle') && document.getElementById('settingsInvoiceTitle').value.trim()) || '',
                invoice_tagline: (document.getElementById('settingsInvoiceTagline') && document.getElementById('settingsInvoiceTagline').value.trim()) || '',
                invoice_options: typeof getInvoiceOptionsFromForm === 'function' ? getInvoiceOptionsFromForm() : {},


                // also keep a local copy so PDF can use terms even if DB column is missing
                logo_url: (document.getElementById('settingsLogoUrl') && document.getElementById('settingsLogoUrl').value) || ''
            };
            try {
                const res = await fetch(`${API_URL}/invoice-settings`, {
                    method: 'POST',
                    headers: getHeaders(),
                    body: JSON.stringify(payload)
                });
                const data = await res.json().catch(function() { return {}; });
                if (res.ok) {
                    var savedLogo = (data && data.logo_url) || payload.logo_url || '';
                    var savedName = (data && data.business_name) || payload.business_name || '';
                    applyBusinessProfile(savedName, savedLogo);
                    try { localStorage.setItem('cleancrew_service_terms', payload.terms_and_conditions || ''); } catch (eL) {}
                    try { localStorage.setItem('cleancrew_invoice_accent', payload.invoice_accent || '#1a6ddb'); } catch (eA) {}
                    try { localStorage.setItem('cleancrew_invoice_template', payload.invoice_template || 'classic'); } catch (eT) {}
                    try { localStorage.setItem('cleancrew_invoice_title', payload.invoice_title || ''); } catch (eI) {}
                    try { localStorage.setItem('cleancrew_invoice_tagline', payload.invoice_tagline || ''); } catch (eTg) {}
                    try { localStorage.setItem('cleancrew_invoice_options', JSON.stringify(payload.invoice_options || {})); } catch (eOp) {}
                    try { refreshInvoicePreview(); } catch (eR) {}
                    showToast('Business profile saved', 'success');
                    try {
                        var tzEl = document.getElementById('settingsTimezone');
                        if (tzEl && tzEl.value) localStorage.setItem('cleancrew_timezone', tzEl.value);
                        var descEl = document.getElementById('settingsBusinessDesc');
                        if (descEl) localStorage.setItem('cleancrew_business_desc', descEl.value || '');
                    } catch (eTz) {}
                    try { markSettingsClean('✓ Changes saved'); } catch (eMs) {}
                } else {
                    var err = (data && data.error) || 'Failed to save settings';
                    if (/logo_url|column/i.test(err)) {
                        err = 'Save failed: run SQL to add logo_url column on invoice_settings, then try again.';
                    }
                    // Keep logo locally even if server rejected
                    applyBusinessProfile(payload.business_name, payload.logo_url);
                    showToast(err, 'error');
                }
            } catch (e) {
                applyBusinessProfile(payload.business_name, payload.logo_url);
                showToast('Failed to save settings — check connection', 'error');
            }
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── INVOICE PDF GENERATION ──────────────────────────────
        // ─── ──────────────────────────────────────────────────────

        async function generateInvoicePDF(id) {
    try {
        showToast('Generating PDF...', '');
        var logoForPdf = '';
        try {
            logoForPdf = (document.getElementById('settingsLogoUrl') && document.getElementById('settingsLogoUrl').value) ||
                localStorage.getItem('cleancrew_business_logo') || '';
        } catch (e0) {}
        var termsForPdf = '';
        try {
            termsForPdf = (document.getElementById('settingsTerms') && document.getElementById('settingsTerms').value) ||
                localStorage.getItem('cleancrew_service_terms') || '';
        } catch (eT) {}
        var accentForPdf = '#1a6ddb';
        var templateForPdf = 'classic';
        var titleForPdf = '';
        try {
            accentForPdf = (document.getElementById('settingsInvoiceAccentHex') && document.getElementById('settingsInvoiceAccentHex').value) ||
                localStorage.getItem('cleancrew_invoice_accent') || '#1a6ddb';
            templateForPdf = (document.getElementById('settingsInvoiceTemplate') && document.getElementById('settingsInvoiceTemplate').value) ||
                localStorage.getItem('cleancrew_invoice_template') || 'classic';
            titleForPdf = (document.getElementById('settingsInvoiceTitle') && document.getElementById('settingsInvoiceTitle').value) ||
                localStorage.getItem('cleancrew_invoice_title') || '';
        } catch (eStyle) {}
        var taglineForPdf = '';
        try {
            taglineForPdf = (document.getElementById('settingsInvoiceTagline') && document.getElementById('settingsInvoiceTagline').value) ||
                localStorage.getItem('cleancrew_invoice_tagline') || '';
        } catch (eTg2) {}
        var optionsForPdf = {};
        try {
            optionsForPdf = typeof getInvoiceOptionsFromForm === 'function' ? getInvoiceOptionsFromForm() : JSON.parse(localStorage.getItem('cleancrew_invoice_options') || '{}');
        } catch (eOp2) {}
        const res = await fetch(API_URL + '/invoices/' + id + '/generate-pdf', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({
                logo_url: logoForPdf,
                terms_and_conditions: termsForPdf,
                invoice_accent: accentForPdf,
                invoice_template: templateForPdf,
                invoice_title: titleForPdf,
                invoice_tagline: taglineForPdf,
                invoice_options: optionsForPdf
            })
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/pdf')) {
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            window.open(url, '_blank');
            showToast('PDF opened', 'success');
            renderInvoices();
            return;
        }
        var data = {};
        try { data = await res.json(); } catch (ignore) {}
        if (res.ok && data.pdf_url) {
            showToast('PDF ready', 'success');
            renderInvoices();
            window.open(data.pdf_url, '_blank');
        } else {
            console.error('PDF error', data);
            showToast(data.error || data.details || ('PDF failed (' + res.status + ')'), 'error');
        }
    } catch (e) {
        console.error('PDF generation error:', e);
        showToast('Failed to generate PDF: ' + (e.message || 'network error'), 'error');
    }
}
        // Open an invoice in WhatsApp. The invoice currently stores the client name,
        // not the client's phone, so resolve the phone from the Clients table.
        
        function getPublicInvoiceUrl(invoiceId) {
            var id = encodeURIComponent(String(invoiceId || '').trim());
            var origin = 'https://www.cleancrewapp.com';
            try {
                if (window.location && /cleancrewapp\.com/i.test(window.location.hostname)) {
                    origin = window.location.origin;
                }
            } catch (e) {}
            return origin + '/invoice.html?id=' + id;
        }

async function shareInvoiceWhatsApp(id) {
            try {
                var inv = invoicesData.find(function(x) { return x.id === id; });
                if (!inv) { showToast('Invoice not found', 'error'); return; }

                var client = (inv.client || 'Customer').trim();
                var amountDue = inv.amount_due != null ? inv.amount_due : inv.amount;
                var number = inv.number || inv.invoice_numb || '';
                var phone = inv.phone || '';
                var desc = inv.service || inv.description || '';

                if (!phone && client) {
                    var clients = await getClients();
                    var match = (clients || []).find(function(c) {
                        return String(c.name || '').trim().toLowerCase() === client.toLowerCase();
                    });
                    phone = match ? (match.phone || '') : '';
                }

                var digits = typeof normalizeWaPhone === 'function' ? normalizeWaPhone(phone) : null;
                if (!digits) {
                    showToast('No valid WhatsApp number for ' + client + '. Add WhatsApp/phone on the invoice (Edit) or Clients tab.', 'error');
                    return;
                }

                // Business identity from Settings (falls back to CleanCrew)
                var bizName = '';
                var bankName = '';
                var acctName = '';
                var acctNumber = '';
                try {
                    var elBiz = document.getElementById('settingsBusinessName');
                    var elBank = document.getElementById('settingsBankName');
                    var elAcct = document.getElementById('settingsAccountName');
                    var elNum = document.getElementById('settingsAccountNumber');
                    bizName = elBiz && elBiz.value ? elBiz.value.trim() : '';
                    bankName = elBank && elBank.value ? elBank.value.trim() : '';
                    acctName = elAcct && elAcct.value ? elAcct.value.trim() : '';
                    acctNumber = elNum && elNum.value ? elNum.value.trim() : '';
                    if (!bizName) {
                        var res = await fetch(API_URL + '/invoice-settings', { headers: getHeaders() });
                        if (res.ok) {
                            var data = await res.json();
                            bizName = (data && data.business_name) || '';
                            bankName = bankName || (data && data.bank_name) || '';
                            acctName = acctName || (data && data.account_name) || '';
                            acctNumber = acctNumber || (data && data.account_number) || '';
                        }
                    }
                } catch (err) {}
                if (!bizName) bizName = 'CleanCrew';

                var isQuoteShare = typeof isQuotation === 'function' && isQuotation(inv);
                var msg = 'Hello ' + client + ',\n\n';
                if (isQuoteShare) {
                    msg += 'Here is your *quotation* from *' + bizName + '*';
                    if (number) msg += ' (' + number + ')';
                    msg += '.\n';
                    if (desc) msg += 'Scope: ' + desc + '\n';
                    if (amountDue != null) msg += 'Quoted amount: *' + formatMoney(amountDue) + '*\n';
                    if (inv.valid_until) msg += 'Valid until: ' + inv.valid_until + '\n';
                    try {
                        var lines = inv.line_items;
                        if (typeof lines === 'string') lines = JSON.parse(lines);
                        if (lines && lines.length) {
                            msg += '\nItems:\n';
                            lines.forEach(function(li) {
                                var q = Number(li.qty) || 1;
                                var pr = Number(li.unit_price != null ? li.unit_price : li.price) || 0;
                                msg += '• ' + (li.name || 'Item') + ' × ' + q + ' — ' + formatMoney(q * pr) + '\n';
                            });
                        }
                    } catch (eL) {}
                    msg += '\nPlease reply to approve this quotation. Thank you.';
                } else {
                    msg += 'Here is your invoice from *' + bizName + '*';
                    if (number) msg += ' (' + number + ')';
                    msg += '.\n';
                    if (desc) msg += 'Service: ' + desc + '\n';
                    if (amountDue != null) msg += 'Amount: *' + formatMoney(amountDue) + '*\n';
                    msg += '\nThank you for your business.';
                    if (bankName || acctNumber) {
                        msg += '\n\nPayment details:';
                        if (bankName) msg += '\nBank: ' + bankName;
                        if (acctName) msg += '\nAccount name: ' + acctName;
                        if (acctNumber) msg += '\nAccount number: ' + acctNumber;
                    }
                }
                var publicLink = typeof getPublicInvoiceUrl === 'function' ? getPublicInvoiceUrl(inv.id) : ('https://www.cleancrewapp.com/invoice.html?id=' + encodeURIComponent(inv.id));
                if (inv.pdf_url || inv.id) {
                    msg += '\n\nView your invoice:\n' + publicLink;
                }

                window.open('https://wa.me/' + digits + '?text=' + encodeURIComponent(msg), '_blank');
                showToast('Opening WhatsApp...', 'whatsapp');
            } catch (e) {
                console.error('shareInvoiceWhatsApp', e);
                showToast((e && e.message) || 'Could not open WhatsApp', 'error');
            }
        }


        function initSupportFab() {
            var num = (SUPPORT_WHATSAPP || '').replace(/\D/g, '') || '2347057295546';
            var text = encodeURIComponent('Hi CleanCrew support, I need help with my account.');
            var href = 'https://wa.me/' + num + '?text=' + text;
            var side = document.getElementById('sidebarSupportLink');
            if (side) {
                side.setAttribute('href', href);
                side.setAttribute('target', '_blank');
                side.setAttribute('rel', 'noopener noreferrer');
            }
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initSupportFab);
        } else {
            initSupportFab();
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── RENDER FUNCTIONS ────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────

        var jobsData = [];
        var clientsData = [];
        var inventoryData = [];

        function renderInventory() {
            var list = document.getElementById('inventoryList');
            if (!list) return;
            list.innerHTML = '<p style="color:var(--slate);">Loading inventory...</p>';
            getInventory()
                .then(function(items) {
                    inventoryData = items || [];
                    var filtered = inventoryData.filter(function(it) {
                        var cat = (it.category || '').toLowerCase();
                        if (currentServiceType === 'laundry') {
                            return cat === 'laundry' || cat.indexOf('laundry') !== -1;
                        }
                        if (currentServiceType === 'auto') {
                            return cat === 'auto' || cat.indexOf('auto') !== -1 || cat.indexOf('detail') !== -1 || cat.indexOf('car') !== -1 || cat.indexOf('wash') !== -1;
                        }
                        // Cleaning mode: cleaning + fumigation supplies
                        return cat === 'cleaning' || cat === 'fumigation' ||
                            cat.indexOf('clean') !== -1 || cat.indexOf('fumig') !== -1 ||
                            (cat !== 'laundry' && cat.indexOf('laundry') === -1 && cat !== 'auto' && cat.indexOf('auto') === -1);
                    });
                    if (filtered.length === 0) {
                        list.innerHTML = '<div class="empty-state">' + mascotHtml('sm') + '<strong>No inventory items</strong><span>Track supplies for this service mode so you never run short mid-job.</span><button type="button" class="btn btn-primary btn-sm" onclick="openModal(\'inventory\')">+ Add item</button></div>';
                        return;
                    }
                    var rows = filtered.map(function(it, i) {
                        var qty = Number(it.quantity || 0);
                        var min = Number(it.min_stock || 0);
                        var low = qty <= min;
                        var thumb = it.photo_url
                            ? '<img class="inv-thumb" src="' + opsEsc(it.photo_url) + '" alt="' + opsEsc(it.name || 'Item') + '" onclick="openPhotoLightbox(\'' + escJsAttr(it.photo_url) + '\')" />'
                            : '';
                        return '<tr data-id="' + it.id + '">' +
                            '<td>' + (i + 1) + '</td>' +
                            '<td><div style="display:flex;align-items:center;gap:10px;">' + thumb + '<div><strong>' + (it.name || 'Item') + '</strong>' +
                            (low ? ' <span style="color:var(--red);font-size:11px;">Low stock</span>' : '') +
                            '</div></div></td>' +
                            '<td data-label="Category">' + (it.category || '—') + '</td>' +
                            '<td data-label="In stock">' + qty + '</td>' +
                            '<td data-label="Min stock">' + min + '</td>' +
                            '<td><div class="table-actions">' +
                            '<button type="button" class="btn btn-outline btn-sm inv-inc">+</button>' +
                            '<button type="button" class="btn btn-outline btn-sm inv-dec">−</button>' +
                            '<button type="button" class="btn btn-outline btn-sm inv-photo" title="Add / change photo">📷</button>' +
                            '<button type="button" class="btn btn-danger btn-sm inv-del">Delete</button>' +
                            '</div></td>' +
                            '</tr>';
                    }).join('');
                    list.innerHTML = '<div class="table-wrap"><table><thead><tr>' +
                        '<th>#</th><th>Name</th><th>Category</th><th>Qty</th><th>Min</th><th></th>' +
                        '</tr></thead><tbody>' + rows + '</tbody></table></div>';
                    list.querySelectorAll('tr[data-id]').forEach(function(row) {
                        var id = row.getAttribute('data-id');
                        var inc = row.querySelector('.inv-inc');
                        var dec = row.querySelector('.inv-dec');
                        var phBtn = row.querySelector('.inv-photo');
                        var del = row.querySelector('.inv-del');
                        if (inc) inc.onclick = function() { adjustInventoryQty(id, 1); };
                        if (dec) dec.onclick = function() { adjustInventoryQty(id, -1); };
                        if (phBtn) phBtn.onclick = function() { pickInventoryPhotoForExisting(id); };
                        if (del) del.onclick = function(ev) { if (ev) { ev.preventDefault(); ev.stopPropagation(); } deleteInventory(id); };
                    });
                })
                .catch(function(e) {
                    console.error('renderInventory', e);
                    list.innerHTML = '<p style="color:var(--red);">Failed to load inventory</p>';
                });
        }

        function adjustInventoryQty(id, delta) {
            var item = inventoryData.find(function(i) { return i.id === id; });
            if (!item) { showToast('Item not found', 'error'); return; }
            var next = Math.max(0, Number(item.quantity || 0) + delta);
            updateInventoryItem(id, { quantity: next })
                .then(function() {
                    showToast('Stock updated', 'success');
                    renderInventory();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Failed to update stock', 'error');
                });
        }




        function renderAll() {
            try { renderCreditPacksUI(); } catch (e) {}

            try {
                var tj = document.getElementById('todayJobsList');
                if (tj) tj.innerHTML = '<p style="color:var(--slate);font-size:13px;">Loading jobs…</p>';
            } catch (eL) {}

            // Ensure token is current before first request
            try {
                var tok = localStorage.getItem('cleancrew_token');
                if (tok) TOKEN = tok;
            } catch (eT) {}

            // Jobs first (paint immediately), then clients — avoids one hung request blocking everything
            getJobs()
                .catch(function(e) {
                    console.error('getJobs', e);
                    // one retry after short delay (token / wake)
                    return new Promise(function(resolve) {
                        setTimeout(function() {
                            getJobs().then(resolve).catch(function(e2) {
                                console.error('getJobs retry', e2);
                                resolve([]);
                            });
                        }, 600);
                    });
                })
                .then(function(jobs) {
                    jobsData = jobs || [];
                    try { renderOverview(jobsData, clientsData || []); } catch (e1) { console.error(e1); }
                    try { renderJobs(jobsData); } catch (e2) { console.error(e2); }
                    return getClients().catch(function(e) { console.error(e); return clientsData || []; });
                })
                .then(function(clients) {
                    clientsData = clients || [];
                    try { renderClients(clientsData); } catch (e3) { console.error(e3); }
                    try { renderOverview(jobsData || [], clientsData); } catch (e4) {}
                    if (typeof getInvoices === 'function') {
                        getInvoices().then(function(inv) {
                            try { invoicesData = inv || []; } catch (eI) {}
                            try { renderOverview(jobsData || [], clientsData || []); } catch (eO) {}
                        }).catch(function() {});
                    }
                })
                .catch(function(e) {
                    console.error('Render error:', e);
                    if (e && e.status === 401) return; // forceReLogin already running
                    var msg = (e && e.message) || '';
                    if (/401|invalid token|jwt|session|unauthorized/i.test(msg)) {
                        forceReLogin('Your session has expired. Please log in again to continue.');
                        return;
                    }
                    showToast(msg || 'Failed to load data. Check your connection and try again.', 'error');
                });
        }


        function jobDateObj(j) {
            var raw = j.date || j.created_at || '';
            if (!raw) return null;
            var d = new Date(raw);
            if (isNaN(d.getTime())) {
                // try YYYY-MM-DD
                var p = String(raw).slice(0, 10).split('-');
                if (p.length === 3) d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
            }
            return isNaN(d.getTime()) ? null : d;
        }

        var workCalYear = null;
        var workCalMonth = null; // 0-11
        var workCalSelected = null; // YYYY-MM-DD
        var workCalJobsCache = [];

        function summarizeProfitForJobs(jobs) {
            var revenue = 0;
            var costs = 0;
            var done = 0;
            var withCosts = 0;
            (jobs || []).forEach(function(j) {
                var st = (j.status || '').toLowerCase();
                if (st !== 'completed' && st !== 'delivered' && st !== 'collected') return;
                done += 1;
                revenue += Number(j.amount) || 0;
                var s = Number(j.staff_cost) || 0;
                var m = Number(j.materials_cost) || 0;
                var o = Number(j.other_cost) || 0;
                if (s > 0 || m > 0 || o > 0) withCosts += 1;
                costs += s + m + o;
            });
            return {
                revenue: revenue,
                costs: costs,
                profit: revenue - costs,
                done: done,
                withCosts: withCosts
            };
        }

        function jobDateKey(j) {
            var d = typeof jobDateObj === 'function' ? jobDateObj(j) : null;
            if (!d) return '';
            var y = d.getFullYear();
            var m = String(d.getMonth() + 1).padStart(2, '0');
            var day = String(d.getDate()).padStart(2, '0');
            return y + '-' + m + '-' + day;
        }

        function isCompletedJobStatus(st) {
            st = (st || '').toLowerCase();
            return st === 'completed' || st === 'delivered' || st === 'collected';
        }

        function isActiveWorkStatus(st) {
            st = (st || '').toLowerCase();
            if (!st || st === 'draft' || st === 'cancelled' || st === 'canceled') return false;
            return true;
        }

        function renderWeekRevenueBars(modeJobs) {
            var barsEl = document.getElementById('revBars');
            var foot = document.getElementById('revChartFoot');
            if (!barsEl) return;

            var days = [];
            var now = new Date();
            now.setHours(12, 0, 0, 0);
            for (var i = 6; i >= 0; i--) {
                var d = new Date(now);
                d.setDate(now.getDate() - i);
                var key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
                days.push({ date: d, key: key, label: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()], revenue: 0, count: 0 });
            }
            var byKey = {};
            days.forEach(function(x) { byKey[x.key] = x; });

            (modeJobs || []).forEach(function(j) {
                if (!isCompletedJobStatus(j.status)) return;
                var key = jobDateKey(j);
                if (byKey[key]) {
                    byKey[key].revenue += Number(j.amount) || 0;
                    byKey[key].count += 1;
                }
            });

            var max = 0;
            days.forEach(function(x) { if (x.revenue > max) max = x.revenue; });
            if (max <= 0) max = 1;

            function shortMoney(n) {
                n = Number(n) || 0;
                if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'm';
                if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
                return String(Math.round(n));
            }

            barsEl.innerHTML = days.map(function(x) {
                var h = Math.max(4, Math.round((x.revenue / max) * 100));
                if (x.revenue <= 0) h = 4;
                var barClass = x.revenue > 0 ? 'rev-bar' : 'rev-bar muted';
                return '<div class="rev-bar-col" title="' + x.label + ': ' + (typeof formatMoney === 'function' ? formatMoney(x.revenue) : x.revenue) + '">' +
                    '<div class="rev-bar-amt">' + (x.revenue > 0 ? shortMoney(x.revenue) : '·') + '</div>' +
                    '<div class="rev-bar-track"><div class="' + barClass + '" style="height:' + h + '%"></div></div>' +
                    '<div class="rev-bar-label">' + x.label + '</div></div>';
            }).join('');

            var weekTotal = days.reduce(function(s, x) { return s + x.revenue; }, 0);
            var weekJobs = days.reduce(function(s, x) { return s + x.count; }, 0);
            if (foot) {
                foot.textContent = weekJobs
                    ? ('This week: ' + weekJobs + ' completed · ' + (typeof formatMoney === 'function' ? formatMoney(weekTotal) : weekTotal) + ' revenue')
                    : 'No completed jobs in the last 7 days yet.';
            }
        }

        function toggleWorkCal() {
            var card = document.getElementById('workCalCard');
            var btn = document.getElementById('workCalToggleBtn');
            if (!card) return;
            var open = card.classList.contains('is-collapsed');
            if (open) {
                card.classList.remove('is-collapsed');
                if (btn) btn.setAttribute('aria-expanded', 'true');
                // ensure grid painted when first opened
                if (typeof renderWorkCalendar === 'function') {
                    renderWorkCalendar(workCalJobsCache || []);
                }
            } else {
                card.classList.add('is-collapsed');
                if (btn) btn.setAttribute('aria-expanded', 'false');
            }
        }

        function shiftWorkCal(delta) {

            if (workCalYear == null) {
                var n = new Date();
                workCalYear = n.getFullYear();
                workCalMonth = n.getMonth();
            }
            workCalMonth += delta;
            if (workCalMonth < 0) { workCalMonth = 11; workCalYear -= 1; }
            if (workCalMonth > 11) { workCalMonth = 0; workCalYear += 1; }
            workCalSelected = null;
            renderWorkCalendar(workCalJobsCache);
        }

        function selectWorkCalDay(key) {
            workCalSelected = key;
            renderWorkCalendar(workCalJobsCache);
        }

        function renderWorkCalendar(modeJobs) {
            workCalJobsCache = modeJobs || [];
            var grid = document.getElementById('workCalGrid');
            var title = document.getElementById('workCalTitle');
            var detail = document.getElementById('workCalDetail');
            if (!grid) return;

            var now = new Date();
            if (workCalYear == null) {
                workCalYear = now.getFullYear();
                workCalMonth = now.getMonth();
            }

            var monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
            if (title) title.textContent = monthNames[workCalMonth] + ' ' + workCalYear;

            // Count jobs per day (active work statuses)
            var counts = {};
            var jobsByDay = {};
            (modeJobs || []).forEach(function(j) {
                if (!isActiveWorkStatus(j.status)) return;
                var key = jobDateKey(j);
                if (!key) return;
                counts[key] = (counts[key] || 0) + 1;
                if (!jobsByDay[key]) jobsByDay[key] = [];
                jobsByDay[key].push(j);
            });

            var first = new Date(workCalYear, workCalMonth, 1);
            var startPad = first.getDay(); // 0 Sun
            var daysInMonth = new Date(workCalYear, workCalMonth + 1, 0).getDate();
            var todayKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

            var html = '';
            ['S','M','T','W','T','F','S'].forEach(function(d) {
                html += '<div class="work-cal-dow">' + d + '</div>';
            });
            for (var i = 0; i < startPad; i++) {
                html += '<div class="work-cal-day empty"></div>';
            }
            for (var day = 1; day <= daysInMonth; day++) {
                var key = workCalYear + '-' + String(workCalMonth + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
                var c = counts[key] || 0;
                var lvl = c === 0 ? '' : (c === 1 ? ' lvl1' : (c <= 3 ? ' lvl2' : ' lvl3'));
                var cls = 'work-cal-day' + lvl;
                if (key === todayKey) cls += ' today';
                if (key === workCalSelected) cls += ' selected';
                html += '<button type="button" class="' + cls + '" onclick="selectWorkCalDay(\'' + key + '\')">' +
                    '<span>' + day + '</span><span class="dot"></span></button>';
            }
            grid.innerHTML = html;

            var sub = document.getElementById('workCalSub');
            var workDays = Object.keys(counts).filter(function(k) {
                return k.indexOf(workCalYear + '-' + String(workCalMonth + 1).padStart(2, '0')) === 0;
            }).length;
            if (sub) {
                var card = document.getElementById('workCalCard');
                var collapsed = card && card.classList.contains('is-collapsed');
                if (workDays) {
                    sub.textContent = workDays + ' day' + (workDays > 1 ? 's' : '') + ' with jobs' +
                        (collapsed ? ' · tap to open' : ' · tap a day');
                } else {
                    sub.textContent = collapsed ? 'No jobs this month · tap to open' : 'No jobs this month · tap a day';
                }
            }

            if (detail) {
                if (!workCalSelected) {
                    detail.innerHTML = '';
                    detail.classList.add('is-empty');
                } else {
                    detail.classList.remove('is-empty');
                    var list = jobsByDay[workCalSelected] || [];
                    var label = workCalSelected;
                    try {
                        var p = workCalSelected.split('-');
                        label = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
                    } catch (e) {}
                    if (!list.length) {
                        detail.innerHTML = '<div class="wcd-title">' + label + '</div><div class="wcd-empty">No jobs this day.</div>';
                    } else {
                        var rows = list.slice().sort(function(a, b) {
                            return String(a.client || '').localeCompare(String(b.client || ''));
                        }).map(function(j) {
                            var amt = typeof formatMoney === 'function' ? formatMoney(j.amount || 0) : (j.amount || 0);
                            return '<div class="wcd-item"><span><strong>' + (j.client || 'Job') + '</strong> · ' + (j.status || '') + '</span><span>' + amt + '</span></div>';
                        }).join('');
                        detail.innerHTML = '<div class="wcd-title">' + label + ' · ' + list.length + ' job' + (list.length > 1 ? 's' : '') + '</div>' + rows;
                    }
                }
            }
        }

        function renderProfitReport(jobs) {
            var el = document.getElementById('profitReport');
            if (!el) return;

            var ownerOk = (typeof revenueUnlocked !== 'undefined' && revenueUnlocked) ||
                (typeof hasOwnerPin !== 'undefined' && !hasOwnerPin);

            if (!ownerOk) {
                el.innerHTML = '<div class="profit-report-locked">🔒 Unlock revenue to see profit. Tap the lock on the Revenue card.</div>';
                return;
            }

            if (!document.getElementById('prMonthProfit') || !document.getElementById('workCalCard')) {
                el.innerHTML =
                    '<div class="profit-simple" id="profitSimple">' +
                    '<div class="ps-main"><span class="ps-label">This month profit</span>' +
                    '<span class="ps-value" id="prMonthProfit">—</span>' +
                    '<span class="ps-sub">Revenue <strong id="prMonthRevenue">—</strong> · Costs <strong id="prMonthCosts">—</strong></span></div>' +
                    '<div class="ps-side"><span class="ps-label">This year</span>' +
                    '<span class="ps-value sm" id="prYearProfit">—</span></div>' +
                    '<span id="prYearRevenue" class="sr-only">—</span><span id="prYearCosts" class="sr-only">—</span>' +
                    '<span id="prMonthJobs" class="sr-only">—</span><span id="prMonthWithCosts" class="sr-only">—</span>' +
                    '<span id="prMonthNote" class="sr-only"></span><span id="prYearNote" class="sr-only"></span></div>' +
                    '<div class="work-cal-card is-collapsed" id="workCalCard">' +
                    '<button type="button" class="work-cal-toggle" onclick="toggleWorkCal()" aria-expanded="false" id="workCalToggleBtn">' +
                    '<span><div class="work-cal-toggle-title">Work calendar</div>' +
                    '<div class="work-cal-toggle-meta" id="workCalSub">Tap to open</div></span>' +
                    '<span class="work-cal-chevron" aria-hidden="true">▼</span></button>' +
                    '<div class="work-cal-body" id="workCalBody">' +
                    '<div class="work-cal-nav"><button type="button" class="btn btn-outline btn-sm" onclick="event.stopPropagation();shiftWorkCal(-1)">←</button>' +
                    '<strong id="workCalTitle">—</strong>' +
                    '<button type="button" class="btn btn-outline btn-sm" onclick="event.stopPropagation();shiftWorkCal(1)">→</button></div>' +
                    '<div class="work-cal-grid" id="workCalGrid"></div>' +
                    '<div class="work-cal-detail is-empty" id="workCalDetail"></div></div></div>';
            }

            var now = new Date();
            var y = now.getFullYear();
            var m = now.getMonth();

            var modeJobs = (jobs || []).filter(function(j) {
                if (String(j.status || '').toLowerCase() === 'void') return false;
                var modeOk = typeof getJobMode === 'function' ? getJobMode(j) === currentServiceType : true;
                return modeOk && jobMatchesLocationFilter(j);
            });

            var monthJobs = modeJobs.filter(function(j) {
                var d = jobDateObj(j);
                return d && d.getFullYear() === y && d.getMonth() === m;
            });
            var yearJobs = modeJobs.filter(function(j) {
                var d = jobDateObj(j);
                return d && d.getFullYear() === y;
            });

            var ms = summarizeProfitForJobs(monthJobs);
            var ys = summarizeProfitForJobs(yearJobs);

            function naira(n) {
                if (typeof formatMoney === 'function') return formatMoney(n || 0);
                return '₦' + Number(n || 0).toLocaleString();
            }

            var set = function(id, val) {
                var node = document.getElementById(id);
                if (node) node.textContent = val;
            };
            set('prMonthRevenue', naira(ms.revenue));
            set('prMonthCosts', naira(ms.costs));
            set('prMonthProfit', naira(ms.profit));
            set('prYearRevenue', naira(ys.revenue));
            set('prYearCosts', naira(ys.costs));
            set('prYearProfit', naira(ys.profit));
            set('prMonthJobs', String(ms.done));
            set('prMonthWithCosts', String(ms.withCosts));

            var modeLabel = currentServiceType === 'laundry' ? 'laundry' : (currentServiceType === 'auto' ? 'auto' : 'cleaning');
            var monthNote = document.getElementById('prMonthNote');
            var yearNote = document.getElementById('prYearNote');
            var chartSub = document.getElementById('revChartSub');
            if (monthNote) {
                monthNote.textContent = 'Direct profit = revenue − staff − materials − other. Mode: ' + modeLabel + '.';
            }
            if (yearNote) {
                yearNote.textContent = ys.done + ' completed ' + modeLabel + ' jobs this year.';
            }
            if (chartSub) {
                chartSub.textContent = 'Completed ' + modeLabel + ' jobs only';
            }

            if (document.getElementById("revBars") && typeof renderWeekRevenueBars === "function") renderWeekRevenueBars(modeJobs);
            renderWorkCalendar(modeJobs);
        }



        // WhatsApp Community invite (replace with your real Community invite link)
        // Create a Community in WhatsApp → Invite via link → paste here
        var CLEANCREW_WA_COMMUNITY = 'https://chat.whatsapp.com/DZf3NbQL5DiCoajlQWmxQ6';

        function isCommunityDismissed() {
            try { return localStorage.getItem('cleancrew_community_dismissed') === '1'; } catch (e) { return false; }
        }
        function dismissCommunityCard() {
            try { localStorage.setItem('cleancrew_community_dismissed', '1'); } catch (e) {}
            var card = document.getElementById('communityCard');
            if (card) card.hidden = true;
        }
        function updateCommunityCard() {
            var card = document.getElementById('communityCard');
            if (!card) return;
            if (isCommunityDismissed()) {
                card.hidden = true;
                return;
            }
            // Show on overview for users who have not dismissed
            card.hidden = false;
            var btn = document.getElementById('communityJoinBtn');
            if (btn && CLEANCREW_WA_COMMUNITY && CLEANCREW_WA_COMMUNITY.indexOf('REPLACE_WITH') === -1) {
                btn.href = CLEANCREW_WA_COMMUNITY;
            }
        }
        function joinCommunityWa(e) {
            var link = CLEANCREW_WA_COMMUNITY;
            if (!link || link.indexOf('REPLACE_WITH') !== -1) {
                if (e && e.preventDefault) e.preventDefault();
                showToast('Community link not set yet — ask CleanCrew for the invite link', 'error');
                return false;
            }
            try { localStorage.setItem('cleancrew_community_clicked', '1'); } catch (err) {}
            // Soft dismiss after join so card does not nag every visit
            try { localStorage.setItem('cleancrew_community_dismissed', '1'); } catch (err2) {}
            var card = document.getElementById('communityCard');
            if (card) card.hidden = true;
            var btn = document.getElementById('communityJoinBtn');
            if (btn) btn.href = link;
            return true;
        }

        
        function isOnboardingDismissed() {
            try { return localStorage.getItem('cleancrew_onboarding_done') === '1'; } catch (e) { return false; }
        }
        function dismissOnboarding() {
            try { localStorage.setItem('cleancrew_onboarding_done', '1'); } catch (e) {}
            var card = document.getElementById('onboardingCard');
            if (card) card.hidden = true;
        }
        function hasBusinessNameSet() {
            try {
                var el = document.getElementById('settingsBusinessName');
                var n = (el && el.value) || localStorage.getItem('cleancrew_business_name') || '';
                n = String(n).trim();
                if (!n) return false;
                var low = n.toLowerCase();
                if (low === 'cleancrew' || low === 'your business') return false;
                return true;
            } catch (e) { return false; }
        }
        function hasLogoSet() {
            try {
                var url = (document.getElementById('settingsLogoUrl') && document.getElementById('settingsLogoUrl').value) ||
                    localStorage.getItem('cleancrew_business_logo') || '';
                return !!(url && String(url).trim());
            } catch (e) { return false; }
        }
        function updateOnboardingUI(jobs, clients) {
            var card = document.getElementById('onboardingCard');
            if (!card) return;

            jobs = jobs || [];
            clients = clients || [];
            var hasJob = jobs.length > 0;
            var hasClient = clients.length > 0;
            var hasBiz = hasBusinessNameSet();
            var hasLogo = hasLogoSet();

            var steps = [
                { id: 'obStepBusiness', done: hasBiz },
                { id: 'obStepLogo', done: hasLogo },
                { id: 'obStepClient', done: hasClient },
                { id: 'obStepJob', done: hasJob }
            ];
            var doneCount = steps.filter(function(s) { return s.done; }).length;
            var pct = Math.round((doneCount / steps.length) * 100);
            var allDone = doneCount === steps.length;

            var fill = document.getElementById('obProgressFill');
            var lab = document.getElementById('obProgressLabel');
            if (fill) fill.style.width = pct + '%';
            if (lab) lab.textContent = pct + '% complete';

            if (isOnboardingDismissed() || allDone) {
                card.hidden = true;
                if (allDone) {
                    try { localStorage.setItem('cleancrew_onboarding_done', '1'); } catch (e) {}
                }
            } else {
                card.hidden = false;
                steps.forEach(function(s) {
                    var el = document.getElementById(s.id);
                    if (!el) return;
                    el.classList.toggle('done', s.done);
                    var a = el.querySelector('.ob-action');
                    if (a) a.style.display = s.done ? 'none' : '';
                });
            }

            try { maybeShowProductTourWelcome(jobs); } catch (eT) {}
        }

        /* ─── Spotlight product tour ─── */
        var CC_TOUR_STEPS = [
            { tab: 'overview', title: 'Your business at a glance', body: 'See today’s jobs, pending work, revenue and what still needs attention — from one place.' },
            { tab: 'jobs', title: 'Manage every job', body: 'Create jobs, track status, assign staff and move work from pending to done.' },
            { tab: 'clients', title: 'Keep clients organized', body: 'Save customer details so you don’t dig through WhatsApp when you need a number.' },
            { tab: 'invoices', title: 'Get paid and track it', body: 'Create invoices, record payments and see what’s still outstanding.' },
            { tab: 'settings', title: 'Make CleanCrew yours', body: 'Add your business name, logo, country, and payment details so invoices look professional.' }
        ];
        var _tourIndex = 0;
        var _tourActive = false;

        function isTourWelcomeSeen() {
            try { return localStorage.getItem('cleancrew_tour_welcome_seen') === '1'; } catch (e) { return true; }
        }
        function markTourWelcomeSeen() {
            try { localStorage.setItem('cleancrew_tour_welcome_seen', '1'); } catch (e) {}
        }
        function maybeShowProductTourWelcome(jobs) {
            try { bindTourControls(); } catch (eB2) {}
            if (isTourWelcomeSeen()) return;
            if (jobs && jobs.length > 0) {
                markTourWelcomeSeen();
                return;
            }
            var w = document.getElementById('ccTourWelcome');
            if (w) w.classList.add('is-open');
        }
        function acceptProductTour() {
            markTourWelcomeSeen();
            var w = document.getElementById('ccTourWelcome');
            if (w) w.classList.remove('is-open');
            startProductTour(false);
        }
        
        
        function skipProductTour(e) {
            try { if (e && e.preventDefault) e.preventDefault(); if (e && e.stopPropagation) e.stopPropagation(); } catch (e0) {}
            markTourWelcomeSeen();
            var w = document.getElementById('ccTourWelcome');
            if (w) w.classList.remove('is-open');
            endProductTour(e);
            return false;
        }

        
        function bindTourControls() {
            function onSkip(ev) {
                try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}
                if (typeof window.endProductTour === 'function') window.endProductTour(ev);
                else endProductTour(ev);
            }
            function wire(id, handler) {
                var el = document.getElementById(id);
                if (!el || el.dataset.ccTourWired === '1') return el;
                el.dataset.ccTourWired = '1';
                el.addEventListener('click', handler);
                return el;
            }
            wire('ccTourSkipBtn', onSkip);
            wire('ccTourDim', onSkip);
            wire('ccTourNext', function(ev) {
                try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}
                productTourNext();
            });
            wire('ccTourBack', function(ev) {
                try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}
                productTourBack();
            });
            wire('ccTourWelcomeSkip', function(ev) {
                try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}
                skipProductTour(ev);
            });
            wire('ccTourWelcomeStart', function(ev) {
                try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}
                acceptProductTour();
            });
            // Fallback if ids missing on welcome buttons
            var w = document.getElementById('ccTourWelcome');
            if (w && w.dataset.ccTourWired !== '1') {
                var outline = w.querySelector('.btn-outline');
                var primary = w.querySelector('.btn-primary');
                if (outline && !outline.id) {
                    outline.id = 'ccTourWelcomeSkip';
                    wire('ccTourWelcomeSkip', function(ev) { skipProductTour(ev); });
                }
                if (primary && !primary.id) {
                    primary.id = 'ccTourWelcomeStart';
                    wire('ccTourWelcomeStart', function(ev) { acceptProductTour(); });
                }
                w.dataset.ccTourWired = '1';
            }
            if (!window._ccTourEscBound) {
                window._ccTourEscBound = true;
                document.addEventListener('keydown', function(ev) {
                    if (typeof _tourActive !== 'undefined' && _tourActive && ev.key === 'Escape') endProductTour(ev);
                });
            }
        }

        function startProductTour(fromHelp) {
            try { bindTourControls(); } catch (eB) {}

            markTourWelcomeSeen();
            var w = document.getElementById('ccTourWelcome');
            if (w) w.classList.remove('is-open');
            _tourIndex = 0;
            _tourActive = true;
            try {
                if (window.innerWidth < 900 && typeof openSidebar === 'function') openSidebar();
                else if (window.innerWidth < 900) {
                    var sb = document.querySelector('.sidebar');
                    if (sb) sb.classList.add('open');
                }
            } catch (e) {}
            showProductTourStep();
        }
        function endProductTour(e) {
            try { if (e && e.preventDefault) e.preventDefault(); if (e && e.stopPropagation) e.stopPropagation(); } catch (e0) {}
            _tourActive = false;
            _tourIndex = 0;
            var ov = document.getElementById('ccTourOverlay');
            if (ov) {
                ov.classList.remove('is-active');
                ov.setAttribute('aria-hidden', 'true');
            }
            document.querySelectorAll('.tour-highlight').forEach(function(el) {
                el.classList.remove('tour-highlight');
            });
            try { if (typeof switchTab === 'function') switchTab('overview'); } catch (err) {}
            return false;
        }
        try {
            window.endProductTour = endProductTour;
            window.skipProductTour = skipProductTour;
            window.acceptProductTour = acceptProductTour;
            window.startProductTour = startProductTour;
            window.productTourNext = productTourNext;
            window.productTourBack = productTourBack;
        } catch (eW) {}
        function productTourBack() {
            if (_tourIndex > 0) {
                _tourIndex--;
                showProductTourStep();
            }
        }
        function productTourNext() {
            if (_tourIndex >= CC_TOUR_STEPS.length - 1) {
                endProductTour();
                try {
                    if (typeof switchTab === 'function') switchTab('overview');
                    if (typeof openModal === 'function') openModal('job');
                    if (typeof showToast === 'function') showToast('You are ready — create your first job', 'success');
                } catch (e) {}
                return;
            }
            _tourIndex++;
            showProductTourStep();
        }
        function showProductTourStep() {
            var step = CC_TOUR_STEPS[_tourIndex];
            if (!step) return;
            var ov = document.getElementById('ccTourOverlay');
            if (ov) {
                ov.classList.add('is-active');
                ov.setAttribute('aria-hidden', 'false');
            }
            try {
                if (typeof switchTab === 'function') switchTab(step.tab);
            } catch (e) {}
            document.querySelectorAll('.tour-highlight').forEach(function(el) {
                el.classList.remove('tour-highlight');
            });
            var target = document.querySelector('.sidebar nav button[data-tab="' + step.tab + '"]') ||
                document.querySelector('button[data-tab="' + step.tab + '"]');
            if (target) target.classList.add('tour-highlight');

            var meta = document.getElementById('ccTourStepMeta');
            var title = document.getElementById('ccTourTitle');
            var body = document.getElementById('ccTourBody');
            var nextBtn = document.getElementById('ccTourNext');
            var backBtn = document.getElementById('ccTourBack');
            if (meta) meta.textContent = (_tourIndex + 1) + ' of ' + CC_TOUR_STEPS.length;
            if (title) title.textContent = step.title;
            if (body) body.textContent = step.body;
            if (nextBtn) nextBtn.textContent = (_tourIndex >= CC_TOUR_STEPS.length - 1) ? 'Create first job →' : 'Next';
            if (backBtn) backBtn.style.display = _tourIndex === 0 ? 'none' : '';

            try { bindTourControls(); } catch (eBindStep) {}
            setTimeout(function() { positionTourChrome(target); }, 80);
            setTimeout(function() { positionTourChrome(target); }, 250);
        }
        function positionTourChrome(target) {
            var spot = document.getElementById('ccTourSpotlight');
            var tip = document.getElementById('ccTourTip');
            if (!spot || !tip) return;
            if (target && target.getBoundingClientRect) {
                var r = target.getBoundingClientRect();
                var pad = 6;
                spot.style.display = 'block';
                spot.style.top = Math.max(8, r.top - pad) + 'px';
                spot.style.left = Math.max(8, r.left - pad) + 'px';
                spot.style.width = Math.max(40, r.width + pad * 2) + 'px';
                spot.style.height = Math.max(32, r.height + pad * 2) + 'px';
                var tipW = Math.min(320, window.innerWidth - 24);
                var left = r.right + 12;
                if (left + tipW > window.innerWidth - 12) left = Math.max(12, r.left);
                var top = r.top;
                if (top + 180 > window.innerHeight) top = Math.max(12, window.innerHeight - 200);
                tip.style.top = top + 'px';
                tip.style.left = left + 'px';
            } else {
                spot.style.display = 'none';
                tip.style.top = '20%';
                tip.style.left = '50%';
                tip.style.transform = 'translateX(-50%)';
            }
        }


        function renderOverview(jobs, clients) {
            jobs = jobs || [];
            clients = clients || [];
            if (typeof updateFirstJobCard === 'function') updateFirstJobCard(jobs);
            var filteredJobs = jobs.filter(function(j) {
                if (String(j.status || '').toLowerCase() === 'void') return false;
                return typeof getJobMode === 'function' ? getJobMode(j) === currentServiceType : true;
            });
            // location filter if active
            if (typeof jobMatchesLocationFilter === 'function') {
                filteredJobs = filteredJobs.filter(jobMatchesLocationFilter);
            }
            var modeLabel = currentServiceType === 'laundry' ? 'laundry' : (currentServiceType === 'auto' ? 'auto' : 'cleaning');

            var todayStr = new Date().toISOString().slice(0, 10);
            function jobDate(j) {
                var d = j.date || j.scheduled_at || j.created_at || '';
                return String(d).slice(0, 10);
            }
            var todayJobs = filteredJobs.filter(function(j) {
                return jobDate(j) === todayStr;
            }).filter(function(j) {
                return j.status !== 'cancelled';
            });
            // sort by time-ish: pending first then name
            todayJobs.sort(function(a, b) {
                var as = (a.status === 'completed' || a.status === 'collected') ? 1 : 0;
                var bs = (b.status === 'completed' || b.status === 'collected') ? 1 : 0;
                return as - bs;
            });

            var pending = filteredJobs.filter(function(j) {
                return j.status === 'pending' || j.status === 'in-progress' || j.status === 'draft';
            }).length;
            var revenue = filteredJobs.filter(function(j) {
                return j.status === 'completed' || j.status === 'delivered' || j.status === 'collected';
            }).reduce(function(sum, j) {
                return sum + (Number(j.amount) || 0);
            }, 0);

            var ovToday = document.getElementById('ovJobsToday');
            if (ovToday) ovToday.textContent = String(todayJobs.length);
            var ovJobs = document.getElementById('ovJobs');
            if (ovJobs) ovJobs.textContent = String(filteredJobs.length);
            var ovSub = document.getElementById('ovJobsSub');
            if (ovSub) ovSub.textContent = filteredJobs.length ? (filteredJobs.length + ' total ' + modeLabel + ' jobs') : 'No jobs yet';
            realRevenueValue = revenue;
            if (typeof applyRevenueDisplay === 'function') applyRevenueDisplay();
            var ovP = document.getElementById('ovPending');
            if (ovP) ovP.textContent = String(pending);
            var overdueJobs = filteredJobs.filter(isJobOverdue).sort(function(a, b) { return new Date(a.due_at) - new Date(b.due_at); });
            var pendSub = document.getElementById('ovPendingSub');
            if (pendSub) {
                pendSub.textContent = overdueJobs.length ? (overdueJobs.length + ' overdue') : 'Needs attention';
                pendSub.style.color = overdueJobs.length ? '#dc2626' : '';
                pendSub.style.fontWeight = overdueJobs.length ? '700' : '';
            }
            renderOverdueCard(overdueJobs);

            // Outstanding invoices
            var outstanding = 0;
            try {
                var invs = (typeof invoicesData !== 'undefined' && invoicesData) ? invoicesData : [];
                invs.forEach(function(inv) {
                    if (String(inv.status || '').toLowerCase() === 'void') return;
                    if (typeof isQuotation === 'function' && isQuotation(inv)) return;
                    var due = Number(inv.amount_due != null ? inv.amount_due : inv.amount) || 0;
                    var paid = Number(inv.amount_paid) || 0;
                    var left = Math.max(0, due - paid);
                    var st = String(inv.status || '').toLowerCase();
                    if (st !== 'paid' && left > 0) outstanding += left;
                });
            } catch (eOut) {}
            var ovOut = document.getElementById('ovOutstanding');
            if (ovOut) ovOut.textContent = typeof formatMoney === 'function' ? formatMoney(outstanding) : ('₦' + outstanding);

            if (typeof renderProfitReport === 'function') renderProfitReport(filteredJobs);

            // Today's jobs list
            var todayEl = document.getElementById('todayJobsList');
            if (todayEl) {
                if (!todayJobs.length) {
                    if (!filteredJobs.length) {
                        todayEl.innerHTML = '<div class="empty-state" style="padding:20px 8px;text-align:center;">' +
                            mascotHtml('md') +
                            '<strong style="display:block;margin-bottom:6px;">No jobs yet</strong>' +
                            '<span style="font-size:13px;color:var(--slate);">Create your first job and it will show up here. You can also share your booking page.</span>' +
                            '<div style="margin-top:12px;"><button type="button" class="btn btn-primary btn-sm" onclick="openModal(\'job\')">+ New Job</button></div></div>';
                    } else {
                        todayEl.innerHTML = '<p style="color:var(--slate);font-size:13px;margin:0;">No jobs scheduled for today.</p>' +
                            '<button type="button" class="btn btn-outline btn-sm" style="margin-top:10px;" onclick="switchTab(\'jobs\')">View upcoming jobs</button>';
                    }
                } else {
                    todayEl.innerHTML = todayJobs.map(function(j) {
                        var st = j.status || 'pending';
                        var stLabel = String(st).replace(/-/g, ' ');
                        var svc = j.service || j.mode || modeLabel;
                        if (typeof shortService === 'function') svc = shortService(svc);
                        var amt = (j.amount != null && Number(j.amount) > 0 && typeof formatMoney === 'function') ? formatMoney(j.amount) : '';
                        var detailBits = [];
                        if (j.rooms) detailBits.push(j.rooms + (Number(j.rooms) === 1 ? ' room' : ' rooms'));
                        if (j.property_size) detailBits.push(j.property_size);
                        var detail = detailBits.join(' · ');
                        return '<div class="today-job-row" onclick="openJobDetail(\'' + j.id + '\')">' +
                            '<div class="tj-top"><strong>' + (j.client || 'Customer') + '</strong>' +
                            '<span class="status-pill" style="font-size:11px;font-weight:700;padding:4px 10px;border-radius:99px;background:#F1F5F9;">' + stLabel + '</span></div>' +
                            '<div class="tj-service">' + svc + '</div>' +
                            '<div class="tj-bottom">' +
                            '<span class="tj-meta">' + (detail || (j.phone || '')) + '</span>' +
                            (amt ? '<span class="tj-amt">' + amt + '</span>' : '') +
                            '</div></div>';
                    }).join('');
                }
            }

            // Recent activity (secondary)
            var recent = filteredJobs.slice().sort(function(a, b) {
                return String(b.created_at || b.date || '').localeCompare(String(a.created_at || a.date || ''));
            }).slice(0, 5);
            var container = document.getElementById('recentJobs');
            if (container) {
                if (recent.length === 0) {
                    container.innerHTML = '<p style="color:var(--slate);font-size:13px;margin:0;">Activity will show here after your first jobs.</p>';
                } else {
                    container.innerHTML = recent.map(function(j) {
                        return '<div class="today-job-row" onclick="openJobDetail(\'' + j.id + '\')">' +
                            '<div><strong>' + (j.client || 'Customer') + '</strong>' +
                            '<div class="tj-meta">' + (j.service || '') + ' · ' + (j.status || '') + '</div></div>' +
                            '<span class="tj-meta">' + String(j.date || '').slice(0, 10) + '</span></div>';
                    }).join('');
                }
            }

            // Hide heavy analytics with no data
            var profit = document.getElementById('profitReport');
            if (profit) {
                profit.style.display = filteredJobs.length ? '' : 'none';
            }
            var recentCard = document.getElementById('recentJobsCard');
            if (recentCard && !filteredJobs.length) {
                recentCard.style.display = 'none';
            } else if (recentCard) {
                recentCard.style.display = '';
            }

            if (typeof updateOnboarding === 'function') {
                try { updateOnboarding(filteredJobs, clients); } catch (e1) {}
            } else if (typeof refreshOnboarding === 'function') {
                try { refreshOnboarding(filteredJobs, clients); } catch (e2) {}
            }
        }


        function updateOnboarding(jobs, clients) {
            return updateOnboardingUI(jobs, clients);
        }

        function findJobById(id) {
            if (!id) return null;
            var list = jobsData || [];
            for (var i = 0; i < list.length; i++) {
                if (list[i].id === id) return list[i];
            }
            return null;
        }

        function closeJobDetail() {
            var el = document.getElementById('jobDetailOverlay');
            if (el) el.classList.remove('active');
        }


        function jobHasAnyCost(j) {
            if (!j) return false;
            var s = Number(j.staff_cost);
            var m = Number(j.materials_cost);
            var o = Number(j.other_cost);
            return (s > 0) || (m > 0) || (o > 0);
        }

        function calcJobProfit(j) {
            var amount = Number(j.amount || 0);
            if (!amount || amount <= 0) return null;
            if (!jobHasAnyCost(j)) return null;
            var staff = Number(j.staff_cost) || 0;
            var mat = Number(j.materials_cost) || 0;
            var other = Number(j.other_cost) || 0;
            return amount - staff - mat - other;
        }

        function buildJobCostSectionHtml(j) {
            // Owner only: same gate as revenue (unlocked or no PIN set)
            var ownerOk = (typeof revenueUnlocked !== 'undefined' && revenueUnlocked) ||
                (typeof hasOwnerPin !== 'undefined' && !hasOwnerPin);
            if (!ownerOk) {
                return '<div class="job-cost-box"><h4>Job profit (direct costs)</h4>' +
                    '<p class="job-cost-locked">🔒 Unlock revenue with your owner PIN to view and edit costs &amp; profit.</p></div>';
            }
            var staff = j.staff_cost != null ? Number(j.staff_cost) : '';
            var mat = j.materials_cost != null ? Number(j.materials_cost) : '';
            var other = j.other_cost != null ? Number(j.other_cost) : '';
            if (staff === 0) staff = '';
            if (mat === 0) mat = '';
            if (other === 0) other = '';
            var profit = calcJobProfit(j);
            var profitHtml = (profit === null)
                ? '<strong class="muted">—</strong><span style="font-size:12px;color:var(--slate);">Add costs to see profit</span>'
                : ('<strong>' + formatMoney(profit) + '</strong>' +
                    (Number(j.amount) > 0
                        ? '<span style="font-size:12px;color:var(--slate);">' +
                          Math.round((profit / Number(j.amount)) * 100) + '% margin</span>'
                        : ''));
            return '<div class="job-cost-box" id="jobCostBox">' +
                '<h4>Job profit (direct costs) · owner</h4>' +
                '<div class="job-cost-row"><label>Staff cost (' + moneySymbol() + ')</label>' +
                '<input type="number" id="jdStaffCost" min="0" step="100" placeholder="0" value="' + staff + '" oninput="refreshJobProfitPreview()" /></div>' +
                '<div class="job-cost-row"><label>Materials (' + moneySymbol() + ')</label>' +
                '<input type="number" id="jdMaterialsCost" min="0" step="100" placeholder="0" value="' + mat + '" oninput="refreshJobProfitPreview()" /></div>' +
                '<div class="job-cost-row"><label>Other (' + moneySymbol() + ')</label>' +
                '<input type="number" id="jdOtherCost" min="0" step="100" placeholder="0" value="' + other + '" oninput="refreshJobProfitPreview()" /></div>' +
                '<div class="job-profit-line"><span style="font-size:13px;font-weight:700;color:var(--ink);">Profit</span>' +
                '<span id="jdProfitDisplay" style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;">' + profitHtml + '</span></div>' +
                '<button type="button" class="btn btn-primary btn-sm" style="width:100%;margin-top:12px;" onclick="saveJobCosts(\'' + j.id + '\')">Save costs</button>' +
                '<p style="font-size:11px;color:var(--slate);margin-top:8px;line-height:1.4;">Amount − staff − materials − other. Not full business net profit.</p>' +
                '</div>';
        }

        function refreshJobProfitPreview() {
            var amountEl = null;
            // amount from current job in jobsData via cost box parent — use open job id from save button
            var box = document.getElementById('jobCostBox');
            if (!box) return;
            var btn = box.querySelector('button[onclick*="saveJobCosts"]');
            var id = null;
            if (btn) {
                var m = (btn.getAttribute('onclick') || '').match(/saveJobCosts\\('([^']+)'\\)/);
                if (m) id = m[1];
            }
            var j = id && typeof findJobById === 'function' ? findJobById(id) : null;
            var amount = j ? Number(j.amount || 0) : 0;
            var staff = parseFloat((document.getElementById('jdStaffCost') || {}).value) || 0;
            var mat = parseFloat((document.getElementById('jdMaterialsCost') || {}).value) || 0;
            var other = parseFloat((document.getElementById('jdOtherCost') || {}).value) || 0;
            var disp = document.getElementById('jdProfitDisplay');
            if (!disp) return;
            if (!amount || amount <= 0) {
                disp.innerHTML = '<strong class="muted">—</strong>';
                return;
            }
            if (staff <= 0 && mat <= 0 && other <= 0) {
                disp.innerHTML = '<strong class="muted">—</strong><span style="font-size:12px;color:var(--slate);">Add costs to see profit</span>';
                return;
            }
            var profit = amount - staff - mat - other;
            disp.innerHTML = '<strong>' + formatMoney(profit) + '</strong>' +
                '<span style="font-size:12px;color:var(--slate);">' + Math.round((profit / amount) * 100) + '% margin</span>';
        }

        function saveJobCosts(id) {
            var staff = parseFloat((document.getElementById('jdStaffCost') || {}).value);
            var mat = parseFloat((document.getElementById('jdMaterialsCost') || {}).value);
            var other = parseFloat((document.getElementById('jdOtherCost') || {}).value);
            if (isNaN(staff)) staff = 0;
            if (isNaN(mat)) mat = 0;
            if (isNaN(other)) other = 0;
            if (staff < 0 || mat < 0 || other < 0) {
                showToast('Costs cannot be negative', 'error');
                return;
            }
            updateJob(id, {
                staff_cost: staff,
                materials_cost: mat,
                other_cost: other
            })
                .then(function() {
                    showToast('Costs saved', 'success');
                    return getJobs();
                })
                .then(function(jobs) {
                    jobsData = jobs || [];
                    openJobDetail(id);
                })
                .catch(function(e) {
                    var msg = (e && e.message) || 'Failed to save costs';
                    if (/column|schema|staff_cost|materials_cost/i.test(msg)) {
                        showToast('Add cost columns in Supabase (see setup SQL). ' + msg, 'error');
                    } else {
                        showToast(msg, 'error');
                    }
                });
        }

        function openJobDetail(id) {
            var j = findJobById(id);
            if (!j) {
                // Try refresh then open
                getJobs().then(function(jobs) {
                    jobsData = jobs || [];
                    var found = findJobById(id);
                    if (found) openJobDetail(id);
                    else if (typeof showToast === 'function') showToast('Job not found', 'error');
                }).catch(function() {
                    if (typeof showToast === 'function') showToast('Job not found', 'error');
                });
                return;
            }

            var mode = getJobMode(j);
            var modeLabel = mode === 'laundry' ? 'Laundry' : 'Cleaning';
            var hasNotes = j.notes && String(j.notes).trim() && String(j.notes).trim().toLowerCase() !== 'none';
            var notesText = hasNotes ? String(j.notes).trim() : 'No notes for this job.';

            var extra = '';
            if (mode === 'laundry') {
                var itemsArr = j.items;
                if (typeof itemsArr === 'string') {
                    try { itemsArr = JSON.parse(itemsArr); } catch (e) { itemsArr = []; }
                }
                if (itemsArr && itemsArr.length) {
                    extra = itemsArr.map(function(it) {
                        return (it.qty || 1) + '× ' + opsEsc(it.name || 'Item') +
                            (it.service && it.service !== serviceKeyOf(j.service) ? ' (' + opsEsc(serviceLabelOf(it.service)) + ')' : '') +
                            (it.price ? (' @ ' + formatMoneyExact(it.price)) : '');
                    }).join(', ');
                }
            } else {
                var bits = [];
                if (j.rooms) bits.push(j.rooms + ' room' + (j.rooms > 1 ? 's' : ''));
                if (j.property_size) bits.push(j.property_size);
                extra = bits.join(' · ');
            }

            var title = document.getElementById('jobDetailTitle');
            if (title) {
                title.innerHTML = '<svg class="icon"><use href="#ic-clipboard"/></svg> ' +
                    (j.client || 'Job') + ' · ' + modeLabel;
            }

            var body = document.getElementById('jobDetailBody');
            if (body) {
                var costHtml = buildJobCostSectionHtml(j);
                var paidVal = Number(j.amount_paid || 0);
                var balVal = Math.max(0, (Number(j.amount) || 0) - paidVal);
                var pickupBadge = j.pickup_code
                    ? '<div><div class="job-detail-label">Pickup code</div><div class="job-detail-value"><span class="pickup-chip">' + opsEsc(j.pickup_code) + '</span></div></div>'
                    : '';
                var paySummaryHtml = (Number(j.amount) > 0)
                    ? '<div><div class="job-detail-label">Payment</div><div class="job-detail-value">' + formatMoneyExact(paidVal) + ' paid · ' + formatMoneyExact(balVal) + ' bal</div></div>'
                    : '';
                var voidNoteHtml = (String(j.status || '').toLowerCase() === 'void' && j.void_reason)
                    ? '<div class="full"><div class="job-detail-label">Void reason</div><div class="job-notes-box">' + opsEsc(j.void_reason) + '</div></div>'
                    : '';
                var beforePhotos = Array.isArray(j.before_photos) ? j.before_photos : [];
                var afterPhotos = Array.isArray(j.after_photos) ? j.after_photos : [];
                var photosHtml = '';
                if (beforePhotos.length || afterPhotos.length) {
                    var mkStrip = function(label, arr) {
                        if (!arr.length) return '';
                        return '<div style="margin-bottom:8px;"><div class="job-detail-label" style="margin-bottom:4px;">' + label + '</div>' +
                            '<div class="photo-thumb-grid">' +
                            arr.map(function(src) {
                                return '<div class="photo-thumb-wrap"><img src="' + opsEsc(src) + '" alt="' + opsEsc(label) + '" onclick="openPhotoLightbox(\'' + escJsAttr(src) + '\')" /></div>';
                            }).join('') + '</div></div>';
                    };
                    photosHtml = '<div class="full">' + mkStrip('Before photos', beforePhotos) + mkStrip('After photos', afterPhotos) + '</div>';
                }
                body.innerHTML =
                    '<div class="job-detail-grid">' +
                    '<div><div class="job-detail-label">Client</div><div class="job-detail-value">' + (j.client || '—') + '</div></div>' +
                    '<div><div class="job-detail-label">Phone</div><div class="job-detail-value">' + (j.phone || '—') + '</div></div>' +
                    '<div><div class="job-detail-label">Service</div><div class="job-detail-value">' + (j.service || '—') + '</div></div>' +
                    '<div><div class="job-detail-label">Status</div><div class="job-detail-value"><span class="status-badge ' + (j.status || '') + '">' + (j.status || '—') + '</span></div></div>' +
                    '<div><div class="job-detail-label">Date</div><div class="job-detail-value">' + (j.date || '—') + '</div></div>' +
                    '<div><div class="job-detail-label">Amount</div><div class="job-detail-value">' + formatMoneyExact(j.amount) + '</div></div>' +
                    paySummaryHtml + pickupBadge + jobPricingDetailHtml(j) +
                    (extra ? '<div class="full"><div class="job-detail-label">' + (mode === 'laundry' ? 'Items' : 'Property') + '</div><div class="job-detail-value">' + extra + '</div></div>' : '') +
                    photosHtml +
                    buildJobToolChecklistDetailHtml(j) +
                    voidNoteHtml +
                    '<div class="full"><div class="job-detail-label">Notes</div>' +
                    '<div class="job-notes-box' + (hasNotes ? '' : ' empty') + '">' + notesText.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</div></div>' +
                    '<div class="full"><div class="job-detail-label">Assigned staff</div><div class="job-detail-value" id="jobDetailStaff">Loading…</div></div>' +
                    '<div class="full">' + costHtml + '</div>' +
                    '</div>';
            }

            var actions = document.getElementById('jobDetailActions');
            if (actions) {
                var phone = (j.phone || '').replace(/[^\d+]/g, '');
                var tel = phone ? ('<a class="btn btn-secondary btn-sm" href="tel:' + phone + '">Call</a>') : '';
                var wa = '<button type="button" class="btn btn-whatsapp btn-sm" onclick="sendSingleWhatsApp(\'' +
                    String(j.client || '').replace(/'/g, "\\'") + '\', \'' + String(j.phone || '').replace(/'/g, "\\'") +
                    '\')">WhatsApp</button>';
                var statusBtns = '';
                var isVoid = String(j.status || '').toLowerCase() === 'void';
                if (!isVoid) {
                    if (j.status === 'draft') {
                        statusBtns = '<button type="button" class="btn btn-primary btn-sm" onclick="finishDraftJob(\'' + j.id + '\');">Finish details</button>';
                    } else if (j.status === 'pending') {
                        statusBtns = '<button type="button" class="btn btn-success btn-sm" onclick="updateJobStatus(\'' + j.id + '\',\'in-progress\');closeJobDetail();">Start job</button>';
                    } else if (j.status === 'in-progress') {
                        statusBtns = '<button type="button" class="btn btn-success btn-sm" onclick="updateJobStatus(\'' + j.id + '\',\'completed\');closeJobDetail();">Mark complete</button>';
                    } else if (j.status === 'completed' && getJobMode(j) === 'laundry') {
                        statusBtns = '<button type="button" class="btn btn-primary btn-sm" onclick="closeJobDetail();markJobCollected(\'' + j.id + '\');">Mark collected</button>';
                    }
                }
                var payBtn = !isVoid
                    ? '<button type="button" class="btn btn-outline btn-sm" onclick="closeJobDetail();openJobPaymentModal(\'' + j.id + '\')">Record pay</button>'
                    : '';
                var printBtn = '<button type="button" class="btn btn-outline btn-sm" onclick="printJobReceipt(\'' + j.id + '\')">Print receipt</button>';
                var tagsBtn = getJobMode(j) === 'laundry'
                    ? '<button type="button" class="btn btn-outline btn-sm" onclick="printGarmentTags(\'' + j.id + '\')">Print tags</button>' : '';
                var receiptBtn = getJobMode(j) === 'laundry'
                    ? '<button type="button" class="btn btn-outline btn-sm" onclick="shareJobReceipt(\'' + j.id + '\')">Share receipt</button>' : '';
                actions.innerHTML = statusBtns + payBtn + printBtn + tagsBtn + receiptBtn + tel + wa +
                    '<button type="button" class="btn btn-outline btn-sm" onclick="closeJobDetail()">Close</button>';
            }

            var overlay = document.getElementById('jobDetailOverlay');
            if (overlay) overlay.classList.add('active');
            // Load assigned staff names
            var staffEl = document.getElementById('jobDetailStaff');
            if (staffEl && j.id) {
                apiFetch('/jobs/' + encodeURIComponent(j.id) + '/staff')
                    .then(function(res) { return res.ok ? res.json() : []; })
                    .then(function(rows) {
                        if (!rows || !rows.length) {
                            staffEl.textContent = 'None assigned';
                            return;
                        }
                        staffEl.textContent = rows.map(function(r) {
                            var name = r.name || 'Staff';
                            return name + (r.role === 'lead' ? ' (Lead)' : ' (Crew)');
                        }).join(', ');
                    })
                    .catch(function() {
                        if (staffEl) staffEl.textContent = '—';
                    });
            }
        }


        document.addEventListener('click', function(e) {
            document.querySelectorAll('details.job-more[open]').forEach(function(d) {
                if (!d.contains(e.target)) d.removeAttribute('open');
            });
        });

        function renderJobs(jobs) {
            jobs = jobs || jobsData || [];
            var tbody = document.getElementById('jobsTable');
            var mobileList = document.getElementById('jobsMobileList');
            if (!tbody && !mobileList) {
                console.warn('jobsTable / jobsMobileList missing');
                return;
            }
            var filter = document.getElementById('jobFilter') ? document.getElementById('jobFilter').value : 'all';
            var filtered = jobs.filter(function(j) {
                var modeOk = getJobMode(j) === currentServiceType;
                var locOk = typeof jobMatchesLocationFilter === 'function' ? jobMatchesLocationFilter(j) : true;
                return modeOk && locOk;
            });
            var modeLabel = currentServiceType === 'laundry' ? 'laundry' : (currentServiceType === 'auto' ? 'auto' : 'cleaning');

            if (filter === 'void') {
                filtered = filtered.filter(function(j) {
                    return String(j.status || '').toLowerCase() === 'void';
                });
            } else if (filter !== 'all') {
                filtered = filtered.filter(function(j) {
                    return j.status === filter;
                });
            } else {
                filtered = filtered.filter(function(j) {
                    return String(j.status || '').toLowerCase() !== 'void';
                });
            }

            var qEl = document.getElementById('jobsSearch');
            var q = qEl ? qEl.value.trim().toLowerCase() : '';
            if (q) {
                filtered = filtered.filter(function(j) {
                    var noteForSearch = String(j.notes || '').trim().toLowerCase() === 'none' ? '' : j.notes;
                    var blob = [j.client, j.phone, j.service, j.status, noteForSearch, j.number, j.order_number, j.property_size]
                        .map(function(x) { return String(x || '').toLowerCase(); }).join(' ');
                    return blob.indexOf(q) !== -1;
                });
            }

            function jobDetailLine(j) {
                var detail = '';
                if (getJobMode(j) === 'laundry' && j.items && j.items.length) {
                    var itemsArr = typeof j.items === 'string' ? (function() { try { return JSON.parse(j.items); } catch (e) { return []; } })() : j.items;
                    if (itemsArr && itemsArr.length) {
                        detail = itemsArr.map(function(it) { return (it.qty || 1) + '× ' + (it.name || ''); }).join(', ');
                    }
                } else if (getJobMode(j) === 'cleaning') {
                    var bits = [];
                    if (j.rooms) bits.push(j.rooms + ' room' + (j.rooms > 1 ? 's' : ''));
                    if (j.property_size) bits.push(j.property_size);
                    detail = bits.join(' · ');
                }
                return detail;
            }

            function jobPrimaryBtn(j) {
                var actionButtons = '';
                if (j.status === 'draft') {
                    actionButtons = '<button type="button" class="btn btn-primary btn-sm" onclick="event.stopPropagation();finishDraftJob(\'' + j.id + '\')">Finish details</button>';
                } else if (j.status === 'pending') {
                    actionButtons = '<button type="button" class="btn btn-success btn-sm" onclick="event.stopPropagation();updateJobStatus(\'' + j.id + '\', \'in-progress\')">Start</button>';
                } else if (j.status === 'in-progress') {
                    actionButtons = '<button type="button" class="btn btn-success btn-sm" onclick="event.stopPropagation();updateJobStatus(\'' + j.id + '\', \'completed\')">Complete</button>';
                } else if (j.status === 'completed' && currentServiceType === 'laundry') {
                    actionButtons = '<button type="button" class="btn btn-primary btn-sm" onclick="event.stopPropagation();markJobCollected(\'' + j.id + '\')">Collected</button>';
                }
                return actionButtons;
            }

            function jobMoreMenu(j) {
                var phoneEsc = typeof escJsAttr === 'function' ? escJsAttr(j.phone || '') : String(j.phone || '').replace(/'/g, "\\'");
                var clientEsc = typeof escJsAttr === 'function' ? escJsAttr(j.client || '') : String(j.client || '').replace(/'/g, "\\'");
                var isVoid = String(j.status || '').toLowerCase() === 'void';
                var moreItems = '';
                moreItems += '<button type="button" onclick="event.stopPropagation();openJobDetail(\'' + j.id + '\')">View details</button>';
                if (!isVoid) {
                    moreItems += '<button type="button" onclick="event.stopPropagation();openJobPaymentModal(\'' + j.id + '\')">Record payment</button>';
                }
                moreItems += '<button type="button" onclick="event.stopPropagation();printJobReceipt(\'' + j.id + '\')">Print receipt</button>';
                if (getJobMode(j) === 'laundry') {
                    moreItems += '<button type="button" onclick="event.stopPropagation();printGarmentTags(\'' + j.id + '\')">Print garment tags</button>';
                }
                moreItems += '<button type="button" onclick="event.stopPropagation();sendSingleWhatsApp(\'' + clientEsc + '\', \'' + phoneEsc + '\')">WhatsApp</button>';
                if (!isVoid && (j.status === 'draft' || j.status === 'pending' || j.status === 'in-progress')) {
                    moreItems += '<button type="button" class="danger" onclick="event.stopPropagation();updateJobStatus(\'' + j.id + '\', \'cancelled\')">Cancel job</button>';
                }
                if (!isVoid) {
                    moreItems += '<button type="button" class="danger" onclick="event.stopPropagation();deleteJobItem(\'' + j.id + '\')">Void order</button>';
                }
                return moreItems;
            }

            function shortService(svc) {
                var s = String(svc || 'N/A');
                // Strip decorative broom/laundry emojis from labels (not mode switcher)
                s = s.replace(/^🧹\s*/, '').replace(/^👕\s*/, '').replace(/^🧺\s*/, '').replace(/^🧼\s*/, '');
                s = s.replace(/,?\s*totalling\s+[\d,.]+\s*naira\.?/i, '');
                s = s.replace(/,?\s*totalling\s+[\d,.]+/i, '');
                s = s.replace(/\s+/g, ' ').trim();
                if (s.length > 56) s = s.slice(0, 53) + '…';
                return s;
            }

            if (filtered.length === 0) {
                var q2 = qEl ? qEl.value.trim() : '';
                var emptyInner = q2
                    ? ('<strong>No matches</strong><span>Nothing found for “' + q2 + '”. Try another name or clear search.</span>')
                    : ('<strong>No ' + modeLabel + ' jobs yet</strong><span>Add your first job to start tracking work and payments.</span><button type="button" class="btn btn-primary btn-sm" onclick="openModal(\'job\')">+ New job</button>');
                if (tbody) {
                    tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state">' + emptyInner + '</div></td></tr>';
                }
                if (mobileList) {
                    mobileList.innerHTML = '<div class="empty-state" style="padding:28px 12px;">' + emptyInner + '</div>';
                }
                return;
            }

            if (tbody) {
                tbody.innerHTML = filtered.map(function(j, i) {
                    var detail = jobDetailLine(j);
                    var hasNotes = j.notes && String(j.notes).trim() && String(j.notes).trim().toLowerCase() !== 'none';
                    var noteIcon = hasNotes ? '<span class="note-pill" title="Has notes">📝 Note</span>' : '';
                    var toolBadge = typeof jobToolBadgeHtml === 'function' ? jobToolBadgeHtml(j) : '';
                    var primary = jobPrimaryBtn(j);
                    var moreItems = jobMoreMenu(j);
                    return '<tr class="job-row" onclick="openJobDetail(\'' + j.id + '\')">' +
                        '<td>' + (i + 1) + '</td>' +
                        '<td><strong>' + j.client + '</strong>' + noteIcon + toolBadge +
                        '<br><span style="font-size:11px;color:var(--slate);">' + (j.phone || '') + '</span>' + jobOrderTag(j) + '</td>' +
                        '<td>' + shortService(j.service) +
                        (detail ? '<br><span style="font-size:11px;color:var(--slate);">' + detail + '</span>' : '') +
                        '</td>' +
                        '<td>' + (j.date || 'N/A') + jobDueChip(j, true) + '</td>' +
                        '<td><strong>' + formatMoney(j.amount) + '</strong></td>' +
                        '<td><span class="status-pill status-' + String(j.status || '').replace(/\\s+/g, '-') + '">' + String(j.status || '').replace(/-/g, ' ') + '</span></td>' +
                        '<td><div class="job-actions" onclick="event.stopPropagation()">' +
                        '<div class="job-actions-primary">' +
                        (primary || '') +
                        '<details class="job-more">' +
                        '<summary title="More actions" onclick="event.stopPropagation()">···</summary>' +
                        '<div class="job-more-menu">' + moreItems + '</div>' +
                        '</details>' +
                        '</div></div></td>' +
                        '</tr>';
                }).join('');
            }

            if (mobileList) {
                mobileList.innerHTML = filtered.map(function(j) {
                    var detail = jobDetailLine(j);
                    var hasNotes = j.notes && String(j.notes).trim() && String(j.notes).trim().toLowerCase() !== 'none';
                    var noteIcon = hasNotes ? '<span class="note-pill" title="Has notes">📝 Note</span>' : '';
                    var toolBadge = typeof jobToolBadgeHtml === 'function' ? jobToolBadgeHtml(j) : '';
                    var primary = jobPrimaryBtn(j);
                    var moreItems = jobMoreMenu(j);
                    var statusCls = 'status-pill status-' + String(j.status || '').replace(/\\s+/g, '-');
                    var statusTxt = String(j.status || '').replace(/-/g, ' ');
                    return '<div class="job-card" onclick="openJobDetail(\'' + j.id + '\')">' +
                        '<div class="job-card-top">' +
                        '<div><div class="job-card-client">' + (j.client || 'Client') + noteIcon + toolBadge + '</div>' +
                        (j.phone ? '<div class="job-card-phone">' + j.phone + '</div>' : '') + (jobOrderNo(j) ? '<div class="job-orderno">#' + opsEsc(jobOrderNo(j)) + '</div>' : '') +
                        '</div>' +
                        '<span class="' + statusCls + '">' + statusTxt + '</span>' +
                        '</div>' +
                        '<div class="job-card-service">' + shortService(j.service) + '</div>' +
                        (detail ? '<div class="job-card-detail">' + detail + '</div>' : '') +
                        '<div class="job-card-meta">' +
                        '<span class="job-card-date">' + (j.date || '—') + jobDueChip(j, false) + '</span>' +
                        '<span class="job-card-amount">' + formatMoney(j.amount) + '</span>' +
                        '</div>' +
                        '<div class="job-card-actions" onclick="event.stopPropagation()">' +
                        (primary || '') +
                        '<details class="job-more">' +
                        '<summary title="More actions" onclick="event.stopPropagation()">···</summary>' +
                        '<div class="job-more-menu">' + moreItems + '</div>' +
                        '</details>' +
                        '</div>' +
                        '</div>';
                }).join('');
            }
        }


        function escJsAttr(s) {
            return String(s == null ? '' : s)
                .replace(/\\/g, '\\\\')
                .replace(/'/g, "\\'")
                .replace(/\n/g, ' ')
                .replace(/\r/g, '');
        }

        function normalizeWaPhone(phone) {
            var digits = String(phone || '').replace(/\D/g, '');
            if (!digits) return null;
            if (digits.indexOf('00') === 0) digits = digits.substring(2);
            // Nigeria: 0 + 10 digits
            if (digits.charAt(0) === '0' && digits.length === 11) {
                digits = '234' + digits.substring(1);
            }
            // Nigeria: 10 digits starting 7/8/9
            else if (digits.length === 10 && /^[789]/.test(digits)) {
                digits = '234' + digits;
            }
            // Ghana: 0 + 9 digits
            else if (digits.charAt(0) === '0' && digits.length === 10) {
                digits = '233' + digits.substring(1);
            }
            if (/^234\d{10}$/.test(digits) || /^233\d{9}$/.test(digits)) return digits;
            if (digits.length >= 11 && digits.length <= 15) return digits;
            return null;
        }

        function renderClientsFromSearch() {
            if (typeof clientsData !== 'undefined' && clientsData && clientsData.length) {
                renderClients(clientsData);
            } else {
                getClients().then(function(c) { renderClients(c || []); }).catch(function() {});
            }
        }

        function renderClients(clients) {
            clients = clients || [];
            var tbody = document.getElementById('clientsTable');
            var qEl = document.getElementById('clientsSearch');
            var q = qEl ? qEl.value.trim().toLowerCase() : '';
            var list = clients;
            if (q) {
                list = clients.filter(function(c) {
                    var blob = [c.name, c.phone, c.email, c.location, c.notes]
                        .map(function(x) { return String(x || '').toLowerCase(); }).join(' ');
                    return blob.indexOf(q) !== -1;
                });
            }
            if (list.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state">' +
                    (q
                        ? ('<strong>No matches</strong><span>No clients match “' + qEl.value.trim() + '”.</span>')
                        : ('<strong>No clients yet</strong><span>Save client details once — reuse them on every job.</span><button type="button" class="btn btn-primary btn-sm" onclick="openModal(\'client\')">+ Add client</button>')) +
                    '</div></td></tr>';
                return;
            }
            tbody.innerHTML = list.map(function(c, i) {
                var clientJobs = jobsData ? jobsData.filter(function(j) {
                    return String(j.status || '').toLowerCase() !== 'void' && j.client === c.name;
                }) : [];
                var totalSpent = clientJobs.filter(function(j) {
                    return j.status === 'completed' || j.status === 'delivered' || j.status === 'collected';
                }).reduce(function(sum, j) {
                    return sum + (j.amount || 0);
                }, 0);
                return '<tr>' +
                    '<td>' + (i + 1) + '</td>' +
                    '<td><strong>' + c.name + '</strong></td>' +
                    '<td>' + (c.phone || 'N/A') + '</td>' +
                    '<td>' + (c.location || 'N/A') + '</td>' +
                    '<td>' + clientJobs.length + '</td>' +
                    '<td><strong>' + formatMoney(totalSpent) + '</strong></td>' +
                    '<td><div class="job-actions" onclick="event.stopPropagation()">' +
                    '<div class="job-actions-primary">' +
                    '<button type="button" class="btn btn-outline btn-sm" onclick="editClient(\'' + escJsAttr(c.id) + '\')">Edit</button>' +
                    '<button type="button" class="btn btn-whatsapp btn-sm" onclick="sendSingleWhatsApp(\'' + escJsAttr(c.name) + '\', \'' + escJsAttr(c.phone || '') + '\')">WhatsApp</button>' +
                    '<details class="job-more">' +
                    '<summary title="More actions" onclick="event.stopPropagation()">···</summary>' +
                    '<div class="job-more-menu">' +
                    '<button type="button" class="danger" onclick="event.stopPropagation();deleteClientItem(\'' + escJsAttr(c.id) + '\')">Delete client</button>' +
                    '</div></details>' +
                    '</div></div></td>' +
                    '</tr>';
            }).join('');
        }


        var staffListCache = [];
        var staffAssignmentCounts = {};

        function fetchStaffAssignmentCounts() {
            return apiFetch('/staff-assignment-counts').then(function(res) {
                if (!res.ok) return {};
                return res.json();
            }).then(function(counts) {
                staffAssignmentCounts = counts || {};
                return staffAssignmentCounts;
            }).catch(function() {
                staffAssignmentCounts = {};
                return {};
            });
        }

        function collectStaffAssignments() {
            var box = document.getElementById('jobStaffAssign');
            if (!box) return [];
            var rows = box.querySelectorAll('.staff-assign-row');
            var out = [];
            rows.forEach(function(row) {
                var cb = row.querySelector('input[type="checkbox"]');
                if (!cb || !cb.checked) return;
                var roleSel = row.querySelector('select.staff-role');
                out.push({
                    staff_id: cb.value,
                    role: roleSel && roleSel.value === 'lead' ? 'lead' : 'crew'
                });
            });
            // Ensure one lead if any selected
            if (out.length) {
                var hasLead = out.some(function(a) { return a.role === 'lead'; });
                if (!hasLead) out[0].role = 'lead';
            }
            return out;
        }

        function setJobStaffAssignments(jobId, assignments) {
            return fetch(API_URL + '/jobs/' + jobId + '/staff', {
                method: 'PUT',
                headers: getHeaders(),
                body: JSON.stringify({ staff_assignments: assignments || [] })
            }).then(function(res) {
                if (!res.ok) return parseApiError(res);
                return res.json();
            });
        }

        function loadStaffAssignUI(selectedIds, roleMap) {
            selectedIds = selectedIds || [];
            roleMap = roleMap || {};
            var box = document.getElementById('jobStaffAssign');
            if (!box) return Promise.resolve();
            return getStaff().then(function(staff) {
                staffListCache = staff || [];
                if (!staffListCache.length) {
                    box.innerHTML = '<p style="font-size:12px;color:var(--slate);margin:0;">No staff yet. Add team members under Staff, then assign them here.</p>';
                    return;
                }
                box.innerHTML = staffListCache.map(function(s) {
                    var checked = selectedIds.indexOf(s.id) !== -1;
                    var role = roleMap[s.id] || 'crew';
                    return '<label class="staff-assign-row">' +
                        '<input type="checkbox" value="' + escJsAttr(s.id) + '"' + (checked ? ' checked' : '') + ' />' +
                        '<span>' + escJsAttr(s.name) + (s.role ? ' <span style="color:var(--slate);font-weight:500;">(' + escJsAttr(s.role) + ')</span>' : '') + '</span>' +
                        '<select class="staff-role" onclick="event.stopPropagation()">' +
                        '<option value="crew"' + (role !== 'lead' ? ' selected' : '') + '>Crew</option>' +
                        '<option value="lead"' + (role === 'lead' ? ' selected' : '') + '>Lead</option>' +
                        '</select></label>';
                }).join('');
            }).catch(function() {
                box.innerHTML = '<p style="font-size:12px;color:var(--slate);margin:0;">Could not load staff.</p>';
            });
        }

        function openStaffJobs(staffId, staffName) {
            var overlay = document.getElementById('staffJobsOverlay');
            var title = document.getElementById('staffJobsTitle');
            var sub = document.getElementById('staffJobsSub');
            var list = document.getElementById('staffJobsList');
            if (!overlay || !list) return;
            if (title) title.textContent = (staffName || 'Staff') + ' — assigned jobs';
            if (sub) sub.textContent = 'Loading…';
            list.innerHTML = '';
            overlay.classList.add('active');
            apiFetch('/staff/' + encodeURIComponent(staffId) + '/jobs')
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    return res.json();
                })
                .then(function(data) {
                    var jobs = (data && data.jobs) || [];
                    if (sub) sub.textContent = jobs.length ? (jobs.length + ' job(s)') : 'No jobs assigned yet';
                    if (!jobs.length) {
                        list.innerHTML = '<p style="color:var(--slate);font-size:13px;">Assign them when creating or editing a job.</p>';
                        return;
                    }
                    list.innerHTML = jobs.map(function(j) {
                        var role = j.assignment_role === 'lead' ? 'Lead' : 'Crew';
                        return '<div class="staff-job-row" onclick="closeStaffJobs();openJobDetail(\'' + escJsAttr(j.id) + '\')">' +
                            '<div><strong>' + escJsAttr(j.client || 'Job') + '</strong><br>' +
                            '<span style="color:var(--slate);font-size:12px;">' + escJsAttr(j.date || '') + ' · ' + role + '</span></div>' +
                            '<div style="text-align:right;"><span class="status-badge ' + escJsAttr(j.status || '') + '">' + escJsAttr(j.status || '') + '</span><br>' +
                            '<strong>' + formatMoney(j.amount || 0) + '</strong></div></div>';
                    }).join('');
                })
                .catch(function(e) {
                    if (sub) sub.textContent = 'Could not load jobs';
                    list.innerHTML = '<p style="color:#B91C1C;font-size:13px;">' + escJsAttr((e && e.message) || 'Error') + '</p>';
                });
        }
        function closeStaffJobs() {
            var overlay = document.getElementById('staffJobsOverlay');
            if (overlay) overlay.classList.remove('active');
        }

        function renderStaff() {
            Promise.all([getStaff(), fetchStaffAssignmentCounts()])
                .then(function(results) {
                    var staff = results[0] || [];
                    staffListCache = staff;
                    var tbody = document.getElementById('staffTable');
                    if (!staff.length) {
                        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--slate);">No staff members yet. Add your team, then assign them on jobs.</td></tr>';
                        return;
                    }
                    tbody.innerHTML = staff.map(function(s, i) {
                        var count = (s.jobs_assigned != null ? s.jobs_assigned : null);
                        if (count == null) {
                            count = staffAssignmentCounts[s.id] != null
                                ? staffAssignmentCounts[s.id]
                                : (staffAssignmentCounts[String(s.id)] != null ? staffAssignmentCounts[String(s.id)] : 0);
                        }
                        var roleBadge = '<span class="status-badge" style="background:var(--blue-light);color:var(--blue);font-size:11px;">' + opsEsc(s.access_role || 'attendant') + '</span>';
                        var loginBadge = (s.login_enabled && s.has_pin)
                            ? '<span class="status-badge" style="background:#DCFCE7;color:#15803D;font-size:11px;">PIN active</span>'
                            : '<span style="font-size:11px;color:var(--slate);">Directory only</span>';
                        return '<tr>' +
                            '<td>' + (i + 1) + '</td>' +
                            '<td><strong>' + (s.name || '') + '</strong></td>' +
                            '<td data-label="Phone">' + (s.phone || 'N/A') + '</td>' +
                            '<td data-label="Role">' + (s.role || 'Cleaner') + '</td>' +
                            '<td data-label="Access">' + roleBadge + '</td>' +
                            '<td data-label="Login">' + loginBadge + '</td>' +
                            '<td data-label="Jobs assigned"><button type="button" class="btn btn-outline btn-sm" title="View assigned jobs" onclick="openStaffJobs(\'' + escJsAttr(s.id) + '\', \'' + escJsAttr(s.name || '') + '\')">' + count + '</button></td>' +
                            '<td><div class="job-actions" onclick="event.stopPropagation()">' +
                            '<div class="job-actions-primary">' +
                            '<button type="button" class="btn btn-outline btn-sm" onclick="openEditStaffAccess(\'' + escJsAttr(s.id) + '\')">PIN / Role</button>' +
                            '<button type="button" class="btn btn-whatsapp btn-sm" onclick="sendSingleWhatsApp(\'' + escJsAttr(s.name) + '\', \'' + escJsAttr(s.phone || '') + '\')">WhatsApp</button>' +
                            '<details class="job-more">' +
                            '<summary title="More actions" onclick="event.stopPropagation()">···</summary>' +
                            '<div class="job-more-menu">' +
                            '<button type="button" onclick="event.stopPropagation();openStaffJobs(\'' + escJsAttr(s.id) + '\', \'' + escJsAttr(s.name || '') + '\')">View jobs</button>' +
                            '<button type="button" class="danger" onclick="event.stopPropagation();deleteStaffItem(\'' + escJsAttr(s.id) + '\')">Delete staff</button>' +
                            '</div></details>' +
                            '</div></div></td>' +
                            '</tr>';
                    }).join('');
                })
                .catch(function(e) {
                    console.error('Failed to render staff:', e);
                    var tbody = document.getElementById('staffTable');
                    if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--slate);">Failed to load staff</td></tr>';
                });
        }

        var invoicesData = [];


        function isQuotation(inv) {
            if (!inv) return false;
            if (inv.doc_type === 'quotation') return true;
            if (inv.doc_type === 'invoice' && inv.quote_status === 'converted') return false;
            if (inv.status === 'quotation') return true;
            var qs = inv.quote_status || inv.status;
            return qs === 'draft' || qs === 'sent' || qs === 'approved' || qs === 'expired';
        }

        function getQuoteStatus(inv) {
            if (!isQuotation(inv)) return null;
            var qs = inv.quote_status || inv.status || 'draft';
            if (qs === 'quotation') qs = 'draft';
            // auto-expired
            if (inv.valid_until && (qs === 'draft' || qs === 'sent')) {
                try {
                    var d = new Date(inv.valid_until);
                    var today = new Date();
                    today.setHours(0,0,0,0);
                    if (d < today) return 'expired';
                } catch (e) {}
            }
            return qs;
        }

        var quoteLineItems = [];

        function quoteLineItemsHtml() {
            var html = '<div class="form-group full-width" id="quoteLinesWrap">' +
                '<label>Line items</label>' +
                '<div style="display:grid;grid-template-columns:1fr 72px 100px 36px;gap:6px;margin-bottom:4px;font-size:11px;font-weight:700;color:var(--slate);">' +
                '<span>Service / room</span><span>Qty</span><span>Unit price</span><span></span></div>' +
                '<div id="quoteLinesList" style="display:flex;flex-direction:column;gap:8px;margin-bottom:8px;"></div>' +
                '<button type="button" class="btn btn-outline btn-sm" onclick="addQuoteLine()">+ Add line</button>' +
                '<p style="font-size:12px;color:var(--slate);margin:8px 0 0;">Type the price on each line — the total amount fills in automatically.</p>' +
                '</div>';
            return html;
        }

        function addQuoteLine(row) {
            row = row || { name: '', qty: 1, unit_price: '' };
            quoteLineItems.push(row);
            renderQuoteLines();
            bindQuoteLineEvents();
            // Focus the new name field
            setTimeout(function() {
                var list = document.getElementById('quoteLinesList');
                if (!list) return;
                var names = list.querySelectorAll('.quote-line-name');
                if (names.length) names[names.length - 1].focus();
            }, 0);
        }

        function removeQuoteLine(i) {
            quoteLineItems.splice(i, 1);
            renderQuoteLines();
            bindQuoteLineEvents();
        }

        function calcQuoteTotal() {
            var total = 0;
            (quoteLineItems || []).forEach(function(row) {
                var qty = Number(row.qty) || 0;
                var price = Number(row.unit_price != null ? row.unit_price : row.price) || 0;
                total += qty * price;
            });
            return total;
        }

        function syncQuoteAmountField() {
            var amountEl = document.getElementById('invAmount');
            if (!amountEl) return;
            var total = calcQuoteTotal();
            amountEl.value = total ? String(total) : '';
            // Total is driven by lines; still allow manual override if they clear all lines
            amountEl.readOnly = !!(quoteLineItems && quoteLineItems.length);
            amountEl.placeholder = quoteLineItems && quoteLineItems.length ? 'Auto from line items' : '0';
        }

        function renderQuoteLines() {
            var list = document.getElementById('quoteLinesList');
            if (!list) return;
            if (!quoteLineItems.length) {
                list.innerHTML = '<p style="font-size:12px;color:var(--slate);">No lines yet — add rooms/services and set qty + price.</p>';
                syncQuoteAmountField();
                return;
            }
            list.innerHTML = quoteLineItems.map(function(row, i) {
                var qty = row.qty != null && row.qty !== '' ? row.qty : 1;
                var price = row.unit_price != null ? row.unit_price : (row.price != null ? row.price : '');
                var name = String(row.name || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
                return '<div class="quote-line-row" style="display:grid;grid-template-columns:1fr 72px 100px 36px;gap:6px;align-items:center;">' +
                    '<input type="text" class="quote-line-name" data-qi="' + i + '" value="' + name + '" placeholder="e.g. Living room deep clean" autocomplete="off" />' +
                    '<input type="number" class="quote-line-qty" data-qi="' + i + '" min="0" step="any" value="' + qty + '" placeholder="Qty" />' +
                    '<input type="number" class="quote-line-price" data-qi="' + i + '" min="0" step="any" value="' + price + '" placeholder="Price" />' +
                    '<button type="button" class="btn btn-outline btn-sm" style="padding:4px 8px;" data-remove-qi="' + i + '" title="Remove line">×</button>' +
                    '</div>';
            }).join('');
            syncQuoteAmountField();
        }

        function bindQuoteLineEvents() {
            var list = document.getElementById('quoteLinesList');
            if (!list || list._quoteBound) return;
            list._quoteBound = true;
            list.addEventListener('input', function(e) {
                var t = e.target;
                if (!t || t.getAttribute('data-qi') == null) return;
                var i = parseInt(t.getAttribute('data-qi'), 10);
                if (isNaN(i) || !quoteLineItems[i]) return;
                if (t.classList.contains('quote-line-name')) {
                    quoteLineItems[i].name = t.value;
                    // Do NOT re-render — keeps focus while typing
                    return;
                }
                if (t.classList.contains('quote-line-qty')) {
                    quoteLineItems[i].qty = t.value === '' ? '' : (Number(t.value) || 0);
                    syncQuoteAmountField();
                    return;
                }
                if (t.classList.contains('quote-line-price')) {
                    var n = t.value === '' ? '' : (Number(t.value) || 0);
                    quoteLineItems[i].unit_price = n;
                    quoteLineItems[i].price = n;
                    syncQuoteAmountField();
                }
            });
            list.addEventListener('click', function(e) {
                var btn = e.target.closest('[data-remove-qi]');
                if (!btn) return;
                e.preventDefault();
                var i = parseInt(btn.getAttribute('data-remove-qi'), 10);
                if (!isNaN(i)) removeQuoteLine(i);
            });
        }

        function updateQuoteLine(i, field, val) {
            if (!quoteLineItems[i]) return;
            if (field === 'qty' || field === 'unit_price') {
                quoteLineItems[i][field] = val === '' ? '' : (Number(val) || 0);
                if (field === 'unit_price') quoteLineItems[i].price = quoteLineItems[i].unit_price;
                syncQuoteAmountField();
            } else {
                quoteLineItems[i][field] = val;
            }
        }

        function setQuoteStatus(id, status) {
            fetch(API_URL + '/invoices/' + id, {
                method: 'PUT',
                headers: getHeaders(),
                body: JSON.stringify({ status: status, quote_status: status })
            })
                .then(function(res) {
                    return res.json().then(function(body) {
                        if (!res.ok) throw new Error((body && body.error) || 'Update failed');
                        return body;
                    });
                })
                .then(function() {
                    showToast('Quotation marked ' + status, 'success');
                    renderInvoices();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Could not update status', 'error');
                });
        }

        function convertQuotationToInvoice(id) {
            if (!confirm('Convert this quotation into an invoice? You can then collect payment and share the invoice PDF.')) return;
            fetch(API_URL + '/invoices/' + id + '/convert-to-invoice', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({})
            })
                .then(function(res) {
                    return res.json().then(function(body) {
                        if (!res.ok) throw new Error((body && body.error) || 'Convert failed');
                        return body;
                    });
                })
                .then(function() {
                    showToast('Converted to invoice', 'success');
                    renderInvoices();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Could not convert', 'error');
                });
        }

        function renderInvoices() {
            getInvoices()
                .then(function(invoices) {
                    invoicesData = invoices || [];
                    var tbody = document.getElementById('invoicesTable');
                    if (!tbody) return;
                    var docFilter = document.getElementById('invoiceDocFilter');
                    var filterVal = docFilter ? docFilter.value : 'all';
                    var list = (invoices || []).filter(function(inv) {
                        var isVoid = String(inv.status || '').toLowerCase() === 'void';
                        if (filterVal === 'void') return isVoid;
                        if (isVoid) return false;
                        if (filterVal === 'quotation') return isQuotation(inv);
                        if (filterVal === 'invoice') return !isQuotation(inv);
                        return true;
                    });
                    if (!list.length) {
                        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--slate);">No documents yet</td></tr>';
                        return;
                    }
                    tbody.innerHTML = list.map(function(inv, i) {
                        var date = inv.date ? new Date(inv.date).toLocaleDateString('en-NG') : 'N/A';
                        var amountDue = inv.amount_due != null ? inv.amount_due : (inv.amount || 0);
                        var amountPaid = inv.amount_paid != null ? inv.amount_paid : (inv.status === 'paid' ? amountDue : 0);
                        var isVoidInv = String(inv.status || '').toLowerCase() === 'void';
                        var status = isVoidInv ? 'void' : (isQuotation(inv) ? 'quotation' : (inv.status === 'overdue' ? 'overdue' : deriveInvoiceStatus(amountDue, amountPaid)));
                        if (!isVoidInv && status !== 'quotation' && status === 'unpaid' && inv.status === 'pending') status = 'unpaid';

                        var statusColors = {
                            unpaid: 'background:#FEF3C7;color:#92400E;',
                            pending: 'background:#FEF3C7;color:#92400E;',
                            partial: 'background:#DBEAFE;color:#1E40AF;',
                            paid: 'background:#D1FAE5;color:#065F46;',
                            overdue: 'background:#FEE2E2;color:#991B1B;',
                            quotation: 'background:#EDE9FE;color:#5B21B6;',
                            void: 'background:#FEE2E2;color:#991B1B;'
                        };
                        var statusColor = statusColors[status] || statusColors.unpaid;
                        var paidLabel = amountPaid > 0 ?
                            '<br><span style="font-size:11px;color:var(--slate);">Paid ' + formatMoney(amountPaid) + '</span>' :
                            '';
                        var voidLabel = (isVoidInv && inv.void_reason) ?
                            '<br><span style="font-size:11px;color:#991B1B;">Void: ' + opsEsc(inv.void_reason) + '</span>' : '';

                        var pdfStatus = inv.pdf_url ? '<span class="invoice-pdf-status generated">✅ PDF</span>' :
                            '<span class="invoice-pdf-status not-generated">⏳ Not generated</span>';

                        var invId = escJsAttr(inv.id);
                        var actions = '<div class="inv-actions" onclick="event.stopPropagation()">';
                        if (!isVoidInv) {
                            if (isQuotation(inv)) {
                                var qs = typeof getQuoteStatus === 'function' ? getQuoteStatus(inv) : 'draft';
                                if (qs === 'draft') {
                                    actions += '<button type="button" class="btn btn-outline btn-sm" onclick="setQuoteStatus(\'' + invId + '\', \'sent\')">Mark sent</button>';
                                }
                                if (qs === 'sent' || qs === 'draft') {
                                    actions += '<button type="button" class="btn btn-outline btn-sm" onclick="setQuoteStatus(\'' + invId + '\', \'approved\')">Approve</button>';
                                }
                                if (qs === 'approved' || qs === 'sent' || qs === 'draft') {
                                    actions += '<button type="button" class="btn btn-primary btn-sm" onclick="convertQuotationToInvoice(\'' + invId + '\')">→ Invoice</button>';
                                }
                                actions += '<button type="button" class="btn btn-outline btn-sm" onclick="editInvoice(\'' + invId + '\')">Edit</button>';
                            } else {
                                if (status !== 'paid') {
                                    actions += '<button type="button" class="btn btn-success btn-sm" onclick="openRecordPayment(\'' + invId + '\')">Record pay</button>';
                                    actions += '<button type="button" class="btn btn-outline btn-sm" onclick="editInvoice(\'' + invId + '\')">Edit</button>';
                                } else {
                                    actions += '<button type="button" class="btn btn-outline btn-sm" onclick="openRecordPayment(\'' + invId + '\')">Payments</button>';
                                }
                            }
                            actions += '<button type="button" class="btn btn-whatsapp btn-sm" onclick="shareInvoiceWhatsApp(\'' + invId + '\')">WhatsApp</button>';
                            if (inv.pdf_url) {
                                actions += '<button type="button" class="btn btn-outline btn-sm" onclick="window.open(\'' + escJsAttr(inv.pdf_url) + '\',\'_blank\')">View PDF</button>';
                            } else {
                                actions += '<button type="button" class="btn btn-primary btn-sm" onclick="generateInvoicePDF(\'' + invId + '\')">PDF</button>';
                            }
                            actions += '<button type="button" class="btn btn-danger btn-sm" onclick="deleteInvoiceItem(\'' + invId + '\')">Void</button>';
                        } else {
                            if (inv.pdf_url) {
                                actions += '<button type="button" class="btn btn-outline btn-sm" onclick="window.open(\'' + escJsAttr(inv.pdf_url) + '\',\'_blank\')">View PDF</button>';
                            }
                        }
                        actions += '</div>';

                        return '<tr>' +
                            '<td>' + (i + 1) + '</td>' +
                            '<td><strong>' + (inv.number || inv.invoice_numb || 'N/A') + '</strong><br>' + pdfStatus + '</td>' +
                            '<td data-label="Client">' + (inv.client || 'N/A') + '</td>' +
                            '<td data-label="Amount"><span><strong>' + formatMoney(amountDue) + '</strong>' + paidLabel + voidLabel + '</span></td>' +
                            '<td data-label="Status"><span style="padding:2px 10px;border-radius:100px;font-size:10px;font-weight:700;' + statusColor + '">' + status + '</span></td>' +
                            '<td data-label="Date">' + date + '</td>' +
                            '<td>' + actions + '</td>' +
                            '</tr>';
                    }).join('');
                })
                .catch(function(e) {
                    console.error('Failed to render invoices:', e);
                    var tb = document.getElementById('invoicesTable'); if (tb) tb.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--red);">' + ((e && e.message) || 'Failed to load invoices') + '</td></tr>';
                });
        }

        function findInvoiceById(id) {
            var sid = String(id || '').trim();
            if (!sid) return null;
            var list = (typeof invoicesData !== 'undefined' && invoicesData) ? invoicesData : [];
            return list.find(function(x) {
                return x && String(x.id) === sid;
            }) || null;
        }

        function openRecordPayment(id) {
            var inv = findInvoiceById(id);
            if (!inv) {
                // Retry after a fresh fetch (stale list)
                getInvoices().then(function(list) {
                    invoicesData = list || [];
                    var again = findInvoiceById(id);
                    if (!again) {
                        showToast('Invoice not found — refresh the page and try again', 'error');
                        return;
                    }
                    openRecordPayment(again.id);
                }).catch(function() {
                    showToast('Invoice not found — refresh the page and try again', 'error');
                });
                return;
            }

            var amountDue = inv.amount_due != null ? Number(inv.amount_due) : Number(inv.amount || 0);
            var amountPaid = inv.amount_paid != null ? Number(inv.amount_paid) : 0;
            var remaining = Math.max(amountDue - amountPaid, 0);

            modalType = 'record-payment';
            document.getElementById('modalTitle').innerHTML = '<svg class="icon"><use href="#ic-wallet"/></svg> Record payment';
            document.getElementById('modalForm').reset();
            var f = document.getElementById('modalFormFields');
            f.innerHTML =
                '<input type="hidden" id="payInvoiceId" value="' + String(inv.id).replace(/"/g, '') + '" />' +
                '<input type="hidden" id="payAmountDue" value="' + amountDue + '" />' +
                '<input type="hidden" id="payAlreadyPaid" value="' + amountPaid + '" />' +
                '<div class="form-group full-width"><label>Client</label><input type="text" value="' + (inv.client || '').replace(/"/g, '&quot;') + '" disabled /></div>' +
                '<div class="form-group"><label>Amount due</label><input type="text" value="' + formatMoney(amountDue) + '" disabled /></div>' +
                '<div class="form-group"><label>Already paid</label><input type="text" value="' + formatMoney(amountPaid) + '" disabled /></div>' +
                '<div class="form-group full-width"><label>What are you recording?</label><select id="payKind" onchange="onPayKindChange()"><option value="payment">Payment received</option>' +
                    (amountPaid > 0 ? '<option value="refund">Refund to customer</option>' : '') +
                    (remaining > 0 ? '<option value="writeoff">Write off the balance</option>' : '') + '</select></div>' +
                '<div class="form-group"><label id="payAmountLabel">Payment amount (' + moneySymbol() + ') *</label><input type="number" id="payAmount" min="0" step="any" value="' + remaining + '" required /></div>' +
                '<div class="form-group" id="payMethodGroup"><label>Paid by</label><select id="payMethod"><option value="cash">Cash</option><option value="transfer">Bank transfer</option><option value="pos">POS / card</option><option value="other">Other</option></select></div>' +
                '<div class="form-group full-width" id="payRefGroup"><label>Reference (optional)</label><input type="text" id="payRef" maxlength="80" placeholder="Transfer reference, receipt number" /></div>' +
                '<div class="form-group full-width"><label>Note (optional)</label><textarea id="payNote" placeholder="Anything worth remembering"></textarea></div>' +
                '<div class="form-group full-width"><label>Payment history</label><div id="payHistory" class="pay-history">Loading…</div></div>';
            document.getElementById('modalOverlay').classList.add('active');
            loadPaymentHistory(String(inv.id));
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── ACTIONS ──────────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        function updateJobStatus(id, status, opts) {
            if (status === 'completed' && !(opts && opts.skipToolCheck)) {
                var jCheck = typeof findJobById === 'function' ? findJobById(id) : null;
                var jMode = jCheck && typeof getJobMode === 'function' ? getJobMode(jCheck) : currentServiceType;
                var tools = jCheck && Array.isArray(jCheck.tool_checklist) ? jCheck.tool_checklist : [];
                var unchecked = tools.filter(function(it) { return it && !it.returned && !it.missing; });
                if (jMode === 'cleaning' && tools.length > 0 && unchecked.length > 0 && typeof openToolReturnCheckModal === 'function') {
                    openToolReturnCheckModal(id, true);
                    return;
                }
            }
            updateJob(id, { status: status })
                .then(function() {
                    var jPre = typeof findJobById === 'function' ? findJobById(id) : null;
                    var mode = jPre && typeof getJobMode === 'function' ? getJobMode(jPre) : currentServiceType;
                    var msg = 'Job updated';
                    if (status === 'collected') {
                        msg = 'Marked as collected — customer picked up';
                    } else if (status === 'completed') {
                        // "Ready for pickup" is laundry language only
                        msg = (mode === 'laundry')
                            ? 'Marked complete — ready for pickup'
                            : 'Job completed';
                    } else if (status === 'in-progress') {
                        msg = 'Job started';
                    } else if (status === 'cancelled') {
                        msg = 'Job cancelled';
                    } else {
                        msg = 'Job ' + status;
                    }
                    showToast(msg, 'success');
                    return getJobs().then(function(jobs) {
                        jobsData = jobs || [];
                        renderAll();
                        // Optional cost nudge when completing (owner only, no costs yet) — keep for both modes
                        if (status === 'completed') {
                            var j = findJobById(id);
                            var ownerOk = revenueUnlocked || !hasOwnerPin;
                            if (j && ownerOk && !jobHasAnyCost(j) && Number(j.amount) > 0) {
                                if (confirm('Add staff & materials costs for this job to see profit?')) {
                                    openJobDetail(id);
                                }
                            }
                        }
                    });
                })
                .catch(function(e) {
                    console.error('updateJobStatus', e);
                    showToast((e && e.message) || 'Failed to update job', 'error');
                });
        }

        function completeJobCollection(id, payload) {
            var j = (typeof findJobById === 'function') ? findJobById(id) : null;
            return apiFetch('/jobs/' + encodeURIComponent(id) + '/collect', {
                method: 'POST',
                body: JSON.stringify(payload || {})
            })
            .then(function(res) {
                if (!res.ok) return parseApiError(res);
                return res.json();
            })
            .then(function() {
                showToast('Marked as collected — customer picked up', 'success');
                closeModal();
                renderAll();
                if (!j) return;
                var raw = String(j.phone || '').replace(/\D/g, '');
                if (raw.length < 10) return;
                var name = j.client || 'Customer';
                if (!confirm('Send WhatsApp pickup confirmation to ' + name + '?')) return;
                var phone = raw;
                if (phone.startsWith('0')) phone = '234' + phone.slice(1);
                if (!phone.startsWith('234') && phone.length >= 10) phone = '234' + phone;
                var text = 'Hi ' + name + ', this confirms your laundry has been collected from our shop. Thank you for choosing us!';
                window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(text), '_blank');
            });
        }

        function markJobCollected(id) {
            var j = (typeof findJobById === 'function') ? findJobById(id) : null;
            var needsCode = businessSettings && businessSettings.controls && businessSettings.controls.require_pickup_code !== false && j && j.pickup_code;
            if (!needsCode) {
                completeJobCollection(id, {}).catch(function(e) {
                    showToast((e && e.message) || 'Failed to mark collected', 'error');
                });
                return;
            }
            modalType = 'collect-job';
            document.getElementById('modalTitle').innerHTML = 'Confirm customer pickup';
            document.getElementById('modalForm').reset();
            var f = document.getElementById('modalFormFields');
            f.innerHTML =
                '<input type="hidden" id="collectJobId" value="' + String(id).replace(/"/g, '') + '" />' +
                '<p class="full-width" style="font-size:13px;color:var(--slate);margin:0;">Ask <strong>' + opsEsc((j && j.client) || 'the customer') + '</strong> for the 4-digit pickup code on their receipt or WhatsApp message.</p>' +
                '<div class="form-group full-width"><label>4-digit pickup code</label><input type="text" id="collectPickupCode" inputmode="numeric" maxlength="6" placeholder="e.g. 4829" autocomplete="off" /></div>' +
                (hasOwnerPin ? '<div class="form-group full-width"><label>Or Owner PIN override (if customer lost receipt)</label><input type="password" id="collectOwnerPin" inputmode="numeric" maxlength="6" placeholder="Leave blank if using pickup code" autocomplete="off" /></div>' : '');
            document.getElementById('modalOverlay').classList.add('active');
        }

        function deleteJobItem(id) {
            var j = (typeof findJobById === 'function') ? findJobById(id) : null;
            modalType = 'void-job';
            document.getElementById('modalTitle').innerHTML = 'Void order';
            document.getElementById('modalForm').reset();
            var f = document.getElementById('modalFormFields');
            f.innerHTML =
                '<input type="hidden" id="voidTargetId" value="' + String(id).replace(/"/g, '') + '" />' +
                '<p class="full-width" style="font-size:13px;color:var(--slate);margin:0;">Voiding keeps <strong>' + opsEsc((j && (j.order_number || j.client)) || 'this order') + '</strong> in your audit log so order numbers never go missing. Credits are not refunded.</p>' +
                '<div class="form-group full-width"><label>Reason for voiding *</label><input type="text" id="voidReason" required maxlength="250" placeholder="e.g. Duplicate entry, customer cancelled" /></div>' +
                (hasOwnerPin ? '<div class="form-group full-width"><label>Owner PIN *</label><input type="password" id="voidOwnerPin" inputmode="numeric" maxlength="6" required placeholder="4–6 digit PIN" autocomplete="off" /></div>' : '');
            document.getElementById('modalOverlay').classList.add('active');
        }


        function findClientById(id) {
            if (!id || typeof clientsData === 'undefined' || !clientsData) return null;
            return clientsData.find(function(c) { return String(c.id) === String(id); }) || null;
        }

        function editClient(id) {
            var c = findClientById(id);
            if (!c) {
                showToast('Client not found — refresh and try again', 'error');
                return;
            }
            clientEditId = id;
            openModal('client');
            modalType = 'editClient';
            var title = document.getElementById('modalTitle');
            if (title) {
                title.innerHTML = '<svg class="icon"><use href="#ic-user"/></svg> Edit client';
            }
            setTimeout(function() {
                var el;
                el = document.getElementById('cName'); if (el) el.value = c.name || '';
                el = document.getElementById('cPhone'); if (el) el.value = (c.phone && c.phone !== 'N/A') ? c.phone : '';
                el = document.getElementById('cEmail'); if (el) el.value = c.email || '';
                el = document.getElementById('cLocation'); if (el) el.value = c.location || '';
                el = document.getElementById('cNotes'); if (el) el.value = c.notes || '';
            }, 40);
        }

        function deleteClientItem(id) {
            if (!id) { showToast('Client not found', 'error'); return; }
            if (!confirm('Delete this client? This cannot be undone.')) return;
            deleteClient(id)
                .then(function() {
                    showToast('Client deleted', 'success');
                    return getClients();
                })
                .then(function(clients) {
                    clientsData = clients || [];
                    renderClients(clientsData);
                    if (typeof renderAll === 'function') renderAll();
                })
                .catch(function(e) {
                    console.error('deleteClient', e);
                    showToast((e && e.message) || 'Failed to delete client', 'error');
                });
        }

        function deleteStaffItem(id) {
            if (!id) { showToast('Staff not found', 'error'); return; }
            if (!confirm('Delete this staff member? This cannot be undone.')) return;
            fetch(API_URL + '/staff/' + id, {
                    method: 'DELETE',
                    headers: getHeaders()
                })
                .then(function(res) {
                    if (!res.ok) return parseApiError(res);
                    showToast('Staff deleted', 'success');
                    renderStaff();
                })
                .catch(function(e) {
                    console.error('deleteStaff', e);
                    showToast((e && e.message) || 'Failed to delete staff', 'error');
                });
        }


        function isInvoicePaid(inv) {
            if (!inv) return false;
            var st = String(inv.status || '').toLowerCase();
            var due = Number(inv.amount_due != null ? inv.amount_due : inv.amount) || 0;
            var paid = Number(inv.amount_paid) || 0;
            return st === 'paid' || (due > 0 && paid >= due);
        }

        function editInvoice(id) {
            var inv = invoicesData.find(function(x) { return x.id === id; });
            if (!inv) { showToast('Invoice not found', 'error'); return; }
            if (isInvoicePaid(inv)) {
                showToast('Paid invoices cannot be edited', 'error');
                return;
            }
            // Close any open ··· menus so they don't steal clicks
            document.querySelectorAll('details.job-more[open]').forEach(function(d) { d.open = false; });

            modalType = 'edit-invoice';
            window._editInvoiceId = id;
            var overlay = document.getElementById('modalOverlay');
            var f = document.getElementById('modalFormFields');
            if (!overlay || !f) { showToast('Modal unavailable', 'error'); return; }

            document.getElementById('modalTitle').innerHTML = 'Edit invoice';
            var num = inv.number || inv.invoice_numb || '—';
            var amountDue = inv.amount_due != null ? inv.amount_due : (inv.amount || 0);
            var dateVal = inv.date ? String(inv.date).slice(0, 10) : '';
            var desc = inv.service || inv.description || '';
            var st = String(inv.status || 'unpaid').toLowerCase();
            var clientVal = String(inv.client || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
            var phoneVal = String(inv.phone || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
            var descVal = String(desc || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

            f.innerHTML =
                '<p class="full-width" style="font-size:12px;color:var(--slate);margin:0;">Invoice <strong>' + num + '</strong> · number and created date cannot be changed. Paid invoices stay locked.</p>' +
                '<div class="form-group"><label>Client</label><input type="text" id="eInvClient" value="' + clientVal + '" required /></div>' +
                '<div class="form-group"><label>WhatsApp / phone</label><input type="tel" id="eInvPhone" value="' + phoneVal + '" placeholder="e.g. 0803..." /></div>' +
                '<div class="form-group"><label>Amount (' + moneySymbol() + ')</label><input type="number" id="eInvAmount" min="0" step="0.01" value="' + amountDue + '" required /></div>' +
                '<div class="form-group"><label>Date</label><input type="date" id="eInvDate" value="' + dateVal + '" required /></div>' +
                '<div class="form-group"><label>Status</label><select id="eInvStatus">' +
                '<option value="unpaid"' + (st === 'unpaid' || st === 'pending' ? ' selected' : '') + '>Unpaid</option>' +
                '<option value="partial"' + (st === 'partial' ? ' selected' : '') + '>Partial</option>' +
                '<option value="overdue"' + (st === 'overdue' ? ' selected' : '') + '>Overdue</option>' +
                '<option value="cancelled"' + (st === 'cancelled' ? ' selected' : '') + '>Cancelled</option>' +
                '</select></div>' +
                '<div class="form-group full-width"><label>Description</label><textarea id="eInvDesc" rows="2">' + descVal + '</textarea></div>';

            overlay.classList.add('active');
            overlay.style.display = 'flex';
        }

        function saveEditedInvoice() {
            var id = window._editInvoiceId;
            if (!id) return;
            var client = (document.getElementById('eInvClient') || {}).value;
            var amount = Number((document.getElementById('eInvAmount') || {}).value);
            var date = (document.getElementById('eInvDate') || {}).value;
            var status = (document.getElementById('eInvStatus') || {}).value;
            var description = (document.getElementById('eInvDesc') || {}).value;
            if (!client || !client.trim()) { showToast('Client is required', 'error'); return; }
            if (isNaN(amount) || amount < 0) { showToast('Enter a valid amount', 'error'); return; }
            if (!date) { showToast('Date is required', 'error'); return; }

            var phoneEl = document.getElementById('eInvPhone');
            var phone = phoneEl ? String(phoneEl.value || '').trim() : '';
            updateInvoice(id, {
                client: client.trim(),
                phone: phone,
                amount_due: amount,
                amount: amount,
                date: date,
                status: status,
                description: (description || '').trim(),
                service: (description || '').trim()
            })
                .then(function() {
                    showToast('Invoice updated', 'success');
                    closeModal();
                    window._editInvoiceId = null;
                    modalType = null;
                    renderInvoices();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Failed to update invoice', 'error');
                });
        }

        function deleteInvoiceItem(id) {
            if (!id) { showToast('Invoice not found', 'error'); return; }
            var inv = findInvoiceById(id);
            modalType = 'void-invoice';
            document.getElementById('modalTitle').innerHTML = 'Void invoice / quotation';
            document.getElementById('modalForm').reset();
            var f = document.getElementById('modalFormFields');
            f.innerHTML =
                '<input type="hidden" id="voidTargetId" value="' + String(id).replace(/"/g, '') + '" />' +
                '<p class="full-width" style="font-size:13px;color:var(--slate);margin:0;">Voiding keeps <strong>' + opsEsc((inv && (inv.number || inv.client)) || 'this document') + '</strong> in your audit trail so payment history is never lost.</p>' +
                '<div class="form-group full-width"><label>Reason for voiding *</label><input type="text" id="voidReason" required maxlength="250" placeholder="e.g. Entered twice, customer changed scope" /></div>' +
                (hasOwnerPin ? '<div class="form-group full-width"><label>Owner PIN *</label><input type="password" id="voidOwnerPin" inputmode="numeric" maxlength="6" required placeholder="4–6 digit PIN" autocomplete="off" /></div>' : '');
            document.getElementById('modalOverlay').classList.add('active');
        }

        function deleteInventory(id) {
            if (!confirm('Delete this item?')) return;
            deleteInventoryItem(id)
                .then(function() {
                    renderInventory();
                    showToast('Item deleted', 'success');
                })
                .catch(function() {
                    showToast('Failed to delete item', 'error');
                });
        }

        function adjustInventory(id, delta) {
            var item = inventoryData.find(function(i) {
                return i.id === id;
            });
            if (!item) return;
            var newQty = Math.max(0, item.quantity + delta);
            updateInventoryItem(id, { quantity: newQty })
                .then(function() {
                    renderInventory();
                })
                .catch(function() {
                    showToast('Failed to update inventory', 'error');
                });
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── FEATURE RESTRICTIONS ──────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        function applyFeatureRestrictions(plan) {
            plan = plan || 'free';
            var isUnlimited = plan === 'starter' || plan === 'monthly' || plan === 'annual' || plan === 'professional' || plan === 'enterprise' || plan === 'unlimited';
            var isFree = plan === 'free';
            var isStarter = plan === 'starter';

            var badge = document.getElementById('planBadge');
            if (badge) {
                badge.textContent = plan.charAt(0).toUpperCase() + plan.slice(1);
                badge.className = 'plan-badge ' + (isFree || isStarter ? 'trial' : 'active');
                badge.style.display = 'inline-block';
            }

            var staffTab = document.getElementById('tabStaff');
            if (staffTab) staffTab.style.display = 'inline-block';

            var invoicesTab = document.getElementById('tabInvoices');
            if (invoicesTab) invoicesTab.style.display = 'inline-block';

            var inventoryTab = document.getElementById('tabInventory');
            if (inventoryTab) inventoryTab.style.display = 'inline-block';

        }

        // ─── ──────────────────────────────────────────────────────
        // ─── MODAL ────────────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        var modalType = '';
        var jobEditId = null;
        var clientEditId = null;
        var laundryItems = [];

        function laundryLineTotal(item) {
            return (parseFloat(item.qty) || 0) * (parseFloat(item.price) || 0);
        }

        function laundryJobTotal() {
            return laundryItems.reduce(function(sum, it) { return sum + laundryLineTotal(it); }, 0);
        }

        // ─── Shared order maths: identical source to the server's, so the preview always matches what is saved ───
        (function () {
const TURNAROUNDS = ['standard', 'next24', 'sameday'];
const JOB_CODES = { laundry: 'LAU', cleaning: 'CLN', auto: 'AUT' };

const DEFAULT_BUSINESS_SETTINGS = {
    order_prefix: 'CC',
    utc_offset_minutes: 60, // Lagos (UTC+1). Use 0 for Ghana.
    tax: { enabled: false, rate: 7.5, label: 'VAT' },
    express: { next24_pct: 50, sameday_pct: 100 },
    turnaround: { standard_days: 3, cutoff_time: '14:00', closed_weekdays: [0], holidays: [] },
    controls: { max_discount_pct: 10, require_pin_for_void: true, require_pin_for_discount: true, require_pin_for_refund: true, require_pickup_code: true, receipt_size: '58mm' }
};

const round2 = function (n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
};

function clampNumber(v, min, max, fallback) {
    const n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function sanitizeBusinessSettings(input) {
    const src = input && typeof input === 'object' ? input : {};
    const d = DEFAULT_BUSINESS_SETTINGS;
    const tax = src.tax && typeof src.tax === 'object' ? src.tax : {};
    const ex = src.express && typeof src.express === 'object' ? src.express : {};
    const ta = src.turnaround && typeof src.turnaround === 'object' ? src.turnaround : {};
    const ctrl = src.controls && typeof src.controls === 'object' ? src.controls : {};

    const prefix = String(src.order_prefix != null ? src.order_prefix : d.order_prefix)
        .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || d.order_prefix;
    const cutoff = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(ta.cutoff_time || ''))
        ? String(ta.cutoff_time) : d.turnaround.cutoff_time;
    let closed = Array.isArray(ta.closed_weekdays)
        ? Array.from(new Set(ta.closed_weekdays.map(Number).filter(function (n) { return Number.isInteger(n) && n >= 0 && n <= 6; })))
        : d.turnaround.closed_weekdays.slice();
    if (closed.length >= 7) closed = d.turnaround.closed_weekdays.slice(); // never close every day
    const holidays = Array.isArray(ta.holidays)
        ? Array.from(new Set(ta.holidays.map(String).filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }))).sort().slice(0, 400)
        : [];

    return {
        order_prefix: prefix,
        utc_offset_minutes: Math.round(clampNumber(src.utc_offset_minutes, -720, 840, d.utc_offset_minutes)),
        tax: {
            enabled: !!tax.enabled,
            rate: round2(clampNumber(tax.rate, 0, 100, d.tax.rate)),
            label: String(tax.label || d.tax.label).replace(/[^A-Za-z0-9 %.\-]/g, '').slice(0, 12) || d.tax.label
        },
        express: {
            next24_pct: round2(clampNumber(ex.next24_pct, 0, 500, d.express.next24_pct)),
            sameday_pct: round2(clampNumber(ex.sameday_pct, 0, 500, d.express.sameday_pct))
        },
        turnaround: {
            standard_days: Math.round(clampNumber(ta.standard_days, 1, 30, d.turnaround.standard_days)),
            cutoff_time: cutoff,
            closed_weekdays: closed,
            holidays: holidays
        },
        controls: {
            max_discount_pct: round2(clampNumber(ctrl.max_discount_pct, 0, 100, d.controls.max_discount_pct)),
            require_pin_for_void: ctrl.require_pin_for_void !== false,
            require_pin_for_discount: ctrl.require_pin_for_discount !== false,
            require_pin_for_refund: ctrl.require_pin_for_refund !== false,
            require_pickup_code: ctrl.require_pickup_code !== false,
            receipt_size: ['58mm', '80mm', 'a4'].indexOf(String(ctrl.receipt_size || '').toLowerCase()) !== -1
                ? String(ctrl.receipt_size).toLowerCase()
                : d.controls.receipt_size
        }
    };
}

/*
 * One order total, always calculated the same way:
 *   express surcharge on the subtotal  ->  discount on (subtotal + express)  ->  tax on what is left
 */
function computePricing(input, settings) {
    const s = settings || sanitizeBusinessSettings({});
    const subtotal = round2(Math.max(0, Number(input && input.subtotal) || 0));
    const turnaround = TURNAROUNDS.indexOf(input && input.turnaround) !== -1 ? input.turnaround : 'standard';
    const expressPct = turnaround === 'next24' ? s.express.next24_pct
        : (turnaround === 'sameday' ? s.express.sameday_pct : 0);
    const expressAmount = round2(subtotal * expressPct / 100);
    const base = round2(subtotal + expressAmount);

    const dType = input && (input.discount_type === 'percent' || input.discount_type === 'fixed') ? input.discount_type : null;
    const dValue = dType ? Math.max(0, Number(input.discount_value) || 0) : 0;
    let discountAmount = 0;
    if (dType === 'percent') discountAmount = round2(base * Math.min(dValue, 100) / 100);
    if (dType === 'fixed') discountAmount = round2(Math.min(dValue, base));

    const afterDiscount = round2(base - discountAmount);
    const taxRate = s.tax.enabled ? s.tax.rate : 0;
    const taxAmount = round2(afterDiscount * taxRate / 100);

    return {
        subtotal: subtotal,
        turnaround: turnaround,
        express_pct: expressPct,
        express_amount: expressAmount,
        discount_type: dType,
        discount_value: dType ? dValue : 0,
        discount_amount: discountAmount,
        tax_label: s.tax.label,
        tax_rate: taxRate,
        tax_amount: taxAmount,
        total: round2(afterDiscount + taxAmount)
    };
}

/*
 * Expected completion time (returned as a UTC ISO string).
 *  - next24:  exactly 24 hours after intake.
 *  - sameday: end of the intake day, if received before the cut-off on a working day;
 *             otherwise end of the next working day.
 *  - standard: N working days. Before cut-off the intake day counts as day 1; after the
 *             cut-off (or on a closed day) the next working day becomes day 1.
 * Closed weekdays and holidays never count as working days.
 */
function computeDueAt(receivedAt, turnaround, settings) {
    const s = settings || sanitizeBusinessSettings({});
    const offsetMs = s.utc_offset_minutes * 60000;
    const received = receivedAt instanceof Date ? receivedAt : new Date(receivedAt);
    const local = new Date(received.getTime() + offsetMs); // read with getUTC*() = business local time
    const pad = function (n) { return String(n).padStart(2, '0'); };
    const ymd = function (d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
    const dayStart = function (d) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); };
    const addDays = function (d, n) { return new Date(d.getTime() + n * 86400000); };
    const isWorking = function (d) {
        return s.turnaround.closed_weekdays.indexOf(d.getUTCDay()) === -1 && s.turnaround.holidays.indexOf(ymd(d)) === -1;
    };
    const nextWorking = function (d) {
        let x = addDays(dayStart(d), 1);
        while (!isWorking(x)) x = addDays(x, 1);
        return x;
    };
    const endOfDay = function (d) {
        return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59) - offsetMs);
    };

    if (turnaround === 'next24') {
        return { due_at: new Date(received.getTime() + 24 * 3600000).toISOString(), rolled: false };
    }

    const parts = s.turnaround.cutoff_time.split(':').map(Number);
    const afterCutoff = local.getUTCHours() * 60 + local.getUTCMinutes() >= parts[0] * 60 + parts[1];
    let day = dayStart(local);
    const rolled = !isWorking(day) || afterCutoff;
    if (rolled) day = nextWorking(day);

    if (turnaround === 'sameday') {
        return { due_at: endOfDay(day).toISOString(), rolled: rolled };
    }
    for (let i = 1; i < s.turnaround.standard_days; i++) day = nextWorking(day);
    return { due_at: endOfDay(day).toISOString(), rolled: rolled };
}

function orderNumberPrefix(settings, code, when) {
    const local = new Date((when || new Date()).getTime() + settings.utc_offset_minutes * 60000);
    return settings.order_prefix + '-' + code + '-' + local.getUTCFullYear() + '-';
}


        window.CCOps = { sanitize: sanitizeBusinessSettings, computePricing: computePricing, computeDueAt: computeDueAt, orderNumberPrefix: orderNumberPrefix, defaults: DEFAULT_BUSINESS_SETTINGS };
        })();

        // ─── ORDERS & PRICING: settings, price breakdown, due dates, receipts ───
        var businessSettings = CCOps.sanitize({});
        var editingJobRef = null;

        function opsEsc(s) {
            return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
                return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
            });
        }

        // Whole naira when there are no kobo, otherwise exactly two decimals (tax must not be rounded away)
        function formatMoneyExact(n) {
            var num = Math.round((Number(n) || 0) * 100) / 100;
            var whole = Math.abs(num - Math.round(num)) < 0.005;
            return moneySymbol() + num.toLocaleString(undefined, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
        }

        function loadBusinessSettings() {
            return apiFetch('/business-settings')
                .then(function(res) { return res.ok ? res.json() : null; })
                .then(function(s) { if (s) businessSettings = CCOps.sanitize(s); return businessSettings; })
                .catch(function() { return businessSettings; });
        }

        function bizLocal(iso) {
            return new Date(new Date(iso).getTime() + businessSettings.utc_offset_minutes * 60000);
        }
        function fmtBizDay(iso) {
            return bizLocal(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
        }
        function fmtBizTime(iso) {
            return bizLocal(iso).toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hour12: true });
        }
        // "Wed 9 Dec" for end-of-day promises, "Tue 8 Dec, 3:20 pm" for exact-time promises
        function dueLabel(iso) {
            if (!iso) return '';
            var t = fmtBizTime(iso);
            return fmtBizDay(iso) + (/^11:59/.test(t) ? '' : ', ' + t);
        }
        function lateBy(iso) {
            var mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
            if (mins < 60) return mins + ' min late';
            if (mins < 60 * 24) return Math.round(mins / 60) + ' h late';
            var days = Math.round(mins / 1440);
            return days + (days === 1 ? ' day late' : ' days late');
        }

        function jobOrderNo(j) { return (j && (j.order_number || j.number)) || ''; }
        function isJobClosed(j) {
            var st = String((j && j.status) || '').toLowerCase();
            return st === 'completed' || st === 'collected' || st === 'delivered' || st === 'cancelled';
        }
        function isJobOverdue(j) {
            return !!(j && j.due_at && !isJobClosed(j) && new Date(j.due_at).getTime() < Date.now());
        }
        function jobOrderTag(j) {
            var n = jobOrderNo(j);
            return n ? '<br><span class="job-orderno">#' + opsEsc(n) + '</span>' : '';
        }
        function jobDueChip(j, lineBreak) {
            if (!j || !j.due_at || getJobMode(j) !== 'laundry' || isJobClosed(j)) return '';
            var overdue = isJobOverdue(j);
            var today = bizLocal(j.due_at).toISOString().slice(0, 10) === bizLocal(new Date().toISOString()).toISOString().slice(0, 10);
            var cls = 'due-chip' + (overdue ? ' overdue' : (today ? ' today' : ''));
            return (lineBreak ? '<br>' : ' ') + '<span class="' + cls + '">' + opsEsc((overdue ? 'Overdue · ' : 'Due ') + dueLabel(j.due_at)) + '</span>';
        }

        // ── New / edit laundry order: turnaround, discount, live price breakdown ──
        function turnaroundOptionsHtml() {
            var s = businessSettings;
            return '<option value="standard">Standard · ' + s.turnaround.standard_days + ' working days</option>' +
                '<option value="next24">Next 24 hours · +' + s.express.next24_pct + '%</option>' +
                '<option value="sameday">Same-day express · +' + s.express.sameday_pct + '%</option>';
        }
        function laundryPricingFieldsHtml() {
            return '<div class="form-group"><label>Turnaround</label><select id="jTurnaround">' + turnaroundOptionsHtml() + '</select></div>' +
                '<div class="form-group"><label>Discount</label><div style="display:flex;gap:8px;">' +
                '<select id="jDiscType" style="max-width:96px;"><option value="">None</option><option value="percent">%</option><option value="fixed">' + moneySymbol() + '</option></select>' +
                '<input type="number" id="jDiscValue" min="0" step="any" placeholder="0" style="flex:1;min-width:0;" /></div></div>' +
                '<div class="form-group full-width"><div id="laundryBreakdown" class="order-breakdown"></div></div>';
        }
        function readLaundryPricingInputs() {
            var t = document.getElementById('jTurnaround'), dt = document.getElementById('jDiscType');
            var dv = document.getElementById('jDiscValue'), a = document.getElementById('jAmount');
            return {
                subtotal: parseFloat(a && a.value) || 0,
                turnaround: t ? t.value : 'standard',
                discountType: dt && dt.value ? dt.value : null,
                discountValue: parseFloat(dv && dv.value) || 0
            };
        }
        function currentLaundryPricing() {
            var i = readLaundryPricingInputs();
            return CCOps.computePricing({
                subtotal: i.subtotal, turnaround: i.turnaround,
                discount_type: i.discountType, discount_value: i.discountValue
            }, businessSettings);
        }
        function renderLaundryBreakdown() {
            var box = document.getElementById('laundryBreakdown');
            if (!box) return;
            var p = currentLaundryPricing();
            var rows = [['Subtotal', formatMoneyExact(p.subtotal)]];
            if (p.express_amount > 0) rows.push(['Express (+' + p.express_pct + '%)', formatMoneyExact(p.express_amount)]);
            if (p.discount_amount > 0) rows.push(['Discount' + (p.discount_type === 'percent' ? ' (' + p.discount_value + '%)' : ''), '−' + formatMoneyExact(p.discount_amount)]);
            if (businessSettings.tax.enabled) rows.push([p.tax_label + ' (' + p.tax_rate + '%)', formatMoneyExact(p.tax_amount)]);
            // An order being edited keeps its promised date unless the turnaround itself changes
            var keep = editingJobRef && editingJobRef.due_at && p.turnaround === (editingJobRef.turnaround || 'standard');
            var due = keep ? { due_at: editingJobRef.due_at, rolled: false } : CCOps.computeDueAt(new Date(), p.turnaround, businessSettings);
            box.innerHTML = rows.map(function(r) {
                return '<div class="ob-row"><span>' + opsEsc(r[0]) + '</span><span>' + r[1] + '</span></div>';
            }).join('') +
                '<div class="ob-row ob-total"><span>Total</span><span>' + formatMoneyExact(p.total) + '</span></div>' +
                '<div class="ob-ready">' + (keep ? 'Promised for ' : 'Ready by ') + '<strong>' + opsEsc(dueLabel(due.due_at)) + '</strong>' +
                (due.rolled && p.turnaround !== 'next24' ? ' <em>(past today’s cut-off or a closed day, so the next working day)</em>' : '') + '</div>';
        }
        function wireLaundryPricing() {
            if (modalType !== 'editJob') editingJobRef = null;
            ['jAmount', 'jTurnaround', 'jDiscType', 'jDiscValue'].forEach(function(id) {
                var el = document.getElementById(id);
                if (!el) return;
                el.addEventListener('input', renderLaundryBreakdown);
                el.addEventListener('change', renderLaundryBreakdown);
            });
            loadBusinessSettings().then(function() {
                var t = document.getElementById('jTurnaround');
                if (t) { var keepVal = t.value || 'standard'; t.innerHTML = turnaroundOptionsHtml(); t.value = keepVal; }
                renderLaundryBreakdown();
            });
            renderLaundryBreakdown();
        }
        function populateLaundryPricingFromJob(j) {
            if (!j || getJobMode(j) !== 'laundry') return;
            editingJobRef = j;
            var p = (j.pricing && typeof j.pricing === 'object') ? j.pricing : null;
            var set = function(id, v) { var e = document.getElementById(id); if (e && v != null) e.value = v; };
            if (p && p.subtotal != null) set('jAmount', p.subtotal);
            set('jTurnaround', j.turnaround || (p && p.turnaround) || 'standard');
            if (p && p.discount_type) { set('jDiscType', p.discount_type); set('jDiscValue', p.discount_value); }
            renderLaundryBreakdown();
        }

        // ── Job detail: order number, promised date, price breakdown ──
        function jobPricingDetailHtml(j) {
            var html = '';
            var no = jobOrderNo(j);
            if (no) html += '<div><div class="job-detail-label">Order no.</div><div class="job-detail-value">' + opsEsc(no) + '</div></div>';
            if (j.due_at && getJobMode(j) === 'laundry') {
                var names = { standard: 'Standard', next24: 'Next 24 hours', sameday: 'Same-day express' };
                html += '<div><div class="job-detail-label">Ready by</div><div class="job-detail-value">' + opsEsc(dueLabel(j.due_at)) +
                    (isJobOverdue(j) ? ' <span class="due-chip overdue">Overdue</span>' : '') +
                    '<div style="font-size:11px;font-weight:500;color:var(--slate);">' + opsEsc(names[j.turnaround] || 'Standard') +
                    (j.original_due_at ? ' · originally ' + opsEsc(dueLabel(j.original_due_at)) : '') + '</div></div></div>';
            }
            var p = j.pricing;
            if (p && typeof p === 'object' && getJobMode(j) === 'laundry' && (p.express_amount > 0 || p.discount_amount > 0 || p.tax_amount > 0)) {
                var rows = ['<div class="ob-row"><span>Subtotal</span><span>' + formatMoneyExact(p.subtotal) + '</span></div>'];
                if (p.express_amount > 0) rows.push('<div class="ob-row"><span>Express (+' + p.express_pct + '%)</span><span>' + formatMoneyExact(p.express_amount) + '</span></div>');
                if (p.discount_amount > 0) rows.push('<div class="ob-row"><span>Discount' + (p.discount_type === 'percent' ? ' (' + p.discount_value + '%)' : '') + '</span><span>−' + formatMoneyExact(p.discount_amount) + '</span></div>');
                if (p.tax_amount > 0) rows.push('<div class="ob-row"><span>' + opsEsc(p.tax_label || 'Tax') + ' (' + p.tax_rate + '%)</span><span>' + formatMoneyExact(p.tax_amount) + '</span></div>');
                html += '<div style="grid-column:1/-1;"><div class="job-detail-label">Price breakdown</div><div class="order-breakdown">' + rows.join('') +
                    '<div class="ob-row ob-total"><span>Total</span><span>' + formatMoneyExact(p.total) + '</span></div></div></div>';
            }
            return html;
        }

        // ── Overview: overdue orders ──
        function renderOverdueCard(list) {
            var card = document.getElementById('ovOverdueCard');
            var body = document.getElementById('ovOverdueList');
            var title = document.getElementById('ovOverdueTitle');
            if (!card || !body) return;
            if (!list.length) { card.hidden = true; return; }
            card.hidden = false;
            if (title) title.textContent = list.length + (list.length === 1 ? ' order is overdue' : ' orders are overdue');
            body.innerHTML = list.slice(0, 5).map(function(j) {
                return '<div class="overdue-row" onclick="openJobDetail(\'' + escJsAttr(j.id) + '\')"><div><strong>' + opsEsc(j.client || 'Customer') +
                    '</strong><div class="overdue-meta">' + opsEsc(jobOrderNo(j)) + (jobOrderNo(j) ? ' · ' : '') + 'was due ' + opsEsc(dueLabel(j.due_at)) +
                    '</div></div><span class="due-chip overdue">' + opsEsc(lateBy(j.due_at)) + '</span></div>';
            }).join('') + (list.length > 5 ? '<p class="overdue-meta" style="margin:8px 0 0;">+ ' + (list.length - 5) + ' more in Jobs</p>' : '');
        }

        // ── Settings: Orders & pricing ──
        function ordEl(id) { return document.getElementById(id); }
        function readOrderSettingsForm() {
            var closed = [];
            for (var d = 0; d < 7; d++) { var cb = ordEl('ordClosed' + d); if (cb && cb.checked) closed.push(d); }
            var holidays = String((ordEl('ordHolidays') || {}).value || '').split(/[\s,;]+/).filter(Boolean);
            return {
                order_prefix: (ordEl('ordPrefix') || {}).value || '',
                utc_offset_minutes: 60,
                tax: { enabled: !!(ordEl('ordTaxOn') || {}).checked, rate: (ordEl('ordTaxRate') || {}).value, label: (ordEl('ordTaxLabel') || {}).value },
                express: { next24_pct: (ordEl('ordExp24') || {}).value, sameday_pct: (ordEl('ordExpSame') || {}).value },
                turnaround: { standard_days: (ordEl('ordStdDays') || {}).value, cutoff_time: (ordEl('ordCutoff') || {}).value, closed_weekdays: closed, holidays: holidays },
                controls: {
                    max_discount_pct: (ordEl('ordMaxDiscount') || {}).value,
                    receipt_size: (ordEl('ordReceiptSize') || {}).value || '58mm',
                    require_pin_for_void: !!(ordEl('ordPinVoid') || {}).checked,
                    require_pin_for_discount: !!(ordEl('ordPinDiscount') || {}).checked,
                    require_pin_for_refund: !!(ordEl('ordPinRefund') || {}).checked,
                    require_pickup_code: !!(ordEl('ordPickupCode') || {}).checked
                }
            };
        }
        function refreshOrderSettingsPreview() {
            var s = CCOps.sanitize(readOrderSettingsForm());
            var ex = ordEl('ordPrefixExample');
            if (ex) ex.textContent = CCOps.orderNumberPrefix(s, 'LAU') + '0001';
            var tx = ordEl('ordTaxFields');
            if (tx) tx.style.opacity = s.tax.enabled ? '1' : '0.5';
        }
        function loadOrderSettingsForm() {
            return loadBusinessSettings().then(function(s) {
                var set = function(id, v) { var e = ordEl(id); if (e) e.value = v; };
                set('ordPrefix', s.order_prefix);
                set('ordStdDays', s.turnaround.standard_days);
                set('ordCutoff', s.turnaround.cutoff_time);
                set('ordExp24', s.express.next24_pct);
                set('ordExpSame', s.express.sameday_pct);
                set('ordTaxLabel', s.tax.label);
                set('ordTaxRate', s.tax.rate);
                set('ordHolidays', s.turnaround.holidays.join('\n'));
                var on = ordEl('ordTaxOn'); if (on) on.checked = !!s.tax.enabled;
                for (var d = 0; d < 7; d++) { var cb = ordEl('ordClosed' + d); if (cb) cb.checked = s.turnaround.closed_weekdays.indexOf(d) !== -1; }
                var c = s.controls || {};
                set('ordMaxDiscount', c.max_discount_pct != null ? c.max_discount_pct : 10);
                set('ordReceiptSize', c.receipt_size || '58mm');
                if (ordEl('ordPinVoid')) ordEl('ordPinVoid').checked = c.require_pin_for_void !== false;
                if (ordEl('ordPinDiscount')) ordEl('ordPinDiscount').checked = c.require_pin_for_discount !== false;
                if (ordEl('ordPinRefund')) ordEl('ordPinRefund').checked = c.require_pin_for_refund !== false;
                if (ordEl('ordPickupCode')) ordEl('ordPickupCode').checked = c.require_pickup_code !== false;
                refreshOrderSettingsPreview();
            });
        }
        function saveOrderSettings() {
            var body = readOrderSettingsForm();
            apiFetch('/business-settings', { method: 'PUT', body: JSON.stringify(body) })
                .then(function(res) {
                    return res.json().catch(function() { return {}; }).then(function(data) {
                        if (!res.ok) throw new Error((data && data.error) || 'Could not save order settings');
                        return data;
                    });
                })
                .then(function(data) {
                    businessSettings = CCOps.sanitize(data);
                    showToast('Order settings saved', 'success');
                    loadOrderSettingsForm();
                })
                .catch(function(e) { showToast(e.message || 'Could not save order settings', 'error'); });
        }

        // ── WhatsApp: receipts and the per-customer message button ──
        function openWhatsAppChat(phone, text) {
            var wa = normalizeWaPhone(phone);
            window.open('https://wa.me/' + (wa || '') + '?text=' + encodeURIComponent(text || ''), '_blank', 'noopener');
        }
        // The "WhatsApp" button on every job card calls this; it was never defined before.
        function sendSingleWhatsApp(client, phone) {
            if (!normalizeWaPhone(phone)) { showToast('This customer has no valid WhatsApp number', 'error'); return; }
            var biz = (typeof hasBusinessNameSet === 'function' && hasBusinessNameSet() && typeof getBusinessNameForMsg === 'function') ? getBusinessNameForMsg() : '';
            openWhatsAppChat(phone, 'Hi ' + (client || 'there') + (biz ? ', this is ' + biz : '') + '. ');
        }
        function buildJobReceiptText(j) {
            var biz = (typeof hasBusinessNameSet === 'function' && hasBusinessNameSet() && typeof getBusinessNameForMsg === 'function') ? getBusinessNameForMsg() : '';
            var items = typeof j.items === 'string' ? (function() { try { return JSON.parse(j.items); } catch (e) { return []; } })() : (j.items || []);
            var p = (j.pricing && typeof j.pricing === 'object') ? j.pricing : null;
            var lines = [];
            lines.push('*' + (biz || 'Order receipt') + '*' + (biz ? ' · Order receipt' : ''));
            if (jobOrderNo(j)) lines.push('Order: ' + jobOrderNo(j));
            lines.push('Customer: ' + (j.client || ''));
            if (j.date) lines.push('Received: ' + j.date);
            if (items.length) {
                lines.push('');
                items.forEach(function(it) {
                    var q = Number(it.qty) || 1, pr = Number(it.price) || 0;
                    lines.push('• ' + q + ' × ' + (it.name || 'Item') + (it.service && it.service !== serviceKeyOf(j.service) ? ' (' + serviceLabelOf(it.service) + ')' : '') + (pr ? ' — ' + formatMoneyExact(q * pr) : ''));
                });
            }
            lines.push('');
            if (p) {
                lines.push('Subtotal: ' + formatMoneyExact(p.subtotal));
                if (p.express_amount > 0) lines.push('Express (+' + p.express_pct + '%): ' + formatMoneyExact(p.express_amount));
                if (p.discount_amount > 0) lines.push('Discount: −' + formatMoneyExact(p.discount_amount));
                if (p.tax_amount > 0) lines.push((p.tax_label || 'Tax') + ' (' + p.tax_rate + '%): ' + formatMoneyExact(p.tax_amount));
            }
            lines.push('*Total: ' + formatMoneyExact(j.amount) + '*');
            var inv = (typeof invoicesData !== 'undefined' && invoicesData ? invoicesData : []).filter(function(x) { return x.job_id === j.id; })[0];
            if (inv) {
                var due = Number(inv.amount_due != null ? inv.amount_due : inv.amount) || 0, paid = Number(inv.amount_paid) || 0;
                lines.push('Paid: ' + formatMoneyExact(paid) + ' · Balance: ' + formatMoneyExact(Math.max(0, due - paid)));
            } else if (Number(j.amount_paid) > 0) {
                var jPaid = Number(j.amount_paid) || 0;
                lines.push('Paid: ' + formatMoneyExact(jPaid) + ' · Balance: ' + formatMoneyExact(Math.max(0, (Number(j.amount) || 0) - jPaid)));
            }
            if (j.due_at) lines.push('Ready by: ' + dueLabel(j.due_at));
            if (j.pickup_code) lines.push('Pickup code: ' + j.pickup_code + ' (show this on collection)');
            lines.push('');
            lines.push('Thank you!');
            return lines.join('\n');
        }
        function shareJobReceipt(id) {
            var j = (jobsData || []).filter(function(x) { return String(x.id) === String(id); })[0];
            if (!j) { showToast('Job not found', 'error'); return; }
            var text = buildJobReceiptText(j);
            if (normalizeWaPhone(j.phone)) { openWhatsAppChat(j.phone, text); return; }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(function() { showToast('Receipt copied. No WhatsApp number on this order.', 'success'); });
            } else {
                showToast('No WhatsApp number on this order', 'error');
            }
        }

        // ── Payments: ledger form + history ──
        function onPayKindChange() {
            var kind = (document.getElementById('payKind') || {}).value || 'payment';
            var due = parseFloat((document.getElementById('payAmountDue') || {}).value) || 0;
            var paid = parseFloat((document.getElementById('payAlreadyPaid') || {}).value) || 0;
            var amt = document.getElementById('payAmount'), lab = document.getElementById('payAmountLabel');
            var labels = { payment: 'Payment amount', refund: 'Refund amount', writeoff: 'Amount to write off' };
            if (lab) lab.textContent = labels[kind] + ' (' + moneySymbol() + ') *';
            if (amt) amt.value = kind === 'refund' ? paid : Math.max(0, due - paid);
            var hide = kind === 'writeoff';
            ['payMethodGroup', 'payRefGroup'].forEach(function(id) { var g = document.getElementById(id); if (g) g.style.display = hide ? 'none' : ''; });
        }
        function loadPaymentHistory(invoiceId) {
            var box = document.getElementById('payHistory');
            if (!box) return;
            apiFetch('/invoices/' + encodeURIComponent(invoiceId) + '/payments')
                .then(function(res) { return res.ok ? res.json() : []; })
                .then(function(rows) {
                    if (!rows || !rows.length) { box.textContent = 'No payments recorded yet.'; return; }
                    var kinds = { payment: 'Payment', refund: 'Refund', writeoff: 'Write-off' };
                    var methods = { cash: 'Cash', transfer: 'Transfer', pos: 'POS', other: 'Other' };
                    box.innerHTML = rows.map(function(r) {
                        var when = ''; try { when = new Date(r.paid_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); } catch (e) {}
                        var sign = r.kind === 'payment' ? '+' : '−';
                        var detail = [kinds[r.kind] || r.kind, methods[r.method] || '', r.reference || ''].filter(Boolean).join(' · ');
                        return '<div class="ph-row"><span>' + opsEsc(when) + ' · ' + opsEsc(detail) + '</span><strong>' + sign + formatMoneyExact(r.amount) + '</strong></div>';
                    }).join('');
                })
                .catch(function() { box.textContent = ''; });
        }

        // ─── LAUNDRY PRICE LIST: a price for each item AND service; tap-to-add order lines ───
        var PRICE_SERVICES = [
            { key: 'wash_fold', label: 'Wash & Fold', short: 'Fold' },
            { key: 'wash_iron', label: 'Wash & Iron', short: 'Wash + iron' },
            { key: 'dry_cleaning', label: 'Dry Cleaning', short: 'Dry clean' },
            { key: 'iron_only', label: 'Iron Only', short: 'Iron only' },
            { key: 'commercial_laundry', label: 'Commercial', short: 'Commercial' }
        ];
        var PRICE_CATEGORIES = ['Tops', 'Bottoms', 'Native wear', 'Suits & formal', 'Dresses', 'Home & bedding', 'Other'];
        var STARTER_ITEMS = [
            ['Shirt', 'Tops'], ['T-shirt / Polo', 'Tops'], ['Blouse', 'Tops'], ['Sweater', 'Tops'],
            ['Trouser', 'Bottoms'], ['Jeans', 'Bottoms'], ['Shorts', 'Bottoms'], ['Skirt', 'Bottoms'],
            ['Native top', 'Native wear'], ['Native 2-piece (Senator)', 'Native wear'], ['Agbada (3-piece)', 'Native wear'], ['Kaftan', 'Native wear'],
            ['Suit jacket', 'Suits & formal'], ['Suit 2-piece', 'Suits & formal'], ['Waistcoat', 'Suits & formal'], ['Tie', 'Suits & formal'],
            ['Dress / Gown', 'Dresses'], ['Wedding gown', 'Dresses'],
            ['Bedsheet', 'Home & bedding'], ['Pillow case', 'Home & bedding'], ['Duvet', 'Home & bedding'], ['Blanket', 'Home & bedding'], ['Towel', 'Home & bedding'], ['Curtain (per panel)', 'Home & bedding'],
            ['Jacket / Coat', 'Other'], ['School uniform', 'Other']
        ];
        var priceList = { items: [], loaded: false, persisted: false, legacy: false };
        var plDraft = [];
        var plDirty = false;
        var qaSearchText = '';
        var qaPop = {};

        function newPriceId() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
        function serviceKeyOf(label) { return String(label == null ? '' : label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }
        function serviceLabelOf(key) {
            var s = PRICE_SERVICES.filter(function(x) { return x.key === key; })[0];
            return s ? s.label : String(key || '');
        }
        function orderServiceKey() {
            var el = document.getElementById('jService');
            return serviceKeyOf(el ? el.value : '');
        }
        function findPriceItemByName(name) {
            var k = String(name || '').trim().toLowerCase();
            if (!k) return null;
            return priceList.items.filter(function(i) { return String(i.name).toLowerCase() === k; })[0] || null;
        }
        function listPriceFor(name, serviceKey) {
            var it = findPriceItemByName(name);
            return it && it.prices && it.prices[serviceKey] != null ? Number(it.prices[serviceKey]) : null;
        }
        function itemHasAnyPrice(it) {
            return PRICE_SERVICES.some(function(s) { return it.prices && it.prices[s.key] != null; });
        }

        function loadPriceList() {
            return apiFetch('/price-list')
                .then(function(res) { return res.ok ? res.json() : { items: [], persisted: false }; })
                .catch(function() { return { items: [], persisted: false }; })
                .then(function(data) {
                    priceList.items = data.items || [];
                    priceList.persisted = !!data.persisted;
                    priceList.legacy = false;
                    if (!priceList.items.length && !priceList.persisted && typeof loadLaundryPricing === 'function') {
                        // Bring over the old one-price-per-name list so nobody starts from nothing
                        return loadLaundryPricing().then(function() {
                            var names = Object.keys(laundryPriceMap || {}).sort();
                            if (names.length) {
                                priceList.items = names.map(function(n) {
                                    var p = {};
                                    PRICE_SERVICES.forEach(function(s) { p[s.key] = Number(laundryPriceMap[n]) || 0; });
                                    return { id: newPriceId(), name: n, category: 'Other', prices: p };
                                });
                                priceList.legacy = true;
                            }
                        });
                    }
                })
                .then(function() { priceList.loaded = true; return priceList; });
        }
        function savePriceListItems(items) {
            return apiFetch('/price-list', { method: 'PUT', body: JSON.stringify({ items: items }) })
                .then(function(res) {
                    return res.json().catch(function() { return {}; }).then(function(data) {
                        if (!res.ok) throw new Error((data && data.error) || 'Could not save the price list');
                        priceList.items = data.items || [];
                        priceList.persisted = true;
                        priceList.legacy = false;
                        return data;
                    });
                });
        }
        function openPriceListSettings() {
            try { closeModal(); } catch (e) {}
            switchTab('settings');
            switchSettingsPanel('prices');
        }

        // ── Order lines ──
        function normalizeLine(it) {
            return {
                name: it.name || '',
                qty: parseInt(it.qty != null ? it.qty : it.quantity, 10) || 1,
                price: parseFloat(it.price) || 0,
                service: it.service ? serviceKeyOf(it.service) : null,   // empty = same service as the order
                custom: !!it.custom,
                auto: false
            };
        }
        function lineServiceKey(line) { return line.service || orderServiceKey(); }
        function markLineAuto(line) {
            var lp = listPriceFor(line.name, lineServiceKey(line));
            line.auto = lp != null && (parseFloat(line.price) || 0) === lp;
        }
        function reconcileLinesWithList() { laundryItems.forEach(markLineAuto); }

        function addLaundryItemRow(name, qty, price) {
            laundryItems.push({ name: name || '', qty: qty || 1, price: price != null ? price : 0, service: null, custom: true, auto: false });
            renderLaundryItemRows();
        }
        function addCustomLine(name) {
            laundryItems.push({ name: name || '', qty: 1, price: 0, service: null, custom: true, auto: false });
            renderLaundryItemRows();
            var els = document.querySelectorAll('#laundryItemsList .oline-name');
            if (els.length) els[els.length - 1].focus();
        }
        function removeLaundryItemRow(index) {
            laundryItems.splice(index, 1);
            renderLaundryItemRows();
        }
        function addPriceItemToOrder(id) {
            var item = priceList.items.filter(function(x) { return x.id === id; })[0];
            if (!item) return;
            var sk = orderServiceKey();
            var existing = laundryItems.filter(function(l) {
                return !l.custom && !l.service && String(l.name).trim().toLowerCase() === item.name.toLowerCase();
            })[0];
            if (existing) {
                existing.qty = (parseInt(existing.qty, 10) || 1) + 1;
            } else {
                var lp = item.prices && item.prices[sk] != null ? Number(item.prices[sk]) : null;
                laundryItems.push({ name: item.name, qty: 1, price: lp != null ? lp : 0, service: null, custom: false, auto: lp != null });
            }
            renderLaundryItemRows();
        }

        function repriceLine(l) {
            var priceNow = parseFloat(l.price) || 0;
            if (!(l.auto || priceNow === 0)) return;          // a price someone typed is never replaced
            var lp = listPriceFor(l.name, lineServiceKey(l));
            if (lp != null) { l.price = lp; l.auto = true; } else { l.price = 0; l.auto = false; }
        }
        function onOrderServiceChange() {
            laundryItems.forEach(function(l) { if (!l.service) repriceLine(l); });
            renderLaundryItemRows();
        }
        function setLineService(i, key) {
            var l = laundryItems[i];
            if (!l) return;
            l.service = key || null;
            repriceLine(l);
            renderLaundryItemRows();
        }
        function toggleLineSvc(i) {
            var l = laundryItems[i];
            if (!l) return;
            l.svcOpen = true;
            renderLaundryItemRows();
            var sels = document.querySelectorAll('#laundryItemsList .oline-svc');
            var line = document.querySelectorAll('#laundryItemsList .oline')[i];
            var sel = line ? line.querySelector('.oline-svc') : null;
            if (sel) sel.focus();
        }
        function lineHintHtml(i) {
            var line = laundryItems[i];
            if (!line) return '';
            var name = String(line.name || '').trim();
            var price = parseFloat(line.price) || 0;
            if (!name || price <= 0) return '';
            var sk = lineServiceKey(line);
            var item = findPriceItemByName(name);
            var link = ' · <a href="#" onclick="updatePriceListFromLine(' + i + '); return false;">';
            if (!item) return '<span class="oline-hint">Not in your price list' + link + 'Save to price list</a></span>';
            var listed = listPriceFor(name, sk);
            if (listed == null) return '<span class="oline-hint">No ' + opsEsc(serviceLabelOf(sk)) + ' price saved' + link + 'Save ' + formatMoneyExact(price) + '</a></span>';
            if (price !== listed) return '<span class="oline-hint">Price list says ' + formatMoneyExact(listed) + link + 'Update price list</a></span>';
            return '';
        }
        function refreshLineUi(i) {
            var l = laundryItems[i];
            if (!l) return;
            var t = document.getElementById('olineTotal' + i);
            if (t) t.textContent = formatMoneyExact(laundryLineTotal(l));
            var h = document.getElementById('olineHint' + i);
            if (h) h.innerHTML = lineHintHtml(i);
            var p = document.getElementById('olinePrice' + i);
            if (p) p.classList.toggle('needs-price', !(parseFloat(l.price) > 0) && String(l.name || '').trim() !== '');
        }
        function setLineName(i, v) { if (!laundryItems[i]) return; laundryItems[i].name = v; markLineAuto(laundryItems[i]); refreshLineUi(i); }
        function setLineQty(i, v) {
            var l = laundryItems[i];
            if (!l) return;
            l.qty = Math.max(1, parseInt(v, 10) || 1);
            refreshLineUi(i);
            updateLaundryTotals();
            renderQuickAddChips();
        }
        function bumpLineQty(i, d) {
            var l = laundryItems[i];
            if (!l) return;
            l.qty = Math.max(1, (parseInt(l.qty, 10) || 1) + d);
            var q = document.getElementById('olineQty' + i);
            if (q) q.value = l.qty;
            refreshLineUi(i);
            updateLaundryTotals();
            renderQuickAddChips();
        }
        function setLinePrice(i, v) {
            var l = laundryItems[i];
            if (!l) return;
            l.price = parseFloat(v) || 0;
            markLineAuto(l);
            refreshLineUi(i);
            updateLaundryTotals();
        }
        // The price list changes only when someone chooses to change it, never as a side effect of an order
        function updatePriceListFromLine(i) {
            var l = laundryItems[i];
            if (!l) return;
            var name = String(l.name || '').trim();
            var price = parseFloat(l.price) || 0;
            if (!name || price <= 0) return;
            var sk = lineServiceKey(l);
            var item = findPriceItemByName(name);
            if (!item) {
                item = { id: newPriceId(), name: name, category: 'Other', prices: {} };
                priceList.items.push(item);
            }
            item.prices[sk] = price;
            savePriceListItems(priceList.items)
                .then(function() {
                    l.auto = true; l.custom = false;
                    showToast('Price list updated', 'success');
                    renderLaundryItemRows();
                })
                .catch(function(e) { showToast((e && e.message) || 'Could not update the price list', 'error'); });
        }

        function renderLaundryItemRows() {
            var container = document.getElementById('laundryItemsList');
            if (!container) return;
            if (!laundryItems.length) {
                container.innerHTML = '<p class="oline-empty">No items yet. ' + (priceList.items.some(itemHasAnyPrice) ? 'Tap an item above, or add another item below.' : 'Add the first item below.') + '</p>';
                renderQuickAdd();
                updateLaundryTotals();
                return;
            }
            var orderSvc = orderServiceKey();
            var svcOptions = function(selected) {
                return '<option value=""' + (!selected ? ' selected' : '') + '>Same as order' + (orderSvc ? ' (' + opsEsc(serviceLabelOf(orderSvc)) + ')' : '') + '</option>' +
                    PRICE_SERVICES.map(function(s) {
                        return '<option value="' + s.key + '"' + (selected === s.key ? ' selected' : '') + '>' + opsEsc(s.label) + '</option>';
                    }).join('');
            };
            container.innerHTML = laundryItems.map(function(line, i) {
                var needs = !(parseFloat(line.price) > 0) && String(line.name || '').trim() !== '';
                return '<div class="oline">' +
                    '<div class="oline-top">' +
                    '<input type="text" class="oline-name" placeholder="Item name" value="' + opsEsc(line.name) + '" oninput="setLineName(' + i + ', this.value)" />' +
                    '<span class="oline-total" id="olineTotal' + i + '">' + formatMoneyExact(laundryLineTotal(line)) + '</span>' +
                    '<button type="button" class="remove-item" onclick="removeLaundryItemRow(' + i + ')" title="Remove">×</button>' +
                    '</div>' +
                    '<div class="oline-bottom">' +
                    '<div class="stepper"><button type="button" onclick="bumpLineQty(' + i + ', -1)" aria-label="One less">−</button>' +
                    '<input type="number" min="1" inputmode="numeric" id="olineQty' + i + '" value="' + (parseInt(line.qty, 10) || 1) + '" oninput="setLineQty(' + i + ', this.value)" />' +
                    '<button type="button" onclick="bumpLineQty(' + i + ', 1)" aria-label="One more">+</button></div>' +
                    '<span class="oline-x">×</span>' +
                    '<input type="number" min="0" step="any" inputmode="decimal" class="oline-price' + (needs ? ' needs-price' : '') + '" id="olinePrice' + i + '" placeholder="Price" value="' + (line.price || '') + '" oninput="setLinePrice(' + i + ', this.value)" />' +
                    '</div>' +
                    '<div class="oline-meta"><div class="oline-hintbox" id="olineHint' + i + '">' + lineHintHtml(i) + '</div>' +
                    ((line.service || line.svcOpen) ? '' : '<a href="#" class="oline-svc-link" onclick="toggleLineSvc(' + i + '); return false;">Different service?</a>') + '</div>' +
                    ((line.service || line.svcOpen) ? '<select class="oline-svc" onchange="setLineService(' + i + ', this.value)">' + svcOptions(line.service) + '</select>' : '') +
                    '</div>';
            }).join('');
            renderQuickAdd();
            updateLaundryTotals();
        }

        // ── Tap-to-add items ──
        function itemPopularity() {
            var counts = {};
            (typeof jobsData !== 'undefined' && jobsData ? jobsData : []).forEach(function(j) {
                var items = j.items;
                if (typeof items === 'string') { try { items = JSON.parse(items); } catch (e) { items = []; } }
                (items || []).forEach(function(it) {
                    var k = String(it.name || '').trim().toLowerCase();
                    if (k) counts[k] = (counts[k] || 0) + (parseInt(it.qty, 10) || 1);
                });
            });
            return counts;
        }
        function renderQuickAdd() {
            var box = document.getElementById('quickAddBox');
            if (!box) return;
            var priced = priceList.items.filter(itemHasAnyPrice);
            if (!priced.length) {
                box.innerHTML = '<div class="qa-nudge">' + (priceList.items.length ? 'Your price list has no prices yet. ' : 'No price list yet. Type items as you go, or ') +
                    '<a href="#" onclick="openPriceListSettings(); return false;">' + (priceList.items.length ? 'add prices' : 'set up your price list') + '</a> for one-tap ordering.</div>';
                return;
            }
            if (!document.getElementById('qaChips')) {
                qaPop = itemPopularity();
                box.innerHTML = (priced.length > 8 ? '<input type="search" id="qaSearch" class="qa-search" placeholder="Search items" value="' + opsEsc(qaSearchText) + '" oninput="qaSearchText = this.value; renderQuickAddChips()" />' : '') +
                    '<div id="qaChips" class="qa-chips"></div>';
            }
            renderQuickAddChips();
        }
        function renderQuickAddChips() {
            var wrap = document.getElementById('qaChips');
            if (!wrap) return;
            var sk = orderServiceKey();
            var q = String(qaSearchText || '').trim().toLowerCase();
            var list = priceList.items.filter(itemHasAnyPrice).filter(function(it) { return !q || String(it.name).toLowerCase().indexOf(q) !== -1; });
            list.sort(function(a, b) {
                var pa = qaPop[String(a.name).toLowerCase()] || 0, pb = qaPop[String(b.name).toLowerCase()] || 0;
                return pa !== pb ? pb - pa : String(a.name).localeCompare(String(b.name));
            });
            var inOrder = {};
            laundryItems.forEach(function(l) {
                var k = String(l.name || '').trim().toLowerCase();
                inOrder[k] = (inOrder[k] || 0) + (parseInt(l.qty, 10) || 0);
            });
            if (!list.length) {
                wrap.innerHTML = q ? '<button type="button" class="qa-chip qa-other" onclick="addCustomLine(\'' + escJsAttr(String(qaSearchText).trim()) + '\')">Add “' + opsEsc(String(qaSearchText).trim()) + '” as another item</button>' : '';
                return;
            }
            wrap.innerHTML = list.map(function(it) {
                var p = it.prices && it.prices[sk] != null ? Number(it.prices[sk]) : null;
                var n = inOrder[String(it.name).toLowerCase()] || 0;
                return '<button type="button" class="qa-chip' + (p == null ? ' qa-noprice' : '') + (n ? ' qa-on' : '') + '" onclick="addPriceItemToOrder(\'' + escJsAttr(it.id) + '\')">' +
                    '<span class="qa-name">' + opsEsc(it.name) + '</span>' +
                    '<span class="qa-price">' + (p != null ? formatMoneyExact(p) : 'set price') + '</span>' +
                    (n ? '<span class="qa-count">×' + n + '</span>' : '') + '</button>';
            }).join('');
        }

        function collectLaundryItems() {
            return laundryItems.map(function(line) {
                var name = String(line.name || '').trim();
                if (!name) return null;
                var out = { name: name, qty: parseInt(line.qty, 10) || 1, price: parseFloat(line.price) || 0 };
                if (line.service) out.service = line.service;
                var lp = listPriceFor(name, lineServiceKey(line));
                if (lp != null) out.list_price = lp;
                if (line.custom) out.custom = true;
                return out;
            }).filter(Boolean);
        }

        // ── Settings: the price list screen ──
        function plClone(items) { return JSON.parse(JSON.stringify(items || [])); }
        function plFind(id) { return plDraft.filter(function(x) { return x.id === id; })[0]; }
        function plStatus() {
            var el = document.getElementById('plStatus');
            if (!el) return;
            el.className = 'pl-status' + (plDirty ? ' dirty' : '');
            el.textContent = plDirty
                ? (priceList.legacy ? 'Brought over from your previous saved prices. Check them, then save.' : 'Unsaved changes')
                : (priceList.persisted ? 'Saved' : '');
        }
        function plMarkDirty() { plDirty = true; plStatus(); }
        function loadPriceListForm() {
            return loadPriceList().then(function() {
                plDraft = plClone(priceList.items);
                plDirty = !!priceList.legacy;
                plRender();
            });
        }
        function plRender() {
            var box = document.getElementById('plItems');
            if (!box) return;
            var q = String((document.getElementById('plSearch') || {}).value || '').trim().toLowerCase();
            if (!plDraft.length) {
                box.innerHTML = '<div class="qa-nudge">Your price list is empty. Add the items you wash, or start with the common ones.</div>';
                plStatus();
                return;
            }
            box.innerHTML = plDraft.filter(function(it) { return !q || String(it.name).toLowerCase().indexOf(q) !== -1; }).map(function(it) {
                var id = escJsAttr(it.id);
                return '<div class="pl-card">' +
                    '<div class="pl-head">' +
                    '<input type="text" class="pl-name" value="' + opsEsc(it.name) + '" maxlength="60" placeholder="Item name" oninput="plSetName(\'' + id + '\', this.value)" />' +
                    '<select class="pl-cat" onchange="plSetCat(\'' + id + '\', this.value)">' +
                    PRICE_CATEGORIES.map(function(c) { return '<option' + (it.category === c ? ' selected' : '') + '>' + opsEsc(c) + '</option>'; }).join('') + '</select>' +
                    '<button type="button" class="remove-item" onclick="plRemove(\'' + id + '\')" title="Remove">×</button>' +
                    '</div>' +
                    '<div class="pl-prices">' + PRICE_SERVICES.map(function(s) {
                        var v = it.prices && it.prices[s.key] != null ? it.prices[s.key] : '';
                        return '<label class="pl-price"><span>' + opsEsc(s.short) + '</span><input type="number" min="0" step="any" inputmode="decimal" placeholder="–" value="' + v + '" oninput="plSetPrice(\'' + id + '\', \'' + s.key + '\', this.value)" /></label>';
                    }).join('') + '</div>' +
                    '<div class="pl-foot"><button type="button" class="pl-link" onclick="plToggleMerge(\'' + id + '\')">Merge into another item…</button></div>' +
                    '<div class="pl-merge" id="plMerge_' + opsEsc(it.id) + '" hidden></div>' +
                    '</div>';
            }).join('');
            plStatus();
        }
        function plSetName(id, v) { var it = plFind(id); if (it) { it.name = v; plMarkDirty(); } }
        function plSetCat(id, v) { var it = plFind(id); if (it) { it.category = v; plMarkDirty(); } }
        function plSetPrice(id, key, v) {
            var it = plFind(id);
            if (!it) return;
            it.prices = it.prices || {};
            if (v === '' || v == null) delete it.prices[key]; else it.prices[key] = Number(v);
            plMarkDirty();
        }
        function plRemove(id) { plDraft = plDraft.filter(function(x) { return x.id !== id; }); plMarkDirty(); plRender(); }
        function plAddItem() {
            plDraft.unshift({ id: newPriceId(), name: '', category: 'Other', prices: {} });
            plMarkDirty();
            var s = document.getElementById('plSearch'); if (s) s.value = '';
            plRender();
            var first = document.querySelector('#plItems .pl-name');
            if (first) first.focus();
        }
        function plAddStarter() {
            var have = {};
            plDraft.forEach(function(x) { have[String(x.name || '').trim().toLowerCase()] = true; });
            var added = 0;
            STARTER_ITEMS.forEach(function(p) {
                if (!have[p[0].toLowerCase()]) { plDraft.push({ id: newPriceId(), name: p[0], category: p[1], prices: {} }); added++; }
            });
            if (!added) { showToast('Those items are already in your list', 'success'); return; }
            plMarkDirty();
            plRender();
            showToast(added + ' items added. Fill in prices for what you offer and leave the rest blank.', 'success');
        }
        function plToggleMerge(id) {
            var box = document.getElementById('plMerge_' + id);
            if (!box) return;
            if (!box.hidden) { box.hidden = true; return; }
            var others = plDraft.filter(function(x) { return x.id !== id && String(x.name || '').trim(); });
            if (!others.length) { showToast('Add another item to merge into', 'error'); return; }
            box.innerHTML = '<select id="plMergeTarget_' + opsEsc(id) + '">' + others.map(function(o) { return '<option value="' + opsEsc(o.id) + '">' + opsEsc(o.name) + '</option>'; }).join('') + '</select>' +
                '<button type="button" class="btn btn-primary btn-sm" onclick="plMerge(\'' + escJsAttr(id) + '\')">Merge</button>' +
                '<p class="pl-note">This item’s prices fill any blanks in the one you pick, then this item is removed. Past orders keep the name they were saved with.</p>';
            box.hidden = false;
        }
        function plMerge(id) {
            var src = plFind(id);
            var sel = document.getElementById('plMergeTarget_' + id);
            var target = sel ? plFind(sel.value) : null;
            if (!src || !target) return;
            target.prices = target.prices || {};
            PRICE_SERVICES.forEach(function(s) {
                if (target.prices[s.key] == null && src.prices && src.prices[s.key] != null) target.prices[s.key] = src.prices[s.key];
            });
            plDraft = plDraft.filter(function(x) { return x.id !== id; });
            plMarkDirty();
            plRender();
            showToast('Merged into ' + target.name, 'success');
        }
        function plSave() {
            var items = plDraft.filter(function(x) { return String(x.name || '').trim(); });
            savePriceListItems(items)
                .then(function() {
                    plDraft = plClone(priceList.items);
                    plDirty = false;
                    plRender();
                    showToast('Price list saved', 'success');
                })
                .catch(function(e) { showToast((e && e.message) || 'Could not save the price list', 'error'); });
        }

        function updateLaundryTotals() {
            var total = laundryJobTotal();
            var totEl = document.getElementById('laundryJobTotal');
            if (totEl) totEl.textContent = formatMoney(total);
            var amountEl = document.getElementById('jAmount');
            if (amountEl && currentServiceType === 'laundry') {
                amountEl.value = total > 0 ? total : amountEl.value;
            }
            if (typeof renderLaundryBreakdown === 'function') renderLaundryBreakdown();
        }

        function loadLaundryPricing() {
            return fetch(API_URL + '/laundry-pricing', { headers: getHeaders() })
                .then(function(res) { return res.ok ? res.json() : []; })
                .then(function(rows) {
                    laundryPriceMap = {};
                    (rows || []).forEach(function(r) {
                        laundryPriceMap[r.item_name] = parseFloat(r.price) || 0;
                    });
                    return rows;
                })
                .catch(function() { laundryPriceMap = {}; return []; });
        }

        function attachPlateAutocomplete() {
            var plateEl = document.getElementById('jPlate');
            if (!plateEl) return;
            var wrap = plateEl.parentElement;
            if (!wrap) return;
            wrap.classList.add('client-ac-wrap');
            var oldList = wrap.querySelector('.client-ac-list');
            if (oldList) oldList.remove();

            var listEl = document.createElement('div');
            listEl.className = 'client-ac-list';
            listEl.setAttribute('role', 'listbox');
            wrap.appendChild(listEl);

            var cachedVehicles = [];
            var fetchTimer = null;

            function closeList() {
                listEl.classList.remove('open');
                listEl.innerHTML = '';
            }

            function selectVehicle(v) {
                plateEl.value = v.plate || '';
                var tEl = document.getElementById('jVehicleType');
                if (tEl && v.vehicle_type) tEl.value = v.vehicle_type;
                var mEl = document.getElementById('jVehicleMake');
                if (mEl && v.vehicle_make) mEl.value = v.vehicle_make;
                var cEl = document.getElementById('jVehicleColour');
                if (cEl && v.vehicle_colour) cEl.value = v.vehicle_colour;
                var nEl = document.getElementById('jClient');
                if (nEl && v.client_name) nEl.value = v.client_name;
                var pEl = document.getElementById('jPhone');
                if (pEl && v.phone) pEl.value = v.phone;
                closeList();
                if (typeof applyAutoMatrixPrice === 'function') applyAutoMatrixPrice();
            }

            function renderMatches(items) {
                var q = String(plateEl.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
                var list = Array.isArray(items) ? items : cachedVehicles;
                var matches = !q ? list.slice(0, 6) : list.filter(function(v) {
                    var pn = String(v.plate_norm || v.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
                    var mk = String(v.vehicle_make || '').toUpperCase();
                    var cn = String(v.client_name || '').toUpperCase();
                    return pn.indexOf(q) !== -1 || mk.indexOf(q) !== -1 || cn.indexOf(q) !== -1;
                }).slice(0, 8);
                if (!matches.length) { closeList(); return; }
                listEl.innerHTML = '';
                matches.forEach(function(v) {
                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'client-ac-item';
                    var title = document.createElement('span');
                    title.className = 'client-ac-name';
                    title.textContent = (v.plate || 'Vehicle') + (v.vehicle_make ? ' · ' + v.vehicle_make : '') + (v.vehicle_type ? ' (' + v.vehicle_type + ')' : '');
                    var meta = document.createElement('span');
                    meta.className = 'client-ac-meta';
                    var bits = [];
                    if (v.vehicle_colour) bits.push(v.vehicle_colour);
                    if (v.client_name) bits.push(v.client_name);
                    if (v.phone) bits.push(v.phone);
                    meta.textContent = bits.join(' · ') || 'Saved vehicle';
                    btn.appendChild(title);
                    btn.appendChild(meta);
                    btn.addEventListener('mousedown', function(ev) {
                        ev.preventDefault();
                        selectVehicle(v);
                    });
                    listEl.appendChild(btn);
                });
                listEl.classList.add('open');
            }

            fetch(API_URL + '/vehicles', { headers: getHeaders() })
                .then(function(r) { return r.ok ? r.json() : { vehicles: [] }; })
                .then(function(d) { cachedVehicles = Array.isArray(d.vehicles) ? d.vehicles : []; })
                .catch(function() {});

            plateEl.addEventListener('input', function() {
                plateEl.value = plateEl.value.toUpperCase();
                renderMatches(cachedVehicles);
                clearTimeout(fetchTimer);
                var q = plateEl.value.trim();
                fetchTimer = setTimeout(function() {
                    fetch(API_URL + '/vehicles?q=' + encodeURIComponent(q), { headers: getHeaders() })
                        .then(function(r) { return r.ok ? r.json() : { vehicles: [] }; })
                        .then(function(d) {
                            if (Array.isArray(d.vehicles) && d.vehicles.length) {
                                renderMatches(d.vehicles);
                            }
                        }).catch(function() {});
                }, 180);
            });
            plateEl.addEventListener('focus', function() {
                if (cachedVehicles.length) renderMatches(cachedVehicles);
            });
            plateEl.addEventListener('blur', function() {
                setTimeout(closeList, 160);
            });
        }

        function applyAutoMatrixPrice() {
            var svcEl = document.getElementById('jService');
            var vtEl = document.getElementById('jVehicleType');
            var amtEl = document.getElementById('jAmount');
            var hintEl = document.getElementById('jAutoPriceHint');
            if (!svcEl || !vtEl || !amtEl) return;
            var res = lookupAutoPriceClient(svcEl.value, vtEl.value);
            if (res.matched && res.price != null) {
                amtEl.value = res.price;
                if (hintEl) {
                    hintEl.textContent = 'From Auto price matrix: ' + moneySymbol() + res.price.toLocaleString() + ' (' + vtEl.value + ')';
                    hintEl.style.color = 'var(--blue)';
                }
            } else if (hintEl) {
                hintEl.textContent = (autoPriceList.items && autoPriceList.items.length)
                    ? 'No matrix price set for ' + svcEl.value + ' (' + vtEl.value + ') — enter amount'
                    : 'Tip: Set Auto prices in Settings → Price list to auto-fill';
                hintEl.style.color = 'var(--slate)';
            }
        }

        function wireAutoJobPricing() {
            var svcEl = document.getElementById('jService');
            var vtEl = document.getElementById('jVehicleType');
            var amtEl = document.getElementById('jAmount');
            if (amtEl && !document.getElementById('jAutoPriceHint')) {
                var hint = document.createElement('small');
                hint.id = 'jAutoPriceHint';
                hint.style.cssText = 'display:block;font-size:12px;margin-top:4px;color:var(--slate);';
                amtEl.parentElement.appendChild(hint);
            }
            if (svcEl) svcEl.addEventListener('change', applyAutoMatrixPrice);
            if (vtEl) vtEl.addEventListener('change', applyAutoMatrixPrice);

            loadAutoPriceList().then(function() {
                if (svcEl && Array.isArray(autoPriceList.items) && autoPriceList.items.length) {
                    var prev = svcEl.value;
                    var opts = autoPriceList.items.map(function(it) {
                        return '<option>' + opsEsc(it.name) + '</option>';
                    }).join('') + '<option>Custom Package</option>';
                    svcEl.innerHTML = opts;
                    if (prev && Array.from(svcEl.options).some(function(o) { return o.value === prev; })) {
                        svcEl.value = prev;
                    }
                }
                applyAutoMatrixPrice();
            });
        }

        function saveLaundryPrice(name, price) {
            return fetch(API_URL + '/laundry-pricing', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ item_name: name, price: price })
            }).then(function(res) {
                if (!res.ok) return parseApiError(res);
                return res.json();
            });
        }

        // ─── AUTO VEHICLE-SIZE PRICE MATRIX ──────────────────────────
        var AUTO_VEHICLE_SIZES = [
            { key: 'sedan', label: 'Sedan / Hatch' },
            { key: 'suv', label: 'SUV / 4x4' },
            { key: 'truck', label: 'Truck / Pickup' },
            { key: 'van_bus', label: 'Van / Bus' },
            { key: 'bike', label: 'Bike / Keke' }
        ];
        var autoPriceList = { items: [], starter: [], loaded: false };
        var autoPlDraft = [];
        var autoPlDirty = false;

        function autoVehicleTypeToSizeKey(vType) {
            var v = String(vType || '').trim().toLowerCase();
            if (!v) return 'sedan';
            if (v === 'suv' || v.indexOf('4x4') !== -1 || v.indexOf('jeep') !== -1) return 'suv';
            if (v === 'truck' || v.indexOf('pickup') !== -1) return 'truck';
            if (v === 'van' || v === 'bus' || v === 'van_bus' || v.indexOf('van') !== -1 || v.indexOf('bus') !== -1) return 'van_bus';
            if (v === 'bike' || v.indexOf('keke') !== -1) return 'bike';
            return 'sedan';
        }

        function loadAutoPriceList(force) {
            if (autoPriceList.loaded && !force) return Promise.resolve(autoPriceList);
            return fetch(API_URL + '/auto-price-list', { headers: getHeaders() })
                .then(function(r) { return r.ok ? r.json() : { items: [], starter: [] }; })
                .then(function(d) {
                    autoPriceList = {
                        items: Array.isArray(d.items) ? d.items : [],
                        starter: Array.isArray(d.starter) ? d.starter : [],
                        loaded: true
                    };
                    return autoPriceList;
                })
                .catch(function() { return autoPriceList; });
        }

        function lookupAutoPriceClient(serviceName, vehicleType) {
            var target = String(serviceName || '').trim().toLowerCase();
            var sizeKey = autoVehicleTypeToSizeKey(vehicleType);
            if (!target || !Array.isArray(autoPriceList.items)) return { matched: false, price: null, sizeKey: sizeKey };
            var row = autoPriceList.items.find(function(it) {
                return String(it.name || '').trim().toLowerCase() === target;
            });
            if (!row || !row.prices || row.prices[sizeKey] == null) return { matched: false, price: null, sizeKey: sizeKey };
            return { matched: true, price: Number(row.prices[sizeKey]), sizeKey: sizeKey };
        }

        function autoPlStatus() {
            var el = document.getElementById('autoPlStatus');
            if (!el) return;
            el.textContent = autoPlDirty ? 'Unsaved changes' : (autoPlDraft.length ? autoPlDraft.length + ' service(s) configured' : '');
            el.className = 'pl-status' + (autoPlDirty ? ' dirty' : '');
        }

        function loadAutoPriceListForm() {
            return loadAutoPriceList(true).then(function() {
                autoPlDraft = JSON.parse(JSON.stringify(autoPriceList.items || []));
                autoPlDirty = false;
                autoPlRender();
            });
        }

        function autoPlRender() {
            var box = document.getElementById('autoPlItems');
            if (!box) return;
            var q = String((document.getElementById('autoPlSearch') || {}).value || '').trim().toLowerCase();
            if (!autoPlDraft.length) {
                box.innerHTML = '<div class="qa-nudge">No Auto services set yet. Add a service or click "Load common packages" to start.</div>';
                autoPlStatus();
                return;
            }
            box.innerHTML = autoPlDraft.filter(function(it) {
                return !q || String(it.name || '').toLowerCase().indexOf(q) !== -1;
            }).map(function(it) {
                var id = escJsAttr(it.id);
                return '<div class="pl-card">' +
                    '<div class="pl-head">' +
                    '<input type="text" class="pl-name" value="' + opsEsc(it.name) + '" maxlength="60" placeholder="Service name (e.g. Full Wash)" oninput="autoPlSetName(\'' + id + '\', this.value)" />' +
                    '<button type="button" class="remove-item" onclick="autoPlRemove(\'' + id + '\')" title="Remove">×</button>' +
                    '</div>' +
                    '<div class="pl-prices">' + AUTO_VEHICLE_SIZES.map(function(sz) {
                        var v = it.prices && it.prices[sz.key] != null ? it.prices[sz.key] : '';
                        return '<label class="pl-price"><span>' + opsEsc(sz.label) + '</span><input type="number" min="0" step="any" inputmode="decimal" placeholder="–" value="' + v + '" oninput="autoPlSetPrice(\'' + id + '\', \'' + sz.key + '\', this.value)" /></label>';
                    }).join('') + '</div>' +
                    '</div>';
            }).join('');
            autoPlStatus();
        }

        function autoPlFind(id) { return autoPlDraft.find(function(x) { return x.id === id; }); }
        function autoPlSetName(id, v) { var it = autoPlFind(id); if (it) { it.name = v; autoPlDirty = true; autoPlStatus(); } }
        function autoPlSetPrice(id, key, v) {
            var it = autoPlFind(id);
            if (!it) return;
            it.prices = it.prices || {};
            if (v === '' || v == null) delete it.prices[key]; else it.prices[key] = Number(v);
            autoPlDirty = true;
            autoPlStatus();
        }
        function autoPlRemove(id) {
            autoPlDraft = autoPlDraft.filter(function(x) { return x.id !== id; });
            autoPlDirty = true;
            autoPlRender();
        }
        function autoPlAddService() {
            autoPlDraft.unshift({ id: 'auto_' + Date.now(), name: '', prices: {} });
            autoPlDirty = true;
            autoPlRender();
        }
        function autoPlAddStarter() {
            var starter = (autoPriceList.starter && autoPriceList.starter.length) ? autoPriceList.starter : [
                { id: 'auto_basic_wash', name: 'Basic Wash', prices: { sedan: 2500, suv: 3500, truck: 4500, van_bus: 5000, bike: 1000 } },
                { id: 'auto_full_wash', name: 'Full Wash', prices: { sedan: 4000, suv: 5500, truck: 7000, van_bus: 8000, bike: 1500 } },
                { id: 'auto_interior_detail', name: 'Interior Detail', prices: { sedan: 12000, suv: 16000, truck: 18000, van_bus: 22000 } },
                { id: 'auto_full_detail', name: 'Full Detail', prices: { sedan: 25000, suv: 35000, truck: 40000, van_bus: 45000 } },
                { id: 'auto_engine_wash', name: 'Engine Wash', prices: { sedan: 3500, suv: 4500, truck: 5500, van_bus: 6000 } },
                { id: 'auto_wax_polish', name: 'Wax & Polish', prices: { sedan: 10000, suv: 14000, truck: 16000, van_bus: 18000 } }
            ];
            var existing = {};
            autoPlDraft.forEach(function(it) { existing[String(it.name || '').trim().toLowerCase()] = true; });
            var added = 0;
            starter.forEach(function(s) {
                var k = String(s.name || '').trim().toLowerCase();
                if (k && !existing[k]) {
                    autoPlDraft.push(JSON.parse(JSON.stringify(s)));
                    existing[k] = true;
                    added++;
                }
            });
            if (added > 0) {
                autoPlDirty = true;
                autoPlRender();
                showToast('Added ' + added + ' Auto package(s). Review prices and Save.', 'success');
            } else {
                showToast('Common Auto packages are already in your list', 'success');
            }
        }
        function autoPlSave() {
            var clean = autoPlDraft.filter(function(it) { return String(it.name || '').trim(); });
            fetch(API_URL + '/auto-price-list', {
                method: 'PUT',
                headers: getHeaders(),
                body: JSON.stringify({ items: clean })
            }).then(function(r) {
                if (!r.ok) return r.json().then(function(e) { throw new Error((e && e.error) || 'Failed to save Auto price list'); });
                return r.json();
            }).then(function(d) {
                autoPriceList.items = d.items || [];
                autoPriceList.loaded = true;
                autoPlDraft = JSON.parse(JSON.stringify(autoPriceList.items));
                autoPlDirty = false;
                autoPlRender();
                showToast('Auto price list saved', 'success');
            }).catch(function(err) {
                showToast(err.message || 'Could not save Auto price list', 'error');
            });
        }



        function openQuickCapture() {
            var o = document.getElementById('quickCaptureOverlay');
            if (!o) return;
            var c = document.getElementById('qcClient');
            var p = document.getElementById('qcPhone');
            var n = document.getElementById('qcNotes');
            var a = document.getElementById('qcAmount');
            if (c) c.value = '';
            if (p) p.value = '';
            if (n) n.value = '';
            if (a) a.value = '';
            o.classList.add('active');
            try { attachClientAutocomplete('qcClient', 'qcPhone', null); } catch (eAcQc) {}
            setTimeout(function() { if (c) c.focus(); }, 100);
        }
        function closeQuickCapture() {
            var o = document.getElementById('quickCaptureOverlay');
            if (o) o.classList.remove('active');
        }
        function saveQuickCapture() {
            var client = (document.getElementById('qcClient') || {}).value;
            client = (client || '').trim();
            var phone = ((document.getElementById('qcPhone') || {}).value || '').trim();
            var notes = ((document.getElementById('qcNotes') || {}).value || '').trim();
            var amountRaw = ((document.getElementById('qcAmount') || {}).value || '').trim();
            var amount = amountRaw === '' ? 0 : parseFloat(amountRaw);
            if (!client) { showToast('Client name is required', 'error'); return; }
            if (!notes) { showToast('Write a short note (items / when ready)', 'error'); return; }
            if (isNaN(amount) || amount < 0) amount = 0;
            var today = new Date();
            var dateStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
            var jobData = {
                client: client,
                phone: phone || null,
                location: null,
                mode: currentServiceType,
                service_type: currentServiceType,
                service: 'Quick capture',
                amount: amount,
                date: dateStr,
                status: 'draft',
                notes: notes,
                items: [],
                rooms: null,
                property_size: null
            };
            createJob(jobData)
                .then(function() {
                    showToast('Draft saved — finish details when you can', 'success');
                    closeQuickCapture();
                    refreshFreeJobs();
                    refreshCredits();
                    renderAll();
                    if (typeof switchTab === 'function') switchTab('jobs');
                })
                .catch(function(e) {
                    console.error('quick capture', e);
                    var code = e && e.code || '';
                    var msg = (e && e.message) || 'Failed to save draft';
                    if (code === 'NO_JOBS_REMAINING' || code === 'INSUFFICIENT_CREDITS' ||
                        /free jobs|credits|limit|no jobs remaining/i.test(msg)) {
                        closeQuickCapture();
                        showOutOfJobsModal(msg);
                        refreshFreeJobs();
                        refreshCredits();
                    } else {
                        showToast(msg, 'error');
                    }
                });
        }
        function isVehicleSummaryLine(text) {
            var t = String(text || '').trim();
            if (!t) return false;
            var last = t.split(' \u00b7 ').pop();
            return /^Plate:/.test(t) || last === 'At shop' || last === 'At client';
        }

        // Auto jobs keep their vehicle details as the first line of the notes
        // ("Plate: ABC · Sedan · Toyota · At shop"). Split that line back into the form fields.
        function populateAutoFieldsFromJob(j) {
            if (!j || (j.mode !== 'auto' && j.service_type !== 'auto' && currentServiceType !== 'auto')) return;
            var lines = String(j.notes || '').split('\n');
            var parts = isVehicleSummaryLine(lines[0]) ? lines[0].trim().split(' \u00b7 ') : null;
            while (lines.length && isVehicleSummaryLine(lines[0])) lines.shift();   // also drops copies saved by older versions
            var rest = lines.join('\n').trim();
            var notesEl = document.getElementById('jNotes');
            if (notesEl) notesEl.value = (rest && rest !== 'None') ? rest : '';

            var plate = j.vehicle_plate || '', vtype = j.vehicle_type || '', make = j.vehicle_make || '';
            var colour = j.vehicle_colour || '', where = j.service_location || '';
            if (parts) {
                var typeSel = document.getElementById('jVehicleType');
                var typeValues = typeSel ? Array.prototype.map.call(typeSel.options, function(o) { return o.value; }) : [];
                parts.forEach(function(p) {
                    p = p.trim();
                    if (/^Plate:/.test(p)) { if (!plate) plate = p.replace(/^Plate:\s*/, ''); }
                    else if (p === 'At client') { if (!where) where = 'client'; }
                    else if (p === 'At shop') { if (!where) where = 'shop'; }
                    else if (!vtype && typeValues.indexOf(p) !== -1) { vtype = p; }
                    else if (!make) { make = p; }
                    else if (!colour) { colour = p; }
                });
            }
            var set = function(id, v) { var el = document.getElementById(id); if (el && v) el.value = v; };
            set('jPlate', plate); set('jVehicleType', vtype); set('jVehicleMake', make);
            set('jVehicleColour', colour); set('jServiceLoc', where);
        }

        function populateJobFormFromJob(j) {
            if (!j) return;
            var el;
            el = document.getElementById('jClient'); if (el) el.value = j.client || '';
            el = document.getElementById('jPhone'); if (el) el.value = (j.phone && j.phone !== 'N/A') ? j.phone : '';
            el = document.getElementById('jLocation'); if (el) el.value = j.location || '';
            el = document.getElementById('jService');
            if (el && j.service && j.service !== 'Quick capture') {
                el.value = j.service;
                // if custom service not in list, still try
            }
            el = document.getElementById('jAmount'); if (el) el.value = j.amount != null ? j.amount : '';
            el = document.getElementById('jDate'); if (el) el.value = j.date || '';
            el = document.getElementById('jStatus');
            if (el) {
                // Draft finishing → default to pending
                el.value = (j.status === 'draft') ? 'pending' : (j.status || 'pending');
            }
            el = document.getElementById('jNotes'); if (el) el.value = (j.notes && j.notes !== 'None') ? j.notes : '';
            el = document.getElementById('jRooms'); if (el && j.rooms != null) el.value = j.rooms;
            el = document.getElementById('jPropertySize'); if (el && j.property_size) el.value = j.property_size;
            try { populateAutoFieldsFromJob(j); } catch (eAuto) { console.error(eAuto); }
            try { populateLaundryPricingFromJob(j); } catch (eLp) { console.error(eLp); }
            try {
                var moreEl = document.getElementById('jMoreDetails');
                var hasMore = ['jNotes', 'jRooms', 'jPropertySize', 'jLocation', 'jVehicleColour'].some(function(id) { var x = document.getElementById(id); return x && String(x.value || '').trim(); });
                if (moreEl && hasMore) moreEl.open = true;
            } catch (eMore) {}

            if (typeof isFumigationService === 'function' && isFumigationService(j.service)) {
                if (typeof toggleFumigationFields === 'function') toggleFumigationFields();
                var fumProp = document.getElementById('jFumProperty');
                var fumRooms = document.getElementById('jFumRooms');
                var fumPest = document.getElementById('jFumPest');
                var fumAreas = document.getElementById('jFumAreas');
                if (fumProp && j.property_size) fumProp.value = j.property_size;
                if (fumRooms && j.rooms != null) fumRooms.value = j.rooms;
                var nt = String(j.notes || '');
                var pestM = nt.match(/Pest:\s*([^\|\]]+)/i);
                var areasM = nt.match(/Areas:\s*([^\]]+)/i);
                if (fumPest && pestM) {
                    var pv = pestM[1].trim();
                    // match option if possible
                    for (var oi = 0; oi < fumPest.options.length; oi++) {
                        if (fumPest.options[oi].value.toLowerCase() === pv.toLowerCase()) {
                            fumPest.value = fumPest.options[oi].value;
                            break;
                        }
                    }
                }
                if (fumAreas && areasM) fumAreas.value = areasM[1].trim();
                // strip bracket meta from notes field for editing
                el = document.getElementById('jNotes');
                if (el) {
                    el.value = nt.replace(/^\[[^\]]+\]\s*/, '').replace(/^None$/i, '');
                }
            }

            var mode = (typeof getJobMode === 'function') ? getJobMode(j) : currentServiceType;
            if (mode === 'laundry') {
                var items = j.items;
                if (typeof items === 'string') {
                    try { items = JSON.parse(items); } catch (e) { items = []; }
                }
                laundryItems = [];
                if (items && items.length) {
                    items.forEach(function(it) {
                        var line = normalizeLine(it);
                        markLineAuto(line);
                        laundryItems.push(line);
                    });
                }
                renderLaundryItemRows();
            }
        }

        function finishDraftJob(id) {
            var j = typeof findJobById === 'function' ? findJobById(id) : null;
            if (!j) {
                showToast('Job not found — refresh and try again', 'error');
                return;
            }
            // Align mode toggle with the draft
            var mode = (typeof getJobMode === 'function') ? getJobMode(j) : currentServiceType;
            if (mode && typeof setServiceType === 'function' && mode !== currentServiceType) {
                setServiceType(mode, { skipRender: true });
            } else {
                syncServiceTypeUI(currentServiceType);
            }
            jobEditId = id;
            closeJobDetail();
            openModal('job');
            modalType = 'editJob';
            var title = document.getElementById('modalTitle');
            if (title) {
                title.innerHTML = '<svg class="icon"><use href="#ic-clipboard"/></svg> Finish job details';
            }
            // Form fields are built inside openModal — populate next tick
            setTimeout(function() {
                populateJobFormFromJob(j);
                window._jobBeforePhotos = Array.isArray(j.before_photos) ? j.before_photos.slice(0, 4) : [];
                window._jobAfterPhotos = Array.isArray(j.after_photos) ? j.after_photos.slice(0, 4) : [];
                window._jobToolChecklist = Array.isArray(j.tool_checklist) ? j.tool_checklist.map(function(x) { return Object.assign({}, x); }) : [];
                if (typeof renderJobPhotoGrid === 'function') {
                    renderJobPhotoGrid('before');
                    renderJobPhotoGrid('after');
                }
                if (typeof renderJobToolChecklistEditor === 'function') renderJobToolChecklistEditor();
                var svc = document.getElementById('jService');
                if (svc && (!j.service || j.service === 'Quick capture')) {
                    // leave first real option selected
                }
                // Load current staff assignments for this job
                apiFetch('/jobs/' + encodeURIComponent(id) + '/staff')
                    .then(function(res) { return res.ok ? res.json() : []; })
                    .then(function(rows) {
                        var ids = [];
                        var roles = {};
                        (rows || []).forEach(function(r) {
                            if (r.staff_id) {
                                ids.push(r.staff_id);
                                roles[r.staff_id] = r.role || 'crew';
                            }
                        });
                        return loadStaffAssignUI(ids, roles);
                    })
                    .catch(function() { loadStaffAssignUI([], {}); });
                showToast('Complete the form, then Save', 'success');
            }, 50);
        }


        var FUMIGATION_SERVICES = [
            'Residential fumigation',
            'Office / commercial fumigation',
            'Bed bug treatment',
            'Termite treatment',
            'General pest control',
            'Fogging'
        ];

        function isFumigationService(name) {
            name = String(name || '').trim();
            var list = (typeof FUMIGATION_SERVICES !== 'undefined' && FUMIGATION_SERVICES) ? FUMIGATION_SERVICES : [
                'Residential fumigation',
                'Office / commercial fumigation',
                'Bed bug treatment',
                'Termite treatment',
                'General pest control',
                'Fogging'
            ];
            return list.indexOf(name) !== -1;
        }

        function toggleFumigationFields() {
            var svc = document.getElementById('jService');
            var box = document.getElementById('fumigationFields');
            var cleanBox = document.getElementById('cleaningSizeFields');
            if (!svc) return;
            var isFum = isFumigationService(svc.value);
            if (box) box.style.display = isFum ? '' : 'none';
            if (cleanBox) cleanBox.style.display = isFum ? 'none' : '';
        }

        function buildFumigationNotes(pest, areas, baseNotes) {
            var parts = [];
            if (pest) parts.push('Pest: ' + pest);
            if (areas) parts.push('Areas: ' + areas);
            var prefix = parts.length ? ('[' + parts.join(' | ') + ']') : '';
            baseNotes = (baseNotes || '').trim();
            if (prefix && baseNotes) return prefix + ' ' + baseNotes;
            return prefix || baseNotes || 'None';
        }

        function openModal(type) {
            type = type || 'job';
            modalType = type;
            try { laundryItems = []; } catch (e0) { laundryItems = []; }

            var titles = {
                job: 'New Job',
                client: 'New Client',
                inventory: 'New Inventory Item',
                staff: 'New Staff Member',
                invoice: 'New Invoice',
                quotation: 'New Quotation',
                editJob: 'Edit Job'
            };

            var titleEl = document.getElementById('modalTitle');
            var formEl = document.getElementById('modalForm');
            var f = document.getElementById('modalFormFields');
            var overlay = document.getElementById('modalOverlay');

            if (!overlay || !f) {
                showToast('Form UI missing — hard refresh the page', 'error');
                console.error('modal DOM missing', { overlay: !!overlay, f: !!f });
                return;
            }

            if (titleEl) {
                titleEl.innerHTML = '<svg class="icon"><use href="#ic-plus"/></svg> ' + (titles[type] || 'New');
            }
            try { if (formEl) formEl.reset(); } catch (eReset) {}

            var cur = 'cleaning';
            try { cur = getActiveServiceType(); } catch (e1) { cur = currentServiceType || 'cleaning'; }
            currentServiceType = cur;
            try { syncServiceTypeUI(cur); } catch (e2) {}

            var sym = '₦';
            try { sym = moneySymbol(); } catch (e3) { sym = '₦'; }

            try {
            if (type === 'job' || type === 'editJob') {
                var modeLabelText = (cur === 'laundry' ? 'Laundry' : cur === 'auto' ? 'Auto' : 'Cleaning');
                var modeLabel = modeLabelText;
                if (titleEl) titleEl.innerHTML = '<svg class="icon"><use href="#ic-plus"/></svg> New ' + modeLabel + ' Job';

                var serviceOptions = cur === 'laundry'
                    ? '<option>Wash & Fold</option><option>Wash & Iron</option><option>Dry Cleaning</option><option>Iron Only</option><option>Commercial Laundry</option>'
                    : (cur === 'auto'
                    ? '<option>Basic Wash</option><option>Full Wash</option><option>Interior Detail</option><option>Full Detail</option><option>Engine Wash</option><option>Custom Package</option>'
                    : '<optgroup label="Residential &amp; Commercial">' +
                      '<option>Home Cleaning</option><option>Office Cleaning</option><option>Deep Cleaning</option>' +
                      '<option>Post-Construction</option><option>Post-Renovation Cleaning</option><option>Move In/Out</option>' +
                      '<option>Airbnb / Short-let Turnover</option><option>After-Party / Event Cleaning</option>' +
                      '<option>Commercial / Industrial Cleaning</option><option>Janitorial / Retainer Cleaning</option>' +
                      '</optgroup>' +
                      '<optgroup label="Upholstery &amp; Soft Furnishings">' +
                      '<option>Sofa / Upholstery Cleaning</option><option>Carpet &amp; Rug Cleaning</option>' +
                      '<option>Mattress Cleaning</option><option>Curtain &amp; Blinds Cleaning</option>' +
                      '</optgroup>' +
                      '<optgroup label="Exterior &amp; Specialty">' +
                      '<option>Window &amp; Glass Cleaning</option><option>Floor Polishing / Marble Restoration</option>' +
                      '<option>Compound / Interlock Pressure Washing</option><option>Water Tank Cleaning</option>' +
                      '<option>Swimming Pool Cleaning</option><option>Kitchen &amp; Hood Degreasing</option>' +
                      '<option>Disinfection / Sanitization</option>' +
                      '</optgroup>' +
                      '<optgroup label="Fumigation &amp; Pest Control">' +
                      '<option>Residential fumigation</option><option>Office / commercial fumigation</option>' +
                      '<option>Bed bug treatment</option><option>Termite treatment</option>' +
                      '<option>General pest control</option><option>Fogging</option>' +
                      '</optgroup>' +
                      '<option>Custom / Other Cleaning</option>');

                var modeExtra = '';
                var modeOptional = '';
                if (cur === 'auto') {
                    modeExtra =
                        '<div class="form-group"><label>Plate number</label><input type="text" id="jPlate" placeholder="e.g. ABC-123-XY" autocomplete="off" /></div>' +
                        '<div class="form-group"><label>Vehicle type</label><select id="jVehicleType">' +
                        '<option value="Sedan">Sedan</option><option value="SUV">SUV</option><option value="Hatchback">Hatchback</option>' +
                        '<option value="Truck">Truck</option><option value="Van">Van</option><option value="Bus">Bus</option><option value="Bike">Bike</option><option value="Other">Other</option></select></div>' +
                        '<div class="form-group"><label>Make / model</label><input type="text" id="jVehicleMake" placeholder="e.g. Toyota Camry" autocomplete="off" /></div>';
                    modeOptional =
                        '<div class="form-group"><label>Colour</label><input type="text" id="jVehicleColour" placeholder="Optional" autocomplete="off" /></div>' +
                        '<div class="form-group"><label>Service location</label><select id="jServiceLoc">' +
                        '<option value="shop">At our shop</option><option value="client">At client location</option></select></div>';
                } else if (cur === 'cleaning') {
                    modeOptional =
                        '<div id="cleaningSizeFields">' +
                        '<div class="form-group"><label>Rooms</label><input type="number" id="jRooms" min="1" placeholder="e.g. 3" /></div>' +
                        '<div class="form-group"><label>Property size</label><select id="jPropertySize">' +
                        '<option value="">Optional</option><option>Studio</option><option>1-bed</option><option>2-bed</option><option>3-bed</option><option>4+</option>' +
                        '<option>Office (small)</option><option>Office (large)</option></select></div></div>';
                    modeExtra =
                        '<div id="fumigationFields" class="full-width" style="display:none;">' +
                        '<div class="form-group"><label>Property type</label><select id="jFumProperty"><option>Home</option><option>Office</option><option>Other</option></select></div>' +
                        '<div class="form-group"><label>Rooms</label><input type="number" id="jFumRooms" min="1" /></div>' +
                        '<div class="form-group"><label>Pest focus</label><select id="jFumPest"><option>General</option><option>Bed bugs</option><option>Termites</option><option>Rodents</option><option>Other</option></select></div>' +
                        '<div class="form-group full-width"><label>Areas to treat</label><input type="text" id="jFumAreas" /></div></div>';
                } else {
                    modeExtra =
                        '<div class="form-group full-width"><label>Items</label>' +
                        '<div id="quickAddBox"></div>' +
                        '<div id="laundryItemsList" class="laundry-items"></div>' +
                        '<button type="button" class="btn btn-outline btn-sm" onclick="addCustomLine()" style="margin-top:6px;">+ Other item</button>' +
                        '<p style="margin:10px 0 0;font-size:14px;font-weight:700;">Items total: <span id="laundryJobTotal">' + sym + '0</span></p></div>' + laundryPricingFieldsHtml();
                }

                var locHtml = '<option value="">No location</option>';
                try { locHtml = locationOptionsHtml(); } catch (eLoc) {}

                f.innerHTML =
                    '<div class="form-group"><label>Client Name *</label><input type="text" id="jClient" required /></div>' +
                    '<div class="form-group"><label>Phone</label><input type="tel" id="jPhone" /></div>' +
                    '<div class="form-group"><label>Service</label><select id="jService">' + serviceOptions + '</select></div>' +
                    modeExtra +
                    '<div class="form-group"><label>' + (currentServiceType === 'laundry' ? 'Subtotal' : 'Amount') + ' (' + sym + ') *</label><input type="number" id="jAmount" required min="0" step="0.01" /></div>' +
                    '<div class="form-group"><label>Date *</label><input type="date" id="jDate" required /></div>' +
                    '<div class="form-group"><label>Status</label><select id="jStatus"><option value="pending">Pending</option><option value="in-progress">In Progress</option><option value="completed">Completed</option></select></div>' +
                    (currentServiceType === 'cleaning'
                        ? '<details class="job-extra full-width" id="jToolsDetails"><summary><span class="jm-title">🧰 Tools &amp; Kit to pack</span><span class="jm-sub" id="jToolsSummary">Optional</span></summary><div id="jToolsBox" class="tool-editor-box"></div></details>'
                        : '') +
                    '<details class="job-extra full-width" id="jMoreDetails"><summary><span class="jm-title">More details</span><span class="jm-sub">Optional</span></summary>' +
                    '<div class="job-extra-grid">' +
                    '<div class="form-group"><label>Branch</label><select id="jLocationId">' + locHtml + '</select></div>' +
                    '<div class="form-group"><label>Job site / area</label><input type="text" id="jLocation" placeholder="Area or address" /></div>' +
                    modeOptional +
                    '<div class="form-group full-width"><label>Assign staff</label><div id="jobStaffAssign" class="staff-assign-box"><p style="font-size:12px;color:var(--slate);margin:0;">Optional</p></div></div>' +
                    '<div class="form-group full-width"><label>Before &amp; After Photos (optional, up to 4 each)</label>' +
                    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' +
                    '<div class="photo-upload-box"><strong style="font-size:12px;">📷 Before</strong>' +
                    '<input type="file" accept="image/*" capture="environment" multiple onchange="handleJobPhotoFiles(\'before\', this)" style="font-size:12px;" />' +
                    '<div id="jBeforeGrid" class="photo-thumb-grid"></div></div>' +
                    '<div class="photo-upload-box"><strong style="font-size:12px;">✨ After</strong>' +
                    '<input type="file" accept="image/*" capture="environment" multiple onchange="handleJobPhotoFiles(\'after\', this)" style="font-size:12px;" />' +
                    '<div id="jAfterGrid" class="photo-thumb-grid"></div></div>' +
                    '</div></div>' +
                    '<div class="form-group full-width"><label>Notes</label><textarea id="jNotes" placeholder="Access codes, special requests…"></textarea></div>' +
                    '</div></details>';

                window._jobBeforePhotos = [];
                window._jobAfterPhotos = [];
                window._jobToolChecklist = [];
                if (typeof renderJobPhotoGrid === 'function') {
                    renderJobPhotoGrid('before');
                    renderJobPhotoGrid('after');
                }
                if (typeof renderJobToolChecklistEditor === 'function') renderJobToolChecklistEditor();

                try {
                    var jd = document.getElementById('jDate');
                    if (jd && !jd.value) jd.value = new Date().toISOString().slice(0, 10);
                } catch (eD) {}

                var jSvc = document.getElementById('jService');
                if (jSvc && typeof toggleFumigationFields === 'function') {
                    jSvc.addEventListener('change', toggleFumigationFields);
                    try { toggleFumigationFields(); } catch (eF) {}
                }
                if (cur === 'laundry') {
                    qaSearchText = '';
                    renderLaundryItemRows();
                    loadPriceList().then(function() {
                        try { reconcileLinesWithList(); renderLaundryItemRows(); } catch (eL) { console.error(eL); }
                    });
                    var svcEl = document.getElementById('jService');
                    if (svcEl) svcEl.addEventListener('change', onOrderServiceChange);
                }
                if (cur === 'laundry') {
                    try { wireLaundryPricing(); } catch (eW) { console.error(eW); }
                }
                if (cur === 'auto') {
                    try { attachPlateAutocomplete(); } catch (eAp) { console.error(eAp); }
                    try { wireAutoJobPricing(); } catch (eAw) { console.error(eAw); }
                }
            } else if (type === 'client') {
                f.innerHTML =
                    '<div class="form-group"><label>Name *</label><input type="text" id="cName" required /></div>' +
                    '<div class="form-group"><label>Phone</label><input type="tel" id="cPhone" /></div>' +
                    '<div class="form-group"><label>Email</label><input type="email" id="cEmail" /></div>' +
                    '<div class="form-group"><label>Location</label><input type="text" id="cLocation" /></div>' +
                    '<div class="form-group full-width"><label>Notes</label><textarea id="cNotes"></textarea></div>';
            } else if (type === 'inventory') {
                var catOptions = cur === 'laundry'
                    ? '<option value="laundry" selected>Laundry</option>'
                    : (cur === 'auto'
                    ? '<option value="auto" selected>Auto / detailing</option>'
                    : '<option value="cleaning" selected>Cleaning</option><option value="fumigation">Fumigation</option>');
                f.innerHTML =
                    '<div class="form-group"><label>Item Name *</label><input type="text" id="invName" required /></div>' +
                    '<div class="form-group"><label>Category</label><select id="invCategory">' + catOptions + '</select></div>' +
                    '<div class="form-group"><label>Quantity</label><input type="number" id="invQty" required min="0" /></div>' +
                    '<div class="form-group"><label>Min Stock</label><input type="number" id="invMin" value="3" min="0" /></div>' +
                    '<div class="form-group full-width"><label>Item Photo (optional)</label>' +
                    '<div class="photo-upload-box">' +
                    '<input type="file" accept="image/*" capture="environment" onchange="handleInvPhotoFile(this)" style="font-size:12px;" />' +
                    '<div id="invPhotoPreview" class="photo-thumb-grid"></div>' +
                    '</div></div>' +
                    '<div class="form-group full-width"><label>Notes</label><textarea id="invNotes"></textarea></div>';
                window._invPhotoUrl = null;
            } else if (type === 'staff') {
                f.innerHTML =
                    '<div class="form-group"><label>Name *</label><input type="text" id="sName" required /></div>' +
                    '<div class="form-group"><label>Phone</label><input type="tel" id="sPhone" /></div>' +
                    '<div class="form-group"><label>Email</label><input type="email" id="sEmail" placeholder="Optional" /></div>' +
                    '<div class="form-group"><label>Job Title</label><input type="text" id="sRole" placeholder="Cashier, Washer, Cleaner…" /></div>' +
                    '<div class="form-group"><label>Access Level</label><select id="sAccessRole">' +
                    '<option value="attendant">Attendant / Cashier</option>' +
                    '<option value="manager">Manager</option>' +
                    '<option value="cleaner">Cleaner / Washer</option>' +
                    '</select></div>' +
                    '<div class="form-group"><label>Login PIN (4–6 digits)</label><input type="password" id="sPin" inputmode="numeric" maxlength="6" placeholder="Optional — enables login" /></div>';
            } else if (type === 'invoice' || type === 'quotation') {
                var isQuote = type === 'quotation';
                if (titleEl) titleEl.innerHTML = '<svg class="icon"><use href="#ic-plus"/></svg> ' + (isQuote ? 'New Quotation' : 'New Invoice');
                f.innerHTML =
                    '<div class="form-group"><label>Client *</label><input type="text" id="invClient" required /></div>' +
                    '<div class="form-group"><label>Phone / WhatsApp</label><input type="tel" id="invPhone" /></div>' +
                    '<div class="form-group"><label>Amount (' + sym + ') *</label><input type="number" id="invAmount" required min="0" step="0.01" /></div>' +
                    '<div class="form-group"><label>Date</label><input type="date" id="invDate" /></div>' +
                    '<div class="form-group full-width"><label>Description</label><textarea id="invDescription"></textarea></div>' +
                    '<input type="hidden" id="invDocType" value="' + (isQuote ? 'quotation' : 'invoice') + '" />';
                try {
                    var idate = document.getElementById('invDate');
                    if (idate) idate.value = new Date().toISOString().slice(0, 10);
                } catch (eId) {}
            } else {
                f.innerHTML = '<p style="color:var(--slate);">Unknown form type.</p>';
            }
            } catch (buildErr) {
                console.error('openModal build', buildErr);
                f.innerHTML = '<p style="color:#B91C1C;">Could not build form: ' + String(buildErr.message || buildErr) + '</p>' +
                    '<p style="font-size:12px;color:var(--slate);">Try a hard refresh. If it keeps happening, contact support.</p>';
            }

            overlay.classList.add('active');
            if (type === 'job' || type === 'editJob') {
                try { attachClientAutocomplete('jClient', 'jPhone', 'jLocation'); } catch (eAcJ) {}
                try { loadStaffAssignUI([], {}); } catch (eStaff) { console.warn(eStaff); }
            } else if (type === 'invoice' || type === 'quotation') {
                try { attachClientAutocomplete('invClient', 'invPhone', null); } catch (eAcInv) {}
            }
        }


        function closeModal() {
            jobEditId = null;
            clientEditId = null;
            window._editInvoiceId = null;
            var mo = document.getElementById('modalOverlay');
            if (mo) {
                mo.classList.remove('active');
                mo.style.display = '';
            }
            laundryItems = [];
        }

        function saveModalForm(e) {
            if (e && e.preventDefault) e.preventDefault();
            if (modalType === 'edit-invoice') { saveEditedInvoice(); return; }

            e.preventDefault();

            if (modalType === 'job' || modalType === 'editJob') {
                var client = document.getElementById('jClient').value.trim();
                var phone = document.getElementById('jPhone').value.trim();
                var locationEl = document.getElementById('jLocation');
                var location = locationEl ? locationEl.value.trim() : '';
                var branchEl = document.getElementById('jLocationId');
                var locationId = branchEl && branchEl.value ? branchEl.value : null;
                var service = document.getElementById('jService').value;
                var amount = parseFloat(document.getElementById('jAmount').value);
                var date = document.getElementById('jDate').value;
                var status = document.getElementById('jStatus').value;
                var notes = document.getElementById('jNotes').value.trim();

                if (!client || !date) { showToast('Client and date are required', 'error'); return; }
                if (isNaN(amount) || amount < 0) { showToast('Enter a valid amount', 'error'); return; }
                if (modalType === 'editJob' && amount === 0) {
                    showToast('Enter the job amount before saving', 'error');
                    return;
                }
                if (modalType === 'job' && (!amount && amount !== 0)) {
                    showToast('Fill all fields', 'error');
                    return;
                }
                if (modalType === 'job' && !amount) { showToast('Fill all fields', 'error'); return; }

                var jobData = {
                    client: client,
                    phone: phone || null,
                    mode: currentServiceType,
                    service_type: currentServiceType,
                    service: service,
                    amount: amount,
                    date: date,
                    status: status || 'pending',
                    notes: notes || 'None',
                    items: [],
                    rooms: null,
                    property_size: null,
                    location: location || null,
                    location_id: (typeof locationId !== 'undefined' ? locationId : null)
                };

                if (currentServiceType === 'laundry') {
                    jobData.items = collectLaundryItems();
                    if (jobData.items.length === 0) {
                        showToast('Add at least one laundry item', 'error');
                        return;
                    }
                    var lp = readLaundryPricingInputs();
                    var priced = currentLaundryPricing();
                    jobData.subtotal = lp.subtotal;
                    jobData.turnaround = lp.turnaround;
                    jobData.discount_type = lp.discountType;
                    jobData.discount_value = lp.discountValue;
                    jobData.amount = priced.total;
                } else if (currentServiceType === 'auto') {
                    var plateEl = document.getElementById('jPlate');
                    var vTypeEl = document.getElementById('jVehicleType');
                    var vMakeEl = document.getElementById('jVehicleMake');
                    var vColEl = document.getElementById('jVehicleColour');
                    var vLocEl = document.getElementById('jServiceLoc');
                    var plate = plateEl ? plateEl.value.trim() : '';
                    var vType = vTypeEl ? vTypeEl.value : '';
                    var vMake = vMakeEl ? vMakeEl.value.trim() : '';
                    var vCol = vColEl ? vColEl.value.trim() : '';
                    var vLoc = vLocEl ? vLocEl.value : 'shop';
                    jobData.vehicle_plate = plate || null;
                    jobData.vehicle_type = vType || null;
                    jobData.vehicle_make = vMake || null;
                    jobData.vehicle_colour = vCol || null;
                    jobData.service_location = vLoc || 'shop';
                    var autoBits = [];
                    if (plate) autoBits.push('Plate: ' + plate);
                    if (vType) autoBits.push(vType);
                    if (vMake) autoBits.push(vMake);
                    if (vCol) autoBits.push(vCol);
                    autoBits.push(vLoc === 'client' ? 'At client' : 'At shop');
                    var autoLine = autoBits.join(' · ');
                    if (notes && notes !== 'None') {
                        jobData.notes = autoLine + (notes ? '\n' + notes : '');
                    } else {
                        jobData.notes = autoLine || 'None';
                    }
                } else {
                    var serviceName = service;
                    if (typeof isFumigationService === 'function' && isFumigationService(serviceName)) {
                        var fumProp = document.getElementById('jFumProperty');
                        var fumRooms = document.getElementById('jFumRooms');
                        var fumPest = document.getElementById('jFumPest');
                        var fumAreas = document.getElementById('jFumAreas');
                        var roomsVal = fumRooms ? parseInt(fumRooms.value, 10) : null;
                        jobData.rooms = roomsVal && roomsVal > 0 ? roomsVal : null;
                        jobData.property_size = fumProp && fumProp.value ? fumProp.value : null;
                        var pest = fumPest ? fumPest.value : '';
                        var areas = fumAreas ? fumAreas.value.trim() : '';
                        jobData.notes = buildFumigationNotes(pest, areas, notes);
                    } else {
                        var roomsEl = document.getElementById('jRooms');
                        var propEl = document.getElementById('jPropertySize');
                        var roomsVal2 = roomsEl ? parseInt(roomsEl.value, 10) : null;
                        jobData.rooms = roomsVal2 && roomsVal2 > 0 ? roomsVal2 : null;
                        jobData.property_size = propEl && propEl.value ? propEl.value : null;
                    }
                }

                // Finishing a draft always leaves draft status
                if (modalType === 'editJob' && jobData.status === 'draft') {
                    jobData.status = 'pending';
                }

                var staffAssignments = collectStaffAssignments();
                jobData.staff_assignments = staffAssignments;
                if (Array.isArray(window._jobBeforePhotos)) jobData.before_photos = window._jobBeforePhotos.slice(0, 4);
                if (Array.isArray(window._jobAfterPhotos)) jobData.after_photos = window._jobAfterPhotos.slice(0, 4);
                if (Array.isArray(window._jobToolChecklist) && (currentServiceType === 'cleaning' || window._jobToolChecklist.length)) {
                    jobData.tool_checklist = window._jobToolChecklist;
                }

                var wasFirstJob = (modalType !== 'editJob') && (!jobsData || jobsData.length === 0) && !localStorage.getItem('cc_first_job_celebrated');
                var savePromise;
                if (modalType === 'editJob' && jobEditId) {
                    savePromise = updateJob(jobEditId, jobData).then(function() {
                        // Staff assignments sent on body; also PUT explicitly for reliability
                        return setJobStaffAssignments(jobEditId, staffAssignments).catch(function(err) {
                            console.error('staff assign', err);
                            showToast('Job saved, but staff assignment failed — run job_staff SQL in Supabase', 'error');
                        });
                    }).then(function() {
                        showToast('Job details saved', 'success');
                    });
                } else {
                    // Server assigns staff from staff_assignments — no second request
                    savePromise = createJob(jobData).then(function(created) {
                        if (created && created._meta && created._meta.staff_assign_error) {
                            showToast('Job saved, but staff was not assigned. Create the job_staff table in Supabase (SQL).', 'error');
                        } else {
                            showToast('Job added!', 'success');
                        }
                        return created;
                    });
                }

                savePromise
                    .then(function(createdJob) {
                        closeModal();
                        // Background work — do not block UI
                        // The price list is only changed on purpose ("Update price list" on an item, or Settings > Price list).
                        var clientName = jobData.client;
                        var clientPhone = jobData.phone;
                        var clientLocation = jobData.location || location || '';
                        Promise.all([
                            refreshFreeJobs(),
                            refreshCredits(),
                            upsertClientFromJobFields(clientName, clientPhone, clientLocation),
                            typeof getJobs === 'function' ? getJobs().then(function(jobs) {
                                jobsData = jobs || [];
                                renderAll();
                                if (wasFirstJob && createdJob && createdJob.id && typeof showFirstJobCelebration === 'function') {
                                    localStorage.setItem('cc_first_job_celebrated', '1');
                                    showFirstJobCelebration(createdJob);
                                }
                            }) : Promise.resolve()
                        ]).catch(function() {
                            try { renderAll(); } catch (e) {}
                        });
                    })
                    .catch(function(e) {
                        console.error('Error saving job:', e);
                        var code = e.code || '';
                        var msg = e.message || 'Failed to save job';
                        if (code === 'PIN_REQUIRED' || code === 'INVALID_PIN') {
                            authorizeOwnerPinPrompt('discount', msg).then(function(tok) {
                                if (!tok) return;
                                jobData.pin_token = tok;
                                var retryP = (modalType === 'editJob' && jobEditId)
                                    ? updateJob(jobEditId, jobData)
                                    : createJob(jobData);
                                return retryP.then(function() {
                                    showToast('Saved with Owner PIN approval', 'success');
                                    closeModal();
                                    renderAll();
                                    refreshFreeJobs();
                                    refreshCredits();
                                });
                            }).catch(function(err2) {
                                showToast((err2 && err2.message) || 'Failed to save job', 'error');
                            });
                            return;
                        }
                        if (code === 'NO_JOBS_REMAINING' || code === 'INSUFFICIENT_CREDITS' ||
                            /free jobs|credits|limit|no jobs remaining/i.test(msg)) {
                            closeModal();
                            showOutOfJobsModal(msg || "You've used all free jobs. Buy credits or go unlimited to continue.");
                            refreshFreeJobs();
                            refreshCredits();
                        } else {
                            showToast(msg, 'error');
                        }
                    });

            } else if (modalType === 'client' || modalType === 'editClient') {
                var cVal = function(id) {
                    var el = document.getElementById(id);
                    return el && el.value != null ? String(el.value).trim() : '';
                };
                var name = cVal('cName');
                var phone = cVal('cPhone');
                var email = cVal('cEmail');
                var location = cVal('cLocation');
                var notes = cVal('cNotes');

                if (!name) { showToast('Enter name', 'error'); return; }

                var payload = {
                    name: name,
                    phone: phone || '',
                    email: email || '',
                    location: location || '',
                    notes: notes || ''
                };

                var saveP;
                if (modalType === 'editClient' && clientEditId) {
                    saveP = updateClient(clientEditId, payload).then(function(updated) {
                        if (updated && Array.isArray(clientsData)) {
                            clientsData = clientsData.map(function(c) { return String(c.id) === String(clientEditId) ? updated : c; });
                        }
                        showToast('Client updated', 'success');
                    });
                } else {
                    saveP = createClient(payload).then(function(created) {
                        if (created && Array.isArray(clientsData)) clientsData.unshift(created);
                        showToast('Client added!', 'success');
                    });
                }

                saveP
                    .then(function() {
                        closeModal();
                        try { if (typeof renderClients === 'function') renderClients(clientsData || []); } catch (eRc) {}
                        try { if (typeof renderAll === 'function') renderAll(); } catch (eRa) {}
                    })
                    .catch(function(e) {
                        console.error('Client save failed:', e);
                        if (isPlanLimitError(e)) { closeModal(); showPlanLimitModal(e, 'clients'); return; }
                        showToast((e && e.message) || 'Failed to save client', 'error');
                    });

            } else if (modalType === 'inventory') {
                var invVal = function(id) {
                    var el = document.getElementById(id);
                    return el && el.value != null ? String(el.value).trim() : '';
                };
                var name = invVal('invName');
                var category = invVal('invCategory');
                var quantity = parseInt(invVal('invQty'), 10);
                var minStock = parseInt(invVal('invMin'), 10);

                if (!name || isNaN(quantity)) { showToast('Fill name and quantity', 'error'); return; }

                createInventoryItem({
                        name: name,
                        category: category || currentServiceType || 'cleaning',
                        quantity: quantity,
                        min_stock: minStock || 3,
                        photo_url: window._invPhotoUrl || undefined
                    })
                    .then(function() {
                        showToast('Inventory item added!', 'success');
                        closeModal();
                        renderInventory();
                    })
                    .catch(function(e) {
                        console.error('Inventory create failed:', e);
                        if (isPlanLimitError(e)) { closeModal(); showPlanLimitModal(e, 'inventory'); return; }
                        var msg = (e && e.message) || 'Failed to add inventory item';
                        if (/row-level security|rls/i.test(msg)) {
                            msg = 'Could not save item (database permission). Run the inventory RLS SQL in Supabase, then try again.';
                        } else if (/location_id|schema cache|Could not find/i.test(msg)) {
                            msg = 'Saved with basic fields only — a database column is missing. Item should still appear after refresh.';
                        } else if (/inventory items|Buy job credits|LIMIT_REACHED|plan limit/i.test(msg)) {
                            msg = 'Free accounts can track up to 10 inventory items. Buy credits or go Unlimited to add more.';
                        }
                        showToast(msg, 'error');
                    });

            } else if (modalType === 'staff') {
                var val = function(id) {
                    var el = document.getElementById(id);
                    return el && el.value != null ? String(el.value).trim() : '';
                };
                var name = val('sName');
                var phone = val('sPhone');
                var email = val('sEmail');
                var role = val('sRole') || 'Staff';
                var accessRole = val('sAccessRole') || 'attendant';
                var pin = val('sPin');

                if (!name) { showToast('Enter name', 'error'); return; }
                if (pin && !/^\d{4,6}$/.test(pin)) { showToast('Staff PIN must be 4 to 6 digits', 'error'); return; }

                createStaff({ name: name, phone: phone || '', email: email || '', role: role, access_role: accessRole, pin: pin || undefined, login_enabled: !!pin })
                    .then(function() {
                        showToast('Staff added!', 'success');
                        closeModal();
                        if (typeof renderStaff === 'function') renderStaff();
                        else if (typeof renderAll === 'function') renderAll();
                    })
                    .catch(function(e) {
                        console.error('Staff create failed:', e);
                        if (isPlanLimitError(e)) { closeModal(); showPlanLimitModal(e, 'staff'); return; }
                        showToast((e && e.message) || 'Failed to add staff', 'error');
                    });

            } else if (modalType === 'invoice' || modalType === 'quotation') {
                var invF = function(id) {
                    var el = document.getElementById(id);
                    return el && el.value != null ? String(el.value).trim() : '';
                };
                var client = invF('invClient');
                var amount = parseFloat(invF('invAmount'));
                var date = invF('invDate');
                var status = invF('invStatus') || 'unpaid';
                var description = invF('invDescription');

                if (!client || !amount || !date) { showToast('Fill all fields', 'error'); return; }

                var initialPaid = status === 'paid' ? amount : 0;
                var docTypeEl = document.getElementById('invDocType');
                var docType = (docTypeEl && docTypeEl.value) || (modalType === 'quotation' ? 'quotation' : 'invoice');
                var isQuote = docType === 'quotation' || modalType === 'quotation';
                var validUntilEl = document.getElementById('invValidUntil');
                createInvoice({
                    client: client,
                    phone: (document.getElementById('invPhone') && document.getElementById('invPhone').value || '').trim(),
                    amount: amount,
                    amount_due: amount,
                    amount_paid: isQuote ? 0 : initialPaid,
                    date: date,
                    status: isQuote ? 'quotation' : (status === 'paid' ? 'paid' : (status === 'overdue' ? 'overdue' : 'unpaid')),
                    doc_type: isQuote ? 'quotation' : 'invoice',
                    quote_status: isQuote ? 'draft' : null,
                    line_items: isQuote ? quoteLineItems.filter(function(r){ return (r.name||'').trim(); }).map(function(r){ return { name: r.name, qty: Number(r.qty)||1, unit_price: Number(r.unit_price!=null?r.unit_price:r.price)||0, price: Number(r.unit_price!=null?r.unit_price:r.price)||0 }; }) : [],
                    valid_until: validUntilEl && validUntilEl.value ? validUntilEl.value : null,
                    description: description || (isQuote ? 'Quotation' : 'Service'),
                    paid_at: (!isQuote && status === 'paid') ? new Date().toISOString() : null
                })
                    .then(function() {
                        showToast(isQuote ? 'Quotation created!' : 'Invoice created!', 'success');
                        closeModal();
                        renderInvoices();
                    })
                    .catch(function(e) {
                        console.error('Error creating invoice:', e);
                        if (isPlanLimitError(e)) { closeModal(); showPlanLimitModal(e, 'invoices'); return; }
                        showToast('Failed to create invoice', 'error');
                    });

            } else if (modalType === 'record-payment') {
                var invId = String((document.getElementById('payInvoiceId') || {}).value || '').trim();
                var payAmount = parseFloat(document.getElementById('payAmount').value);
                if (!invId || !(payAmount > 0)) {
                    showToast('Enter a valid amount', 'error');
                    return;
                }
                var payKind = (document.getElementById('payKind') || {}).value || 'payment';
                var payBody = {
                    kind: payKind,
                    amount: payAmount,
                    method: (document.getElementById('payMethod') || {}).value || 'cash',
                    reference: String((document.getElementById('payRef') || {}).value || '').trim(),
                    note: String((document.getElementById('payNote') || {}).value || '').trim()
                };
                apiFetch('/invoices/' + encodeURIComponent(invId) + '/payments', { method: 'POST', body: JSON.stringify(payBody) })
                    .then(function(res) {
                        return res.json().catch(function() { return {}; }).then(function(data) {
                            if (!res.ok) {
                                var err = new Error((data && data.error) || 'Could not record this');
                                err.code = data && data.code;
                                throw err;
                            }
                            return data;
                        });
                    })
                    .then(function(data) {
                        var settled = data.invoice && String(data.invoice.status).toLowerCase() === 'paid';
                        showToast(payKind === 'refund' ? 'Refund recorded' : (payKind === 'writeoff' ? 'Balance written off' : (settled ? 'Invoice marked as paid' : 'Payment recorded')), 'success');
                        closeModal();
                        renderInvoices();
                    })
                    .catch(function(e) {
                        console.error('Payment failed:', e);
                        if (e && (e.code === 'PIN_REQUIRED' || e.code === 'INVALID_PIN')) {
                            authorizeOwnerPinPrompt(payKind, e.message).then(function(tok) {
                                if (!tok) return;
                                payBody.pin_token = tok;
                                return apiFetch('/invoices/' + encodeURIComponent(invId) + '/payments', { method: 'POST', body: JSON.stringify(payBody) })
                                    .then(function(r2) { return r2.json().then(function(d2) { if (!r2.ok) throw new Error(d2.error || 'Failed'); return d2; }); })
                                    .then(function() {
                                        showToast(payKind === 'refund' ? 'Refund recorded' : 'Balance written off', 'success');
                                        closeModal();
                                        renderInvoices();
                                    });
                            }).catch(function(err2) {
                                showToast((err2 && err2.message) || 'Failed to record payment', 'error');
                            });
                            return;
                        }
                        showToast((e && e.message) || 'Failed to record payment', 'error');
                    });
            } else if (modalType === 'record-job-payment') {
                var jId = String((document.getElementById('payJobId') || {}).value || '').trim();
                var jpAmount = parseFloat((document.getElementById('payJobAmount') || {}).value);
                if (!jId || !(jpAmount > 0)) {
                    showToast('Enter a valid amount', 'error');
                    return;
                }
                var jpKind = (document.getElementById('payJobKind') || {}).value || 'payment';
                var jpBody = {
                    kind: jpKind,
                    amount: jpAmount,
                    method: (document.getElementById('payJobMethod') || {}).value || 'cash',
                    reference: String((document.getElementById('payJobRef') || {}).value || '').trim(),
                    note: String((document.getElementById('payJobNote') || {}).value || '').trim()
                };
                function submitJobPayment(bodyObj) {
                    return apiFetch('/jobs/' + encodeURIComponent(jId) + '/payments', {
                        method: 'POST',
                        body: JSON.stringify(bodyObj)
                    }).then(function(res) {
                        return res.json().catch(function() { return {}; }).then(function(data) {
                            if (!res.ok) {
                                var err = new Error((data && data.error) || 'Could not record payment');
                                err.code = data && data.code;
                                throw err;
                            }
                            return data;
                        });
                    });
                }
                submitJobPayment(jpBody)
                    .then(function() {
                        showToast(jpKind === 'refund' ? 'Refund recorded' : 'Job payment recorded', 'success');
                        closeModal();
                        renderAll();
                    })
                    .catch(function(e) {
                        if (e && (e.code === 'PIN_REQUIRED' || e.code === 'INVALID_PIN')) {
                            authorizeOwnerPinPrompt('refund', e.message).then(function(tok) {
                                if (!tok) return;
                                jpBody.pin_token = tok;
                                return submitJobPayment(jpBody).then(function() {
                                    showToast('Refund recorded', 'success');
                                    closeModal();
                                    renderAll();
                                });
                            }).catch(function(err2) {
                                showToast((err2 && err2.message) || 'Failed to record refund', 'error');
                            });
                            return;
                        }
                        showToast((e && e.message) || 'Failed to record payment', 'error');
                    });
            } else if (modalType === 'void-job' || modalType === 'void-invoice') {
                var targetId = String((document.getElementById('voidTargetId') || {}).value || '').trim();
                var reason = String((document.getElementById('voidReason') || {}).value || '').trim();
                var vPin = String((document.getElementById('voidOwnerPin') || {}).value || '').trim();
                if (!reason) { showToast('Enter a reason for voiding', 'error'); return; }
                var ep = modalType === 'void-job'
                    ? ('/jobs/' + encodeURIComponent(targetId) + '/void')
                    : ('/invoices/' + encodeURIComponent(targetId) + '/void');
                apiFetch(ep, { method: 'POST', body: JSON.stringify({ reason: reason, owner_pin: vPin || undefined }) })
                    .then(function(res) {
                        return res.json().catch(function() { return {}; }).then(function(data) {
                            if (!res.ok) throw new Error((data && data.error) || 'Could not void');
                            return data;
                        });
                    })
                    .then(function() {
                        showToast('Voided and logged in audit trail', 'success');
                        closeModal();
                        if (modalType === 'void-job') renderAll();
                        else renderInvoices();
                    })
                    .catch(function(e) {
                        showToast((e && e.message) || 'Failed to void', 'error');
                    });
            } else if (modalType === 'collect-job') {
                var cJobId = String((document.getElementById('collectJobId') || {}).value || '').trim();
                var pCode = String((document.getElementById('collectPickupCode') || {}).value || '').trim();
                var oPin = String((document.getElementById('collectOwnerPin') || {}).value || '').trim();
                if (!pCode && !oPin) {
                    showToast('Enter the 4-digit pickup code or Owner PIN override', 'error');
                    return;
                }
                completeJobCollection(cJobId, { pickup_code: pCode || undefined, owner_pin: oPin || undefined })
                    .catch(function(e) {
                        showToast((e && e.message) || 'Could not confirm pickup', 'error');
                    });
            } else if (modalType === 'cash-close') {
                var counted = parseFloat((document.getElementById('ccCountedInput') || {}).value);
                var ccDate = String((document.getElementById('ccDateInput') || {}).value || '').trim();
                var ccNotes = String((document.getElementById('ccNotesInput') || {}).value || '').trim();
                if (isNaN(counted) || counted < 0) { showToast('Enter counted cash (0 or more)', 'error'); return; }
                apiFetch('/cash-close', {
                    method: 'POST',
                    body: JSON.stringify({ date: ccDate || undefined, counted_cash: counted, notes: ccNotes })
                })
                .then(function(res) {
                    return res.json().catch(function() { return {}; }).then(function(data) {
                        if (!res.ok) throw new Error((data && data.error) || 'Could not save cash close');
                        return data;
                    });
                })
                .then(function(saved) {
                    var diff = Number(saved.difference || 0);
                    showToast(diff === 0 ? 'Till balanced — cash close saved' : ('Cash close saved (diff: ' + formatMoneyExact(diff) + ')'), diff === 0 ? 'success' : 'error');
                    closeModal();
                    refreshControlsDashboard();
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Failed to save cash close', 'error');
                });
            }
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── WHATSAPP MESSAGING ──────────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        var TEMPLATES = {
            newmonth: 'Happy New Month, {{client_name}}! 🎉\n\nWe hope this month is smooth and successful.\n\nThank you for choosing {{business_name}}.',
            festival: 'Happy holidays, {{client_name}}! 🎄\n\nWarm wishes from everyone at {{business_name}}. Thank you for your support.',
            birthday: 'Happy birthday, {{client_name}}! 🎉\n\nWe hope you have a wonderful day — from all of us at {{business_name}}.',
            promo: 'Hi {{client_name}}! ✨\n\nWe have a special offer available this week at {{business_name}}. Reply to this message if you would like details.',
            followup: 'Hi {{client_name}}, just checking in after your recent service with {{business_name}}. We hope everything was satisfactory — reply anytime if you need us.',
            review: 'Hi {{client_name}}, thank you for choosing {{business_name}}. If you were happy with the service, a short review would mean a lot to us. Thank you!'
        };

        var TEMPLATE_LABELS = {
            newmonth: 'New month',
            festival: 'Festival',
            birthday: 'Birthday',
            promo: 'Promo',
            followup: 'Follow-up',
            review: 'Review',
            custom: 'Custom'
        };

        var messageData = [];
        try {
            messageData = JSON.parse(localStorage.getItem('cleancrew_msg_history') || '[]') || [];
        } catch (eH) { messageData = []; }

        var activeMsgTemplate = 'custom';

        function getBusinessNameForMsg() {
            try {
                var el = document.getElementById('settingsBusinessName');
                if (el && el.value && el.value.trim()) return el.value.trim();
            } catch (e) {}
            try {
                var n = localStorage.getItem('cleancrew_business_name');
                if (n && n.trim()) return n.trim();
            } catch (e2) {}
            return 'our team';
        }

        function fillMsgVars(text, clientName) {
            text = String(text || '');
            var biz = getBusinessNameForMsg();
            var client = (clientName || 'there').trim() || 'there';
            return text
                .replace(/\{\{\s*client_name\s*\}\}/gi, client)
                .replace(/\{\{\s*business_name\s*\}\}/gi, biz)
                .replace(/\{\{\s*name\s*\}\}/gi, client);
        }

        function setTemplate(type) {
            var body = document.getElementById('msgBody');
            var typeSelect = document.getElementById('messageType');
            if (!body) {
                showToast('Message box not found — refresh the page', 'error');
                return;
            }
            if (!TEMPLATES[type]) {
                showToast('Template not available', 'error');
                return;
            }
            activeMsgTemplate = type;
            body.value = TEMPLATES[type];
            if (typeSelect) typeSelect.value = type;

            // Highlight selected template button
            document.querySelectorAll('.template-row .btn').forEach(function(btn) {
                var on = (btn.getAttribute('onclick') || '').indexOf("'" + type + "'") !== -1;
                btn.classList.toggle('template-active', on);
            });

            var labelEl = document.getElementById('msgTemplateLabel');
            if (labelEl) {
                labelEl.textContent = 'Selected template: ' + (TEMPLATE_LABELS[type] || type);
                labelEl.style.display = 'block';
            }

            var prev = document.getElementById('previewText');
            var box = document.getElementById('messagePreview');
            if (prev) prev.textContent = fillMsgVars(TEMPLATES[type], 'Ada');
            if (box) box.style.display = 'block';
            showToast((TEMPLATE_LABELS[type] || type) + ' template loaded', 'success');
        }

        function logOutreach(entry) {
            try {
                messageData = messageData || [];
                messageData.unshift(entry);
                messageData = messageData.slice(0, 30);
                localStorage.setItem('cleancrew_msg_history', JSON.stringify(messageData));
            } catch (e) {}
            if (typeof renderMessageHistory === 'function') renderMessageHistory();
        }

        function renderMessageHistory() {
            var tbody = document.getElementById('messagesTable');
            if (!tbody) return;
            if (!messageData || !messageData.length) {
                tbody.innerHTML = '<tr><td colspan="4"><div class="empty-state" style="padding:20px;"><strong>No outreach logged yet</strong><span>When you open WhatsApp from here, a note is saved on this device.</span></div></td></tr>';
                return;
            }
            tbody.innerHTML = messageData.map(function(m) {
                return '<tr><td>' + (m.when || '') + '</td><td>' + (m.recipients || '') + '</td><td>' + (m.type || '') + '</td><td style="font-size:12px;color:var(--slate);">' + (m.note || 'Opened WhatsApp') + '</td></tr>';
            }).join('');
        }

        function sendBulkWhatsApp() {
            var bodyEl = document.getElementById('msgBody');
            var body = bodyEl ? bodyEl.value.trim() : '';
            var typeEl = document.getElementById('messageType');
            var type = (typeEl && typeEl.value) || activeMsgTemplate || 'custom';
            var recipientNames = getSelectedRecipientNames();

            if (!body) { showToast('Please enter a message', 'error'); return; }
            if (!recipientNames.length) {
                showToast('Please select at least one recipient', 'error');
                return;
            }
            if (recipientNames.length > 8) {
                if (!confirm('You selected ' + recipientNames.length + ' clients. WhatsApp will open one chat at a time. Continue with the first 8?')) {
                    return;
                }
                recipientNames = recipientNames.slice(0, 8);
            }
            processBulkSend(recipientNames, body, type);
        }

        function processBulkSend(recipientNames, body, type) {
            if (recipientNames.length === 0) { showToast('No clients found to message', 'error'); return; }

            getClients()
                .then(function(clients) {
                    var byName = {};
                    (clients || []).forEach(function(c) {
                        if (c && c.name) byName[String(c.name).toLowerCase()] = c;
                    });
                    // Prefer phone from checkbox data-phone
                    var targets = [];
                    document.querySelectorAll('.msg-recipient:checked').forEach(function(cb) {
                        var name = cb.value;
                        var phone = cb.getAttribute('data-phone') || '';
                        if (!phone && byName[String(name).toLowerCase()]) {
                            phone = byName[String(name).toLowerCase()].phone || '';
                        }
                        if (phone && phone !== 'N/A') {
                            targets.push({ name: name, phone: phone });
                        }
                    });
                    // If "all" selected via names list
                    if (!targets.length) {
                        recipientNames.forEach(function(name) {
                            var c = byName[String(name).toLowerCase()];
                            if (c && c.phone && c.phone !== 'N/A') {
                                targets.push({ name: c.name || name, phone: c.phone });
                            }
                        });
                    }
                    if (!targets.length) {
                        showToast('No valid phone numbers on selected clients', 'error');
                        return;
                    }

                    var opened = 0;
                    function openNext(i) {
                        if (i >= targets.length) {
                            showToast('Opened WhatsApp for ' + opened + ' client(s)', 'whatsapp');
                            logOutreach({
                                when: new Date().toLocaleString(),
                                recipients: opened + ' client(s)',
                                type: (TEMPLATE_LABELS[activeMsgTemplate] || TEMPLATE_LABELS[type] || type || 'Custom'),
                                note: 'Opened WhatsApp on this device'
                            });
                            return;
                        }
                        var t = targets[i];
                        var digits = normalizeWaPhone(t.phone);
                        if (!digits) {
                            openNext(i + 1);
                            return;
                        }
                        var text = fillMsgVars(body, t.name);
                        window.open('https://wa.me/' + digits + '?text=' + encodeURIComponent(text), '_blank');
                        opened++;
                        // Small delay so mobile browsers allow multiple opens more reliably
                        setTimeout(function() { openNext(i + 1); }, 700);
                    }
                    openNext(0);
                })
                .catch(function() {
                    showToast('Failed to get client phone numbers', 'error');
                });
        }


        function populateMessageRecipients() {
            var box = document.getElementById('msgRecipients');
            if (!box) return;
            getClients()
                .then(function(clients) {
                    if (!clients || clients.length === 0) {
                        box.innerHTML = '<p style="color:var(--slate);font-size:13px;margin:0;">No clients yet — add clients first</p>';
                        return;
                    }
                    var html = '<label><input type="checkbox" id="msgAllClients" onchange="toggleAllRecipients(this.checked)" /> <strong>All clients (' + clients.length + ')</strong></label>';
                    clients.forEach(function(c) {
                        var name = c.name || 'Client';
                        var phone = c.phone ? ' · ' + c.phone : '';
                        html += '<label><input type="checkbox" class="msg-recipient" value="' + name.replace(/"/g, '&quot;') + '" data-phone="' + (c.phone || '').replace(/"/g, '') + '" /> ' + name + phone + '</label>';
                    });
                    box.innerHTML = html;
                })
                .catch(function() {
                    box.innerHTML = '<p style="color:var(--slate);font-size:13px;margin:0;">Could not load clients</p>';
                });
        }

        function toggleAllRecipients(on) {
            document.querySelectorAll('.msg-recipient').forEach(function(cb) { cb.checked = on; });
        }

        function getSelectedRecipientNames() {
            var all = document.getElementById('msgAllClients');
            if (all && all.checked) {
                return Array.prototype.map.call(document.querySelectorAll('.msg-recipient'), function(cb) { return cb.value; });
            }
            return Array.prototype.map.call(document.querySelectorAll('.msg-recipient:checked'), function(cb) { return cb.value; });
        }

        function renderMessages() {
            populateMessageRecipients();
            var tbody = document.getElementById('messagesTable');
            messageData = JSON.parse(localStorage.getItem('cleancrew_message_history') || '[]');

            if (messageData.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--slate);">No messages sent yet</td></tr>';
                return;
            }

            tbody.innerHTML = messageData.map(function(m, i) {
                var date = new Date(m.sentAt).toLocaleDateString('en-NG', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                });
                var recipientCount = m.recipients ? m.recipients.length : 0;
                var recipientNames = m.recipients ? m.recipients.slice(0, 3).join(', ') + (recipientCount > 3 ? ' +' + (
                    recipientCount - 3) + ' more' : '') : 'All clients';

                return '<tr>' +
                    '<td>' + (i + 1) + '</td>' +
                    '<td style="font-size:12px;">' + date + '</td>' +
                    '<td><strong>' + recipientCount + ' client(s)</strong><br><span style="font-size:11px;color:var(--slate);">' +
                    recipientNames + '</span></td>' +
                    '<td style="max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + (m.body ?
                        m.body.substring(0, 60) + (m.body.length > 60 ? '...' : '') : 'N/A') + '</td>' +
                    '<td><span class="status-badge sent">✓ Sent</span></td>' +
                    '<td><div class="table-actions">' +
                    '<button class="btn btn-whatsapp btn-sm" onclick="resendMessage(' + i + ')"><svg class="icon"><use href="#ic-chat"/></svg></button>' +
                    '<button class="btn btn-danger btn-sm" onclick="deleteMessage(' + i + ')"><svg class="icon"><use href="#ic-trash"/></svg></button>' +
                    '</div></td>' +
                    '</tr>';
            }).join('');
        }

        function resendMessage(index) {
            var m = messageData[index];
            if (!m) return;
            getClients()
                .then(function(clients) {
                    var phones = m.recipients.map(function(name) {
                        var client = clients.find(function(c) { return c.name === name; });
                        return client ? client.phone : null;
                    }).filter(function(p) { return p && p !== 'N/A' && p !== ''; });
                    if (phones.length === 0) {
                        showToast('No phone numbers found for these clients', 'error');
                        return;
                    }
                    var digits = String(phones[0]).replace(/\D/g, '');
                    if (digits.startsWith('00234')) digits = digits.substring(2);
                    if (digits.startsWith('0')) digits = '234' + digits.substring(1);
                    else if (digits.length === 10) digits = '234' + digits;
                    if (!/^234\d{10}$/.test(digits)) {
                        showToast('Invalid WhatsApp number for this client', 'error');
                        return;
                    }
                    var url = 'https://wa.me/' + digits + '?text=' + encodeURIComponent(m.body);
                    window.open(url, '_blank');
                    showToast('Resending to ' + phones.length + ' client(s)', 'whatsapp');
                })
                .catch(function() {
                    showToast('Failed to resend message', 'error');
                });
        }

        function deleteMessage(index) {
            if (!confirm('Delete this message?')) return;
            messageData.splice(index, 1);
            localStorage.setItem('cleancrew_message_history', JSON.stringify(messageData));
            renderMessages();
            showToast('Message deleted', 'success');
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── PAYSTACK SUBSCRIPTION ──────────────────────────────
        // ─── ──────────────────────────────────────────────────────
        var selectedPlan = 'starter';

        function selectPlan(plan) {
            selectedPlan = plan;
            document.querySelectorAll('.plan-card').forEach(function(el) {
                el.style.borderColor = 'var(--border)';
                el.style.background = 'transparent';
            });
            var el = document.getElementById('plan' + plan.charAt(0).toUpperCase() + plan.slice(1));
            if (el) {
                el.style.borderColor = 'var(--blue)';
                el.style.background = 'var(--blue-glow)';
            }
        }

        function subscribeToPlan(plan) {
            if (!plan) plan = selectedPlan || 'monthly';
            apiFetch('/paystack/initialize', {
                    method: 'POST',
                    body: JSON.stringify({ plan: plan })
                })
                .then(function(res) { return res.json(); })
                .then(function(data) {
                    if (data.authorization_url) {
                        window.location.href = data.authorization_url;
                    } else {
                        showToast('Failed to initialize payment: ' + (data.error || 'Unknown error'), 'error');
                    }
                })
                .catch(function(e) {
                    console.error('Paystack init error:', e);
                    showToast('Payment initialization failed', 'error');
                });
        }

        function checkSubscription() {
            fetch(API_URL + '/subscription/status', {
                    headers: getHeaders()
                })
                .then(function(res) { return res.json(); })
                .then(function(data) {
                    var container = document.getElementById('subscriptionStatus');
                    var plansContainer = document.getElementById('plansContainer');
                    var badge = document.getElementById('planBadge');

                    if (!container || !plansContainer) return;

                    if (badge) badge.style.display = 'inline-block';

                    if (data.status === 'active') {
                        try {
                            var p = (data.plan || 'free').toLowerCase();
                            var paidUnlimited = (p === 'starter' || p === 'monthly' || p === 'annual' || p === 'professional' || p === 'enterprise' || p === 'unlimited');
                            window.isUnlimited = paidUnlimited;
                            window.subscriptionActive = paidUnlimited; // free rows are status=active too
                            localStorage.setItem('cleancrew_plan', p);
                            if (paidUnlimited) {
                                localStorage.setItem('cleancrew_unlimited', '1');
                            } else {
                                localStorage.removeItem('cleancrew_unlimited');
                            }
                            if (typeof applyFeatureRestrictions === 'function') applyFeatureRestrictions(p);
                            if (typeof refreshBillingUsagePanel === 'function') refreshBillingUsagePanel();
                            var fj = document.getElementById('freeJobsBadge');
                            var fjOld = document.getElementById('freeJobsBadgeOld');
                            if (paidUnlimited) {
                                if (fj) { fj.textContent = 'Unlimited'; fj.style.background = '#D1FAE5'; fj.style.color = '#065F46'; }
                                if (fjOld) fjOld.textContent = 'Unlimited';
                            }
                            // If free: leave badge to refreshFreeJobs / applyFreeJobsUI (do not force Unlimited)
                        } catch (eSub) {}

                        container.innerHTML = '<div class="status-box active">' +
                            '<svg class="icon"><use href="#ic-check"/></svg>' +
                            '<div><p>Active — ' + data.plan.charAt(0).toUpperCase() + data.plan.slice(1) + ' Plan</p>' +
                            '<p class="sub-text">Your subscription is active. Thank you for your support!</p>' +
                            '<p style="font-size:12px; color:#065F46; margin-top:4px;">You\'re on the ' + data.plan +
                            ' plan. Your subscription will renew automatically.</p></div>' +
                            '</div>';
                        plansContainer.style.display = 'none';

                        if (badge) {
                            badge.textContent = '✅ ' + data.plan.charAt(0).toUpperCase() + data.plan.slice(1);
                            badge.className = 'plan-badge active';
                            badge.style.display = 'inline-block';
                        }

                    } else if (data.status === 'trial') {
                        var trialEnd = new Date(data.trial_end);
                        var now = new Date();
                        var daysLeft = Math.ceil((trialEnd - now) / (1000 * 60 * 60 * 24));

                        if (daysLeft <= 0) {
                            container.innerHTML = '<div class="status-box expired">' +
                                '<svg class="icon"><use href="#ic-alert"/></svg>' +
                                '<div><p>Trial Expired</p>' +
                                '<p class="sub-text">Your trial has ended. Please choose a plan below to continue using CleanCrew.</p></div>' +
                                '</div>';
                            plansContainer.style.display = 'block';
                            if (badge) {
                                badge.textContent = '🔒 Expired';
                                badge.className = 'plan-badge expired';
                                badge.style.display = 'inline-block';
                            }
                            return;
                        }

                        container.innerHTML = '<div class="status-box trial">' +
                            '<svg class="icon"><use href="#ic-bell"/></svg>' +
                            '<div><p>Trial — ' + daysLeft + ' days left</p>' +
                            '<p class="sub-text">Choose a plan below to continue using CleanCrew after your trial ends.</p></div>' +
                            '</div>';
                        plansContainer.style.display = 'block';

                        if (badge) {
                            badge.textContent = '📅 ' + daysLeft + ' days left';
                            badge.className = 'plan-badge trial';
                            badge.style.display = 'inline-block';
                        }

                    } else {
                        container.innerHTML = '<div class="status-box expired">' +
                            '<svg class="icon"><use href="#ic-alert"/></svg>' +
                            '<div><p>Subscription Expired</p>' +
                            '<p class="sub-text">Your subscription has expired. Please choose a plan below to renew.</p></div>' +
                            '</div>';
                        plansContainer.style.display = 'block';

                        if (badge) {
                            badge.textContent = '🔒 Expired';
                            badge.className = 'plan-badge expired';
                            badge.style.display = 'inline-block';
                        }
                    }
                })
                .catch(function(e) {
                    console.error('Subscription check error:', e);
                    document.getElementById('subscriptionStatus').innerHTML =
                        '<p style="color:var(--slate);">Failed to load subscription status</p>';
                });
        }

        function checkPaystackReturn() {
            var params = new URLSearchParams(window.location.search);
            var reference = params.get('reference');
            if (reference) {
                fetch(API_URL + '/paystack/verify/' + encodeURIComponent(reference), {
                        method: 'POST',
                        headers: getHeaders()
                    })
                    .then(function(res) { return res.json(); })
                    .then(function(data) {
                        if (data.success) {
                            showToast(data.message || 'Payment successful!', 'success');
                            refreshCredits();
                            checkSubscription();
                            setTimeout(function() {
                                window.location.href = '/dashboard.html';
                            }, 1500);
                        } else {
                            // Do not leave the person guessing, and stop re-checking on every reload
                            showToast((data && data.error ? data.error + '. ' : '') + 'If you were charged, contact support with reference ' + reference + '.', 'error');
                            try { window.history.replaceState({}, '', window.location.pathname); } catch (eHist) {}
                        }
                    })
                    .catch(function(err) {
                        console.error('Verification error:', err);
                        showToast('We could not confirm your payment yet. If you were charged, contact support with reference ' + reference + '.', 'error');
                    });
            }
        }

        // ─── ──────────────────────────────────────────────────────
        // ─── INIT ────────────────────────────────────────────────
        // ─── ──────────────────────────────────────────────────────

        function init() {
            try {
                // Normalize tabs: only Overview visible at start
                document.querySelectorAll('.tab-content').forEach(function(el) {
                    if (el.id === 'tab-overview') {
                        el.classList.add('active');
                        try { el.style.setProperty('display', 'block', 'important'); } catch (e) { el.style.display = 'block'; }
                        el.removeAttribute('hidden');
                    } else {
                        el.classList.remove('active');
                        try { el.style.setProperty('display', 'none', 'important'); } catch (e) { el.style.display = 'none'; }
                        el.setAttribute('hidden', 'hidden');
                    }
                });
            } catch (eTabs) {}
            try {
                if (typeof collapseCreditsManager === 'function') collapseCreditsManager();
            } catch (eCol) {}
            try {
                TOKEN = localStorage.getItem('cleancrew_token') || TOKEN;
            } catch (e0) {}
            if (!TOKEN) {
                forceReLogin('Please log in to continue.');
                return;
            }

            updateDashGreeting();
            try { currentLocationFilter = localStorage.getItem('cleancrew_location_filter') || 'all'; } catch (e) {}
            try { syncServiceTypeUI(currentServiceType); } catch (eS) {}

            try {
                var b = document.getElementById('freeJobsBadge');
                if (b) b.textContent = 'Free jobs: …';
            } catch (eB) {}

            try { updateCommunityCard(); } catch (eCom0) {}
            try {
                var wc = document.getElementById('workCalCard');
                if (wc) {
                    wc.classList.add('is-collapsed');
                    var btn = document.getElementById('workCalToggleBtn');
                    if (btn) btn.setAttribute('aria-expanded', 'false');
                }
            } catch (eWc) {}
            try { if (typeof collapseCreditsManager === 'function') collapseCreditsManager(); } catch (eCr) {}
            // Core data immediately
            renderAll();
            refreshFreeJobs();
            // Credits slightly later so jobs win
            setTimeout(function() { refreshCredits(); }, 300);
            setTimeout(function() { refreshFreeJobs(); }, 1200);

            // Secondary — delay so jobs/quota get the network first
            setTimeout(function() {
                try { loadUserInfo(); } catch (e) {}
                try { checkPaystackReturn(); } catch (e) {}
            }, 50);
            setTimeout(function() {
                try { initRevenueLock(); } catch (e) {}
                try { checkSubscription(); } catch (e) {}
                try { loadInvoiceSettings(); } catch (e) {}
                if (typeof loadLocations === 'function') {
                    loadLocations().then(function() {
                        try {
                            if (jobsData && jobsData.length) renderOverview(jobsData, clientsData || []);
                            if (typeof renderJobs === 'function') renderJobs(jobsData);
                        } catch (e2) {}
                    }).catch(function() {});
                }
                try { loadBusinessPage(); } catch (e) {}
            }, 0);
        }

        document.addEventListener('DOMContentLoaded', function() {
            try {
                var mb = document.getElementById('msgBody');
                if (mb && !mb._previewBound) {
                    mb._previewBound = true;
                    mb.addEventListener('input', function() {
                        var prev = document.getElementById('previewText');
                        var box = document.getElementById('messagePreview');
                        if (prev && box) {
                            prev.textContent = fillMsgVars(mb.value, 'Ada');
                            box.style.display = mb.value.trim() ? 'block' : 'none';
                        }
                    });
                }
            } catch (ePrev) {}

            try {
                TOKEN = localStorage.getItem('cleancrew_token') || TOKEN;
            } catch (e) {}
            init();
        });

        // When the user returns to a long-open tab, re-check the session
        document.addEventListener('visibilitychange', function() {
            if (document.visibilityState !== 'visible') return;
            refreshAccessToken().then(function(ok) {
                if (!ok && !localStorage.getItem('cleancrew_refresh_token')) {
                    // Access token may still be valid; probe with a light request
                    apiFetch('/user').then(function(res) {
                        if (res.status === 401) {
                            forceReLogin('Your session has expired. Please log in again to continue.');
                        }
                    }).catch(function() {});
                } else if (ok) {
                    // Sync Cleaning/Laundry toggle with saved mode (fixes wrong job form)
                    syncServiceTypeUI(currentServiceType);

                    renderAll();
                    refreshFreeJobs();
                    refreshCredits();
                }
            });
        });

        // ─── ANTI-THEFT, PRINTABLE RECEIPTS, GARMENT TAGS & CASH CLOSE ───
        function authorizeOwnerPinPrompt(action, message) {
            var pin = prompt((message || 'Owner PIN required') + '\n\nEnter your 4–6 digit Owner PIN:');
            if (pin == null || !String(pin).trim()) return Promise.resolve(null);
            return apiFetch('/owner-pin/authorize', {
                method: 'POST',
                body: JSON.stringify({ pin: String(pin).trim(), action: action || 'risky_action' })
            }).then(function(res) {
                return res.json().catch(function() { return {}; }).then(function(data) {
                    if (!res.ok) throw new Error((data && data.error) || 'Incorrect PIN');
                    return data.pin_token;
                });
            });
        }

        function openJobPaymentModal(jobId) {
            var j = findJobById(jobId);
            if (!j) { showToast('Job not found', 'error'); return; }
            var due = Number(j.amount || 0);
            var paid = Number(j.amount_paid || 0);
            var remaining = Math.max(0, due - paid);

            modalType = 'record-job-payment';
            document.getElementById('modalTitle').innerHTML = '<svg class="icon"><use href="#ic-wallet"/></svg> Record job payment';
            document.getElementById('modalForm').reset();
            var f = document.getElementById('modalFormFields');
            f.innerHTML =
                '<input type="hidden" id="payJobId" value="' + String(j.id).replace(/"/g, '') + '" />' +
                '<div class="form-group full-width"><label>Order / Client</label><input type="text" value="' + opsEsc((jobOrderNo(j) ? jobOrderNo(j) + ' · ' : '') + (j.client || '')) + '" disabled /></div>' +
                '<div class="form-group"><label>Order total</label><input type="text" value="' + formatMoneyExact(due) + '" disabled /></div>' +
                '<div class="form-group"><label>Already paid</label><input type="text" value="' + formatMoneyExact(paid) + '" disabled /></div>' +
                '<div class="form-group full-width"><label>Type</label><select id="payJobKind"><option value="payment">Payment received</option>' +
                (paid > 0 ? '<option value="refund">Refund to customer</option>' : '') + '</select></div>' +
                '<div class="form-group"><label>Amount (' + moneySymbol() + ') *</label><input type="number" id="payJobAmount" min="0" step="any" value="' + remaining + '" required /></div>' +
                '<div class="form-group"><label>Method *</label><select id="payJobMethod"><option value="cash">Cash</option><option value="transfer">Bank transfer</option><option value="pos">POS / card</option><option value="other">Other</option></select></div>' +
                '<div class="form-group full-width"><label>Reference (optional)</label><input type="text" id="payJobRef" maxlength="80" placeholder="POS / transfer ref" /></div>' +
                '<div class="form-group full-width"><label>Note (optional)</label><input type="text" id="payJobNote" maxlength="200" placeholder="Optional note" /></div>' +
                '<div class="form-group full-width"><label>Payment history</label><div id="jobPayHistory" class="pay-history">Loading…</div></div>';
            document.getElementById('modalOverlay').classList.add('active');
            loadJobPaymentHistory(String(j.id));
        }

        function loadJobPaymentHistory(jobId) {
            var box = document.getElementById('jobPayHistory');
            if (!box) return;
            apiFetch('/jobs/' + encodeURIComponent(jobId) + '/payments')
                .then(function(res) { return res.ok ? res.json() : []; })
                .then(function(rows) {
                    if (!rows || !rows.length) { box.textContent = 'No payments recorded yet.'; return; }
                    var methods = { cash: 'Cash', transfer: 'Transfer', pos: 'POS', other: 'Other' };
                    box.innerHTML = rows.map(function(r) {
                        var when = ''; try { when = new Date(r.paid_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); } catch (e) {}
                        var sign = r.kind === 'refund' ? '−' : '+';
                        var detail = [r.kind === 'refund' ? 'Refund' : 'Payment', methods[r.method] || '', r.reference || ''].filter(Boolean).join(' · ');
                        return '<div class="ph-row"><span>' + opsEsc(when) + ' · ' + opsEsc(detail) + '</span><strong>' + sign + formatMoneyExact(r.amount) + '</strong></div>';
                    }).join('');
                })
                .catch(function() { box.textContent = ''; });
        }

        function makeQrSvgHtml(text, sizePx) {
            try {
                if (typeof qrcode !== 'function') return '';
                var qr = qrcode(0, 'M');
                qr.addData(String(text || ''));
                qr.make();
                var raw = qr.createSvgTag({ cellSize: 3, margin: 1 });
                return raw.replace('<svg ', '<svg style="width:' + (sizePx || 84) + 'px;height:' + (sizePx || 84) + 'px;" ');
            } catch (e) {
                return '';
            }
        }

        function openPrintDocument(htmlBody, pageCss) {
            var w = window.open('', '_blank', 'width=480,height=720');
            if (!w) { showToast('Allow pop-ups to print receipts/tags', 'error'); return; }
            w.document.open();
            w.document.write(
                '<!DOCTYPE html><html><head><meta charset="utf-8"><title>CleanCrew Print</title>' +
                '<style>' +
                '*{box-sizing:border-box}body{margin:0;padding:12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#0F172A;background:#fff}' +
                '.no-print{display:flex;gap:8px;margin-bottom:12px}.no-print button{padding:8px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;cursor:pointer}' +
                '.no-print button.pri{background:#1A6DDB;color:#fff;border-color:#1A6DDB}' +
                '.r-head{text-align:center;border-bottom:1px dashed #64748b;padding-bottom:8px;margin-bottom:8px}' +
                '.r-head h2{margin:0 0 2px;font-size:15px}.r-meta,.r-items,.r-tot{font-size:12px;line-height:1.45}' +
                '.r-line{display:flex;justify-content:space-between;gap:8px;margin:2px 0}' +
                '.r-sep{border-top:1px dashed #64748b;margin:8px 0}' +
                '.r-bold{font-weight:800;font-size:13px}.r-code{text-align:center;margin:10px 0;padding:8px;border:1.5px solid #0F172A;border-radius:6px}' +
                '.r-qr{text-align:center;margin-top:8px}' +
                '.tag-card{border:1.5px dashed #0F172A;border-radius:8px;padding:10px;margin-bottom:10px;page-break-inside:avoid;display:flex;justify-content:space-between;align-items:center;gap:10px}' +
                (pageCss || '') +
                '@media print{.no-print{display:none!important}body{padding:0}}' +
                '</style></head><body>' +
                '<div class="no-print"><button class="pri" onclick="window.print()">Print now</button><button onclick="window.close()">Close</button></div>' +
                htmlBody +
                '<script>setTimeout(function(){try{window.print();}catch(e){}},250);<\/script></body></html>'
            );
            w.document.close();
        }

        function printJobReceipt(id, sizeOverride) {
            var j = findJobById(id);
            if (!j) { showToast('Job not found', 'error'); return; }
            var size = sizeOverride || (businessSettings && businessSettings.controls && businessSettings.controls.receipt_size) || '58mm';
            var widthCss = size === '80mm' ? 'body{max-width:80mm;margin:0 auto}@page{size:80mm auto;margin:4mm}'
                : (size === 'a4' ? 'body{max-width:190mm;margin:0 auto;font-family:system-ui,sans-serif}@page{size:A4;margin:12mm}'
                : 'body{max-width:58mm;margin:0 auto}@page{size:58mm auto;margin:3mm}');

            var biz = (typeof getBusinessNameForMsg === 'function' ? getBusinessNameForMsg() : '') || 'CleanCrew';
            var ordNo = jobOrderNo(j) || String(j.id).slice(0, 8);
            var items = typeof j.items === 'string' ? (function() { try { return JSON.parse(j.items); } catch (e) { return []; } })() : (j.items || []);
            var p = (j.pricing && typeof j.pricing === 'object') ? j.pricing : null;
            var paid = Number(j.amount_paid || 0);
            var bal = Math.max(0, (Number(j.amount) || 0) - paid);

            var itemsHtml = items.length
                ? items.map(function(it) {
                    var q = Number(it.qty) || 1, pr = Number(it.price) || 0;
                    return '<div class="r-line"><span>' + q + 'x ' + opsEsc(it.name || 'Item') + '</span><span>' + formatMoneyExact(q * pr) + '</span></div>';
                }).join('')
                : '<div class="r-line"><span>' + opsEsc(j.service || 'Service') + '</span><span>' + formatMoneyExact(j.amount) + '</span></div>';

            var breakdownHtml = '';
            if (p) {
                breakdownHtml += '<div class="r-line"><span>Subtotal</span><span>' + formatMoneyExact(p.subtotal) + '</span></div>';
                if (p.express_amount > 0) breakdownHtml += '<div class="r-line"><span>Express (+' + p.express_pct + '%)</span><span>' + formatMoneyExact(p.express_amount) + '</span></div>';
                if (p.discount_amount > 0) breakdownHtml += '<div class="r-line"><span>Discount</span><span>-' + formatMoneyExact(p.discount_amount) + '</span></div>';
                if (p.tax_amount > 0) breakdownHtml += '<div class="r-line"><span>' + opsEsc(p.tax_label || 'Tax') + '</span><span>' + formatMoneyExact(p.tax_amount) + '</span></div>';
            }

            var qrPayload = 'CLEANCREW|ORD:' + ordNo + '|ID:' + j.id + (j.pickup_code ? '|CODE:' + j.pickup_code : '');
            var qrHtml = makeQrSvgHtml(qrPayload, 78);

            var html =
                '<div class="r-head"><h2>' + opsEsc(biz) + '</h2><div>ORDER RECEIPT</div></div>' +
                '<div class="r-meta">' +
                '<div class="r-line"><span>Order #</span><strong>' + opsEsc(ordNo) + '</strong></div>' +
                '<div class="r-line"><span>Client</span><span>' + opsEsc(j.client || '') + '</span></div>' +
                (j.phone ? '<div class="r-line"><span>Phone</span><span>' + opsEsc(j.phone) + '</span></div>' : '') +
                (j.date ? '<div class="r-line"><span>Date</span><span>' + opsEsc(j.date) + '</span></div>' : '') +
                (j.due_at ? '<div class="r-line"><span>Ready</span><span>' + opsEsc(dueLabel(j.due_at)) + '</span></div>' : '') +
                '</div><div class="r-sep"></div>' +
                '<div class="r-items">' + itemsHtml + '</div><div class="r-sep"></div>' +
                '<div class="r-tot">' + breakdownHtml +
                '<div class="r-line r-bold"><span>TOTAL</span><span>' + formatMoneyExact(j.amount) + '</span></div>' +
                '<div class="r-line"><span>Paid</span><span>' + formatMoneyExact(paid) + '</span></div>' +
                '<div class="r-line"><span>Balance</span><span>' + formatMoneyExact(bal) + '</span></div>' +
                '</div>' +
                (j.pickup_code ? '<div class="r-code"><div style="font-size:10px;">PICKUP CODE</div><div style="font-size:20px;font-weight:900;letter-spacing:4px;">' + opsEsc(j.pickup_code) + '</div></div>' : '') +
                (qrHtml ? '<div class="r-qr">' + qrHtml + '</div>' : '') +
                '<p style="text-align:center;font-size:11px;margin:10px 0 0;">Thank you for your business!</p>';

            openPrintDocument(html, widthCss);
        }

        function printGarmentTags(id) {
            var j = findJobById(id);
            if (!j) { showToast('Job not found', 'error'); return; }
            var ordNo = jobOrderNo(j) || String(j.id).slice(0, 8);
            var items = typeof j.items === 'string' ? (function() { try { return JSON.parse(j.items); } catch (e) { return []; } })() : (j.items || []);
            var expanded = [];
            items.forEach(function(it) {
                var q = Math.min(50, Math.max(1, parseInt(it.qty, 10) || 1));
                for (var k = 0; k < q; k++) expanded.push(it.name || 'Garment');
            });
            if (!expanded.length) expanded.push(j.service || 'Order');

            var totalPieces = expanded.length;
            var qrPayload = 'CLEANCREW|ORD:' + ordNo + '|ID:' + j.id + (j.pickup_code ? '|CODE:' + j.pickup_code : '');
            var qrHtml = makeQrSvgHtml(qrPayload, 64);

            var tagsHtml = expanded.map(function(label, idx) {
                return '<div class="tag-card">' +
                    '<div>' +
                    '<div style="font-size:11px;font-weight:800;">' + opsEsc(ordNo) + ' · PIECE ' + (idx + 1) + ' OF ' + totalPieces + '</div>' +
                    '<div style="font-size:14px;font-weight:900;margin:2px 0;">' + opsEsc(j.client || 'Client') + '</div>' +
                    '<div style="font-size:12px;">' + opsEsc(label) + '</div>' +
                    (j.pickup_code ? '<div style="font-size:11px;margin-top:3px;">Code: <strong>' + opsEsc(j.pickup_code) + '</strong></div>' : '') +
                    '</div>' +
                    (qrHtml ? '<div>' + qrHtml + '</div>' : '') +
                    '</div>';
            }).join('');

            openPrintDocument(tagsHtml, 'body{max-width:80mm;margin:0 auto}@page{size:80mm auto;margin:3mm}');
        }

        function refreshControlsDashboard() {
            var exEl = document.getElementById('exTotalCount');
            var exSub = document.getElementById('exSubLabel');
            var ccEl = document.getElementById('ccExpectedCash');
            var ccSub = document.getElementById('ccSubLabel');
            var ownerOk = (typeof revenueUnlocked !== 'undefined' && revenueUnlocked) ||
                (typeof hasOwnerPin !== 'undefined' && !hasOwnerPin);
            if (!ownerOk) {
                if (exEl) exEl.textContent = 'Locked';
                if (ccEl) ccEl.textContent = '₦••••';
                return;
            }
            apiFetch('/controls/exceptions?days=30')
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(function(d) {
                    if (!d || !d.summary) return;
                    if (exEl) exEl.textContent = String(d.summary.total || 0);
                    if (exSub) {
                        exSub.textContent = d.summary.total
                            ? (d.summary.voids + ' void · ' + d.summary.unpaid_completed + ' unpaid · ' + d.summary.high_discounts + ' disc')
                            : 'All clean in last 30 days';
                    }
                }).catch(function() {});

            apiFetch('/cash-close/preview')
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(function(p) {
                    if (!p) return;
                    if (ccEl) ccEl.textContent = formatMoneyExact(p.expected_cash || 0);
                    if (ccSub) {
                        ccSub.textContent = p.last_close
                            ? ('Last closed · diff ' + formatMoneyExact(p.last_close.difference || 0))
                            : ('Transfer ' + formatMoneyExact(p.transfer_total || 0) + ' · POS ' + formatMoneyExact(p.pos_total || 0));
                    }
                }).catch(function() {});
        }

        function openExceptionsModal() {
            var ownerOk = (typeof revenueUnlocked !== 'undefined' && revenueUnlocked) ||
                (typeof hasOwnerPin !== 'undefined' && !hasOwnerPin);
            if (!ownerOk) { promptUnlockRevenue(); return; }
            var body = document.getElementById('jobDetailBody');
            var title = document.getElementById('jobDetailTitle');
            var actions = document.getElementById('jobDetailActions');
            if (title) title.textContent = 'Owner exceptions (last 30 days)';
            if (body) body.innerHTML = '<p style="color:var(--slate);font-size:13px;">Loading exceptions…</p>';
            if (actions) actions.innerHTML = '<button type="button" class="btn btn-outline btn-sm" onclick="closeJobDetail()">Close</button>';
            document.getElementById('jobDetailOverlay').classList.add('active');

            apiFetch('/controls/exceptions?days=30')
                .then(function(r) { return r.json(); })
                .then(function(d) {
                    var it = (d && d.items) || {};
                    function section(label, rows, renderRow) {
                        if (!rows || !rows.length) return '';
                        return '<div class="ex-group"><h4>' + opsEsc(label) + ' (' + rows.length + ')</h4>' +
                            rows.slice(0, 15).map(renderRow).join('') + '</div>';
                    }
                    var html =
                        section('Voided orders & invoices', it.voids, function(r) {
                            return '<div class="ex-row"><span>' + opsEsc((r.number || r.type) + ' · ' + (r.client || '') + ' — ' + (r.reason || '')) + '</span><strong>' + formatMoneyExact(r.amount) + '</strong></div>';
                        }) +
                        section('Completed / collected with no full payment', it.unpaid_completed, function(r) {
                            return '<div class="ex-row"><span>' + opsEsc((r.number || '') + ' ' + (r.client || '') + ' (' + r.status + ')') + '</span><strong>' + formatMoneyExact(r.amount - (r.amount_paid || 0)) + ' due</strong></div>';
                        }) +
                        section('Discounts above ' + (d.max_discount_pct || 10) + '% limit', it.high_discounts, function(r) {
                            return '<div class="ex-row"><span>' + opsEsc((r.number || '') + ' ' + (r.client || '')) + '</span><strong>' + r.discount_pct + '% (-' + formatMoneyExact(r.discount_amount) + ')</strong></div>';
                        }) +
                        section('Items priced below price list', it.below_list_prices, function(r) {
                            return '<div class="ex-row"><span>' + opsEsc((r.number || '') + ' ' + (r.client || '')) + '</span><strong>' + r.items.length + ' item(s)</strong></div>';
                        }) +
                        section('Refunds & write-offs', it.refunds_and_writeoffs, function(r) {
                            return '<div class="ex-row"><span>' + opsEsc(r.kind + (r.note ? ' · ' + r.note : '')) + '</span><strong>' + formatMoneyExact(r.amount) + '</strong></div>';
                        }) +
                        section('Collection PIN overrides (no pickup code)', it.collection_overrides, function(r) {
                            return '<div class="ex-row"><span>Job ' + opsEsc(String(r.id).slice(0, 8)) + '</span><span>' + opsEsc(String(r.at || '').slice(0, 10)) + '</span></div>';
                        }) +
                        section('Gaps in order numbers', it.order_number_gaps, function(r) {
                            return '<div class="ex-row"><span>Missing sequence</span><strong>' + opsEsc(r.missing_number) + '</strong></div>';
                        });
                    body.innerHTML = html || '<p style="color:var(--slate);font-size:13px;">No exceptions found in the last 30 days.</p>';
                })
                .catch(function() {
                    body.innerHTML = '<p style="color:var(--red);font-size:13px;">Could not load exceptions.</p>';
                });
        }

        function openCashCloseModal() {
            var ownerOk = (typeof revenueUnlocked !== 'undefined' && revenueUnlocked) ||
                (typeof hasOwnerPin !== 'undefined' && !hasOwnerPin);
            if (!ownerOk) { promptUnlockRevenue(); return; }
            apiFetch('/cash-close/preview')
                .then(function(r) { return r.json(); })
                .then(function(p) {
                    modalType = 'cash-close';
                    document.getElementById('modalTitle').innerHTML = 'End-of-day cash close';
                    document.getElementById('modalForm').reset();
                    var f = document.getElementById('modalFormFields');
                    f.innerHTML =
                        '<input type="hidden" id="ccDateInput" value="' + opsEsc(p.date || '') + '" />' +
                        '<div class="form-group"><label>Date</label><input type="text" value="' + opsEsc(p.date || '') + '" disabled /></div>' +
                        '<div class="form-group"><label>Expected cash in till</label><input type="text" value="' + formatMoneyExact(p.expected_cash || 0) + '" disabled /></div>' +
                        (Number(p.cash_expenses || 0) > 0
                            ? '<div class="form-group"><label>Cash expenses deducted</label><input type="text" value="−' + formatMoneyExact(p.cash_expenses || 0) + '" disabled /></div>'
                            : '') +
                        '<div class="form-group"><label>Transfers today</label><input type="text" value="' + formatMoneyExact(p.transfer_total || 0) + '" disabled /></div>' +
                        '<div class="form-group"><label>POS / card today</label><input type="text" value="' + formatMoneyExact(p.pos_total || 0) + '" disabled /></div>' +
                        '<div class="form-group full-width"><label>Counted cash in drawer (' + moneySymbol() + ') *</label><input type="number" id="ccCountedInput" min="0" step="any" value="' + (p.expected_cash || 0) + '" required /></div>' +
                        '<div class="form-group full-width"><label>Notes (explain any difference)</label><textarea id="ccNotesInput" rows="2" placeholder="Optional"></textarea></div>';
                    document.getElementById('modalOverlay').classList.add('active');
                })
                .catch(function() { showToast('Could not load cash close preview', 'error'); });
        }

        function openAuditLogModal() {
            var ownerOk = (typeof revenueUnlocked !== 'undefined' && revenueUnlocked) ||
                (typeof hasOwnerPin !== 'undefined' && !hasOwnerPin);
            if (!ownerOk) { promptUnlockRevenue(); return; }
            var body = document.getElementById('jobDetailBody');
            var title = document.getElementById('jobDetailTitle');
            var actions = document.getElementById('jobDetailActions');
            if (title) title.textContent = 'Audit log';
            if (body) body.innerHTML = '<p style="color:var(--slate);font-size:13px;">Loading audit trail…</p>';
            if (actions) actions.innerHTML = '<button type="button" class="btn btn-outline btn-sm" onclick="closeJobDetail()">Close</button>';
            document.getElementById('jobDetailOverlay').classList.add('active');

            apiFetch('/audit-logs?limit=60')
                .then(function(r) { return r.ok ? r.json() : []; })
                .then(function(rows) {
                    if (!rows || !rows.length) {
                        body.innerHTML = '<p style="color:var(--slate);font-size:13px;">No audit events logged yet.</p>';
                        return;
                    }
                    body.innerHTML = rows.map(function(r) {
                        var when = '';
                        try { when = new Date(r.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) {}
                        return '<div class="audit-row">' +
                            '<div style="display:flex;justify-content:space-between;gap:8px;"><strong>' + opsEsc(r.entity_type + ' · ' + r.action) + (r.pin_approved ? ' 🔑' : '') + '</strong><span style="color:var(--slate);">' + opsEsc(when) + '</span></div>' +
                            (r.reason ? '<div style="color:var(--slate);">' + opsEsc(r.reason) + '</div>' : '') +
                            '</div>';
                    }).join('');
                })
                .catch(function() {
                    body.innerHTML = '<p style="color:var(--red);font-size:13px;">Could not load audit log.</p>';
                });
        }


        // ─── BEFORE/AFTER JOB PHOTOS, INVENTORY PHOTOS & DAILY EXPENSES ───
        function compressImageFile(file, maxDim, quality) {
            maxDim = maxDim || 900;
            quality = quality || 0.72;
            return new Promise(function(resolve, reject) {
                var reader = new FileReader();
                reader.onerror = function() { reject(new Error('Could not read image')); };
                reader.onload = function(ev) {
                    var img = new Image();
                    img.onerror = function() { reject(new Error('Invalid image file')); };
                    img.onload = function() {
                        var w = img.width || 1, h = img.height || 1;
                        if (w > maxDim || h > maxDim) {
                            if (w >= h) { h = Math.round(h * maxDim / w); w = maxDim; }
                            else { w = Math.round(w * maxDim / h); h = maxDim; }
                        }
                        var canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        var ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, w, h);
                        resolve(canvas.toDataURL('image/jpeg', quality));
                    };
                    img.src = ev.target.result;
                };
                reader.readAsDataURL(file);
            });
        }

        function openPhotoLightbox(src) {
            if (!src) return;
            var old = document.getElementById('photoLightboxOverlay');
            if (old) old.remove();
            var ov = document.createElement('div');
            ov.id = 'photoLightboxOverlay';
            ov.className = 'modal-overlay active';
            ov.style.zIndex = '9999';
            ov.onclick = function(e) { if (e.target === ov) ov.remove(); };
            ov.innerHTML =
                '<div class="modal-card" style="max-width:680px;padding:12px;background:#0b1526;">' +
                '<div style="display:flex;justify-content:flex-end;margin-bottom:8px;">' +
                '<button type="button" class="btn btn-outline btn-sm" style="color:#fff;border-color:rgba(255,255,255,.3);" onclick="document.getElementById(\'photoLightboxOverlay\').remove()">Close ×</button>' +
                '</div>' +
                '<img src="' + opsEsc(src) + '" alt="Photo" style="width:100%;max-height:76vh;object-fit:contain;border-radius:10px;display:block;" />' +
                '</div>';
            document.body.appendChild(ov);
        }

        function renderJobPhotoGrid(kind) {
            var arr = kind === 'after' ? (window._jobAfterPhotos || []) : (window._jobBeforePhotos || []);
            var grid = document.getElementById(kind === 'after' ? 'jAfterGrid' : 'jBeforeGrid');
            if (!grid) return;
            grid.innerHTML = arr.map(function(src, idx) {
                return '<div class="photo-thumb-wrap">' +
                    '<img src="' + opsEsc(src) + '" alt="' + opsEsc(kind) + '" onclick="openPhotoLightbox(\'' + escJsAttr(src) + '\')" />' +
                    '<button type="button" class="photo-thumb-remove" onclick="removeJobPhoto(\'' + kind + '\',' + idx + ')">×</button>' +
                    '</div>';
            }).join('');
        }

        function removeJobPhoto(kind, idx) {
            var arr = kind === 'after' ? (window._jobAfterPhotos || []) : (window._jobBeforePhotos || []);
            arr.splice(idx, 1);
            renderJobPhotoGrid(kind);
        }

        function handleJobPhotoFiles(kind, input) {
            if (!input || !input.files || !input.files.length) return;
            var arr = kind === 'after'
                ? (window._jobAfterPhotos = window._jobAfterPhotos || [])
                : (window._jobBeforePhotos = window._jobBeforePhotos || []);
            var files = Array.prototype.slice.call(input.files).slice(0, Math.max(0, 4 - arr.length));
            if (!files.length) {
                showToast('Maximum 4 ' + kind + ' photos per job', 'error');
                input.value = '';
                return;
            }
            Promise.all(files.map(function(f) { return compressImageFile(f, 900, 0.72); }))
                .then(function(urls) {
                    urls.forEach(function(u) { if (arr.length < 4) arr.push(u); });
                    renderJobPhotoGrid(kind);
                    input.value = '';
                })
                .catch(function(err) {
                    showToast((err && err.message) || 'Could not process photo', 'error');
                });
        }

        function handleInvPhotoFile(input) {
            if (!input || !input.files || !input.files[0]) return;
            compressImageFile(input.files[0], 520, 0.72)
                .then(function(url) {
                    window._invPhotoUrl = url;
                    var prev = document.getElementById('invPhotoPreview');
                    if (prev) {
                        prev.innerHTML = '<div class="photo-thumb-wrap">' +
                            '<img src="' + opsEsc(url) + '" alt="Item preview" onclick="openPhotoLightbox(\'' + escJsAttr(url) + '\')" />' +
                            '<button type="button" class="photo-thumb-remove" onclick="removeInvPhoto()">×</button>' +
                            '</div>';
                    }
                })
                .catch(function(err) { showToast((err && err.message) || 'Invalid image', 'error'); });
        }

        function removeInvPhoto() {
            window._invPhotoUrl = null;
            var prev = document.getElementById('invPhotoPreview');
            if (prev) prev.innerHTML = '';
        }

        function openExpensesModal() {
            var existing = document.getElementById('expensesModalOverlay');
            if (existing) existing.remove();
            var ov = document.createElement('div');
            ov.id = 'expensesModalOverlay';
            ov.className = 'modal-overlay active';
            ov.onclick = function(e) { if (e.target === ov) ov.remove(); };
            var today = new Date().toISOString().slice(0, 10);
            ov.innerHTML =
                '<div class="modal-card" style="max-width:540px;">' +
                '<div class="modal-header"><h3>💸 Daily Expenses</h3>' +
                '<button type="button" class="modal-close" onclick="document.getElementById(\'expensesModalOverlay\').remove()">×</button></div>' +
                '<div style="padding:16px 20px;max-height:76vh;overflow-y:auto;">' +
                '<div class="form-grid" style="margin-bottom:12px;">' +
                '<div class="form-group"><label>Amount (' + moneySymbol() + ') *</label><input type="number" id="expAmount" min="1" step="any" placeholder="e.g. 3500" /></div>' +
                '<div class="form-group"><label>Category</label><select id="expCategory">' +
                '<option>Supplies / Detergent</option><option>Fuel / Diesel</option><option>Transport</option>' +
                '<option>Staff Payout</option><option>Repairs</option><option>Other</option></select></div>' +
                '<div class="form-group"><label>Paid from</label><select id="expMethod"><option value="Cash">Cash (drawer)</option><option value="Transfer">Transfer</option><option value="POS">POS</option></select></div>' +
                '<div class="form-group"><label>Date</label><input type="date" id="expDate" value="' + today + '" /></div>' +
                '<div class="form-group full-width"><label>Note</label><input type="text" id="expNote" placeholder="Optional details (e.g. 5L Hypo &amp; starch)" /></div>' +
                '</div>' +
                '<button type="button" class="btn btn-primary" style="width:100%;margin-bottom:16px;" onclick="submitExpense()">+ Record Expense</button>' +
                '<div id="expensesListBox"><p style="color:var(--slate);font-size:13px;">Loading expenses…</p></div>' +
                '</div></div>';
            document.body.appendChild(ov);
            loadExpensesList();
        }

        function loadExpensesList() {
            var box = document.getElementById('expensesListBox');
            if (!box) return;
            apiFetch('/expenses?limit=40')
                .then(function(r) { return r.ok ? r.json() : []; })
                .then(function(rows) {
                    if (!rows || !rows.length) {
                        box.innerHTML = '<p style="color:var(--slate);font-size:13px;margin:0;">No expenses recorded yet.</p>';
                        return;
                    }
                    var total = rows.reduce(function(s, x) { return s + Number(x.amount || 0); }, 0);
                    box.innerHTML =
                        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
                        '<strong style="font-size:13px;">Recent expenses</strong>' +
                        '<span style="font-size:13px;font-weight:800;color:var(--red);">Total: ' + formatMoneyExact(total) + '</span></div>' +
                        rows.map(function(ex) {
                            return '<div class="ex-row">' +
                                '<div><strong>' + opsEsc(ex.category || 'Expense') + '</strong> · <span style="color:var(--slate);">' + opsEsc(ex.method || 'Cash') + ' · ' + opsEsc(ex.expense_date || '') + '</span>' +
                                (ex.note ? '<div style="color:var(--slate);font-size:11px;">' + opsEsc(ex.note) + '</div>' : '') + '</div>' +
                                '<div style="text-align:right;white-space:nowrap;"><strong>' + formatMoneyExact(ex.amount) + '</strong>' +
                                (actorHasPerm('manage_settings') ? ' <button type="button" class="btn btn-outline btn-sm" style="padding:2px 6px;font-size:11px;margin-left:6px;" onclick="deleteExpenseItem(\'' + escJsAttr(ex.id) + '\')">×</button>' : '') +
                                '</div></div>';
                        }).join('');
                })
                .catch(function() {
                    if (box) box.innerHTML = '<p style="color:var(--slate);font-size:13px;">Could not load expenses.</p>';
                });
        }

        function submitExpense() {
            var amount = parseFloat((document.getElementById('expAmount') || {}).value);
            var category = (document.getElementById('expCategory') || {}).value || 'Supplies / Detergent';
            var method = (document.getElementById('expMethod') || {}).value || 'Cash';
            var expense_date = (document.getElementById('expDate') || {}).value || '';
            var note = String((document.getElementById('expNote') || {}).value || '').trim();
            if (!amount || amount <= 0) { showToast('Enter a valid amount', 'error'); return; }
            fetch(API_URL + '/expenses', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ amount: amount, category: category, method: method, expense_date: expense_date, note: note })
            }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
            .then(function(res) {
                if (!res.ok) throw new Error((res.d && res.d.error) || 'Failed to record expense');
                showToast('Expense recorded', 'success');
                var amtEl = document.getElementById('expAmount'); if (amtEl) amtEl.value = '';
                var noteEl = document.getElementById('expNote'); if (noteEl) noteEl.value = '';
                loadExpensesList();
                if (typeof loadControlsSummary === 'function') loadControlsSummary();
            }).catch(function(err) {
                showToast(err.message || 'Could not record expense', 'error');
            });
        }

        function deleteExpenseItem(id) {
            fetch(API_URL + '/expenses/' + encodeURIComponent(id), {
                method: 'DELETE',
                headers: getHeaders()
            }).then(function(r) {
                if (!r.ok) throw new Error('Delete failed');
                loadExpensesList();
                if (typeof loadControlsSummary === 'function') loadControlsSummary();
            }).catch(function(err) {
                showToast(err.message || 'Could not delete expense', 'error');
            });
        }


        function loadTillTab() {
            var expEl = document.getElementById('tillExpectedCash');
            var brkEl = document.getElementById('tillCashBreakdown');
            var digEl = document.getElementById('tillDigitalTotal');
            var digSub = document.getElementById('tillDigitalSub');
            var dateEl = document.getElementById('tillDateLabel');
            var listEl = document.getElementById('tillExpensesList');

            if (actorHasPerm('cash_close')) {
                apiFetch('/cash-close/preview')
                    .then(function(r) { return r.ok ? r.json() : null; })
                    .then(function(p) {
                        if (!p) return;
                        if (dateEl && p.date) dateEl.textContent = 'Till summary for ' + p.date;
                        if (expEl) expEl.textContent = formatMoneyExact(p.expected_cash || 0);
                        if (brkEl) {
                            brkEl.textContent = 'In: ' + formatMoneyExact(p.cash_in || 0) +
                                (p.cash_expenses ? ' · Exp: −' + formatMoneyExact(p.cash_expenses) : '');
                        }
                        var dig = Number(p.transfer_total || 0) + Number(p.pos_total || 0);
                        if (digEl) digEl.textContent = formatMoneyExact(dig);
                        if (digSub) digSub.textContent = 'Transfer: ' + formatMoneyExact(p.transfer_total || 0) + ' · POS: ' + formatMoneyExact(p.pos_total || 0);
                    })
                    .catch(function() {});
            } else if (expEl) {
                expEl.textContent = 'Restricted';
            }

            if (listEl) {
                apiFetch('/expenses?limit=25')
                    .then(function(r) { return r.ok ? r.json() : []; })
                    .then(function(rows) {
                        if (!rows || !rows.length) {
                            listEl.innerHTML = '<p style="color:var(--slate);font-size:13px;margin:0;">No expenses recorded yet. Tap "+ Record Expense" to log daily spend.</p>';
                            return;
                        }
                        var total = rows.reduce(function(s, x) { return s + Number(x.amount || 0); }, 0);
                        listEl.innerHTML =
                            '<div style="display:flex;justify-content:space-between;margin-bottom:8px;font-size:13px;">' +
                            '<strong>' + rows.length + ' recent entries</strong>' +
                            '<strong style="color:var(--red);">Total: ' + formatMoneyExact(total) + '</strong></div>' +
                            rows.slice(0, 12).map(function(ex) {
                                return '<div class="ex-row">' +
                                    '<div><strong>' + opsEsc(ex.category || 'Expense') + '</strong> · <span style="color:var(--slate);">' + opsEsc(ex.method || 'Cash') + ' · ' + opsEsc(ex.expense_date || '') + '</span>' +
                                    (ex.note ? '<div style="color:var(--slate);font-size:11px;">' + opsEsc(ex.note) + '</div>' : '') + '</div>' +
                                    '<div><strong>' + formatMoneyExact(ex.amount) + '</strong></div></div>';
                            }).join('');
                    })
                    .catch(function() {
                        listEl.innerHTML = '<p style="color:var(--slate);font-size:13px;margin:0;">Could not load expenses.</p>';
                    });
            }
        }


        function pickInventoryPhotoForExisting(itemId) {
            var inp = document.createElement('input');
            inp.type = 'file';
            inp.accept = 'image/*';
            inp.capture = 'environment';
            inp.onchange = function() {
                if (!inp.files || !inp.files[0]) return;
                compressImageFile(inp.files[0], 520, 0.72)
                    .then(function(url) {
                        return updateInventoryItem(itemId, { photo_url: url });
                    })
                    .then(function(updated) {
                        if (!updated || !updated.photo_url) {
                            showToast('Photo could not be saved — make sure migrations_photos_expenses.sql is run in Supabase.', 'error');
                        } else {
                            showToast('Item photo updated', 'success');
                        }
                        renderInventory();
                    })
                    .catch(function(err) {
                        showToast((err && err.message) || 'Could not update photo', 'error');
                    });
            };
            inp.click();
        }


        // ─── CREW ASSISTANT & PRICE LIST IMPORTER ──────────────────────
        function toggleCrewAssistant(forceState) {
            var panel = document.getElementById('crewAssistantPanel');
            if (!panel) return;
            var next = typeof forceState === 'boolean' ? forceState : !panel.classList.contains('open');
            panel.classList.toggle('open', next);
            panel.setAttribute('aria-hidden', next ? 'false' : 'true');
            if (next) {
                var inp = document.getElementById('crewAssistInput');
                if (inp) setTimeout(function() { inp.focus(); }, 60);
            }
        }

        function appendAssistMsg(sender, html) {
            var feed = document.getElementById('crewAssistFeed');
            if (!feed) return;
            var div = document.createElement('div');
            div.className = 'assist-msg ' + (sender === 'user' ? 'user' : 'bot');
            div.innerHTML = html;
            feed.appendChild(div);
            feed.scrollTop = feed.scrollHeight;
        }

        function submitCrewAssistant() {
            var inp = document.getElementById('crewAssistInput');
            if (!inp) return;
            var q = String(inp.value || '').trim();
            if (!q) return;
            inp.value = '';
            askCrewAssistant(q);
        }

        function askCrewAssistant(q) {
            toggleCrewAssistant(true);
            appendAssistMsg('user', opsEsc(q));
            var lower = String(q || '').toLowerCase();

            // Navigation intents
            if (/\b(import|upload|scan|paste)\b.*\b(price|list|menu)\b/.test(lower) || lower.indexOf('import price') !== -1) {
                if (!actorHasPerm('manage_settings')) {
                    appendAssistMsg('bot', 'Only the Owner can change Price Lists.');
                    return;
                }
                appendAssistMsg('bot', 'Opening the Price List Importer where you can paste text or upload a photo, PDF, or CSV.' +
                    '<div class="assist-actions"><button type="button" class="btn btn-primary btn-sm" onclick="openPriceImportModal()">Open Importer</button></div>');
                return;
            }
            if (/\b(cash close|close till|till|reconcile)\b/.test(lower)) {
                appendAssistMsg('bot', 'Go to <strong>Till &amp; Money</strong> to see expected cash, transfers, POS, and close your drawer.' +
                    '<div class="assist-actions"><button type="button" class="btn btn-primary btn-sm" onclick="switchTab(\'till\');toggleCrewAssistant(false);">Open Till &amp; Money</button>' +
                    (actorHasPerm('cash_close') ? '<button type="button" class="btn btn-outline btn-sm" onclick="openCashCloseModal()">Close Till Now</button>' : '') + '</div>');
                return;
            }
            if (/\b(expense|spend|fuel|diesel|detergent)\b/.test(lower)) {
                appendAssistMsg('bot', 'Log daily expenses (diesel, supplies, transport) in <strong>Till &amp; Money</strong>. Cash expenses automatically deduct from expected till cash.' +
                    '<div class="assist-actions"><button type="button" class="btn btn-primary btn-sm" onclick="openExpensesModal()">+ Record Expense</button></div>');
                return;
            }
            if (/\b(staff|pin|login|cashier|role)\b/.test(lower)) {
                if (!actorHasPerm('manage_staff')) {
                    appendAssistMsg('bot', 'Ask the business Owner to manage staff PINs and roles.');
                    return;
                }
                appendAssistMsg('bot', 'Manage Staff PINs, access roles, and copy your Shop Code in the <strong>Staff</strong> tab.' +
                    '<div class="assist-actions"><button type="button" class="btn btn-primary btn-sm" onclick="switchTab(\'staff\');toggleCrewAssistant(false);">Open Staff Tab</button></div>');
                return;
            }
            if (/\b(exception|audit|void|theft|discount|gap)\b/.test(lower)) {
                if (!actorHasPerm('view_exceptions')) {
                    appendAssistMsg('bot', 'Exceptions and Audit Logs are restricted to Managers and Owners.');
                    return;
                }
                appendAssistMsg('bot', 'Review voids, high discounts, below-list prices, and order number gaps in <strong>Exceptions</strong> or <strong>Audit Log</strong>.' +
                    '<div class="assist-actions"><button type="button" class="btn btn-primary btn-sm" onclick="openExceptionsModal()">View Exceptions</button>' +
                    '<button type="button" class="btn btn-outline btn-sm" onclick="openAuditLogModal()">Audit Log</button></div>');
                return;
            }
            if (/\b(price list|pricing|matrix)\b/.test(lower)) {
                if (!actorHasPerm('manage_settings')) {
                    appendAssistMsg('bot', 'Price lists are managed by the Owner in Settings.');
                    return;
                }
                appendAssistMsg('bot', 'Your price list is under <strong>Settings → Price list</strong> (filtered by Laundry, Auto, or Cleaning mode).' +
                    '<div class="assist-actions"><button type="button" class="btn btn-primary btn-sm" onclick="switchTab(\'settings\');setTimeout(function(){switchSettingsPanel(\'prices\');},60);toggleCrewAssistant(false);">Go to Price List</button>' +
                    '<button type="button" class="btn btn-outline btn-sm" onclick="openPriceImportModal()">Import Prices</button></div>');
                return;
            }
            if (/\b(receipt|tag|garment|qr|print)\b/.test(lower)) {
                appendAssistMsg('bot', 'Open any order in <strong>Jobs</strong> to print a <code>58mm/80mm/A4</code> receipt or QR garment tags.' +
                    '<div class="assist-actions"><button type="button" class="btn btn-primary btn-sm" onclick="switchTab(\'jobs\');toggleCrewAssistant(false);">Open Jobs</button></div>');
                return;
            }

            // Business insights (today / owes / general)
            apiFetch('/assistant/insights')
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(function(d) {
                    if (!d) {
                        appendAssistMsg('bot', 'I could not load business insights right now.');
                        return;
                    }
                    if (/\b(tool|tools|kit|missing|equipment|left behind)\b/.test(lower)) {
                        var mt = Array.isArray(d.missing_tools) ? d.missing_tools : [];
                        if (!mt.length) {
                            appendAssistMsg('bot', 'All packed cleaning tools are accounted for — no missing tools reported!');
                            return;
                        }
                        var mtLines = mt.map(function(m) {
                            var names = (m.tools || []).map(function(t) { return (t.qty > 1 ? t.qty + '× ' : '') + t.name; }).join(', ');
                            var wa = m.phone
                                ? ' <button type="button" class="btn btn-whatsapp btn-sm" style="padding:2px 8px;font-size:11px;" onclick="sendMissingToolsWhatsApp(\'' + escJsAttr(m.job_id) + '\')">WhatsApp</button>'
                                : '';
                            return '<div style="margin-top:4px;">• <strong>' + opsEsc(m.client) + '</strong>: ' + opsEsc(names) +
                                ' <button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px;font-size:11px;" onclick="openJobDetail(\'' + escJsAttr(m.job_id) + '\');toggleCrewAssistant(false);">Open</button>' + wa + '</div>';
                        }).join('');
                        appendAssistMsg('bot', '<strong>⚠️ ' + d.missing_tools_count + ' missing tool(s) across ' + mt.length + ' job(s)</strong>' + mtLines);
                        return;
                    }
                    if (/\b(owe|unpaid|debt|balance|pending pay)\b/.test(lower)) {
                        if (!d.top_debtors || !d.top_debtors.length) {
                            appendAssistMsg('bot', 'Great news — no unpaid orders or invoices right now!');
                            return;
                        }
                        var lines = d.top_debtors.map(function(x) {
                            var wa = x.phone
                                ? ' <button type="button" class="btn btn-whatsapp btn-sm" style="padding:2px 8px;font-size:11px;" onclick="sendSingleWhatsApp(\'' + escJsAttr(x.client) + '\',\'' + escJsAttr(x.phone) + '\')">WhatsApp</button>'
                                : '';
                            return '<div style="margin-top:4px;">• <strong>' + opsEsc(x.client) + '</strong> (' + opsEsc(x.ref) + '): <strong>' + formatMoneyExact(x.balance) + '</strong>' + wa + '</div>';
                        }).join('');
                        appendAssistMsg('bot',
                            '<strong>' + d.unpaid_count + ' unpaid item(s)</strong>' +
                            (d.revenue_visible ? ' · Total owed: <strong>' + formatMoneyExact(d.total_unpaid || 0) + '</strong>' : '') +
                            lines
                        );
                        return;
                    }

                    // Default: Today's business snapshot
                    var html = '<strong>Snapshot (' + opsEsc(d.date) + ')</strong><br>' +
                        '• Jobs today: <strong>' + d.jobs_today + '</strong> · Open jobs: <strong>' + d.jobs_open + '</strong><br>' +
                        '• Unpaid orders/invoices: <strong>' + d.unpaid_count + '</strong>';
                    if (d.revenue_visible) {
                        html += '<br>• Sales today: <strong>' + formatMoneyExact(d.revenue_today || 0) + '</strong> · 7-day: <strong>' + formatMoneyExact(d.revenue_7d || 0) + '</strong>' +
                            '<br>• Expenses today: <strong>' + formatMoneyExact(d.expenses_today || 0) + '</strong>';
                    }
                    if (d.missing_tools_count > 0) {
                        html += '<br>• <strong style="color:#DC2626;">⚠️ ' + d.missing_tools_count + ' missing cleaning tool(s)</strong>';
                    }
                    html += '<div class="assist-actions">' +
                        '<button type="button" class="btn btn-outline btn-sm" onclick="switchTab(\'till\');toggleCrewAssistant(false);">Till &amp; Money</button>' +
                        '<button type="button" class="btn btn-outline btn-sm" onclick="askCrewAssistant(\'Who owes us money?\')">Who owes us?</button>' +
                        (d.missing_tools_count > 0 ? '<button type="button" class="btn btn-outline btn-sm" onclick="askCrewAssistant(\'Any missing tools?\')">🧰 Missing tools</button>' : '') +
                        '</div>';
                    appendAssistMsg('bot', html);
                })
                .catch(function() {
                    appendAssistMsg('bot', 'Could not reach the server. Please try again.');
                });
        }

        function openPriceImportModal(modeOverride) {
            if (!actorHasPerm('manage_settings')) {
                showToast('Only the Owner can import price lists', 'error');
                return;
            }
            var old = document.getElementById('priceImportOverlay');
            if (old) old.remove();
            var startMode = (modeOverride === 'auto' || (!modeOverride && currentServiceType === 'auto')) ? 'auto' : 'laundry';
            var ov = document.createElement('div');
            ov.id = 'priceImportOverlay';
            ov.className = 'modal-overlay active';
            ov.onclick = function(e) { if (e.target === ov) ov.remove(); };
            ov.innerHTML =
                '<div class="modal-card" style="max-width:600px;">' +
                '<div class="modal-header"><h3>📥 Import Price List (Text, Photo, PDF, CSV)</h3>' +
                '<button type="button" class="modal-close" onclick="document.getElementById(\'priceImportOverlay\').remove()">×</button></div>' +
                '<div style="padding:16px 20px;max-height:78vh;overflow-y:auto;">' +
                '<div class="form-grid" style="margin-bottom:10px;">' +
                '<div class="form-group"><label>Target Mode</label><select id="piMode">' +
                '<option value="laundry"' + (startMode === 'laundry' ? ' selected' : '') + '>Laundry Price List</option>' +
                '<option value="auto"' + (startMode === 'auto' ? ' selected' : '') + '>Auto Wash &amp; Detailing Matrix</option>' +
                '</select></div>' +
                '<div class="form-group"><label>Upload Photo / PDF / CSV (optional)</label>' +
                '<input type="file" id="piFile" accept="image/*,.pdf,.csv,.txt" style="font-size:12px;" /></div>' +
                '</div>' +
                '<div class="form-group"><label>Or paste your price list here</label>' +
                '<textarea id="piText" rows="4" placeholder="Example (Laundry):&#10;Shirt - Wash &amp; Iron 1200, Dry Clean 1500, Iron 800&#10;Agbada 3500&#10;&#10;Example (Auto):&#10;Full Wash - Sedan 4000, SUV 5500, Truck 7000"></textarea></div>' +
                '<button type="button" id="piParseBtn" class="btn btn-primary" style="width:100%;margin:8px 0 12px;" onclick="runPriceListImport()">Extract Prices →</button>' +
                '<div id="piPreviewBox"></div>' +
                '</div></div>';
            document.body.appendChild(ov);
        }

        function runPriceListImport() {
            var mode = (document.getElementById('piMode') || {}).value || 'laundry';
            var textVal = String((document.getElementById('piText') || {}).value || '').trim();
            var fileInp = document.getElementById('piFile');
            var file = fileInp && fileInp.files && fileInp.files[0];
            var btn = document.getElementById('piParseBtn');
            var box = document.getElementById('piPreviewBox');

            if (!textVal && !file) {
                showToast('Paste your price list or choose a photo/PDF/CSV file', 'error');
                return;
            }

            if (btn) { btn.disabled = true; btn.textContent = 'Reading price list…'; }
            if (box) box.innerHTML = '<p style="color:var(--slate);font-size:13px;">Extracting items &amp; prices…</p>';

            var getPayload = function() {
                if (!file) return Promise.resolve({ mode: mode, text: textVal });
                if (file.type && file.type.indexOf('image/') === 0) {
                    return compressImageFile(file, 1400, 0.85).then(function(url) {
                        return { mode: mode, text: textVal, file_data_url: url, file_name: file.name };
                    });
                }
                return new Promise(function(resolve, reject) {
                    var r = new FileReader();
                    r.onerror = function() { reject(new Error('Could not read file')); };
                    r.onload = function(ev) { resolve({ mode: mode, text: textVal, file_data_url: ev.target.result, file_name: file.name }); };
                    r.readAsDataURL(file);
                });
            };

            getPayload()
                .then(function(payload) {
                    return fetch(API_URL + '/assistant/parse-price-list', {
                        method: 'POST',
                        headers: getHeaders(),
                        body: JSON.stringify(payload)
                    });
                })
                .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
                .then(function(res) {
                    if (!res.ok) throw new Error((res.d && res.d.error) || 'Could not parse price list');
                    window._importedPriceItems = res.d.items || [];
                    window._importedPriceMode = res.d.mode || mode;
                    if (!window._importedPriceItems.length) {
                        box.innerHTML = '<p style="color:var(--red);font-size:13px;">No items with prices were detected. Try formatting each item on its own line (e.g. <code>Shirt 1200</code>).</p>';
                        return;
                    }
                    var rowsHtml = window._importedPriceItems.map(function(it) {
                        var pTxt = Object.keys(it.prices || {}).map(function(k) {
                            return k.replace(/_/g, ' ') + ': ' + formatMoneyExact(it.prices[k]);
                        }).join(' · ');
                        return '<div class="ex-row"><div><strong>' + opsEsc(it.name) + '</strong>' +
                            (it.category ? ' <span style="color:var(--slate);">(' + opsEsc(it.category) + ')</span>' : '') +
                            '</div><div style="text-align:right;">' + opsEsc(pTxt) + '</div></div>';
                    }).join('');
                    box.innerHTML =
                        '<div style="margin-bottom:8px;font-size:13px;"><strong>Found ' + window._importedPriceItems.length + ' item(s)</strong> — review below, then apply to Settings:</div>' +
                        '<div style="max-height:220px;overflow-y:auto;border:1px solid var(--border);border-radius:10px;padding:8px 10px;margin-bottom:10px;">' + rowsHtml + '</div>' +
                        '<button type="button" class="btn btn-primary" style="width:100%;" onclick="applyImportedPrices()">Apply to ' + (window._importedPriceMode === 'auto' ? 'Auto' : 'Laundry') + ' Price List</button>';
                })
                .catch(function(err) {
                    if (box) box.innerHTML = '<p style="color:var(--red);font-size:13px;">' + opsEsc(err.message || 'Import failed') + '</p>';
                })
                .finally(function() {
                    if (btn) { btn.disabled = false; btn.textContent = 'Extract Prices →'; }
                });
        }

        function applyImportedPrices() {
            var items = window._importedPriceItems || [];
            var mode = window._importedPriceMode || 'laundry';
            if (!items.length) return;
            var ov = document.getElementById('priceImportOverlay');
            if (ov) ov.remove();

            if (typeof setServiceType === 'function' && currentServiceType !== mode) {
                setServiceType(mode);
            }
            switchTab('settings');
            setTimeout(function() {
                switchSettingsPanel('prices');
                if (mode === 'auto') {
                    loadAutoPriceListForm().then(function() {
                        var existing = {};
                        autoPlDraft.forEach(function(it) { existing[String(it.name || '').trim().toLowerCase()] = true; });
                        items.forEach(function(it) {
                            var k = String(it.name || '').trim().toLowerCase();
                            if (!existing[k]) { autoPlDraft.push(it); existing[k] = true; }
                        });
                        autoPlDirty = true;
                        autoPlRender();
                        showToast('Loaded ' + items.length + ' Auto service(s). Review and click Save Auto price list.', 'success');
                    });
                } else {
                    loadPriceListForm().then(function() {
                        var existing = {};
                        plDraft.forEach(function(it) { existing[String(it.name || '').trim().toLowerCase()] = true; });
                        items.forEach(function(it) {
                            var k = String(it.name || '').trim().toLowerCase();
                            if (!existing[k]) { plDraft.push(it); existing[k] = true; }
                        });
                        plDirty = true;
                        plRender();
                        showToast('Loaded ' + items.length + ' Laundry item(s). Review and click Save price list.', 'success');
                    });
                }
            }, 80);
        }


        // ─── FIRST-JOB FAST-START & CELEBRATION FLOW ───────────────────
        function updateFirstJobCard(jobs) {
            var card = document.getElementById('firstJobCard');
            if (!card) return;
            var hasAny = Array.isArray(jobs) && jobs.some(function(j) {
                return String((j && j.status) || '').toLowerCase() !== 'void';
            });
            var dismissed = false;
            try { dismissed = !!localStorage.getItem('cc_first_job_dismissed'); } catch (e) {}
            card.hidden = hasAny || dismissed;
            ['cleaning', 'laundry', 'auto'].forEach(function(m) {
                var btn = document.getElementById('fjMode-' + m);
                if (btn) btn.classList.toggle('active', currentServiceType === m);
            });
        }

        function dismissFirstJobCard() {
            try { localStorage.setItem('cc_first_job_dismissed', '1'); } catch (e) {}
            var card = document.getElementById('firstJobCard');
            if (card) card.hidden = true;
        }

        function seedStarterPricesIfEmpty(mode) {
            if (!actorHasPerm('manage_settings')) return Promise.resolve();
            if (mode === 'auto') {
                return loadAutoPriceList().then(function(data) {
                    if (data && Array.isArray(data.items) && data.items.length > 0) return;
                    var starter = (data && data.starter && data.starter.length) ? data.starter : [
                        { id: 'auto_basic_wash', name: 'Basic Wash', prices: { sedan: 2500, suv: 3500, truck: 4500, van_bus: 5000, bike: 1000 } },
                        { id: 'auto_full_wash', name: 'Full Wash', prices: { sedan: 4000, suv: 5500, truck: 7000, van_bus: 8000, bike: 1500 } },
                        { id: 'auto_interior_detail', name: 'Interior Detail', prices: { sedan: 12000, suv: 16000, truck: 18000, van_bus: 22000 } },
                        { id: 'auto_engine_wash', name: 'Engine Wash', prices: { sedan: 3500, suv: 4500, truck: 5500, van_bus: 6000 } }
                    ];
                    return fetch(API_URL + '/auto-price-list', {
                        method: 'PUT',
                        headers: getHeaders(),
                        body: JSON.stringify({ items: starter })
                    }).then(function(r) { return r.ok ? r.json() : null; }).then(function(saved) {
                        if (saved && saved.items) { autoPriceList.items = saved.items; autoPriceList.loaded = true; }
                    }).catch(function() {});
                });
            }
            if (mode === 'laundry') {
                return loadPriceList().then(function() {
                    if (priceList && Array.isArray(priceList.items) && priceList.items.length > 0) return;
                    var starter = [
                        { id: 'st_shirt', name: 'Shirt', category: 'Tops', prices: { wash_fold: 600, wash_iron: 1000, dry_cleaning: 1500, iron_only: 500 } },
                        { id: 'st_trouser', name: 'Trouser / Jeans', category: 'Bottoms', prices: { wash_fold: 700, wash_iron: 1200, dry_cleaning: 1500, iron_only: 600 } },
                        { id: 'st_native', name: 'Native / Kaftan', category: 'Native wear', prices: { wash_iron: 2000, dry_cleaning: 2500, iron_only: 1000 } },
                        { id: 'st_agbada', name: 'Agbada (Complete)', category: 'Native wear', prices: { dry_cleaning: 4000, wash_iron: 3500 } },
                        { id: 'st_duvet', name: 'Duvet', category: 'Home & bedding', prices: { wash_fold: 3500, dry_cleaning: 4500 } },
                        { id: 'st_suit', name: 'Suit (2-piece)', category: 'Suits & formal', prices: { dry_cleaning: 3500, iron_only: 1500 } }
                    ];
                    return fetch(API_URL + '/price-list', {
                        method: 'PUT',
                        headers: getHeaders(),
                        body: JSON.stringify(starter)
                    }).then(function(r) { return r.ok ? r.json() : null; }).then(function(saved) {
                        if (saved && saved.items) { priceList.items = saved.items; priceList.persisted = true; }
                    }).catch(function() {});
                });
            }
            return Promise.resolve();
        }

        function selectFirstJobMode(mode) {
            if (typeof setServiceType === 'function') setServiceType(mode);
            ['cleaning', 'laundry', 'auto'].forEach(function(m) {
                var btn = document.getElementById('fjMode-' + m);
                if (btn) btn.classList.toggle('active', m === mode);
            });
            seedStarterPricesIfEmpty(mode);
        }

        function startFirstJobFlow() {
            var mode = currentServiceType || 'cleaning';
            seedStarterPricesIfEmpty(mode).then(function() {
                openModal('job');
            });
        }

        function showFirstJobCelebration(job) {
            var old = document.getElementById('firstJobCelebrateOverlay');
            if (old) old.remove();
            var jid = escJsAttr(job.id);
            var mode = getJobMode(job);
            var ov = document.createElement('div');
            ov.id = 'firstJobCelebrateOverlay';
            ov.className = 'modal-overlay active';
            ov.onclick = function(e) { if (e.target === ov) ov.remove(); };
            ov.innerHTML =
                '<div class="modal-card" style="max-width:460px;">' +
                '<div class="modal-header"><h3>🎉 First Job Logged!</h3>' +
                '<button type="button" class="modal-close" onclick="document.getElementById(\'firstJobCelebrateOverlay\').remove()">×</button></div>' +
                '<div style="padding:18px 20px;">' +
                '<p style="margin:0 0 12px;font-size:14px;color:var(--ink-soft);line-height:1.5;">' +
                '<strong>' + opsEsc(job.client || 'Customer') + '</strong> · ' + formatMoneyExact(job.amount || 0) +
                (job.order_number ? ' · <code>' + opsEsc(job.order_number) + '</code>' : '') +
                (job.pickup_code ? '<br>Pickup code: <span class="pickup-chip">🔑 ' + opsEsc(job.pickup_code) + '</span>' : '') +
                '</p>' +
                '<div style="display:grid;gap:8px;margin-bottom:16px;">' +
                '<button type="button" class="btn btn-whatsapp" style="width:100%;justify-content:center;" onclick="document.getElementById(\'firstJobCelebrateOverlay\').remove();shareJobReceipt(\'' + jid + '\')">💬 Send Receipt on WhatsApp</button>' +
                '<button type="button" class="btn btn-primary" style="width:100%;justify-content:center;" onclick="document.getElementById(\'firstJobCelebrateOverlay\').remove();' + (mode === 'laundry' ? 'printGarmentTags' : 'printJobReceipt') + '(\'' + jid + '\')">' + (mode === 'laundry' ? '🏷️ View QR Garment Tags' : '🖨️ Preview Printable Receipt') + '</button>' +
                '</div>' +
                '<div style="border-top:1px solid var(--border);padding-top:12px;font-size:12px;color:var(--slate);display:flex;flex-direction:column;gap:6px;">' +
                '<strong style="color:var(--ink);">Recommended next steps:</strong>' +
                '<button type="button" class="btn btn-outline btn-sm" style="justify-content:flex-start;" onclick="document.getElementById(\'firstJobCelebrateOverlay\').remove();openPriceImportModal()">📥 Import your real price list (text, photo or PDF)</button>' +
                '<button type="button" class="btn btn-outline btn-sm" style="justify-content:flex-start;" onclick="document.getElementById(\'firstJobCelebrateOverlay\').remove();switchTab(\'settings\');setTimeout(function(){switchSettingsPanel(\'orders\');},60);">🔐 Set your Owner PIN to protect cash &amp; voids</button>' +
                '</div></div></div>';
            document.body.appendChild(ov);
        }

        /* ─── Cleaning Job Tool Checklist & Return Check ─────────────────── */
        var CLEANING_TOOL_PRESETS = {
            deep: {
                label: 'Deep Clean',
                items: [
                    { name: 'Vacuum cleaner', qty: 1 },
                    { name: 'Mop & bucket', qty: 1 },
                    { name: 'Extension cord', qty: 1 },
                    { name: 'Microfiber cloths', qty: 4 },
                    { name: 'Scrub brushes', qty: 2 },
                    { name: 'Window squeegee', qty: 1 },
                    { name: 'Chemical caddy', qty: 1 }
                ]
            },
            postcon: {
                label: 'Post-Construction',
                items: [
                    { name: 'Industrial vacuum', qty: 1 },
                    { name: 'Floor / paint scraper', qty: 2 },
                    { name: 'Heavy-duty broom', qty: 1 },
                    { name: 'Mop & bucket', qty: 2 },
                    { name: 'Extension cord', qty: 1 },
                    { name: 'Step ladder', qty: 1 },
                    { name: 'Microfiber cloths', qty: 6 }
                ]
            },
            upholstery: {
                label: 'Upholstery / Carpet',
                items: [
                    { name: 'Extraction machine', qty: 1 },
                    { name: 'Upholstery brush', qty: 2 },
                    { name: 'Extension cord', qty: 1 },
                    { name: 'Microfiber towels', qty: 4 },
                    { name: 'Spray bottles', qty: 2 }
                ]
            },
            fumigation: {
                label: 'Fumigation',
                items: [
                    { name: 'Knapsack sprayer', qty: 1 },
                    { name: 'Fogging machine', qty: 1 },
                    { name: 'Safety goggles & mask', qty: 2 },
                    { name: 'Extension cord', qty: 1 },
                    { name: 'Measuring cup', qty: 1 }
                ]
            }
        };

        function getSavedCustomToolKit() {
            try {
                var raw = localStorage.getItem('cc_custom_tool_kit');
                var parsed = raw ? JSON.parse(raw) : [];
                return Array.isArray(parsed) ? parsed : [];
            } catch (e) { return []; }
        }

        function saveCurrentToolsAsCustomKit() {
            var list = Array.isArray(window._jobToolChecklist) ? window._jobToolChecklist : [];
            if (!list.length) {
                showToast('Add at least one tool first to save your kit', 'error');
                return;
            }
            var compact = list.map(function(it) { return { name: it.name, qty: Number(it.qty) || 1 }; });
            try { localStorage.setItem('cc_custom_tool_kit', JSON.stringify(compact)); } catch (e) {}
            showToast('Saved as your custom kit (' + compact.length + ' tools)', 'success');
            renderJobToolChecklistEditor();
        }

        function applyToolPreset(presetKey) {
            var source = presetKey === 'custom'
                ? getSavedCustomToolKit()
                : ((CLEANING_TOOL_PRESETS[presetKey] && CLEANING_TOOL_PRESETS[presetKey].items) || []);
            if (!source.length) return;
            if (!Array.isArray(window._jobToolChecklist)) window._jobToolChecklist = [];
            source.forEach(function(item) {
                var exists = window._jobToolChecklist.some(function(x) {
                    return String(x.name || '').toLowerCase() === String(item.name || '').toLowerCase();
                });
                if (!exists) {
                    window._jobToolChecklist.push({
                        id: 't_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
                        name: item.name,
                        qty: Number(item.qty) || 1,
                        packed: true,
                        returned: false,
                        missing: false,
                        note: ''
                    });
                }
            });
            renderJobToolChecklistEditor();
        }

        function addToolChecklistItem(nameOverride, qtyOverride) {
            var nameEl = document.getElementById('jToolNameIn');
            var qtyEl = document.getElementById('jToolQtyIn');
            var name = String(nameOverride != null ? nameOverride : (nameEl ? nameEl.value : '')).trim();
            var qty = parseInt(qtyOverride != null ? qtyOverride : (qtyEl ? qtyEl.value : '1'), 10);
            if (!qty || qty < 1) qty = 1;
            if (!name) return;
            if (!Array.isArray(window._jobToolChecklist)) window._jobToolChecklist = [];
            window._jobToolChecklist.push({
                id: 't_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
                name: name.slice(0, 80),
                qty: Math.min(99, qty),
                packed: true,
                returned: false,
                missing: false,
                note: ''
            });
            if (nameEl && nameOverride == null) nameEl.value = '';
            if (qtyEl && qtyOverride == null) qtyEl.value = '1';
            renderJobToolChecklistEditor();
        }

        function addToolFromInventorySelect(sel) {
            if (!sel || !sel.value) return;
            addToolChecklistItem(sel.value, 1);
            sel.value = '';
        }

        function removeToolChecklistItem(idx) {
            if (!Array.isArray(window._jobToolChecklist)) return;
            window._jobToolChecklist.splice(idx, 1);
            renderJobToolChecklistEditor();
        }

        function toggleToolPacked(idx) {
            if (!Array.isArray(window._jobToolChecklist) || !window._jobToolChecklist[idx]) return;
            window._jobToolChecklist[idx].packed = !window._jobToolChecklist[idx].packed;
            renderJobToolChecklistEditor();
        }

        function renderJobToolChecklistEditor() {
            var box = document.getElementById('jToolsBox');
            var sum = document.getElementById('jToolsSummary');
            var list = Array.isArray(window._jobToolChecklist) ? window._jobToolChecklist : [];
            if (sum) {
                sum.textContent = list.length ? (list.length + ' tool' + (list.length === 1 ? '' : 's') + ' packed') : 'Optional';
            }
            if (!box) return;

            var customKit = getSavedCustomToolKit();
            var invItems = (typeof inventoryData !== 'undefined' && Array.isArray(inventoryData)) ? inventoryData : [];
            var invOpts = '<option value="">+ Pick from Inventory…</option>' + invItems.map(function(it) {
                var nm = it.name || it.item || '';
                return nm ? ('<option value="' + opsEsc(nm) + '">' + opsEsc(nm) + '</option>') : '';
            }).join('');

            var presetsHtml = '<div class="tool-preset-row">' +
                (customKit.length ? '<button type="button" class="tool-preset-btn" onclick="applyToolPreset(\'custom\')">⭐ My Saved Kit (' + customKit.length + ')</button>' : '') +
                Object.keys(CLEANING_TOOL_PRESETS).map(function(k) {
                    return '<button type="button" class="tool-preset-btn" onclick="applyToolPreset(\'' + k + '\')">+ ' + CLEANING_TOOL_PRESETS[k].label + '</button>';
                }).join('') +
                '</div>';

            var addBarHtml = '<div class="tool-add-bar">' +
                '<input type="text" id="jToolNameIn" placeholder="Add tool (e.g. Extension cord)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();addToolChecklistItem();}" />' +
                '<input type="number" id="jToolQtyIn" class="tool-qty-in" min="1" max="99" value="1" title="Quantity" />' +
                '<button type="button" class="btn btn-outline btn-sm" onclick="addToolChecklistItem()">+ Add</button>' +
                '</div>' +
                (invItems.length ? '<div class="tool-add-bar"><select onchange="addToolFromInventorySelect(this)">' + invOpts + '</select></div>' : '');

            var listHtml = list.length
                ? '<div class="tool-list">' + list.map(function(it, idx) {
                    return '<div class="tool-row">' +
                        '<label class="tool-row-left" style="cursor:pointer;">' +
                        '<input type="checkbox"' + (it.packed !== false ? ' checked' : '') + ' onchange="toggleToolPacked(' + idx + ')" />' +
                        '<strong>' + opsEsc(it.name) + '</strong>' +
                        '<span class="tool-row-qty">×' + (Number(it.qty) || 1) + '</span>' +
                        '</label>' +
                        '<button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px;min-height:28px;" onclick="removeToolChecklistItem(' + idx + ')">×</button>' +
                        '</div>';
                }).join('') + '</div>' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<span style="font-size:11.5px;color:var(--slate);">You\'ll get a quick return check when completing this job.</span>' +
                '<button type="button" class="tool-preset-btn" onclick="saveCurrentToolsAsCustomKit()">💾 Save as my kit</button>' +
                '</div>'
                : '<p style="margin:0;font-size:12px;color:var(--slate);">Tap a starter kit above or add tools to track. CleanCrew will remind your team to verify every tool before leaving the job.</p>';

            box.innerHTML = presetsHtml + addBarHtml + listHtml;
        }

        function jobToolBadgeHtml(j) {
            var tools = j && Array.isArray(j.tool_checklist) ? j.tool_checklist : [];
            if (!tools.length) return '';
            var missing = tools.filter(function(it) { return it && it.missing && !it.returned; }).length;
            if (missing > 0) {
                return '<span class="tool-pill missing" title="Unreturned cleaning tools">⚠️ ' + missing + ' tool' + (missing === 1 ? '' : 's') + ' missing</span>';
            }
            var returned = tools.filter(function(it) { return it && it.returned; }).length;
            if (returned === tools.length) {
                return '<span class="tool-pill returned" title="All tools returned">🧰 All returned</span>';
            }
            return '<span class="tool-pill packed" title="Tools packed for this job">🧰 ' + tools.length + ' tool' + (tools.length === 1 ? '' : 's') + '</span>';
        }

        function buildJobToolChecklistDetailHtml(j) {
            var mode = typeof getJobMode === 'function' ? getJobMode(j) : currentServiceType;
            var tools = j && Array.isArray(j.tool_checklist) ? j.tool_checklist : [];
            if (mode !== 'cleaning' && !tools.length) return '';
            if (!tools.length) {
                return '<div class="full"><div class="job-detail-label">Tools &amp; Kit</div>' +
                    '<div class="tool-detail-box" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
                    '<span style="font-size:12.5px;color:var(--slate);">No tools listed for this job yet.</span>' +
                    '<button type="button" class="btn btn-outline btn-sm" onclick="finishDraftJob(\'' + escJsAttr(j.id) + '\')">+ Add tools</button>' +
                    '</div></div>';
            }
            var missing = tools.filter(function(it) { return it && it.missing && !it.returned; });
            var returnedCount = tools.filter(function(it) { return it && it.returned; }).length;
            var rows = tools.map(function(it) {
                var badge = it.returned
                    ? '<span class="tool-pill returned">✓ Returned</span>'
                    : (it.missing ? '<span class="tool-pill missing">⚠️ Missing</span>' : '<span class="tool-pill packed">Packed</span>');
                var note = it.note ? '<div style="font-size:11.5px;color:var(--slate);margin-top:2px;">Note: ' + opsEsc(it.note) + '</div>' : '';
                return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--border);">' +
                    '<div><strong style="font-size:13px;">' + opsEsc(it.name) + '</strong> <span style="font-size:12px;color:var(--slate);">×' + (Number(it.qty) || 1) + '</span>' + note + '</div>' +
                    badge + '</div>';
            }).join('');

            var waBtn = (missing.length && j.phone)
                ? '<button type="button" class="btn btn-whatsapp btn-sm" onclick="sendMissingToolsWhatsApp(\'' + escJsAttr(j.id) + '\')">💬 Message client about missing tool' + (missing.length === 1 ? '' : 's') + '</button>'
                : '';

            return '<div class="full"><div class="job-detail-label">Tools &amp; Kit (' + returnedCount + '/' + tools.length + ' returned)</div>' +
                '<div class="tool-detail-box' + (missing.length ? ' has-missing' : '') + '">' +
                rows +
                '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">' +
                '<button type="button" class="btn btn-primary btn-sm" onclick="openToolReturnCheckModal(\'' + escJsAttr(j.id) + '\', false)">🧰 Check / Update tools</button>' +
                waBtn +
                '</div></div></div>';
        }

        function sendMissingToolsWhatsApp(jobId) {
            var j = typeof findJobById === 'function' ? findJobById(jobId) : null;
            if (!j) return;
            var tools = Array.isArray(j.tool_checklist) ? j.tool_checklist : [];
            var missing = tools.filter(function(it) { return it && it.missing && !it.returned; });
            var names = missing.map(function(it) { return (Number(it.qty) > 1 ? it.qty + '× ' : '') + it.name; }).join(', ');
            var msg = 'Hello ' + (j.client || 'there') + ', thank you for having our cleaning team today! Our crew may have accidentally left our ' +
                (names || 'cleaning tool') + ' on site. Please let us know if you spot it so we can arrange pickup. Thank you!';
            var phone = String(j.phone || '').replace(/[^\d]/g, '');
            if (phone.indexOf('0') === 0 && phone.length === 11) phone = '234' + phone.slice(1);
            if (!phone) {
                showToast('No phone number saved for this client', 'error');
                return;
            }
            window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
        }

        function openToolReturnCheckModal(jobId, completeOnSave) {
            var j = typeof findJobById === 'function' ? findJobById(jobId) : null;
            if (!j) return;
            var old = document.getElementById('toolReturnOverlay');
            if (old) old.remove();

            var draft = (Array.isArray(j.tool_checklist) ? j.tool_checklist : []).map(function(it) {
                return {
                    id: it.id || ('t_' + Math.random().toString(36).slice(2, 7)),
                    name: it.name || 'Tool',
                    qty: Number(it.qty) || 1,
                    packed: it.packed !== false,
                    returned: !!it.returned,
                    missing: !it.returned && !!it.missing,
                    note: it.note || ''
                };
            });
            window._toolReturnDraft = draft;
            window._toolReturnJobId = jobId;
            window._toolReturnComplete = !!completeOnSave;

            var ov = document.createElement('div');
            ov.id = 'toolReturnOverlay';
            ov.className = 'modal-overlay active';
            ov.onclick = function(e) { if (e.target === ov) ov.remove(); };
            ov.innerHTML =
                '<div class="modal-card" style="max-width:520px;">' +
                '<div class="modal-header"><h3>🧰 Tool Return Check</h3>' +
                '<button type="button" class="modal-close" onclick="document.getElementById(\'toolReturnOverlay\').remove()">×</button></div>' +
                '<div style="padding:16px 20px;max-height:78vh;overflow-y:auto;">' +
                '<p style="margin:0 0 12px;font-size:13.5px;color:var(--ink-soft);">' +
                'Before leaving <strong>' + opsEsc(j.client || 'this site') + '</strong>, confirm every tool is back in the bag or vehicle.</p>' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">' +
                '<span id="toolReturnCount" style="font-size:12.5px;font-weight:700;color:var(--slate);"></span>' +
                '<button type="button" class="btn btn-success btn-sm" onclick="markAllToolsReturned()">✓ Check all returned</button>' +
                '</div>' +
                '<div id="toolReturnList" style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;"></div>' +
                '<div style="display:flex;flex-direction:column;gap:8px;">' +
                '<button type="button" id="toolReturnSaveBtn" class="btn btn-primary" style="width:100%;justify-content:center;" onclick="saveToolReturnCheck()">' +
                (completeOnSave ? 'Save &amp; Complete Job' : 'Save Tool Check') + '</button>' +
                (completeOnSave
                    ? '<button type="button" class="btn btn-outline btn-sm" style="width:100%;justify-content:center;" onclick="document.getElementById(\'toolReturnOverlay\').remove();updateJobStatus(\'' + escJsAttr(jobId) + '\',\'completed\',{skipToolCheck:true});">Skip check &amp; complete anyway</button>'
                    : '') +
                '</div></div></div>';
            document.body.appendChild(ov);
            renderToolReturnRows();
        }

        function setToolReturnState(idx, state) {
            var draft = window._toolReturnDraft || [];
            if (!draft[idx]) return;
            if (state === 'returned') {
                draft[idx].returned = !draft[idx].returned;
                if (draft[idx].returned) draft[idx].missing = false;
            } else if (state === 'missing') {
                draft[idx].missing = !draft[idx].missing;
                if (draft[idx].missing) draft[idx].returned = false;
            }
            renderToolReturnRows();
        }

        function updateToolReturnNote(idx, val) {
            var draft = window._toolReturnDraft || [];
            if (draft[idx]) draft[idx].note = String(val || '').slice(0, 160);
        }

        function markAllToolsReturned() {
            (window._toolReturnDraft || []).forEach(function(it) {
                it.returned = true;
                it.missing = false;
            });
            renderToolReturnRows();
        }

        function renderToolReturnRows() {
            var listEl = document.getElementById('toolReturnList');
            var countEl = document.getElementById('toolReturnCount');
            var draft = window._toolReturnDraft || [];
            var ret = draft.filter(function(it) { return it.returned; }).length;
            var mis = draft.filter(function(it) { return it.missing; }).length;
            if (countEl) {
                countEl.textContent = ret + '/' + draft.length + ' returned' + (mis ? (' · ' + mis + ' missing') : '');
            }
            if (!listEl) return;
            listEl.innerHTML = draft.map(function(it, idx) {
                var cls = it.returned ? ' is-returned' : (it.missing ? ' is-missing' : '');
                return '<div class="tool-return-row' + cls + '">' +
                    '<div class="tool-return-top">' +
                    '<div><strong style="font-size:13.5px;">' + opsEsc(it.name) + '</strong> <span class="tool-row-qty">×' + (Number(it.qty) || 1) + '</span></div>' +
                    '<div class="tool-return-btns">' +
                    '<button type="button" class="tool-toggle ret' + (it.returned ? ' active' : '') + '" onclick="setToolReturnState(' + idx + ',\'returned\')">✓ Returned</button>' +
                    '<button type="button" class="tool-toggle mis' + (it.missing ? ' active' : '') + '" onclick="setToolReturnState(' + idx + ',\'missing\')">⚠️ Missing</button>' +
                    '</div></div>' +
                    (it.missing
                        ? '<input type="text" value="' + opsEsc(it.note || '') + '" placeholder="Where was it last seen? (e.g. Master bedroom)" oninput="updateToolReturnNote(' + idx + ', this.value)" style="width:100%;padding:6px 9px;border:1px solid #FCA5A5;border-radius:8px;font-size:12.5px;background:var(--white);color:var(--ink);" />'
                        : '') +
                    '</div>';
            }).join('');
        }

        function saveToolReturnCheck() {
            var jobId = window._toolReturnJobId;
            var draft = window._toolReturnDraft || [];
            var completeOnSave = !!window._toolReturnComplete;
            var btn = document.getElementById('toolReturnSaveBtn');
            if (!jobId) return;
            if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }

            var patch = { tool_checklist: draft };
            if (completeOnSave) patch.status = 'completed';

            updateJob(jobId, patch)
                .then(function() {
                    var ov = document.getElementById('toolReturnOverlay');
                    if (ov) ov.remove();
                    var missingCount = draft.filter(function(it) { return it.missing && !it.returned; }).length;
                    if (missingCount > 0) {
                        showToast('Saved — ⚠️ ' + missingCount + ' tool' + (missingCount === 1 ? '' : 's') + ' flagged missing', 'error');
                    } else {
                        showToast(completeOnSave ? 'All tools verified & job completed!' : 'Tool checklist updated!', 'success');
                    }
                    return getJobs().then(function(jobs) {
                        jobsData = jobs || [];
                        renderAll();
                        var detailOv = document.getElementById('jobDetailOverlay');
                        if ((detailOv && detailOv.classList.contains('active')) || missingCount > 0) {
                            openJobDetail(jobId);
                        }
                    });
                })
                .catch(function(e) {
                    if (btn) { btn.disabled = false; btn.textContent = completeOnSave ? 'Save & Complete Job' : 'Save Tool Check'; }
                    showToast((e && e.message) || 'Could not save tool checklist', 'error');
                });
        }

        /* ─── Web Push Notifications ────────────────────────────────────── */
        function urlBase64ToUint8Array(base64String) {
            var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
            var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
            var rawData = window.atob(base64);
            var out = new Uint8Array(rawData.length);
            for (var i = 0; i < rawData.length; ++i) out[i] = rawData.charCodeAt(i);
            return out;
        }

        function refreshPushUI() {
            var statusEl = document.getElementById('pushStatusText');
            var enBtn = document.getElementById('pushEnableBtn');
            var testBtn = document.getElementById('pushTestBtn');
            var disBtn = document.getElementById('pushDisableBtn');
            if (!statusEl) return;

            if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
                statusEl.textContent = 'Push notifications are not supported on this browser (on iPhone, add CleanCrew to your Home Screen first).';
                if (enBtn) enBtn.style.display = 'none';
                if (testBtn) testBtn.style.display = 'none';
                if (disBtn) disBtn.style.display = 'none';
                return;
            }

            if (Notification.permission === 'denied') {
                statusEl.textContent = 'Notifications are blocked in your browser settings. Allow notifications for cleancrewapp.com to enable alerts.';
                if (enBtn) enBtn.style.display = 'none';
                if (testBtn) testBtn.style.display = 'none';
                if (disBtn) disBtn.style.display = 'none';
                return;
            }

            Promise.all([
                navigator.serviceWorker.ready.then(function(reg) { return reg.pushManager.getSubscription(); }).catch(function() { return null; }),
                apiFetch('/push/status').then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; })
            ]).then(function(res) {
                var sub = res[0];
                var srv = res[1];
                if (srv && !srv.configured) {
                    statusEl.textContent = 'Push keys are not configured on the server yet.';
                    if (enBtn) enBtn.disabled = true;
                    return;
                }
                if (enBtn) enBtn.disabled = false;
                if (sub) {
                    statusEl.innerHTML = '<strong style="color:var(--green);">✓ Enabled on this device</strong>' + (srv && srv.count > 1 ? (' (' + srv.count + ' devices active)') : '');
                    if (enBtn) enBtn.style.display = 'none';
                    if (testBtn) testBtn.style.display = 'inline-flex';
                    if (disBtn) disBtn.style.display = 'inline-flex';
                } else {
                    statusEl.textContent = 'Not enabled on this device yet.';
                    if (enBtn) enBtn.style.display = 'inline-flex';
                    if (testBtn) testBtn.style.display = 'none';
                    if (disBtn) disBtn.style.display = 'none';
                }
            });
        }

        function enablePushNotifications() {
            var enBtn = document.getElementById('pushEnableBtn');
            if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
                showToast('Push notifications are not supported on this browser', 'error');
                return;
            }
            if (enBtn) { enBtn.disabled = true; enBtn.textContent = 'Enabling…'; }

            Notification.requestPermission().then(function(perm) {
                if (perm !== 'granted') {
                    throw new Error('Permission not granted');
                }
                return apiFetch('/push/vapid-key').then(function(r) { return r.json(); });
            }).then(function(cfg) {
                if (!cfg || !cfg.configured || !cfg.publicKey) {
                    throw new Error('Server VAPID keys not configured yet');
                }
                return navigator.serviceWorker.ready.then(function(reg) {
                    return reg.pushManager.subscribe({
                        userVisibleOnly: true,
                        applicationServerKey: urlBase64ToUint8Array(cfg.publicKey)
                    });
                });
            }).then(function(sub) {
                return apiFetch('/push/subscribe', {
                    method: 'POST',
                    body: JSON.stringify({ subscription: sub.toJSON ? sub.toJSON() : sub })
                }).then(function(r) {
                    if (!r.ok) return parseApiError(r);
                    return r.json();
                });
            }).then(function() {
                showToast('Push notifications enabled!', 'success');
                if (enBtn) { enBtn.disabled = false; enBtn.textContent = 'Enable notifications'; }
                refreshPushUI();
            }).catch(function(e) {
                if (enBtn) { enBtn.disabled = false; enBtn.textContent = 'Enable notifications'; }
                showToast((e && e.message) || 'Could not enable notifications', 'error');
                refreshPushUI();
            });
        }

        function disablePushNotifications() {
            if (!('serviceWorker' in navigator)) return;
            navigator.serviceWorker.ready.then(function(reg) {
                return reg.pushManager.getSubscription();
            }).then(function(sub) {
                if (!sub) return null;
                var ep = sub.endpoint;
                return sub.unsubscribe().then(function() {
                    return apiFetch('/push/unsubscribe', {
                        method: 'POST',
                        body: JSON.stringify({ endpoint: ep })
                    });
                });
            }).then(function() {
                showToast('Notifications disabled on this device', 'success');
                refreshPushUI();
            }).catch(function(e) {
                showToast((e && e.message) || 'Could not disable notifications', 'error');
            });
        }

        function sendTestPushNotification() {
            apiFetch('/push/test', { method: 'POST', body: '{}' })
                .then(function(r) {
                    if (!r.ok) return parseApiError(r);
                    return r.json();
                })
                .then(function(d) {
                    if (d && d.sent > 0) showToast('Test alert sent! Check your notifications.', 'success');
                    else showToast('No active device subscription found — try re-enabling.', 'error');
                })
                .catch(function(e) {
                    showToast((e && e.message) || 'Could not send test alert', 'error');
                });
        }
