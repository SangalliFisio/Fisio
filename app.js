        // ==========================================
        // COSTANTI, STATO, STORAGE E CLOUD SYNC
        // ==========================================
        const RATE_DEFAULTS = { ambulatorio: 14, domiciliari: 26, privati: 50 };

        // Tariffa valida in una certa data: le tariffe passate restano "congelate"


        const STORAGE_KEYS = {
            dailyLogs: 'fisioconto_daily_logs_v2',
            patients: 'fisioconto_patients_v2',
            payments: 'fisioconto_payments_v2',
            meta: 'fisioconto_meta_v1',
            cloudUrl: 'fisioconto_cloud_url_v1',
            deviceId: 'fisioconto_device_id_v1',
            settings: 'fisioconto_settings_v1',
            cashPatients: 'fisioconto_cash_patients_v1',
            cashPayments: 'fisioconto_cash_payments_v1'
        };

        const DEFAULT_PATIENTS = [
            'Paziente 1',
            'Paziente 2',
            'Paziente 3',
            'Paziente 4',
            'Paziente 5'
        ];

        const state = {
            selectedDate: getTodayISO(),
            dailyLogs: {},
            patients: [...DEFAULT_PATIENTS],
            selectedPrivatePatient: DEFAULT_PATIENTS[0],
            patientsArchive: [],       // Privati rimossi dal menu (riaggiungibili dall'archivio)
            domPatients: {},           // pazienti di RSA aperta e ADI: { 'domiciliari:rsa': [ {id, name, via, paese, sedute} ] }
            cashPatients: [],          // Privati Cash: [{ id, name, deleted, rates: [{ from, rate }] }]
            selectedCashPatient: '',
            cashPayments: [],          // incassi Privati Cash registrati a mano: [{ id, patientId, amount, date, note }]
            payments: [],
            theme: 'light',
            font: 'tecnico',
            categories: null,
            rateHistory: null,
            categoryFilter: 'Tutti',
            updatedAt: null,
            deviceId: '',
            cloudUrl: '',
            cloudStatus: 'Cloud non configurato' // 'Cloud non configurato' | 'Sincronizzato' | 'Salvataggio in corso...' | 'Offline / Errore sync'
        };

        let cloudDebounceTimer = null;

        function getTodayISO() {
            const now = new Date();
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        }

        function ensureDeviceId() {
            try {
                let id = localStorage.getItem(STORAGE_KEYS.deviceId);
                if (!id) {
                    id = 'dev_' + Math.random().toString(36).slice(2, 10);
                    localStorage.setItem(STORAGE_KEYS.deviceId, id);
                }
                state.deviceId = id;
            } catch (e) {
                state.deviceId = 'dev_local';
            }
        }

        function setCloudStatus(statusLabel) {
            state.cloudStatus = statusLabel;
            const pill = document.getElementById('cloud-status-pill');
            const dot = document.getElementById('cloud-status-dot');
            const txt = document.getElementById('cloud-status-text');
            const modalLabel = document.getElementById('modal-cloud-status-label');
            const modalUpdated = document.getElementById('modal-local-updated-at');
            const modalDevice = document.getElementById('modal-device-id');

            if (txt) txt.textContent = statusLabel;
            if (modalLabel) modalLabel.textContent = statusLabel;
            if (modalUpdated) {
                modalUpdated.textContent = state.updatedAt
                    ? new Date(state.updatedAt).toLocaleString('it-IT')
                    : '—';
            }
            if (modalDevice) modalDevice.textContent = state.deviceId || '—';

            if (!pill || !dot) return;

            if (statusLabel === 'Sincronizzato') {
                pill.className = 'mx-auto sm:mx-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold transition-colors cursor-pointer shrink-0';
                dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
            } else if (statusLabel === 'Salvataggio in corso...') {
                pill.className = 'mx-auto sm:mx-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold transition-colors cursor-pointer shrink-0';
                dot.className = 'w-2 h-2 rounded-full bg-amber-500 animate-pulse';
            } else if (statusLabel === 'Offline / Errore sync') {
                pill.className = 'mx-auto sm:mx-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold transition-colors cursor-pointer shrink-0';
                dot.className = 'w-2 h-2 rounded-full bg-rose-500';
            } else {
                pill.className = 'mx-auto sm:mx-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-slate-200 bg-slate-100 text-slate-600 text-xs font-semibold transition-colors cursor-pointer shrink-0';
                dot.className = 'w-2 h-2 rounded-full bg-slate-400';
            }
        }

        function buildAppDataSnapshot() {
            return {
                dailyLogs: state.dailyLogs,
                patients: state.patients,
                selectedPrivatePatient: state.selectedPrivatePatient,
                cashPatients: state.cashPatients,
                cashPayments: state.cashPayments,
                selectedCashPatient: state.selectedCashPatient,
                payments: state.payments,
                settings: getSettingsObj()
            };
        }

        function applyDataSnapshot(dataObj, timestampISO) {
            if (!dataObj || typeof dataObj !== 'object') return;
            if (dataObj.dailyLogs && typeof dataObj.dailyLogs === 'object') {
                state.dailyLogs = dataObj.dailyLogs;
            }
            if (Array.isArray(dataObj.patients) && dataObj.patients.length > 0) {
                state.patients = dataObj.patients;
                if (dataObj.selectedPrivatePatient && state.patients.includes(dataObj.selectedPrivatePatient)) {
                    state.selectedPrivatePatient = dataObj.selectedPrivatePatient;
                } else {
                    state.selectedPrivatePatient = state.patients[0];
                }
            }
            if (Array.isArray(dataObj.cashPatients)) {
                state.cashPatients = sanitizeCashPatients(dataObj.cashPatients);
                if (dataObj.selectedCashPatient) state.selectedCashPatient = dataObj.selectedCashPatient;
            }
            if (Array.isArray(dataObj.cashPayments)) {
                state.cashPayments = sanitizeCashPayments(dataObj.cashPayments);
            }
            if (Array.isArray(dataObj.payments)) {
                state.payments = dataObj.payments;
            }
            applySettingsObj(dataObj.settings, false);
            migrateData();
            if (timestampISO) {
                state.updatedAt = timestampISO;
            }

            try {
                localStorage.setItem(STORAGE_KEYS.dailyLogs, JSON.stringify(state.dailyLogs));
                localStorage.setItem(STORAGE_KEYS.patients, JSON.stringify(state.patients));
                localStorage.setItem(STORAGE_KEYS.payments, JSON.stringify(state.payments));
                localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(getSettingsObj(true)));
                localStorage.setItem(STORAGE_KEYS.cashPatients, JSON.stringify(state.cashPatients));
                localStorage.setItem(STORAGE_KEYS.cashPayments, JSON.stringify(state.cashPayments));
                localStorage.setItem(STORAGE_KEYS.meta, JSON.stringify({
                    updatedAt: state.updatedAt,
                    deviceId: state.deviceId,
                    selectedPrivatePatient: state.selectedPrivatePatient,
                    selectedCashPatient: state.selectedCashPatient
                }));
            } catch (e) {
                console.error('Errore scrittura snapshot in localStorage:', e);
                showToast('ATTENZIONE: dati non salvati sul telefono! Fai un backup subito');
            }
        }

        function persistChanges(options = { syncCloud: true, immediateCloud: false }) {
            const nowISO = new Date().toISOString();
            state.updatedAt = nowISO;

            try {
                localStorage.setItem(STORAGE_KEYS.dailyLogs, JSON.stringify(state.dailyLogs));
                localStorage.setItem(STORAGE_KEYS.patients, JSON.stringify(state.patients));
                localStorage.setItem(STORAGE_KEYS.payments, JSON.stringify(state.payments));
                localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(getSettingsObj(true)));
                localStorage.setItem(STORAGE_KEYS.cashPatients, JSON.stringify(state.cashPatients));
                localStorage.setItem(STORAGE_KEYS.cashPayments, JSON.stringify(state.cashPayments));
                localStorage.setItem(STORAGE_KEYS.meta, JSON.stringify({
                    updatedAt: state.updatedAt,
                    deviceId: state.deviceId,
                    selectedPrivatePatient: state.selectedPrivatePatient,
                    selectedCashPatient: state.selectedCashPatient
                }));
            } catch (e) {
                console.error('Errore salvataggio locale:', e);
                showToast('ATTENZIONE: salvataggio non riuscito! Fai un backup subito');
            }

            if (!options.syncCloud) return;

            if (!state.cloudUrl) {
                setCloudStatus('Cloud non configurato');
                return;
            }

            setCloudStatus('Salvataggio in corso...');

            if (cloudDebounceTimer) {
                clearTimeout(cloudDebounceTimer);
                cloudDebounceTimer = null;
            }

            if (options.immediateCloud) {
                pushToCloud();
            } else {
                cloudDebounceTimer = setTimeout(() => {
                    pushToCloud();
                }, 1500);
            }
        }

        async function pushToCloud() {
            if (!state.cloudUrl) {
                setCloudStatus('Cloud non configurato');
                return;
            }

            const payload = {
                updatedAt: state.updatedAt || new Date().toISOString(),
                deviceId: state.deviceId || 'dev_local',
                data: buildAppDataSnapshot()
            };

            try {
                setCloudStatus('Salvataggio in corso...');
                await fetch(state.cloudUrl, {
                    method: 'POST',
                    mode: 'no-cors',
                    headers: {
                        'Content-Type': 'text/plain;charset=utf-8'
                    },
                    body: JSON.stringify(payload)
                });
                setCloudStatus('Sincronizzato');
            } catch (err) {
                console.error('Errore invio cloud:', err);
                setCloudStatus('Offline / Errore sync');
            }
        }

        async function syncWithCloudOnStartupOrManual(showFeedbackToast = false) {
            if (!state.cloudUrl) {
                setCloudStatus('Cloud non configurato');
                return;
            }

            setCloudStatus('Salvataggio in corso...');

            try {
                const res = await fetch(state.cloudUrl, {
                    method: 'GET',
                    cache: 'no-store'
                });
                if (!res.ok) {
                    throw new Error('HTTP ' + res.status);
                }
                const json = await res.json();
                if (!json || json.ok === false) {
                    throw new Error(json && json.error ? json.error : 'Risposta cloud non valida');
                }

                const remoteData = json.data;
                const remoteUpdatedAt = json.updatedAt ? new Date(json.updatedAt).getTime() : 0;
                const localUpdatedAt = state.updatedAt ? new Date(state.updatedAt).getTime() : 0;

                if (remoteData && remoteUpdatedAt > localUpdatedAt) {
                    applyDataSnapshot(remoteData, json.updatedAt);
                    populateYearFilter();
                    renderWorkView();
                    renderPayments();
                    setCloudStatus('Sincronizzato');
                    if (showFeedbackToast) showToast('Dati aggiornati dal Cloud');
                } else if (localUpdatedAt > remoteUpdatedAt) {
                    await pushToCloud();
                    if (showFeedbackToast) showToast('Dati locali inviati al Cloud');
                } else {
                    setCloudStatus('Sincronizzato');
                    if (showFeedbackToast) showToast('Sincronizzato con il Cloud');
                }
            } catch (err) {
                console.error('Errore sincronizzazione cloud:', err);
                setCloudStatus('Offline / Errore sync');
                if (showFeedbackToast) showToast('Impossibile raggiungere il Cloud');
            }
        }


        function saveCloudUrlFromModal() {
            const input = document.getElementById('cloud-url-input');
            const rawUrl = (input ? input.value : '').trim();

            if (!rawUrl) {
                clearCloudUrl();
                return;
            }

            try {
                const parsedUrl = new URL(rawUrl);
                if (!/^https?:$/.test(parsedUrl.protocol)) {
                    showToast('Inserisci un URL valido (https://...)');
                    return;
                }
            } catch (e) {
                showToast('URL non valido');
                return;
            }

            state.cloudUrl = rawUrl;
            try {
                localStorage.setItem(STORAGE_KEYS.cloudUrl, state.cloudUrl);
            } catch (e) {
                console.error('Errore salvataggio URL cloud:', e);
            }

            closeModal('cloud-modal');
            showToast('URL Cloud salvato');
            syncWithCloudOnStartupOrManual(true);
        }

        function clearCloudUrl() {
            state.cloudUrl = '';
            try {
                localStorage.removeItem(STORAGE_KEYS.cloudUrl);
            } catch (e) {
                console.error('Errore rimozione URL cloud:', e);
            }
            const input = document.getElementById('cloud-url-input');
            if (input) input.value = '';
            setCloudStatus('Cloud non configurato');
            closeModal('cloud-modal');
            showToast('Collegamento Cloud rimosso');
        }

        function syncNowCloud() {
            if (!state.cloudUrl) {
                showToast('Inserisci e salva prima l’URL Web App');
                return;
            }
            syncWithCloudOnStartupOrManual(true);
        }

        function loadState() {
            ensureDeviceId();

            try {
                const savedUrl = localStorage.getItem(STORAGE_KEYS.cloudUrl);
                if (savedUrl) state.cloudUrl = savedUrl.trim();
            } catch (e) {
                console.error('Errore lettura cloudUrl:', e);
            }

            try {
                const rawMeta = localStorage.getItem(STORAGE_KEYS.meta);
                if (rawMeta) {
                    const meta = JSON.parse(rawMeta);
                    if (meta && meta.updatedAt) state.updatedAt = meta.updatedAt;
                    if (meta && meta.selectedPrivatePatient) state.selectedPrivatePatient = meta.selectedPrivatePatient;
                    if (meta && meta.selectedCashPatient) state.selectedCashPatient = meta.selectedCashPatient;
                }
            } catch (e) {
                console.error('Errore lettura meta:', e);
            }

            try {
                const rawLogs = localStorage.getItem(STORAGE_KEYS.dailyLogs);
                if (rawLogs) {
                    const parsed = JSON.parse(rawLogs);
                    if (parsed && typeof parsed === 'object') state.dailyLogs = parsed;
                }
            } catch (e) {
                console.error('Errore caricamento dailyLogs:', e);
            }

            try {
                const rawPatients = localStorage.getItem(STORAGE_KEYS.patients);
                if (rawPatients) {
                    const parsed = JSON.parse(rawPatients);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        state.patients = parsed;
                        if (!state.selectedPrivatePatient || !state.patients.includes(state.selectedPrivatePatient)) {
                            state.selectedPrivatePatient = parsed[0];
                        }
                    }
                }
            } catch (e) {
                console.error('Errore caricamento patients:', e);
            }

            try {
                const rawCash = localStorage.getItem(STORAGE_KEYS.cashPatients);
                if (rawCash) {
                    const parsed = JSON.parse(rawCash);
                    if (Array.isArray(parsed)) state.cashPatients = sanitizeCashPatients(parsed);
                }
            } catch (e) {
                console.error('Errore caricamento pazienti cash:', e);
            }
            try {
                const rawCashPay = localStorage.getItem(STORAGE_KEYS.cashPayments);
                if (rawCashPay) {
                    const parsed = JSON.parse(rawCashPay);
                    if (Array.isArray(parsed)) state.cashPayments = sanitizeCashPayments(parsed);
                }
            } catch (e) {
                console.error('Errore caricamento incassi cash:', e);
            }
            try {
                const rawPayments = localStorage.getItem(STORAGE_KEYS.payments);
                if (rawPayments) {
                    const parsed = JSON.parse(rawPayments);
                    if (Array.isArray(parsed)) state.payments = parsed;
                }
            } catch (e) {
                console.error('Errore caricamento payments:', e);
            }

            try {
                const rawSettings = localStorage.getItem(STORAGE_KEYS.settings);
                applySettingsObj(rawSettings ? JSON.parse(rawSettings) : {}, true);
            } catch (e) {
                applySettingsObj({}, true);
            }
            migrateData();

            setCloudStatus(state.cloudUrl ? 'Sincronizzato' : 'Cloud non configurato');
        }

        // ==========================================
        // FORMATTAZIONE E UTILITY
        // ==========================================
        function formatCurrency(val) {
            return Number(val || 0).toLocaleString('it-IT', {
                style: 'currency',
                currency: 'EUR'
            });
        }

        function formatDateShortIT(isoDate) {
            if (!isoDate || typeof isoDate !== 'string') return '';
            const parts = isoDate.split('-');
            if (parts.length !== 3) return isoDate;
            return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }

        function formatDateExtendedIT(isoDate) {
            if (!isoDate) return '';
            const [y, m, d] = isoDate.split('-').map(Number);
            const dt = new Date(y, m - 1, d);
            return dt.toLocaleDateString('it-IT', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric'
            });
        }

        function getMonthNameIT(monthTwoDigits) {
            const names = {
                '01': 'Gennaio', '02': 'Febbraio', '03': 'Marzo', '04': 'Aprile',
                '05': 'Maggio', '06': 'Giugno', '07': 'Luglio', '08': 'Agosto',
                '09': 'Settembre', '10': 'Ottobre', '11': 'Novembre', '12': 'Dicembre'
            };
            return names[monthTwoDigits] || monthTwoDigits;
        }

        function getMonthLabelIT(yearMonthPrefix) {
            if (/^\d{4}$/.test(yearMonthPrefix)) return yearMonthPrefix;
            const [y, m] = yearMonthPrefix.split('-');
            return `${getMonthNameIT(m)} ${y}`;
        }

        function escapeHTML(str) {
            return String(str || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function escapeAttr(str) {
            return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        }

        let toastTimer = null;
        function showToast(message) {
            const el = document.getElementById('toast');
            const msg = document.getElementById('toast-message');
            if (!el || !msg) return;
            msg.textContent = message;
            el.classList.remove('hidden');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                el.classList.add('hidden');
            }, 2400);
        }

        function handleTopIconClick() {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }


        function closeModal(modalId) {
            const modal = document.getElementById(modalId);
            if (modal) modal.classList.add('hidden');
        }

        // ==========================================
        // DATI GIORNALIERI E MENSILI
        // ==========================================




        // ==========================================
        // AZIONI CONTEGGIO GIORNALIERO
        // ==========================================
        function changeSelectedDate(deltaDays) {
            const [y, m, d] = state.selectedDate.split('-').map(Number);
            const dt = new Date(y, m - 1, d + deltaDays);
            const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
            state.selectedDate = clampDay(iso);
            renderWorkView();
        }

        function onDateInputChange(e) {
            if (e.target && e.target.value) {
                state.selectedDate = clampDay(e.target.value);
                renderWorkView();
            }
        }

        function goToToday() {
            state.selectedDate = getTodayISO();
            renderWorkView();
        }


        function selectDateFromModal(dateKey) {
            state.selectedDate = clampDay(dateKey);
            closeModal('month-detail-modal');
            closeModal('category-detail-modal');
            closeModal('patient-detail-modal');
            closeModal('info-modal');
            switchTab('work');
            window.scrollTo({ top: 0 });
        }

        function resetCurrentDay() {
            const key = state.selectedDate;
            const stats0 = getDayStats(key, true), cash0 = getCashDayStats(key);
            const stats = { totalCount: stats0.totalCount + cash0.count, totalEuro: stats0.totalEuro + cash0.euro };

            if (stats.totalCount === 0) {
                showToast('Nessun conteggio da azzerare in questo giorno');
                return;
            }

            const ok = confirm(
                'Azzerare la giornata di ' + formatDateExtendedIT(key) + '?\n\n' +
                'Verranno cancellate ' + stats.totalCount + ' prestazioni (' + formatCurrency(stats.totalEuro) + ').\n' +
                'L\'operazione non si può annullare.'
            );
            if (!ok) return;

            delete state.dailyLogs[key];
            persistChanges();
            renderWorkView();
            showToast('Giornata azzerata');
        }

        // ==========================================
        // IMPOSTAZIONI: TEMA E TARIFFE
        // ==========================================
        function applyTheme() {
            // solo tema chiaro e font fisso "tecnico"
            state.theme = 'light';
            state.font = 'tecnico';
            document.documentElement.classList.remove('dark');
            document.documentElement.dataset.font = 'tecnico';
            const meta = document.querySelector('meta[name="theme-color"]');
            if (meta) meta.setAttribute('content', '#0d9488');
        }





        // misura la barra sotto l'intestazione della schermata lavoro e la applica a report e incassi
        function syncBarHeight() {
            const bar = document.getElementById('date-bar');
            if (!bar) return;
            const h = bar.getBoundingClientRect().height;
            if (h > 0) document.documentElement.style.setProperty('--bar-h', Math.round(h * 100) / 100 + 'px');
        }

        function syncHeaderHeight() {
            const header = document.querySelector('header');
            if (!header) return;
            const raw = Math.floor(header.getBoundingClientRect().height);
            if (!raw) return;
            document.documentElement.style.setProperty('--header-h', (raw - 1) + 'px');
        }



        function selectPrivatePatient(name) {
            state.selectedPrivatePatient = name;
            persistChanges({ syncCloud: false, immediateCloud: false });
            renderWorkView();
        }


        function updatePrivatePatientCount(delta) {
            const pName = state.selectedPrivatePatient || state.patients[0];
            if (!pName) return;
            const rec = getDayRecord(state.selectedDate);
            const current = rec.privati[pName] || 0;
            const next = Math.max(0, current + delta);
            if (next === 0) {
                delete rec.privati[pName];
            } else {
                rec.privati[pName] = next;
            }
            persistChanges();
            renderWorkView();
        }

        // ==========================================
        // GESTIONE PAZIENTI PRIVATI
        // ==========================================
        let pendingDeletePatientName = null;

        function resetDeletePatientConfirm() {
            pendingDeletePatientName = null;
            const btn = document.getElementById('delete-patient-btn');
            const msg = document.getElementById('delete-patient-confirm-msg');
            if (btn) {
                btn.textContent = 'Rimuovi';
                btn.className = 'px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-semibold cursor-pointer shrink-0 transition-colors';
            }
            if (msg) msg.classList.add('hidden');
        }

        function populateDeletePatientSelect(preferredName) {
            const delSelect = document.getElementById('delete-patient-select');
            if (!delSelect) return;

            if (state.patients.length === 0) {
                delSelect.innerHTML = `<option value="">Nessun paziente</option>`;
                delSelect.disabled = true;
                return;
            }

            delSelect.disabled = false;
            delSelect.innerHTML = state.patients.map(p =>
                `<option value="${escapeHTML(p)}">${escapeHTML(p)}</option>`
            ).join('');

            const target = preferredName || state.selectedPrivatePatient;
            if (target && state.patients.includes(target)) {
                delSelect.value = target;
            }
        }

        function restorePrivatePatient(name) {
            state.patientsArchive = (state.patientsArchive || []).filter(p => p !== name);
            if (!state.patients.includes(name)) state.patients.push(name);
            state.selectedPrivatePatient = name;
            persistChanges({ syncCloud: false });
            renderPatientsArchive();
            renderWorkView();
            showToast(`Riaggiunto: ${name}`);
        }

        const sortedNames = arr => [...arr].sort((a, b) => String(a).localeCompare(String(b), 'it'));
        const sortCashList = arr => [...arr].sort((a, b) => String(a.name).localeCompare(String(b.name), 'it'));

        let patientEditName = null;

        function renderPatientsModal() {
            const list = state.patients;
            if (!patientEditName || !list.includes(patientEditName)) patientEditName = list[0] || null;
            let html = `
                <form onsubmit="handleAddPatient(event)">
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="new-patient-name">Nuovo paziente</label>
                    <div class="flex gap-2">
                        <input type="text" id="new-patient-name" placeholder="Nome paziente..." required class="flex-1 min-w-0 ${CASH_INP}">
                        <button type="submit" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer shrink-0">Aggiungi</button>
                    </div>
                </form>`;
            if (patientEditName) {
                html += `
                <div class="pt-3 border-t border-slate-100 space-y-3">
                    <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1" for="edit-patient-select">Modifica paziente</label>
                        <select id="edit-patient-select" onchange="onPatientEditSelect(this.value)" class="w-full bg-slate-50 border border-slate-300 text-slate-900 text-sm font-medium rounded-xl p-2.5 cursor-pointer">
                            ${sortedNames(list).map(n => `<option value="${escapeAttr(n)}" ${n === patientEditName ? 'selected' : ''}>${escapeHTML(n)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1" for="rename-patient-input">Nome</label>
                        <input type="text" id="rename-patient-input" value="${escapeAttr(patientEditName)}" maxlength="40" class="w-full ${CASH_INP}">
                    </div>
                    <div class="flex gap-2">
                        <button type="button" onclick="handleRenamePatient()" class="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer">Salva modifiche</button>
                        <button type="button" onclick="handleRemovePatientModal()" class="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-semibold cursor-pointer shrink-0">Rimuovi</button>
                    </div>
                </div>`;
            }
            const names = sortedNames((state.patientsArchive || []).filter(n => !list.includes(n)));
            html += `
                <div class="pt-3 border-t border-slate-100">
                    <button type="button" onclick="document.getElementById('patients-archive-list').classList.toggle('hidden')"
                        class="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-bold text-slate-700 cursor-pointer">
                        <span>Archivio</span><span class="text-xs font-semibold text-slate-500">${names.length} ${names.length === 1 ? 'paziente' : 'pazienti'} rimossi</span>
                    </button>
                    <div id="patients-archive-list" class="hidden mt-2 space-y-1.5">
                        ${names.map(n => `
                            <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-white">
                                <span class="text-sm font-semibold text-slate-800 truncate">${escapeHTML(n)}</span>
                                <button type="button" onclick="restorePrivatePatient('${escapeAttr(n)}')" class="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer shrink-0">Riaggiungi</button>
                            </div>`).join('') || '<p class="text-xs text-slate-500 px-1">Nessun paziente archiviato.</p>'}
                    </div>
                </div>`;
            document.getElementById('patients-body').innerHTML = html;
            lucide.createIcons();
        }

        function renderPatientsArchive() { renderPatientsModal(); }

        function onPatientEditSelect(name) {
            patientEditName = name;
            renderPatientsModal();
        }

        function openPatientsModal() {
            patientEditName = state.selectedPrivatePatient || state.patients[0] || null;
            renderPatientsModal();
            document.getElementById('patients-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        function handleAddPatient(e) {
            e.preventDefault();
            const input = document.getElementById('new-patient-name');
            const name = input.value.trim();
            if (!name) return;

            if (!state.patients.includes(name)) {
                state.patients.push(name);
            }
            state.selectedPrivatePatient = name;
            persistChanges();
            populateDeletePatientSelect(name);
            resetDeletePatientConfirm();
            closeModal('patients-modal');
            renderWorkView();
            showToast(`Aggiunto e selezionato: ${name}`);
        }

        function handleRenamePatient() {
            const oldName = patientEditName || state.selectedPrivatePatient || state.patients[0];
            const newName = (document.getElementById('rename-patient-input').value || '').trim();
            if (!oldName || !newName || oldName === newName) return;
            if (state.patients.includes(newName)) { showToast('Esiste già un paziente con questo nome'); return; }

            const idx = state.patients.indexOf(oldName);
            if (idx !== -1) state.patients[idx] = newName;
            Object.values(state.dailyLogs).forEach(rec => {
                if (rec && rec.privati && rec.privati[oldName] !== undefined) {
                    rec.privati[newName] = (rec.privati[newName] || 0) + rec.privati[oldName];
                    delete rec.privati[oldName];
                }
            });
            if (state.selectedPrivatePatient === oldName) state.selectedPrivatePatient = newName;
            patientEditName = newName;
            persistChanges();
            renderPatientsModal();
            renderWorkView();
            showToast('Paziente rinominato');
        }

        function handleRemovePatientModal() {
            const name = patientEditName;
            if (!name || !confirm(`Rimuovere "${name}" dal menù?\n\nLe sedute già registrate restano nello storico.`)) return;
            state.patients = state.patients.filter(p => p !== name);
            state.patientsArchive = (state.patientsArchive || []).filter(p => p !== name).concat([name]);
            if (state.patients.length === 0) state.patients = ['Paziente 1'];
            if (state.selectedPrivatePatient === name || !state.patients.includes(state.selectedPrivatePatient)) {
                state.selectedPrivatePatient = state.patients[0];
            }
            patientEditName = state.patients[0];
            persistChanges();
            renderPatientsModal();
            renderWorkView();
            showToast(`Rimosso dal menù: ${name}`);
        }


        // ==========================================
        // RENDER SCHEDA CONTEGGIO LAVORO
        // ==========================================

        // ==========================================
        // MODALI DETTAGLIO GIORNI / MESE / CATEGORIA / PAZIENTE
        // ==========================================

        function getPatientTreatmentDates(yearMonthPrefix, patientName) {
            const dates = [];
            Object.keys(state.dailyLogs).sort().forEach(dateKey => {
                if (!dateKey.startsWith(yearMonthPrefix)) return;
                const rec = getDayRecord(dateKey);
                const cnt = Number(rec.privati && rec.privati[patientName]) || 0;
                if (cnt > 0) {
                    dates.push({
                        date: dateKey,
                        count: cnt,
                        amount: cnt * rateFor('privati', dateKey)
                    });
                }
            });
            return dates;
        }




        // ==========================================
        // REGISTRAZIONE E MODIFICA INCASSI
        // ==========================================





        function deletePayment(paymentId) {
            state.payments = state.payments.filter(item => item.id !== paymentId);
            persistChanges();
            renderPayments();
            showToast('Incasso eliminato');
            if (reportCat !== null) openPaymentReport(reportCat);
        }

        // ==========================================
        // REGISTRO INCASSI, 12 MESI, BACKUP E CSV
        // ==========================================
        function populateYearFilter() {
            // l'anno si cambia con le frecce della barra: qui basta avere un valore valido
            const yearEl = document.getElementById('filter-year');
            if (!yearEl) return;
            if (!/^\d{4}$/.test(yearEl.value)) yearEl.value = state.selectedDate.slice(0, 4);
            yearEl.value = String(clampYear(parseInt(yearEl.value, 10)));
        }





        // ==========================================
        // BACKUP JSON, RIPRISTINO JSON E CSV
        // ==========================================
        const LAST_BACKUP_KEY = 'fisioconto_last_backup_v1';

        // avviso ben visibile se l'ultimo backup è più vecchio di 7 giorni (o non è mai stato fatto, con dati presenti)
        function checkBackupReminder() {
            const hasData = Object.keys(state.dailyLogs || {}).length > 0 || state.payments.length > 0 || state.cashPayments.length > 0;
            let last = null;
            try { last = localStorage.getItem(LAST_BACKUP_KEY); } catch (e) {}
            const days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : Infinity;
            if (!hasData || days < 7) return;
            const main = document.querySelector('main');
            if (!main || document.getElementById('backup-banner')) return;
            const b = document.createElement('div');
            b.id = 'backup-banner';
            b.className = 'bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-3 flex items-center justify-between gap-3 text-sm font-semibold shadow-xs';
            const txt = last ? `Ultimo backup ${days} giorni fa.` : 'Non hai ancora fatto un backup dei tuoi dati.';
            b.innerHTML = `<span>${txt}</span>
                <span class="flex items-center gap-2 shrink-0">
                    <button type="button" onclick="shareBackup()" class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer">Backup ora</button>
                    <button type="button" onclick="this.closest('#backup-banner').remove()" title="Chiudi" class="p-1 rounded-lg text-amber-800 hover:bg-amber-100 cursor-pointer"><i data-lucide="x" class="w-4 h-4"></i></button>
                </span>`;
            main.insertBefore(b, main.firstChild);
        }

        function buildBackupPayload() {
            return {
                app: 'fisioconto',
                exportedAt: new Date().toISOString(),
                updatedAt: state.updatedAt || new Date().toISOString(),
                deviceId: state.deviceId,
                dailyLogs: state.dailyLogs,
                patients: state.patients,
                selectedPrivatePatient: state.selectedPrivatePatient,
                cashPatients: state.cashPatients,
                cashPayments: state.cashPayments,
                selectedCashPatient: state.selectedCashPatient,
                payments: state.payments,
                settings: getSettingsObj()
            };
        }

        function markBackupDone() {
            try { localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString()); } catch (e) {}
            renderBackupPill();
            const bn = document.getElementById('backup-banner');
            if (bn) bn.remove();
        }

        function renderBackupPill() {
            const pill = document.getElementById('backup-pill');
            const dot = document.getElementById('backup-dot');
            const txt = document.getElementById('backup-text');
            if (!pill || !dot || !txt) return;

            let last = null;
            try { last = localStorage.getItem(LAST_BACKUP_KEY); } catch (e) {}

            let label = 'Backup: mai fatto';
            let level = 'warn';
            if (last) {
                const days = Math.floor((Date.now() - new Date(last).getTime()) / 86400000);
                label = days <= 0 ? 'Backup: oggi' : (days === 1 ? 'Backup: ieri' : 'Backup: ' + days + ' giorni fa');
                level = days <= 14 ? 'ok' : 'warn';
            }
            txt.textContent = label;

            const base = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer shrink-0 ';
            if (level === 'ok') {
                pill.className = base + 'border-emerald-200 bg-emerald-50 text-emerald-800';
                dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
            } else {
                pill.className = base + 'border-amber-200 bg-amber-50 text-amber-800';
                dot.className = 'w-2 h-2 rounded-full bg-amber-500';
            }
        }

        async function shareBackup() {
            // Android/Chrome permette di condividere solo alcuni tipi di file (testo si', .json no):
            // il backup e' lo stesso JSON, salvato con estensione .txt
            const fileName = `backup_fisioterapista_${getTodayISO()}.txt`;
            const json = JSON.stringify(buildBackupPayload(), null, 2);

            try {
                const file = new File([json], fileName, { type: 'text/plain' });
                if (navigator.canShare && navigator.canShare({ files: [file] })) {
                    await navigator.share({ files: [file], title: 'Backup gestionale' });
                    markBackupDone();
                    showToast('Backup inviato');
                    return;
                }
            } catch (err) {
                if (err && err.name === 'AbortError') return; // annullato dall'utente
                console.error('Condivisione non riuscita, scarico il file:', err);
            }
            showToast('Condivisione non disponibile: scarico il file');
            exportBackupJSON();
        }

        function exportBackupJSON() {
            const payload = buildBackupPayload();
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `backup_fisioterapista_${getTodayISO()}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            markBackupDone();
            showToast('Backup JSON scaricato');
        }

        function importBackupJSON(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    const parsed = JSON.parse(String(e.target.result || '{}'));
                    if (!parsed || typeof parsed !== 'object' || !parsed.dailyLogs || !Array.isArray(parsed.payments)) {
                        showToast('File non riconosciuto: non è un backup di FisioLog');
                        return;
                    }
                    const fileDays = Object.keys(parsed.dailyLogs || {}).length;
                    const fileIncassi = (parsed.payments || []).length;
                    const fileCash = (parsed.cashPayments || []).length;
                    const when = parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('it-IT') : 'data sconosciuta';
                    const nowDays = Object.keys(state.dailyLogs || {}).length;
                    const msg = `Ripristinare il backup del ${when}?\n\n` +
                        `Nel file: ${fileDays} giorni registrati, ${fileIncassi} incassi, ${fileCash} incassi privati cash.\n` +
                        `Ora nell'app: ${nowDays} giorni registrati, ${state.payments.length} incassi, ${state.cashPayments.length} incassi privati cash.\n\n` +
                        `I dati attuali vengono sostituiti. Prima del ripristino salvo una copia di sicurezza.`;
                    if (!confirm(msg)) return;
                    // copia di sicurezza dei dati attuali, recuperabile da localStorage
                    try { localStorage.setItem('fisioconto_prima_del_ripristino', JSON.stringify(buildBackupPayload())); } catch (err) {}
                    applyDataSnapshot(parsed, new Date().toISOString());
                    persistChanges({ syncCloud: true, immediateCloud: true });
                    populateYearFilter();
                    renderRapporto();
                    renderWorkView();
                    closeModal('settings-modal');
                    showToast('Backup ripristinato con successo');
                } catch (err) {
                    console.error('Errore importazione JSON:', err);
                    showToast('Errore nella lettura del file JSON');
                } finally {
                    event.target.value = '';
                }
            };
            reader.readAsText(file);
        }


        // ==========================================
        // CATEGORIE DINAMICHE, STATISTICHE E VISTE
        // ==========================================
        const PALETTES = {
            red:    ['#fef2f2', '#fecaca', '#7f1d1d', '#dc2626', '#b91c1c', '#fca5a5'],
            yellow: ['#fefce8', '#fde68a', '#713f12', '#ca8a04', '#a16207', '#fde047'],
            brown:  ['#faf5f0', '#e7d5c3', '#4a2c17', '#8b5a2b', '#7a4a22', '#d6a77a'],
            green:  ['#f0fdf4', '#bbf7d0', '#14532d', '#16a34a', '#15803d', '#86efac'],
            blue:   ['#eff6ff', '#bfdbfe', '#1e3a8a', '#2563eb', '#1d4ed8', '#93c5fd'],
            indigo: ['#eef2ff', '#c7d2fe', '#312e81', '#4f46e5', '#4338ca', '#a5b4fc'],
            teal:   ['#f0fdfa', '#99f6e4', '#134e4a', '#0d9488', '#0f766e', '#5eead4'],
            pink:   ['#fdf2f8', '#fbcfe8', '#831843', '#db2777', '#be185d', '#f9a8d4'],
            gray:   ['#f8fafc', '#e2e8f0', '#0f172a', '#475569', '#334155', '#cbd5e1'],
            black:  ['#f4f4f5', '#d4d4d8', '#09090b', '#000000', '#27272a', '#71717a']
        };
        const PALETTE_NAMES = { red: 'Rosso', yellow: 'Giallo', brown: 'Marrone', green: 'Verde', blue: 'Blu', indigo: 'Indaco', teal: 'Verde acqua', pink: 'Rosa', gray: 'Grigio', black: 'Nero' };
        const CAT_ICONS = ['stethoscope', 'activity', 'heart-pulse', 'home', 'bandage', 'hand-heart', 'accessibility', 'footprints', 'dumbbell', 'brain', 'hospital', 'banknote'];
        const FONTS = {
            classico: ['Classico', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'],
            moderno:  ['Moderno', "'Poppins', sans-serif"],
            morbido:  ['Morbido', "'Nunito', sans-serif"],
            elegante: ['Elegante', "'Lora', Georgia, serif"],
            tecnico:  ['Tecnico', "'JetBrains Mono', ui-monospace, monospace"]
        };
        const DEFAULT_CATEGORIES = [
            { id: 'ambulatorio', name: 'Ambulatorio', color: 'red', mode: 'count', unit: 'seduta', deleted: false, subs: [] },
            { id: 'domiciliari', name: 'Domiciliari', color: 'yellow', mode: 'count', unit: 'accesso', deleted: false,
              subs: [{ id: 'rsa', name: 'RSA aperta', deleted: false }, { id: 'adi', name: 'ADI', deleted: false }] },
            { id: 'privati', name: 'Privati', color: 'brown', mode: 'patients', unit: 'seduta', deleted: false, subs: [] },
            { id: 'cash', name: 'Privati Cash', color: 'black', icon: 'banknote', mode: 'cash', unit: 'seduta', deleted: false, subs: [] }
        ];

        (function injectPalettes() {
            const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(',');
            const st = document.createElement('style');
            st.textContent = Object.entries(PALETTES).map(([n, [bg, bd, tx, ac, mid, dk]]) =>
                `.pal-${n}{--bg:${bg};--bd:${bd};--tx:${tx};--ac:${ac};--mid:${mid}}` +
                `html.dark .pal-${n}{--bg:rgba(${rgb(ac)},.16);--bd:rgba(${rgb(ac)},.4);--tx:#f1f5f9;--mid:${dk}}`).join('');
            document.head.appendChild(st);
        })();

        const fc = v => formatCurrency(v);
        const catById = id => (state.categories || []).find(c => c.id === id);
        const HIDE_SCREENS = ['work', 'report'];
        const hiddenIn = (c, screen) => !!(c && (c.hideIn || []).includes(screen));
        const hiddenAll = c => !!c && HIDE_SCREENS.every(k => hiddenIn(c, k));
        const catHidden = id => hiddenAll(catById(id));
        // voce nascosta dalle impostazioni (categoria o sottocategoria): sparisce da lavoro, report e incassi
        function isHiddenKey(k) {
            const [ci, si] = String(k).split(':');
            const c = catById(ci);
            if (!c) return false;
            if (hiddenAll(c)) return true;
            if (si) { const sub = (c.subs || []).find(x => x.id === si); return !!(sub && sub.hidden); }
            return false;
        }
        const activeSubs = c => (c.subs || []).filter(s => !s.deleted);
        function plural(u, n) {
            if (n === 1) return u;
            if (u.endsWith('a')) return u.slice(0, -1) + 'e';
            if (u.endsWith('o') || u.endsWith('e')) return u.slice(0, -1) + 'i';
            return u;
        }
        function keyLabel(key) {
            const [ci, si] = key.split(':');
            const c = catById(ci);
            if (!c) return key;
            const s = si ? (c.subs || []).find(x => x.id === si) : null;
            return s ? s.name : c.name;
        }
        // voci "bonus" (sottocategorie con questo nome): non contano nel numero di accessi
        function isBonusKey(k) {
            const [ci, si] = k.split(':');
            const c = catById(ci);
            const sub = si && c ? (c.subs || []).find(x => x.id === si) : null;
            return !!sub && String(sub.name).trim().toLowerCase() === 'bonus';
        }
        function countNoBonus(bb) {
            const bonus = Object.entries(bb.subs || {}).filter(([k]) => isBonusKey(k)).reduce((a, [, v]) => a + v.count, 0);
            return bb.count - bonus;
        }

        function formatWeekdayDMY(isoDate) {
            if (!isoDate) return '';
            const [y, m, d] = isoDate.split('-').map(Number);
            const wd = new Date(y, m - 1, d).toLocaleDateString('it-IT', { weekday: 'long' });
            return `${wd} ${formatDateShortIT(isoDate)}`;
        }
        const visibleCats = ms => state.categories.filter(c => c.mode !== 'cash' && !hiddenIn(c, 'report') && (!c.deleted || (ms && ms.byCat[c.id])));

        // ---- impostazioni salvate (categorie, tariffe, aspetto) ----
        function getSettingsObj(withLook) {
            const o = { categories: state.categories, rateHistory: state.rateHistory, archivedPatients: state.patientsArchive || [], domPatients: state.domPatients || {} };
            if (withLook) { o.theme = state.theme; o.font = state.font; }
            return o;
        }

        function sanitizeCat(c) {
            return {
                id: String(c.id),
                name: String(c.name || 'Categoria'),
                color: PALETTES[c.color] ? c.color : 'gray',
                mode: c.mode === 'patients' ? 'patients' : (c.mode === 'cash' ? 'cash' : (c.mode === 'amount' ? 'amount' : 'count')),
                unit: String(c.unit || 'prestazione'),
                deleted: !!c.deleted,
                purged: !!c.purged,
                hideIn: HIDE_SCREENS.filter(x => Array.isArray(c.hideIn) ? (c.hideIn.includes(x) || (x === 'report' && c.hideIn.includes('payments'))) : !!c.hidden),
                icon: CAT_ICONS.includes(c.icon) ? c.icon : null,
                subs: (Array.isArray(c.subs) ? c.subs : []).map(s => ({ id: String(s.id), name: String(s.name || 'Sottocategoria'), deleted: !!s.deleted, purged: !!s.purged, hidden: !!s.hidden }))
            };
        }

        function normalizeRateHistory(raw) {
            const out = {};
            if (raw && typeof raw === 'object') {
                Object.keys(raw).forEach(k => {
                    const h = Array.isArray(raw[k]) ? raw[k].filter(e => e && typeof e.from === 'string' && Number.isFinite(Number(e.rate))).map(e => ({ from: e.from, rate: Number(e.rate) })) : [];
                    if (h.length) { h.sort((a, b) => (a.from < b.from ? -1 : 1)); h[0].from = '0000-01-01'; out[k] = h; }
                });
            }
            state.categories.forEach(c => {
                if (c.mode === 'cash') return; // le tariffe cash sono per paziente
                if (!out[c.id]) out[c.id] = [{ from: '0000-01-01', rate: RATE_DEFAULTS[c.id] || 0 }];
                (c.subs || []).forEach(s => {
                    const k = c.id + ':' + s.id;
                    if (!out[k]) out[k] = out[c.id].map(e => ({ ...e }));
                });
            });
            return out;
        }

        function applySettingsObj(st, withLook) {
            st = st && typeof st === 'object' ? st : {};
            if (withLook) {
                state.theme = 'light';
                state.font = 'tecnico';
            }
            if (st.domPatients && typeof st.domPatients === 'object' && !Array.isArray(st.domPatients)) {
                state.domPatients = st.domPatients;
            }
            if (Array.isArray(st.archivedPatients)) {
                state.patientsArchive = st.archivedPatients.filter(x => typeof x === 'string' && x.trim());
            }
            if (Array.isArray(st.categories) && st.categories.length) {
                state.categories = st.categories.map(sanitizeCat);
            } else if (!state.categories) {
                state.categories = JSON.parse(JSON.stringify(DEFAULT_CATEGORIES));
            }
            // aggiunge "Privati Cash" ai dati salvati prima di questa versione (se non c'e' gia', anche eliminata)
            if (!state.categories.some(c => c.id === 'cash')) {
                state.categories.push(JSON.parse(JSON.stringify(DEFAULT_CATEGORIES.find(c => c.id === 'cash'))));
            }
            state.rateHistory = normalizeRateHistory(st.rateHistory || state.rateHistory);
        }

        // ---- Privati Cash: pazienti con tariffa propria e storico per data ----
        function sanitizeCashPatients(arr) {
            return (Array.isArray(arr) ? arr : []).filter(p => p && p.id).map(p => {
                let h = (Array.isArray(p.rates) ? p.rates : []).filter(e => e && typeof e.from === 'string' && Number.isFinite(Number(e.rate)))
                    .map(e => ({ from: e.from, rate: Number(e.rate) }));
                if (!h.length) h = [{ from: '0000-01-01', rate: 0 }];
                h.sort((a, b) => (a.from < b.from ? -1 : 1));
                h[0].from = '0000-01-01';
                return { id: String(p.id), name: String(p.name || 'Paziente'), deleted: !!p.deleted, rates: h };
            });
        }
        function sanitizeCashPayments(arr) {
            return (Array.isArray(arr) ? arr : []).filter(p => p && p.id && p.patientId && typeof p.date === 'string' && Number.isFinite(Number(p.amount)))
                .map(p => ({ id: String(p.id), patientId: String(p.patientId), amount: Number(p.amount), date: p.date, note: String(p.note || '') }));
        }
        const cashById = id => state.cashPatients.find(p => p.id === id);
        const activeCash = () => state.cashPatients.filter(p => !p.deleted);
        function cashRateFor(p, dateKey) {
            if (!p || !p.rates || !p.rates.length) return 0;
            let r = p.rates[0].rate;
            p.rates.forEach(e => { if (e.from <= dateKey) r = e.rate; });
            return r;
        }
        function setCashRate(p, rate, from) {
            const h = p.rates.filter(e => e.from !== from);
            h.push({ from, rate: Math.round(rate * 100) / 100 });
            h.sort((a, b) => (a.from < b.from ? -1 : 1));
            h[0].from = '0000-01-01';
            p.rates = h;
        }
        // totale cash di un giorno: ogni seduta vale la tariffa che il paziente aveva IN QUELLA DATA
        function getCashDayStats(dateKey) {
            const rec = getDayRecord(dateKey);
            const byPatient = {};
            let count = 0, euro = 0;
            Object.entries(rec.cash || {}).forEach(([id, v]) => {
                const n = Math.max(0, Number(v) || 0);
                if (!n) return;
                const p = cashById(id);
                const e = n * (p ? cashRateFor(p, dateKey) : 0);
                byPatient[id] = { name: p ? p.name : 'Paziente', count: n, euro: e };
                count += n; euro += e;
            });
            return { count, euro, byPatient };
        }

        function rateFor(key, dateKey) {
            let h = state.rateHistory && state.rateHistory[key];
            if (!h && key.includes(':')) h = state.rateHistory[key.split(':')[0]];
            if (!h || !h.length) return 0;
            let r = h[0].rate;
            h.forEach(e => { if (e.from <= dateKey) r = e.rate; });
            return r;
        }
        function curRate(key) { return rateFor(key, getTodayISO()); }

        // ---- migrazione dal vecchio formato (ambulatorio / RSA / ADI fissi) ----
        function migrateRec(rec) {
            if (!rec.counts || typeof rec.counts !== 'object') rec.counts = {};
            [['ambulatorio', 'ambulatorio'], ['domiciliariRsa', 'domiciliari:rsa'], ['domiciliariAdi', 'domiciliari:adi']].forEach(([old, key]) => {
                if (old in rec) {
                    const n = Number(rec[old]) || 0;
                    if (n > 0) rec.counts[key] = (rec.counts[key] || 0) + n;
                    delete rec[old];
                }
            });
            if (!rec.privati || typeof rec.privati !== 'object') rec.privati = {};
            if (!rec.cash || typeof rec.cash !== 'object') rec.cash = {};
        }

        function migrateData() {
            Object.values(state.dailyLogs).forEach(rec => { if (rec && typeof rec === 'object') migrateRec(rec); });
            state.payments.forEach(p => {
                if (p && !p.cat) {
                    const c = state.categories.find(x => x.name.toLowerCase() === String(p.category || '').toLowerCase());
                    p.cat = c ? c.id : null;
                }
            });
        }

        function getDayRecord(dateKey) {
            if (!state.dailyLogs[dateKey] || typeof state.dailyLogs[dateKey] !== 'object') {
                state.dailyLogs[dateKey] = { counts: {}, privati: {}, cash: {} };
            }
            const rec = state.dailyLogs[dateKey];
            migrateRec(rec);
            return rec;
        }

        function getDayStats(dateKey, all) {
            const rec = getDayRecord(dateKey);
            const byCat = {};
            let totalCount = 0, totalEuro = 0;
            const add = (catId, key, n) => {
                if (n <= 0) return;
                if (!all && isHiddenKey(key)) return;
                const euro = n * rateFor(key, dateKey);
                const b = byCat[catId] || (byCat[catId] = { count: 0, euro: 0, subs: {} });
                const sv = b.subs[key] || (b.subs[key] = { count: 0, euro: 0 });
                b.count += n; b.euro += euro; sv.count += n; sv.euro += euro;
                totalCount += n; totalEuro += euro;
            };
            Object.entries(rec.counts).forEach(([k, v]) => add(k.split(':')[0], k, Math.max(0, Number(v) || 0)));
            add('privati', 'privati', Object.values(rec.privati).reduce((a, v) => a + Math.max(0, Number(v) || 0), 0));
            return { byCat, totalCount, totalEuro };
        }

        function getMonthStats(prefix) {
            const byCat = {}, privateByPatient = {}, privateEuroByPatient = {}, daysBreakdown = [];
            let totalCount = 0, totalEuro = 0;
            Object.keys(state.dailyLogs).sort().forEach(dk => {
                if (!dk.startsWith(prefix)) return;
                const ds = getDayStats(dk);
                if (!ds.totalCount) return;
                totalCount += ds.totalCount; totalEuro += ds.totalEuro;
                Object.entries(ds.byCat).forEach(([id, b]) => {
                    const m = byCat[id] || (byCat[id] = { count: 0, euro: 0, subs: {} });
                    m.count += b.count; m.euro += b.euro;
                    Object.entries(b.subs).forEach(([k, sv]) => {
                        const t = m.subs[k] || (m.subs[k] = { count: 0, euro: 0 });
                        t.count += sv.count; t.euro += sv.euro;
                    });
                });
                Object.entries(catHidden('privati') ? {} : getDayRecord(dk).privati).forEach(([pn, c]) => {
                    const n = Number(c) || 0;
                    if (n > 0) {
                        privateByPatient[pn] = (privateByPatient[pn] || 0) + n;
                        privateEuroByPatient[pn] = (privateEuroByPatient[pn] || 0) + n * rateFor('privati', dk);
                    }
                });
                daysBreakdown.push({ date: dk, ...ds });
            });

            // collected = incassi riferiti al maturato di questo mese; received = incassi con data in questo mese
            const collectedByCat = {}, collectedByPatient = {}, receivedInMonth = [];
            let collectedTotal = 0, receivedTotal = 0;
            state.payments.forEach(p => {
                if (!p || !p.date) return;
                if (catHidden(p.cat)) return;
                const amt = Number(p.amount) || 0;
                if (p.date.startsWith(prefix)) { receivedInMonth.push(p); receivedTotal += amt; }
                if ((p.forMonth || p.date.slice(0, 7)) !== prefix) return;
                collectedTotal += amt;
                const cid = p.cat || '?';
                collectedByCat[cid] = (collectedByCat[cid] || 0) + amt;
                if (p.cat === 'privati') {
                    const nl = (p.note || '').toLowerCase();
                    Object.keys(privateByPatient).forEach(pn => { if (nl.includes(pn.toLowerCase())) collectedByPatient[pn] = (collectedByPatient[pn] || 0) + amt; });
                }
            });
            receivedInMonth.sort((a, b) => b.date.localeCompare(a.date));
            return { byCat, totalCount, totalEuro, privateByPatient, privateEuroByPatient, daysBreakdown, collectedByCat, collectedTotal, collectedByPatient, receivedInMonth, receivedTotal };
        }

        function updateCount(key, delta) {
            const rec = getDayRecord(state.selectedDate);
            const n = Math.max(0, (Number(rec.counts[key]) || 0) + delta);
            if (n === 0) delete rec.counts[key]; else rec.counts[key] = n;
            persistChanges();
            renderWorkView();
        }

        // ---- schermata lavoro ----
        const BTN_MINUS = 'rounded-xl border border-slate-200 bg-white hover:bg-slate-100 active:scale-95 text-slate-800 flex items-center justify-center transition-all cursor-pointer shrink-0';
        const BTN_PLUS = 'rounded-xl pc-btn active:scale-95 flex items-center justify-center shadow-xs transition-all cursor-pointer shrink-0';

        function catIconOf(c) {
            if (c.icon) return c.icon;
            if (c.mode === 'patients') return 'user-check';
            if (c.mode === 'cash') return 'banknote';
            if (activeSubs(c).length) return 'home';
            return c.id === 'ambulatorio' ? 'stethoscope' : 'activity';
        }

        function renderCashCard(c, rec) {
            const cs = getCashDayStats(state.selectedDate);
            const list = sortCashList(activeCash());
            if (!list.some(p => p.id === state.selectedCashPatient)) state.selectedCashPatient = list[0] ? list[0].id : '';
            const ap = cashById(state.selectedCashPatient);
            const apCount = ap ? (Number((rec.cash || {})[ap.id]) || 0) : 0;
            const rateTxt = ap ? `${cashRateFor(ap, state.selectedDate)} € / ${escapeHTML(c.unit)}` : '';
            const chips = Object.entries(cs.byPatient).map(([pid, v]) =>
                `<button type="button" onclick="selectCashPatient('${escapeAttr(pid)}')" title="Seleziona ${escapeHTML(v.name)}" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg pc-soft text-xs font-semibold cursor-pointer" ${ap && ap.id === pid ? 'style="box-shadow:0 0 0 2px var(--ac)"' : ''}>${escapeHTML(v.name)}<span class="px-1.5 rounded-md pc-btn text-[11px]">${v.count}</span></button>`).join('')
                || `<span class="text-xs text-slate-400">Nessun paziente</span>`;
            return `<div class="pal-${c.color} bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between"><div>
                <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <div class="w-9 h-9 rounded-xl pc-ico flex items-center justify-center shrink-0"><i data-lucide="${catIconOf(c)}" class="w-5 h-5"></i></div>
                        <div class="min-w-0">
                            <h3 class="text-base font-bold text-slate-900 leading-tight truncate">${escapeHTML(c.name)}</h3>
                            <span class="text-xs font-semibold pc-mid tabular-nums">${rateTxt}</span>
                        </div>
                    </div>
                    <span class="text-base font-extrabold text-slate-900 tabular-nums">${fc(cs.euro)}</span>
                </div>
                <div class="mt-3.5 grid grid-cols-3 sm:grid-cols-4 gap-2">
                    ${list.length ? list.map(p => `<button type="button" onclick="selectCashPatient('${escapeAttr(p.id)}')" class="${ap && p.id === ap.id ? 'pc-btn' : 'pc-soft'} px-2 py-2.5 rounded-xl text-sm font-bold truncate cursor-pointer transition-colors">${escapeHTML(p.name)}</button>`).join('') : '<span class="col-span-full text-xs text-slate-400">Nessun paziente</span>'}
                </div>
                <div class="mt-2 flex justify-end">
                    <button type="button" onclick="openCashPatientsModal()" class="px-3 py-2 rounded-xl pc-soft text-xs font-bold cursor-pointer">+ Nuovo / Gestisci</button>
                </div>
                <div class="flex items-center justify-between gap-3 my-4">
                    <button type="button" onclick="updateCashPatientCount(-1)" aria-label="Riduci" class="w-11 h-11 ${BTN_MINUS}"><i data-lucide="minus" class="w-5 h-5"></i></button>
                    <div class="text-center">
                        <span class="text-2xl font-extrabold text-slate-900 tabular-nums block leading-none">${apCount}</span>
                        <span class="text-[11px] font-medium text-slate-500 mt-1 block truncate max-w-[140px]">${ap ? escapeHTML(ap.name) : '—'}</span>
                    </div>
                    <button type="button" onclick="updateCashPatientCount(1)" aria-label="Aumenta" class="w-11 h-11 ${BTN_PLUS}"><i data-lucide="plus" class="w-5 h-5"></i></button>
                </div>
                <div class="pt-2 border-t border-slate-100">
                    <span class="text-[11px] font-semibold text-slate-500 block mb-1.5">Pazienti trattati oggi (${cs.count})</span>
                    <div class="flex flex-wrap gap-1.5">${chips}</div>
                </div>
                <button type="button" onclick="openCashPayFromWork()" class="mt-3 w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer">Registra incasso</button>
            </div></div>`;
        }

        function selectCashPatient(id) {
            state.selectedCashPatient = id;
            persistChanges({ syncCloud: false, immediateCloud: false });
            renderWorkView();
        }

        // incasso registrato dalla schermata lavoro: paziente scelto, data e importo del giorno selezionato
        function openCashPayFromWork() {
            const p = cashById(state.selectedCashPatient);
            if (!p || p.deleted) { showToast('Aggiungi prima un paziente cash'); return; }
            openCashPayModal(p.id, false);
            cashPayWorkDate = state.selectedDate;
            document.getElementById('cash-pay-date').value = cashPayWorkDate;
            onCashPayPatientChange();
        }


        function updateCashPatientCount(delta) {
            const p = cashById(state.selectedCashPatient);
            if (!p || p.deleted) { showToast('Aggiungi prima un paziente cash'); return; }
            const rec = getDayRecord(state.selectedDate);
            const next = Math.max(0, (Number(rec.cash[p.id]) || 0) + delta);
            if (next === 0) delete rec.cash[p.id]; else rec.cash[p.id] = next;
            persistChanges();
            renderWorkView();
        }

        function setAmountCount(key, raw) {
            const rec = getDayRecord(state.selectedDate);
            const v = Math.round((parseFloat(String(raw).replace(',', '.')) || 0) * 100) / 100;
            if (v > 0) rec.counts[key] = v; else delete rec.counts[key];
            persistChanges();
            renderWorkView();
        }

        function renderAmountCard(c, rec) {
            const val = Number(rec.counts[c.id]) || 0;
            return `<div class="pal-${c.color} bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between"><div>
                <div class="flex items-center gap-2.5 pb-3 border-b border-slate-100 min-w-0">
                    <div class="w-9 h-9 rounded-xl pc-ico flex items-center justify-center shrink-0"><i data-lucide="${catIconOf(c)}" class="w-5 h-5"></i></div>
                    <h3 class="text-base font-bold text-slate-900 leading-tight truncate">${escapeHTML(c.name)}</h3>
                </div>
                <div class="mt-4 flex items-center gap-2">
                    <input type="number" step="0.01" min="0" inputmode="decimal" value="${val ? val.toFixed(2) : ''}" placeholder="0,00"
                        onchange="setAmountCount('${c.id}', this.value)"
                        class="flex-1 min-w-0 bg-slate-50 border border-slate-300 text-slate-900 text-base font-bold rounded-xl px-3 py-2.5 tabular-nums">
                    <span class="text-sm font-bold text-slate-500">€</span>
                </div>
            </div></div>`;
        }

        // ---- pazienti di RSA aperta e ADI (elenco per sottocategoria) ----
        // Note: il + e il - registrano solo un appunto per il giorno; non cambiano i conteggi del Lavoro.
        let domKey = null, domEditId = null;
        const isAdiKey = key => keyLabel(key).trim().toLowerCase() === 'adi';
        function domList(key) {
            return ((state.domPatients || {})[key] || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'it'));
        }
        function openDomPatients(key) {
            domKey = key;
            document.getElementById('dom-patients-title').textContent = 'Pazienti ' + keyLabel(key);
            document.getElementById('dom-patients-form').classList.add('hidden');
            renderDomPatientList();
            document.getElementById('dom-patients-modal').classList.remove('hidden');
            lucide.createIcons();
        }
        function periodoLabel(p) { return p.periodo === 'settimana' ? 'a settimana' : 'al mese'; }
        // accessi (note) registrati per il paziente in tutti i giorni
        function domCumulativeNotes(key, pid) {
            let n = 0;
            Object.values(state.dailyLogs).forEach(rec => {
                const v = rec && rec.domPat && rec.domPat[key] && rec.domPat[key][pid];
                if (v) n += Number(v) || 0;
            });
            return n;
        }
        function renderDomPatientList() {
            const adi = isAdiKey(domKey);
            const today = (state.dailyLogs[state.selectedDate] || {}).domPat || {};
            document.getElementById('dom-patients-list').innerHTML = domList(domKey).map(p => {
                const note = (today[domKey] || {})[p.id] || 0;
                const hasTot = p.totali !== null && p.totali !== undefined && p.totali !== '';
                const rem = hasTot ? Math.max(0, Number(p.totali) - domCumulativeNotes(domKey, p.id)) : null;
                const extra = adi && hasTot ? ` (${p.totali})<br>rimanenti: ${rem}` : '';
                const counter = adi && hasTot ? `
                    <div class="shrink-0 flex items-center gap-1">
                        <button type="button" onclick="domAccess('${escapeAttr(p.id)}', -1)" aria-label="Meno uno" class="w-7 h-7 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 flex items-center justify-center cursor-pointer"><i data-lucide="minus" class="w-3.5 h-3.5"></i></button>
                        <span class="w-5 text-center text-sm font-extrabold text-slate-900 tabular-nums">${note}</span>
                        <button type="button" onclick="domAccess('${escapeAttr(p.id)}', 1)" aria-label="Più uno" class="w-7 h-7 rounded-lg bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center cursor-pointer"><i data-lucide="plus" class="w-3.5 h-3.5"></i></button>
                    </div>` : '';
                const esaurito = rem === 0;
                return `
                <div class="p-3 rounded-xl ${esaurito ? 'pal-red pc-soft' : 'bg-slate-50 border border-slate-200/80'}">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <span class="text-sm font-bold text-slate-900 block truncate">${escapeHTML(p.name)}</span>
                            <span class="text-xs text-slate-500 block truncate">${escapeHTML(p.via || '') || '&nbsp;'}</span>
                            ${p.paese ? `<span class="text-xs text-slate-500 block truncate">${escapeHTML(p.paese)}</span>` : ''}
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            <button type="button" onclick="openDomPatientForm('${escapeAttr(p.id)}')" title="Modifica" class="p-2 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                            <button type="button" onclick="deleteDomPatient('${escapeAttr(p.id)}')" title="Elimina" class="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                        </div>
                    </div>
                    <div class="mt-2 flex items-center justify-between gap-2">
                        <span class="min-w-0 text-xs font-semibold text-slate-700">
                            <span class="font-extrabold text-slate-900 tabular-nums">${p.sedute}</span> ${periodoLabel(p)}${extra}
                        </span>
                        ${counter}
                    </div>
                </div>`;
            }).join('') || '<p class="text-xs text-slate-500">Nessun paziente. Tocca "Nuovo" per aggiungerne uno.</p>';
            lucide.createIcons();
        }
        function setDomPeriodoForm(v) {
            document.getElementById('dp-periodo').value = v;
            const on = 'px-3 py-2 text-xs font-bold bg-teal-600 text-white cursor-pointer';
            const off = 'px-3 py-2 text-xs font-bold bg-white text-slate-700 cursor-pointer';
            document.getElementById('dp-per-settimana').className = v === 'settimana' ? on : off;
            document.getElementById('dp-per-mese').className = v === 'mese' ? on : off;
        }
        function openDomPatientForm(id) {
            domEditId = id || null;
            const p = id ? domList(domKey).find(x => x.id === id) : null;
            const adi = isAdiKey(domKey);
            const inp = 'w-full bg-slate-50 border border-slate-300 text-slate-900 text-sm font-medium rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-teal-500';
            const periodo = p && p.periodo === 'settimana' ? 'settimana' : 'mese';
            const f = document.getElementById('dom-patients-form');
            f.innerHTML = `
                <form onsubmit="saveDomPatient(event)" class="space-y-2.5 p-3 rounded-xl border border-slate-200 bg-white">
                    <input type="text" required maxlength="60" placeholder="Nome e cognome" id="dp-name" value="${p ? escapeAttr(p.name) : ''}" class="${inp}">
                    <input type="text" maxlength="80" placeholder="Via" id="dp-via" value="${p ? escapeAttr(p.via || '') : ''}" class="${inp}">
                    <input type="text" maxlength="60" placeholder="Paese" id="dp-paese" value="${p ? escapeAttr(p.paese || '') : ''}" class="${inp}">
                    <div class="flex items-center gap-2">
                        <input id="dp-sedute" type="number" min="0" step="1" inputmode="numeric" required placeholder="Sedute" value="${p ? p.sedute : ''}" class="${inp} flex-1 min-w-0">
                        <input type="hidden" id="dp-periodo" value="${periodo}">
                        <div class="inline-flex rounded-xl border border-slate-300 overflow-hidden shrink-0">
                            <button type="button" id="dp-per-settimana" onclick="setDomPeriodoForm('settimana')">settimana</button>
                            <button type="button" id="dp-per-mese" onclick="setDomPeriodoForm('mese')">mese</button>
                        </div>
                    </div>
                    ${adi ? `<input id="dp-totali" type="number" min="0" step="1" inputmode="numeric" placeholder="Sedute totali (facoltativo)" value="${p && p.totali !== null && p.totali !== undefined ? p.totali : ''}" class="${inp}">` : ''}
                    <div class="flex gap-2 justify-end">
                        <button type="button" onclick="document.getElementById('dom-patients-form').classList.add('hidden')" class="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer">Annulla</button>
                        <button type="submit" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer">Salva</button>
                    </div>
                </form>`;
            setDomPeriodoForm(periodo);
            f.classList.remove('hidden');
        }
        function saveDomPatient(e) {
            e.preventDefault();
            const name = document.getElementById('dp-name').value.trim();
            if (!name) return;
            const via = document.getElementById('dp-via').value.trim();
            const paese = document.getElementById('dp-paese').value.trim();
            const sedute = Math.max(0, parseInt(document.getElementById('dp-sedute').value, 10) || 0);
            const periodo = document.getElementById('dp-periodo').value === 'settimana' ? 'settimana' : 'mese';
            const totEl = document.getElementById('dp-totali');
            const totali = totEl && totEl.value !== '' ? Math.max(0, parseInt(totEl.value, 10) || 0) : null;
            state.domPatients = state.domPatients || {};
            const list = state.domPatients[domKey] || (state.domPatients[domKey] = []);
            if (domEditId) {
                const p = list.find(x => x.id === domEditId);
                if (p) Object.assign(p, { name, via, paese, sedute, periodo, totali });
            } else {
                list.push({ id: 'dp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, via, paese, sedute, periodo, totali });
            }
            domEditId = null;
            persistChanges({ syncCloud: false });
            document.getElementById('dom-patients-form').classList.add('hidden');
            renderDomPatientList();
        }
        // +/- : solo nota del giorno, non entra nei conteggi
        function domAccess(pid, delta) {
            const rec = getDayRecord(state.selectedDate);
            rec.domPat = rec.domPat || {};
            const m = rec.domPat[domKey] || (rec.domPat[domKey] = {});
            const cur = Number(m[pid]) || 0;
            const next = Math.max(0, cur + delta);
            if (next === cur) return;
            if (next === 0) delete m[pid]; else m[pid] = next;
            persistChanges({ syncCloud: false });
            renderDomPatientList();
        }
        function deleteDomPatient(id) {
            const p = domList(domKey).find(x => x.id === id);
            if (!p || !confirm(`Eliminare ${p.name} dall'elenco di ${keyLabel(domKey)}?`)) return;
            state.domPatients[domKey] = (state.domPatients[domKey] || []).filter(x => x.id !== id);
            persistChanges({ syncCloud: false });
            renderDomPatientList();
        }

        function renderCategoryCard(c, ds, rec) {
            if (c.mode === 'cash') return renderCashCard(c, rec);
            if (c.mode === 'amount') return renderAmountCard(c, rec);
            const subs = activeSubs(c);
            const vsubs = subs.filter(s => !s.hidden);
            const b = ds.byCat[c.id] || { count: 0, euro: 0, subs: {} };
            const icon = catIconOf(c);
            const head = `
                <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <div class="w-9 h-9 rounded-xl pc-ico flex items-center justify-center shrink-0"><i data-lucide="${icon}" class="w-5 h-5"></i></div>
                        <div class="min-w-0">
                            <h3 class="text-base font-bold text-slate-900 leading-tight truncate">${escapeHTML(c.name)}</h3>
                        </div>
                    </div>
                    <span class="text-base font-extrabold text-slate-900 tabular-nums">${fc(b.euro)}</span>
                </div>`;

            let body;
            if (c.mode === 'patients') {
                if (!state.patients.includes(state.selectedPrivatePatient)) state.selectedPrivatePatient = state.patients[0] || 'Paziente 1';
                const ap = state.selectedPrivatePatient;
                const apCount = rec.privati[ap] || 0;
                const chips = Object.entries(rec.privati).filter(([, n]) => (Number(n) || 0) > 0).map(([pn, n]) =>
                    `<button type="button" onclick="selectPrivatePatient('${escapeAttr(pn)}')" title="Seleziona ${escapeHTML(pn)}" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg pc-soft text-xs font-semibold cursor-pointer" ${pn === ap ? 'style="box-shadow:0 0 0 2px var(--ac)"' : ''}>${escapeHTML(pn)}<span class="px-1.5 rounded-md pc-btn text-[11px]">${n}</span></button>`).join('')
                    || `<span class="text-xs text-slate-400">Nessun paziente</span>`;
                body = `
                    <div class="mt-3.5 grid grid-cols-3 sm:grid-cols-4 gap-2">
                        ${sortedNames(state.patients).map(p => `<button type="button" onclick="selectPrivatePatient('${escapeAttr(p)}')" class="${p === ap ? 'pc-btn' : 'pc-soft'} px-2 py-2.5 rounded-xl text-sm font-bold truncate cursor-pointer transition-colors">${escapeHTML(p)}</button>`).join('')}
                    </div>
                    <div class="mt-2 flex justify-end">
                        <button type="button" onclick="openPatientsModal()" class="px-3 py-2 rounded-xl pc-soft text-xs font-bold cursor-pointer">+ Nuovo / Gestisci</button>
                    </div>
                    <div class="flex items-center justify-between gap-3 my-4">
                        <button type="button" onclick="updatePrivatePatientCount(-1)" aria-label="Riduci" class="w-11 h-11 ${BTN_MINUS}"><i data-lucide="minus" class="w-5 h-5"></i></button>
                        <div class="text-center">
                            <span class="text-2xl font-extrabold text-slate-900 tabular-nums block leading-none">${apCount}</span>
                            <span class="text-[11px] font-medium text-slate-500 mt-1 block truncate max-w-[140px]">${escapeHTML(ap)}</span>
                        </div>
                        <button type="button" onclick="updatePrivatePatientCount(1)" aria-label="Aumenta" class="w-11 h-11 ${BTN_PLUS}"><i data-lucide="plus" class="w-5 h-5"></i></button>
                    </div>
                    <div class="pt-2 border-t border-slate-100">
                        <span class="text-[11px] font-semibold text-slate-500 block mb-1.5">Pazienti trattati oggi (${b.count})</span>
                        <div class="flex flex-wrap gap-1.5">${chips}</div>
                    </div>`;
            } else if (subs.length) {
                const rows = vsubs.map(s => ({ key: c.id + ':' + s.id, name: s.name }));
                if ((Number(rec.counts[c.id]) || 0) > 0) rows.push({ key: c.id, name: 'Altro' });
                body = `<div class="space-y-3 my-4">${rows.map(r => {
                    const sv = b.subs[r.key] || { count: 0, euro: 0 };
                    return `
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <span class="text-sm font-bold text-slate-900 block truncate">${escapeHTML(r.name)}</span>
                        </div>
                        <div class="flex items-center gap-2">
                            ${r.key.includes(':') && !isBonusKey(r.key) ? '<button type="button" onclick="openDomPatients(\'' + r.key + '\')" aria-label="Pazienti" title="Pazienti" class="w-10 h-10 ' + BTN_MINUS + '"><i data-lucide="user" class="w-4 h-4"></i></button>' : ''}
                            <button type="button" onclick="updateCount('${r.key}', -1)" aria-label="Riduci" class="w-10 h-10 ${BTN_MINUS}"><i data-lucide="minus" class="w-4 h-4"></i></button>
                            <span class="w-7 text-center text-lg font-extrabold text-slate-900 tabular-nums">${sv.count}</span>
                            <button type="button" onclick="updateCount('${r.key}', 1)" aria-label="Aumenta" class="w-10 h-10 ${BTN_PLUS}"><i data-lucide="plus" class="w-4 h-4"></i></button>
                        </div>
                    </div>`;
                }).join('')}</div>`;
            } else {
                body = `
                    <div class="flex items-center justify-between gap-3 my-5">
                        <button type="button" onclick="updateCount('${c.id}', -1)" aria-label="Riduci" class="w-12 h-12 ${BTN_MINUS}"><i data-lucide="minus" class="w-5 h-5"></i></button>
                        <div class="text-center">
                            <span class="text-4xl font-extrabold text-slate-900 tabular-nums block leading-none">${b.count}</span>
                            <span class="text-sm font-medium text-slate-500 mt-1 block">${escapeHTML(plural(c.unit, b.count))}</span>
                        </div>
                        <button type="button" onclick="updateCount('${c.id}', 1)" aria-label="Aumenta" class="w-12 h-12 ${BTN_PLUS}"><i data-lucide="plus" class="w-5 h-5"></i></button>
                    </div>`;
            }
            return `<div class="pal-${c.color} bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between"><div>${head}${body}</div></div>`;
        }

        function renderWorkView() {
            const dateInput = document.getElementById('work-date-input');
            const dateLabel = document.getElementById('selected-date-label');
            if (dateInput) dateInput.value = state.selectedDate;
            if (dateLabel) dateLabel.textContent = formatDateExtendedIT(state.selectedDate);

            const ds = getDayStats(state.selectedDate);
            const rec = getDayRecord(state.selectedDate);
            const cont = document.getElementById('services-container');
            if (cont && state.selectedDate < '2026-01-01') {
                cont.innerHTML = `<p class="col-span-full text-center text-sm text-slate-500 py-8">Lavoro giornaliero attivo dal 2026. Gli anni precedenti sono nel Report e negli Incassi.</p>`;
            } else if (cont) {
                cont.innerHTML = state.categories.filter(c => !c.deleted && c.mode !== 'amount' && c.id !== 'coopprog' && !hiddenIn(c, 'work')).map(c => renderCategoryCard(c, ds, rec)).join('')
                    || `<p class="col-span-full text-center text-sm text-slate-500 py-6">Nessuna categoria attiva: creane una dalle impostazioni.</p>`;
            }
            renderReport();
            lucide.createIcons();
        }

        // ---- modali di dettaglio ----
        function openInfoModal(title, subtitle, html) {
            document.getElementById('info-title').textContent = title;
            document.getElementById('info-subtitle').textContent = subtitle;
            document.getElementById('info-content').innerHTML = html;
            document.getElementById('info-modal').classList.remove('hidden');
            lucide.createIcons();
        }



        function patientRowsHTML(ms, closeFirst) {
            const entries = Object.entries(ms.privateByPatient).sort((a, b) => a[0].localeCompare(b[0], 'it'));
            const pc = (catById('privati') || {}).color || 'brown';
            if (!entries.length) return `<p class="text-xs text-slate-500">Nessun paziente privato registrato nel mese.</p>`;
            return entries.map(([pn, n]) => {
                const euro = ms.privateEuroByPatient[pn] || 0;
                return `
                    <button type="button" onclick="${closeFirst ? "closeModal('category-detail-modal'); " : ''}openPatientDetailModal('${escapeAttr(pn)}')"
                        class="pal-${pc} pc-soft w-full p-3 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer">
                        <div class="min-w-0">
                            <span class="text-sm font-bold block truncate">${escapeHTML(pn)}</span>
                            <span class="text-xs pc-mid tabular-nums">${n} ${n === 1 ? 'seduta' : 'sedute'}</span>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <span class="text-sm font-extrabold tabular-nums">${fc(euro)}</span>
                            <i data-lucide="chevron-right" class="w-4 h-4 pc-mid"></i>
                        </div>
                    </button>`;
            }).join('');
        }


        function openCategoryDetailModal(id, monthPrefix) {
            const c = catById(id);
            if (!c) return;
            const prefix = monthPrefix || reportPrefix();
            const ms = getMonthStats(prefix);
            const b = ms.byCat[id] || { count: 0, euro: 0, subs: {} };
            document.getElementById('category-detail-title').textContent = c.name;
            document.getElementById('category-detail-icon-wrap').className = 'w-9 h-9 rounded-xl pc-ico flex items-center justify-center';
            document.getElementById('category-detail-icon-wrap').innerHTML = `<i data-lucide="${catIconOf(c)}" class="w-5 h-5"></i>`;
            document.getElementById('category-detail-subtitle').textContent = getMonthLabelIT(prefix);

            const subTxt = Object.entries(b.subs).filter(([k]) => k.includes(':') && !isBonusKey(k)).map(([k, v]) => `${keyLabel(k)}: ${v.count}`).join(' · ');
            const accessi = countNoBonus(b);
            const bonusN = Object.entries(b.subs).filter(([k]) => isBonusKey(k)).reduce((a, [, v]) => a + v.count, 0);
            const top = `
                <div class="pal-${c.color} pc-soft p-4 rounded-xl flex items-center justify-between gap-2">
                    <div>
                        <span class="text-xs font-semibold pc-mid block">${maturatoTitle(prefix)}</span>
                        <span class="text-2xl font-extrabold tabular-nums">${fc(b.euro)}</span>
                        <span class="text-xs pc-mid block mt-0.5 tabular-nums">${c.mode === 'amount' ? '' : accessi + ' ' + plural(c.unit, accessi) + (subTxt ? ' (' + escapeHTML(subTxt) + ')' : '') + (bonusN ? ' + ' + bonusN : '')}</span>
                    </div>
                </div>`;
            let list;
            if (c.mode === 'patients') {
                list = `<h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Riepilogo pazienti</h4><div class="space-y-2">${patientRowsHTML(ms, true)}</div>`;
            } else {
                if (prefix.length === 4) {
                    // Tutti i mesi: un riepilogo per mese, dal più recente
                    const months = [];
                    for (let m = 12; m >= 1; m--) {
                        const mm = String(m).padStart(2, '0');
                        const bb = getMonthStats(`${prefix}-${mm}`).byCat[id];
                        if (!bb || (bb.count <= 0 && bb.euro <= 0)) continue;
                        const nAcc = countNoBonus(bb);
                        const action = isStorico() ? 'disabled' : 'onclick="openCategoryDetailModal(\'' + id + '\', \'' + prefix + '-' + mm + '\')"';
                        months.push(`
                            <button type="button" ${action} class="w-full p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-60 disabled:cursor-default flex items-center justify-between gap-2 text-left text-xs cursor-pointer">
                                <span class="font-semibold text-slate-800">${getMonthLabelIT(`${prefix}-${mm}`)}</span>
                                <span class="font-bold text-slate-900 tabular-nums shrink-0">${c.mode === 'amount' ? fc(bb.euro) : nAcc + ' ' + plural(c.unit, nAcc) + ' · ' + fc(bb.euro)}</span>
                            </button>`);
                    }
                    list = `<h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Dettaglio dei mesi</h4><div class="space-y-1.5">${months.join('') || '<p class="text-xs text-slate-500">Nessuna prestazione in questo anno.</p>'}</div>`;
                } else {
                    // mese scelto: le giornate, dalla più recente
                    const days = ms.daysBreakdown.filter(d => d.byCat[id]).slice().reverse();
                    const backBtn = document.getElementById('filter-month').value === 'all' ? `<button type="button" onclick="openCategoryDetailModal('${id}')" class="mb-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer">‹ Tutti i mesi</button>` : '';
                    list = `${backBtn}<h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Dettaglio giornate del mese</h4><div class="space-y-1.5">${days.length ? days.map(d => {
                        const bb = d.byCat[id];
                        const parts = Object.entries(bb.subs).filter(([k]) => k.includes(':') && !isBonusKey(k)).map(([k, v]) => `${keyLabel(k)}: ${v.count}`).join(' · ');
                        const nAcc = countNoBonus(bb);
                        return `
                            <button type="button" onclick="selectDateFromModal('${d.date}')" class="w-full p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-between gap-2 text-left text-xs cursor-pointer">
                                <div class="min-w-0"><span class="font-semibold text-slate-800 block">${formatWeekdayDMY(d.date)}</span>${parts ? `<span class="text-[11px] text-slate-500">${escapeHTML(parts)}</span>` : ''}</div>
                                <span class="font-bold text-slate-900 tabular-nums shrink-0">${c.mode === 'amount' ? fc(bb.euro) : nAcc + ' ' + plural(c.unit, nAcc) + ' · ' + fc(bb.euro)}</span>
                            </button>`;
                    }).join('') : '<p class="text-xs text-slate-500">Nessuna prestazione questo mese.</p>'}</div>`;
                }
            }
            document.getElementById('category-detail-content').innerHTML = `${top}<div>${list}</div>`;
            document.getElementById('category-detail-pay-btn').onclick = () => { closeModal('category-detail-modal'); openQuickPaymentModal(id); };
            document.getElementById('category-detail-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        // Privati: assegna gli incassi della categoria (che contengono il nome del paziente nella nota) alle sedute più vecchie
        function privatiUnpaidByDay(name) {
            const sessions = [];
            Object.keys(state.dailyLogs).sort().forEach(dk => {
                const n = Number(((state.dailyLogs[dk] || {}).privati || {})[name]) || 0;
                if (n > 0) sessions.push({ date: dk, euro: n * rateFor('privati', dk) });
            });
            const key = String(name).toLowerCase();
            const pl = state.payments
                .filter(p => p.cat === 'privati' && String(p.note || '').toLowerCase().includes(key))
                .slice().sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
            let idx = 0, rem = pl.length ? (Number(pl[0].amount) || 0) : 0;
            const out = {};
            sessions.forEach(x => {
                let need = x.euro, cover = null;
                while (need > 0.004 && idx < pl.length) {
                    if (rem <= 0.004) { idx++; rem = idx < pl.length ? (Number(pl[idx].amount) || 0) : 0; continue; }
                    const take = Math.min(rem, need);
                    need -= take; rem -= take; cover = pl[idx].id;
                }
                out[x.date] = { due: Math.round(Math.max(0, need) * 100) / 100, coverId: need <= 0.004 ? cover : null };
            });
            return out;
        }

        function openPatientDetailModal(name) {
            const prefix = reportPrefix();
            const sessions = getPatientTreatmentDates(prefix, name).slice().reverse();
            const totalCount = sessions.reduce((a, s) => a + s.count, 0);
            const totalEuro = sessions.reduce((a, s) => a + s.amount, 0);
            const pc = (catById('privati') || {}).color || 'brown';
            document.getElementById('patient-detail-title').textContent = name;
            document.getElementById('patient-detail-subtitle').textContent = `${getMonthLabelIT(prefix)} · Trattamenti`;
            const alloc = privatiUnpaidByDay(name);
            const dates = sessions.length ? sessions.map(s => {
                const al = alloc[s.date] || {};
                const paid = s.amount > 0 && al.due <= 0.004;
                const trash = paid && al.coverId ? `<button type="button" onclick="confirmDeletePayment('${escapeAttr(al.coverId)}')" title="Elimina il pagamento" class="w-7 h-7 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : '';
                return `
                <div class="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                    <button type="button" onclick="selectDateFromModal('${s.date}')" class="font-semibold text-slate-800 text-left cursor-pointer hover:underline">${formatWeekdayDMY(s.date)}</button>
                    <span class="flex items-center gap-2 shrink-0">
                        <span class="font-bold text-slate-900 tabular-nums">${fc(s.amount)}</span>
                        <span title="${paid ? 'Pagato' : 'Non pagato'}" class="w-7 h-7 rounded-lg border font-extrabold flex items-center justify-center ${paid ? 'bg-emerald-50 border-emerald-300 text-emerald-600' : 'bg-rose-50 border-rose-300 text-rose-600'}">${paid ? 'V' : 'X'}</span>
                        ${trash}
                    </span>
                </div>`;
            }).join('') : `<p class="text-xs text-slate-500">Nessuna seduta in questo mese.</p>`;
            document.getElementById('patient-detail-content').innerHTML = `
                <div class="pal-${pc} pc-soft p-4 rounded-xl">
                    <span class="text-xs font-semibold pc-mid block">Totale maturato del paziente</span>
                    <span class="text-2xl font-extrabold tabular-nums mt-0.5 block">${fc(totalEuro)}</span>
                    <span class="text-xs pc-mid tabular-nums">${totalCount} ${totalCount === 1 ? 'seduta effettuata' : 'sedute effettuate'}</span>
                </div>
                <div><h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Date trattamenti effettuati</h4><div class="space-y-1.5">${dates}</div></div>`;
            document.getElementById('patient-detail-pay-btn').onclick = () => { closeModal('patient-detail-modal'); openQuickPaymentModal('patient:' + name); };
            document.getElementById('patient-detail-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        // ---- incassi ----
        let payMonthPrefix = null;
        const activeCatOptions = (selected, includeId) => state.categories
            .filter(c => c.mode !== 'cash' && (!hiddenAll(c) || c.id === includeId) && (!c.deleted || c.id === includeId))
            .map(c => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${escapeHTML(c.name)}</option>`).join('');

        function openQuickPaymentModal(presetKey) {
            // il mese è quello scelto nel report (se è un mese preciso), altrimenti quello della data selezionata
            const rv = document.getElementById('view-rapporto');
            const rp = rv && !rv.classList.contains('hidden') ? reportPrefix() : '';
            const prefix = rp.length === 7 ? rp : state.selectedDate.slice(0, 7);
            payMonthPrefix = prefix;
            const ms = getMonthStats(prefix);
            let opts = `<option value="month">Totale mese (${fc(ms.totalEuro)})</option>` +
                state.categories.filter(c => !c.deleted && !hiddenAll(c) && c.mode !== 'cash').map(c => `<option value="cat:${c.id}">${escapeHTML(c.name)} mese (${fc((ms.byCat[c.id] || {}).euro || 0)})</option>`).join('');
            const pats = Object.keys(ms.privateByPatient);
            if (pats.length) {
                opts += `<optgroup label="Paziente Privato del Mese">` + pats.map(pn =>
                    `<option value="patient:${escapeHTML(pn)}">${escapeHTML(pn)} — ${fc(ms.privateEuroByPatient[pn] || 0)} (${ms.privateByPatient[pn]} sed.)</option>`).join('') + `</optgroup>`;
            }
            const src = document.getElementById('quick-pay-source');
            src.innerHTML = opts;
            src.value = !presetKey || presetKey === 'month' ? 'month' : (presetKey.startsWith('patient:') ? presetKey : 'cat:' + presetKey);
            document.getElementById('quick-pay-category').innerHTML = activeCatOptions(null, null);
            document.getElementById('quick-pay-date').value = getTodayISO();
            document.getElementById('quick-pay-note').value = '';
            onQuickPaySourceChange();
            document.getElementById('quick-payment-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        // importo base (maturato o inserito a mano); bollo e rivalsa si applicano sopra
        let quickBase = 0;
        function quickRecalc() {
            const bollo = !!(document.getElementById('quick-pay-bollo') || {}).checked;
            const riv = !!(document.getElementById('quick-pay-rivalsa') || {}).checked;
            let v = quickBase + (bollo ? 2 : 0);   // marca da bollo: +2 €
            if (riv) v = v * 1.04;                  // rivalsa INPS: 4% sul totale con bollo
            v = Math.round(v * 100) / 100;
            document.getElementById('quick-pay-amount').value = v > 0 ? v.toFixed(2) : '';
        }
        function toggleQuickBollo(on) { quickRecalc(); }
        function toggleQuickRivalsa(on) { quickRecalc(); }
        function onQuickAmountInput() {
            const v = parseFloat(document.getElementById('quick-pay-amount').value) || 0;
            const bollo = document.getElementById('quick-pay-bollo').checked;
            const riv = document.getElementById('quick-pay-rivalsa').checked;
            quickBase = Math.max(0, Math.round((v / (riv ? 1.04 : 1) - (bollo ? 2 : 0)) * 100) / 100);
        }

        function onQuickPaySourceChange() {
            const bolloEl = document.getElementById('quick-pay-bollo');
            if (bolloEl) bolloEl.checked = false;
            const rivEl = document.getElementById('quick-pay-rivalsa');
            if (rivEl) rivEl.checked = false;
            const v = document.getElementById('quick-pay-source').value;
            const selCat = v.startsWith('cat:') ? catById(v.slice(4)) : null;
            const isAmt = !!selCat && selCat.mode === 'amount';
            document.getElementById('quick-pay-rivalsa-wrap').classList.toggle('hidden', !isAmt);
            document.getElementById('quick-pay-bollo-wrap').classList.toggle('hidden', isAmt);
            const prefix = payMonthPrefix || state.selectedDate.slice(0, 7);
            const ms = getMonthStats(prefix);
            const cat = document.getElementById('quick-pay-category');
            const amt = document.getElementById('quick-pay-amount');
            const note = document.getElementById('quick-pay-note');
            const label = getMonthLabelIT(prefix);
            const setAmt = x => { amt.value = x > 0 ? x.toFixed(2) : ''; quickBase = x > 0 ? x : 0; };
            if (v.startsWith('cat:')) {
                const c = catById(v.slice(4));
                if (c) { cat.value = c.id; setAmt((ms.byCat[c.id] || {}).euro || 0); note.value = `${c.name} ${label}`; }
            } else if (v.startsWith('patient:')) {
                const pn = v.slice(8);
                if (catById('privati') && !catById('privati').deleted) cat.value = 'privati';
                setAmt(ms.privateEuroByPatient[pn] || 0);
                note.value = `${pn} (${label})`;
            } else {
                setAmt(ms.totalEuro);
                note.value = `Maturato ${label}`;
            }
        }

        function handleQuickPaymentSubmit(e) {
            e.preventDefault();
            const catId = document.getElementById('quick-pay-category').value;
            const amount = parseFloat(document.getElementById('quick-pay-amount').value);
            const date = document.getElementById('quick-pay-date').value;
            const note = document.getElementById('quick-pay-note').value.trim();
            if (!date || Number.isNaN(amount) || amount <= 0) return;
            const c = catById(catId);
            if (!c) { showToast('Categoria non valida'); return; }
            const src = document.getElementById('quick-pay-source').value || 'month';
            const prefix = payMonthPrefix || state.selectedDate.slice(0, 7);
            if (src === 'month' || src.startsWith('cat:')) {
                const cid = src.startsWith('cat:') ? src.slice(4) : null;
                const ms = getMonthStats(prefix);
                const maturato = cid ? ((ms.byCat[cid] || {}).euro || 0) : ms.totalEuro;
                const paid = state.payments.filter(p => (p.forMonth || String(p.date).slice(0, 7)) === prefix && (!cid || p.cat === cid)).reduce((a, p) => a + (Number(p.amount) || 0), 0);
                const remaining = Math.round((maturato - paid) * 100) / 100;
                // bollo (2 €) e rivalsa (4%) possono superare il maturato di poco
                if (amount > remaining + 2.5 + 0.05 * Math.max(remaining, 0)) {
                    if (!confirm(`L'importo (${fc(amount)}) supera il maturato ancora da incassare per questo mese (${fc(Math.max(remaining, 0))}).\n\nRegistrarlo lo stesso?`)) return;
                }
            }
            state.payments.push({
                id: 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                cat: catId, category: c ? c.name : '', amount, date, note,
                forMonth: payMonthPrefix || state.selectedDate.slice(0, 7)
            });
            persistChanges();
            closeModal('quick-payment-modal');
            if (!document.getElementById('view-rapporto').classList.contains('hidden')) { populateYearFilter(); renderRapporto(); }
            else renderWorkView();
            showToast('Incasso registrato');
        }

        function openEditPaymentModal(paymentId) {
            const p = state.payments.find(item => item.id === paymentId);
            if (!p) return;
            document.getElementById('edit-pay-id').value = p.id;
            document.getElementById('edit-pay-category').innerHTML = activeCatOptions(p.cat, p.cat);
            document.getElementById('edit-pay-amount').value = Number(p.amount || 0).toFixed(2);
            document.getElementById('edit-pay-date').value = p.date || getTodayISO();
            document.getElementById('edit-pay-note').value = p.note || '';
            document.getElementById('edit-payment-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        function handleEditPaymentSubmit(e) {
            e.preventDefault();
            const id = document.getElementById('edit-pay-id').value;
            const catId = document.getElementById('edit-pay-category').value;
            const amount = parseFloat(document.getElementById('edit-pay-amount').value);
            const date = document.getElementById('edit-pay-date').value;
            const note = document.getElementById('edit-pay-note').value.trim();
            if (!id || !date || Number.isNaN(amount) || amount <= 0) return;
            const idx = state.payments.findIndex(item => item.id === id);
            if (idx === -1) return;
            const c = catById(catId);
            state.payments[idx] = { ...state.payments[idx], cat: catId, category: c ? c.name : state.payments[idx].category, amount, date, note };
            persistChanges();
            closeModal('edit-payment-modal');
            populateYearFilter();
            renderPayments();
            showToast('Incasso aggiornato');
            if (reportCat !== null) openPaymentReport(reportCat);
        }

        const payCatName = p => { const c = catById(p.cat); return c ? c.name : (p.category || 'Altro'); };



        function exportPaymentsCSV() {
            const rows = periodPayments().list.slice().sort((a, b) => a.date.localeCompare(b.date)).map(p => [
                p.date || '', payCatName(p), Number(p.amount || 0).toFixed(2).replace('.', ','),
                `"${String(p.note || '').replace(/"/g, '""')}"`
            ]);
            const csv = [['Data', 'Categoria', 'Importo EUR', 'Descrizione'].join(';'), ...rows.map(r => r.join(';'))].join('\n');
            const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `incassi_${document.getElementById('filter-year').value || 'tutti'}_${document.getElementById('filter-month').value || 'all'}.csv`;
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('Esportazione CSV completata');
        }

        // ---- impostazioni ----
        function openSettingsModal() {
            renderSettings();
            document.getElementById('settings-modal').classList.remove('hidden');
        }

        const IC_BTN = 'p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer';

        function renderSettings() {
            const on = 'border-teal-500 bg-teal-50 text-teal-800';
            const off = 'border-slate-200 bg-white text-slate-600';
            const subRow = (c, s) => `
                <div class="flex items-center justify-between gap-2 pl-5 text-xs" style="${s.hidden ? 'opacity:.55' : ''}">
                    <span class="font-semibold text-slate-700 truncate">${escapeHTML(s.name)}</span>
                    <span class="flex shrink-0">
                        <button type="button" onclick="toggleHidden('sub','${c.id}','${s.id}')" class="${IC_BTN}" title="${s.hidden ? 'Nascosta: tocca per mostrare' : 'Visibile: tocca per nascondere'}"><i data-lucide="${s.hidden ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5"></i></button>
                        <button type="button" onclick="openCatForm('sub','${s.id}','${c.id}')" class="${IC_BTN}" title="Modifica"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
                        <button type="button" onclick="deleteSub('${c.id}','${s.id}')" class="${IC_BTN}" title="Elimina"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                    </span>
                </div>`;
            let html = state.categories.filter(c => !c.deleted).map(c => `
                <div class="pal-${c.color} p-3 rounded-xl border border-slate-200 bg-slate-50/70" style="${hiddenAll(c) ? 'opacity:.55' : ''}">
                    <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0"><span class="w-3 h-3 rounded-full pc-dot shrink-0"></span><span class="text-sm font-bold text-slate-900 truncate">${escapeHTML(c.name)}</span></div>
                        <span class="flex shrink-0">
                            <button type="button" onclick="openScreensModal('${c.id}')" class="${IC_BTN}" title="Dove mostrare"><i data-lucide="${(c.hideIn || []).length ? 'eye-off' : 'eye'}" class="w-4 h-4"></i></button>
                            <button type="button" onclick="openCatForm('cat','${c.id}')" class="${IC_BTN}" title="Modifica"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                            <button type="button" onclick="deleteCat('${c.id}')" class="${IC_BTN}" title="Elimina"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                        </span>
                    </div>
                    ${(c.mode === 'patients' || c.mode === 'cash') ? '' : `<div class="mt-1.5 space-y-0.5">${activeSubs(c).map(s => subRow(c, s)).join('')}
                        <button type="button" onclick="openCatForm('sub',null,'${c.id}')" class="ml-5 mt-1 text-[11px] font-bold pc-mid cursor-pointer">+ Sottocategoria</button></div>`}
                </div>`).join('');
            html += `<button type="button" onclick="openCatForm('cat',null)" class="w-full px-3 py-2.5 rounded-xl border-2 border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 text-sm font-bold cursor-pointer">+ Nuova categoria</button>`;

            const gone = [];
            state.categories.forEach(c => {
                if (c.deleted && !c.purged) gone.push(`<div class="flex items-center justify-between gap-2 text-xs"><span class="text-slate-500 truncate">${escapeHTML(c.name)}</span><button type="button" onclick="restoreCat('${c.id}')" class="text-[11px] font-bold text-teal-700 cursor-pointer shrink-0">Ripristina</button><button type="button" onclick="purgeCat('${c.id}')" class="text-[11px] font-bold text-rose-700 cursor-pointer shrink-0">Elimina definitivamente</button></div>`);
                (c.subs || []).forEach(s => { if (s.deleted && !s.purged && !c.deleted) gone.push(`<div class="flex items-center justify-between gap-2 text-xs"><span class="text-slate-500 truncate">${escapeHTML(c.name)} › ${escapeHTML(s.name)}</span><button type="button" onclick="restoreSub('${c.id}','${s.id}')" class="text-[11px] font-bold text-teal-700 cursor-pointer shrink-0">Ripristina</button><button type="button" onclick="purgeSub('${c.id}','${s.id}')" class="text-[11px] font-bold text-rose-700 cursor-pointer shrink-0">Elimina definitivamente</button></div>`); });
            });
            if (gone.length) html += `<div class="p-3 rounded-xl border border-slate-200 space-y-1.5"><span class="text-[11px] font-bold text-slate-500 uppercase">Eliminate (i dati restano)</span>${gone.join('')}</div>`;
            document.getElementById('settings-cats').innerHTML = html;
            lucide.createIcons();
        }

        function afterCatChange() {
            persistChanges();
            renderSettings();
            renderWorkView();
            renderPayments();
        }

        function deleteCat(id) {
            const c = catById(id);
            if (!c || !confirm(`Eliminare la categoria "${c.name}"?\n\nI dati già registrati restano nei riepiloghi e negli incassi; non potrai più aggiungere nuove prestazioni. Potrai ripristinarla dalle impostazioni.`)) return;
            c.deleted = true;
            afterCatChange();
            showToast('Categoria eliminata');
        }
        function purgeCat(id) {
            const c = catById(id);
            if (!c || !confirm(`Eliminare DEFINITIVAMENTE la categoria "${c.name}"?\n\nNon potrai ripristinarla. I dati già registrati (conteggi, maturato e incassi) restano visibili nei report e negli incassi.`)) return;
            c.deleted = true;
            c.purged = true;
            afterCatChange();
            showToast('Categoria eliminata definitivamente');
        }

        function deleteSub(cid, sid) {
            const c = catById(cid), s = c && c.subs.find(x => x.id === sid);
            if (!s || !confirm(`Eliminare la sottocategoria "${s.name}"?\n\nI dati già registrati restano; non potrai più aggiungere nuove prestazioni. Potrai ripristinarla dalle impostazioni.`)) return;
            s.deleted = true;
            afterCatChange();
            showToast('Sottocategoria eliminata');
        }
        function purgeSub(cid, sid) {
            const c = catById(cid), s = c && c.subs.find(x => x.id === sid);
            if (!s || !confirm(`Eliminare DEFINITIVAMENTE la sottocategoria "${s.name}"?\n\nNon potrai ripristinarla. I dati già registrati restano visibili nei report e negli incassi.`)) return;
            s.deleted = true;
            s.purged = true;
            afterCatChange();
            showToast('Sottocategoria eliminata definitivamente');
        }
        let screensCatId = null;
        const SCREEN_LABELS = { work: 'Lavoro', report: 'Report & incassi' };
        function openScreensModal(cid) {
            const c = catById(cid);
            if (!c) return;
            screensCatId = cid;
            document.getElementById('screens-subtitle').textContent = c.name;
            renderScreensModal();
            document.getElementById('screens-modal').classList.remove('hidden');
            lucide.createIcons();
        }
        function renderScreensModal() {
            const c = catById(screensCatId);
            if (!c) return;
            document.getElementById('screens-body').innerHTML = HIDE_SCREENS.map(k => `
                <label class="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                    <span class="text-sm font-bold text-slate-900">Mostra in ${SCREEN_LABELS[k]}</span>
                    <input type="checkbox" class="w-4 h-4 accent-teal-600" ${hiddenIn(c, k) ? '' : 'checked'} onchange="setScreenShown('${k}', this.checked)">
                </label>`).join('');
        }
        function setScreenShown(key, shown) {
            const c = catById(screensCatId);
            if (!c) return;
            const set = new Set(c.hideIn || []);
            if (shown) set.delete(key); else set.add(key);
            c.hideIn = HIDE_SCREENS.filter(k => set.has(k));
            afterCatChange();
            renderScreensModal();
            lucide.createIcons();
        }
        // giorni lavorati del mese: solo i giorni con prestazioni (non quelli con il solo importo mensile)
        function monthWorkStats(ms) {
            const isWork = ds => Object.entries(ds.byCat).some(([id, b]) => { const c = catById(id); return b.count > 0 && (!c || c.mode !== 'amount'); });
            const days = ms.daysBreakdown.filter(isWork).length;
            const amtEuro = Object.entries(ms.byCat).reduce((a, [id, b]) => { const c = catById(id); return c && c.mode === 'amount' ? a + b.euro : a; }, 0);
            return { days, amtEuro, avg: days ? (ms.totalEuro - amtEuro) / days : 0 };
        }

        function toggleHidden(kind, cid, sid) {
            const c = catById(cid);
            if (!c) return;
            let item = c;
            if (kind === 'sub') { item = (c.subs || []).find(x => x.id === sid); if (!item) return; }
            item.hidden = !item.hidden;
            afterCatChange();
            showToast(item.hidden ? 'Nascosta in lavoro, report e incassi' : 'Di nuovo visibile');
        }
        function restoreCat(id) { const c = catById(id); if (c) { c.deleted = false; afterCatChange(); } }
        function restoreSub(cid, sid) { const c = catById(cid), s = c && c.subs.find(x => x.id === sid); if (s) { s.deleted = false; afterCatChange(); } }

        let catForm = null;
        // editor della tariffa, usato dentro la modifica di categoria o sottocategoria
        function rateEditorInner(key) {
            const inp = 'bg-slate-50 border border-slate-300 text-slate-900 text-sm font-bold rounded-xl px-3 py-2 focus:ring-2 focus:ring-teal-500 tabular-nums';
            return `
                <div class="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-bold text-slate-600">Tariffa a prestazione</span>
                        <span class="text-xs text-slate-500 tabular-nums">oggi ${fc(curRate(key))}</span>
                    </div>
                    <div class="flex flex-wrap items-end gap-2">
                        <div><label class="block text-[11px] font-semibold text-slate-500 mb-0.5" for="rate-val-${key}">Nuova tariffa (€)</label>
                            <input id="rate-val-${key}" type="number" step="0.01" min="0" inputmode="decimal" value="${curRate(key)}" class="w-24 ${inp}"></div>
                        <div><label class="block text-[11px] font-semibold text-slate-500 mb-0.5" for="rate-from-${key}">Valida dal</label>
                            <input id="rate-from-${key}" type="date" value="${getTodayISO()}" class="${inp}"></div>
                        <button type="button" onclick="saveRate('${key}')" class="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer">Salva tariffa</button>
                    </div>
                    <ul class="text-[11px] text-slate-500 space-y-0.5">${(state.rateHistory[key] || []).map(e => `<li>${e.from === '0000-01-01' ? 'Iniziale' : 'dal ' + formatDateShortIT(e.from)}: <b>${fc(e.rate)}</b></li>`).join('')}</ul>
                </div>`;
        }

        function afterRateSave(key) {
            const box = document.getElementById('rate-box-' + key);
            if (box) box.innerHTML = rateEditorInner(key);
            renderSettings();
            renderWorkView();
            renderPayments();
            lucide.createIcons();
        }

        function openCatForm(kind, id, parentId) {
            catForm = { kind, id, parentId };
            const parent = parentId ? catById(parentId) : null;
            const item = kind === 'cat' ? (id ? catById(id) : null) : (id ? parent.subs.find(s => s.id === id) : null);
            const title = (id ? 'Modifica ' : 'Nuova ') + (kind === 'cat' ? 'categoria' : 'sottocategoria');
            const inp = 'w-full bg-slate-50 border border-slate-300 text-slate-900 text-sm font-bold rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-teal-500';
            const cur = item && kind === 'cat' ? item.color : 'blue';
            const curIcon = kind === 'cat' && item ? catIconOf(item) : 'activity';
            const iconList = CAT_ICONS.includes(curIcon) ? CAT_ICONS : [curIcon].concat(CAT_ICONS);
            const icons = kind !== 'cat' ? '' : `
                <div><span class="block text-xs font-semibold text-slate-600 mb-1.5">Icona</span>
                <div class="grid grid-cols-6 gap-2">${iconList.map(n => `
                    <label class="cursor-pointer" title="${n}"><input type="radio" name="cf-icon" value="${n}" class="peer sr-only" ${n === curIcon ? 'checked' : ''}>
                    <span class="flex items-center justify-center h-10 rounded-xl border-2 border-slate-200 bg-white text-slate-600 peer-checked:border-teal-500 peer-checked:bg-teal-50 peer-checked:text-teal-700"><i data-lucide="${n}" class="w-5 h-5"></i></span></label>`).join('')}</div></div>`;
            const colors = kind !== 'cat' ? '' : `
                <div><span class="block text-xs font-semibold text-slate-600 mb-1.5">Colore</span>
                <div class="flex flex-wrap gap-2">${Object.keys(PALETTES).map(n => `
                    <label class="cursor-pointer" title="${PALETTE_NAMES[n]}"><input type="radio" name="cf-color" value="${n}" class="peer sr-only" ${n === cur ? 'checked' : ''}>
                    <span class="block w-8 h-8 rounded-full border-2 border-white ring-1 ring-slate-300 peer-checked:ring-4 peer-checked:ring-slate-800" style="background:${PALETTES[n][3]}"></span></label>`).join('')}</div></div>`;
            const rate = id ? '' : `
                <div><label class="block text-xs font-semibold text-slate-600 mb-1" for="cf-rate">Tariffa (€ a prestazione)</label>
                <input id="cf-rate" type="number" step="0.01" min="0" inputmode="decimal" value="${kind === 'sub' ? curRate(parentId) : ''}" placeholder="0" class="${inp}"></div>`;
            const modeBlock = kind === 'cat' && !id ? `
                <div><span class="block text-xs font-semibold text-slate-600 mb-1.5">Tipo</span>
                <div class="grid grid-cols-2 gap-2">
                    <label class="cursor-pointer"><input type="radio" name="cf-mode" value="count" class="peer sr-only" checked onchange="setCfMode(this.value)">
                    <span class="block text-center text-sm font-bold py-2.5 rounded-xl border-2 border-slate-200 bg-white text-slate-600 peer-checked:border-teal-500 peer-checked:bg-teal-50 peer-checked:text-teal-700">Conteggio +/−</span></label>
                    <label class="cursor-pointer"><input type="radio" name="cf-mode" value="amount" class="peer sr-only" onchange="setCfMode(this.value)">
                    <span class="block text-center text-sm font-bold py-2.5 rounded-xl border-2 border-slate-200 bg-white text-slate-600 peer-checked:border-teal-500 peer-checked:bg-teal-50 peer-checked:text-teal-700">Importo (€)</span></label>
                </div></div>` : '';
            const itemRef = kind === 'cat' ? (id ? catById(id) : null) : (id ? catById(parentId).subs.find(x => x.id === id) : null);
            const rateKey = !id ? null
                : kind === 'sub' ? parentId + ':' + id
                : (itemRef && itemRef.mode === 'count' && activeSubs(itemRef).length === 0 ? id : null);
            const rateBox = rateKey ? `<div><span class="block text-xs font-semibold text-slate-600 mb-1.5">Tariffa</span><div id="rate-box-${rateKey}">${rateEditorInner(rateKey)}</div></div>` : '';
            document.getElementById('cat-form-title').textContent = title;
            document.getElementById('cat-form-body').innerHTML = `
                <div><label class="block text-xs font-semibold text-slate-600 mb-1" for="cf-name">Nome</label>
                <input id="cf-name" type="text" maxlength="40" required value="${item ? escapeHTML(item.name) : ''}" class="${inp}"></div>${colors}${icons}${modeBlock}${rate}${rateBox}`;
            document.getElementById('cat-form-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        function setCfMode(m) {
            const r = document.getElementById('cf-rate');
            if (r) r.closest('div').classList.toggle('hidden', m === 'amount');
        }

        function saveCatForm(e) {
            e.preventDefault();
            const f = catForm;
            const name = document.getElementById('cf-name').value.trim();
            if (!name) return;
            const rateEl = document.getElementById('cf-rate');
            const rate = rateEl ? (parseFloat(String(rateEl.value).replace(',', '.')) || 0) : 0;
            if (f.kind === 'cat') {
                const color = (document.querySelector('input[name="cf-color"]:checked') || {}).value || 'gray';
                const icon = (document.querySelector('input[name="cf-icon"]:checked') || {}).value || 'activity';
                if (f.id) { const c = catById(f.id); c.name = name; c.color = color; c.icon = icon; }
                else {
                    const id = 'c' + Date.now().toString(36);
                    const amount = ((document.querySelector('input[name="cf-mode"]:checked') || {}).value === 'amount');
                    state.categories.push({ id, name, color, icon, mode: amount ? 'amount' : 'count', unit: amount ? 'fattura' : 'prestazione', deleted: false, subs: [] });
                    state.rateHistory[id] = [{ from: '0000-01-01', rate: amount ? 1 : rate }];
                }
            } else {
                const c = catById(f.parentId);
                if (f.id) c.subs.find(s => s.id === f.id).name = name;
                else {
                    const sid = 's' + Date.now().toString(36);
                    c.subs.push({ id: sid, name, deleted: false });
                    state.rateHistory[c.id + ':' + sid] = [{ from: '0000-01-01', rate }];
                }
            }
            closeModal('cat-form-modal');
            afterCatChange();
            showToast('Salvato');
        }

        // ---- tariffe ----
        function openCatsModal() {
            renderSettings();
            document.getElementById('categories-modal').classList.remove('hidden');
            lucide.createIcons();
        }



        function saveRate(key) {
            const val = parseFloat(String(document.getElementById('rate-val-' + key).value).replace(',', '.'));
            const from = document.getElementById('rate-from-' + key).value || getTodayISO();
            if (!Number.isFinite(val) || val < 0) { showToast('Tariffa non valida'); return; }
            const hist = (state.rateHistory[key] || []).filter(e => e.from !== from);
            hist.push({ from, rate: Math.round(val * 100) / 100 });
            hist.sort((a, b) => (a.from < b.from ? -1 : 1));
            hist[0].from = '0000-01-01';
            state.rateHistory[key] = hist;
            persistChanges();
            afterRateSave(key);
            renderWorkView();
            renderPayments();
            showToast('Tariffa salvata');
        }


        // ---- Privati Cash: gestione pazienti e tariffe ----
        let cashEditId = null;
        const CASH_INP = 'bg-slate-50 border border-slate-300 text-slate-900 text-sm rounded-xl p-2.5 focus:ring-indigo-500 focus:border-indigo-500';

        function openCashPatientsModal() {
            const list = sortCashList(activeCash());
            cashEditId = (cashById(state.selectedCashPatient) && !cashById(state.selectedCashPatient).deleted) ? state.selectedCashPatient : (list[0] ? list[0].id : null);
            renderCashModal();
            document.getElementById('cash-patients-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        function renderCashModal() {
            const list = sortCashList(activeCash());
            const p = cashEditId ? cashById(cashEditId) : null;
            const today = getTodayISO();
            let html = `
                <form onsubmit="handleAddCashPatient(event)">
                    <label class="block text-xs font-semibold text-slate-600 mb-1" for="cash-new-name">Nuovo paziente e tariffa</label>
                    <div class="flex gap-2">
                        <input type="text" id="cash-new-name" placeholder="Nome paziente..." required class="flex-1 min-w-0 ${CASH_INP}">
                        <input type="number" id="cash-new-rate" step="0.01" min="0" inputmode="decimal" placeholder="€" required aria-label="Tariffa" class="w-24 ${CASH_INP} tabular-nums">
                        <button type="submit" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer shrink-0">Aggiungi</button>
                    </div>
                </form>`;
            if (p && !p.deleted) {
                html += `
                <div class="pt-3 border-t border-slate-100 space-y-3">
                    <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1" for="cash-edit-select">Modifica paziente</label>
                        <select id="cash-edit-select" onchange="onCashEditSelect(this.value)" class="w-full bg-slate-50 border border-slate-300 text-slate-900 text-sm font-medium rounded-xl p-2.5 cursor-pointer">
                            ${list.map(x => `<option value="${escapeHTML(x.id)}" ${x.id === p.id ? 'selected' : ''}>${escapeHTML(x.name)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block text-xs font-semibold text-slate-600 mb-1" for="cash-edit-name">Nome</label>
                        <input type="text" id="cash-edit-name" value="${escapeHTML(p.name)}" maxlength="40" class="w-full ${CASH_INP}">
                    </div>
                    <div class="flex flex-wrap items-end gap-2">
                        <div>
                            <label class="block text-xs font-semibold text-slate-600 mb-1" for="cash-edit-rate">Tariffa (€)</label>
                            <input type="number" id="cash-edit-rate" step="0.01" min="0" inputmode="decimal" value="${cashRateFor(p, today)}" class="w-24 ${CASH_INP} tabular-nums">
                        </div>
                        <div>
                            <label class="block text-xs font-semibold text-slate-600 mb-1" for="cash-edit-from">Valida dal</label>
                            <input type="date" id="cash-edit-from" value="${today}" class="${CASH_INP}">
                        </div>
                    </div>
                    <p class="text-[11px] text-slate-500">Se cambi la tariffa, vale solo dalla data indicata: sedute e totali precedenti restano invariati.</p>
                    <ul class="text-[11px] text-slate-500 space-y-0.5">${p.rates.map(e => `<li>${e.from === '0000-01-01' ? 'Iniziale' : 'dal ' + formatDateShortIT(e.from)}: <b>${fc(e.rate)}</b></li>`).join('')}</ul>
                    <div class="flex gap-2">
                        <button type="button" onclick="handleSaveCashPatient()" class="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer">Salva modifiche</button>
                        <button type="button" onclick="handleRemoveCashPatient()" class="px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-sm font-semibold cursor-pointer shrink-0">Rimuovi</button>
                    </div>
                </div>`;
            }
            const removed = sortCashList(state.cashPatients.filter(x => x.deleted));
            html += `
                <div class="pt-3 border-t border-slate-100">
                    <button type="button" onclick="document.getElementById('cash-archive-list').classList.toggle('hidden')"
                        class="w-full flex items-center justify-between px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-bold text-slate-700 cursor-pointer">
                        <span>Archivio</span><span class="text-xs font-semibold text-slate-500">${removed.length} ${removed.length === 1 ? 'paziente' : 'pazienti'} rimossi</span>
                    </button>
                    <div id="cash-archive-list" class="hidden mt-2 space-y-1.5">
                        ${removed.map(x => `
                            <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-white">
                                <span class="text-sm font-semibold text-slate-800 truncate">${escapeHTML(x.name)}</span>
                                <span class="flex items-center gap-1.5 shrink-0">
                                    <button type="button" onclick="restoreCashPatient('${escapeAttr(x.id)}')" class="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold cursor-pointer">Riaggiungi</button>
                                    <button type="button" onclick="purgeCashPatient('${escapeAttr(x.id)}')" title="Elimina definitivamente" class="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                                </span>
                            </div>`).join('') || '<p class="text-xs text-slate-500 px-1">Nessun paziente archiviato.</p>'}
                    </div>
                </div>`;
            document.getElementById('cash-patients-body').innerHTML = html;
        }

        function purgeCashPatient(id) {
            const p = cashById(id);
            if (!p || !p.deleted) return;
            if (!confirm(`Eliminare DEFINITIVAMENTE "${p.name}"?\n\nVerranno cancellate anche tutte le sue sedute e i suoi incassi. Non si può annullare.`)) return;
            state.cashPatients = state.cashPatients.filter(x => x.id !== id);
            state.cashPayments = state.cashPayments.filter(x => x.patientId !== id);
            Object.values(state.dailyLogs).forEach(rec => { if (rec && rec.cash) delete rec.cash[id]; });
            if (state.selectedCashPatient === id) state.selectedCashPatient = (activeCash()[0] || {}).id || '';
            persistChanges({ syncCloud: false });
            renderCashModal();
            renderWorkView();
            renderPayments();
            showToast(`Eliminato definitivamente: ${p.name}`);
        }

        function restoreCashPatient(id) {
            const p = cashById(id);
            if (!p) return;
            p.deleted = false;
            state.selectedCashPatient = p.id;
            persistChanges({ syncCloud: false });
            renderCashModal();
            renderWorkView();
            renderPayments();
            showToast(`Riaggiunto: ${p.name}`);
        }

        function onCashEditSelect(id) { cashEditId = id; renderCashModal(); }

        function handleAddCashPatient(e) {
            e.preventDefault();
            const name = document.getElementById('cash-new-name').value.trim();
            const rate = parseFloat(String(document.getElementById('cash-new-rate').value).replace(',', '.'));
            if (!name) return;
            if (!Number.isFinite(rate) || rate < 0) { showToast('Tariffa non valida'); return; }
            if (activeCash().some(p => p.name.toLowerCase() === name.toLowerCase())) { showToast('Esiste già un paziente con questo nome'); return; }
            // se esiste un paziente rimosso con lo stesso nome lo riattiva: lo storico resta suo
            let p = state.cashPatients.find(x => x.deleted && x.name.toLowerCase() === name.toLowerCase());
            if (p) {
                p.deleted = false;
                if (Math.abs(rate - cashRateFor(p, getTodayISO())) > 0.004) setCashRate(p, rate, getTodayISO());
            } else {
                p = { id: 'cp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, deleted: false, rates: [{ from: '0000-01-01', rate: Math.round(rate * 100) / 100 }] };
                state.cashPatients.push(p);
            }
            state.selectedCashPatient = p.id;
            persistChanges();
            closeModal('cash-patients-modal');
            renderWorkView();
            showToast(`Aggiunto e selezionato: ${name}`);
        }

        function handleSaveCashPatient() {
            const p = cashById(cashEditId);
            if (!p) return;
            const name = document.getElementById('cash-edit-name').value.trim();
            const rate = parseFloat(String(document.getElementById('cash-edit-rate').value).replace(',', '.'));
            const from = document.getElementById('cash-edit-from').value || getTodayISO();
            if (!name) return;
            if (!Number.isFinite(rate) || rate < 0) { showToast('Tariffa non valida'); return; }
            if (activeCash().some(x => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) { showToast('Esiste già un paziente con questo nome'); return; }
            p.name = name;
            if (Math.abs(rate - cashRateFor(p, from)) > 0.004) setCashRate(p, rate, from);
            state.selectedCashPatient = p.id;
            persistChanges();
            closeModal('cash-patients-modal');
            renderWorkView();
            renderPayments();
            showToast('Paziente cash salvato');
        }

        function handleRemoveCashPatient() {
            const p = cashById(cashEditId);
            if (!p || !confirm(`Rimuovere "${p.name}" dal menù?\n\nSedute, totali e tariffe già registrati restano invariati.`)) return;
            p.deleted = true;
            const list = sortCashList(activeCash());
            if (state.selectedCashPatient === p.id) state.selectedCashPatient = list[0] ? list[0].id : '';
            persistChanges();
            closeModal('cash-patients-modal');
            renderWorkView();
            renderPayments();
            showToast(`Rimosso dal menù: ${p.name}`);
        }

        // ---- Totale Privati Cash (schermata incassi, gruppo 2: separato dal gruppo 1) ----
        // maturato = sedute x tariffa del giorno; incassato = incassi registrati a mano; da incassare = differenza
        // quanto resta da pagare per ogni seduta cash: i pagamenti coprono le sedute piu' vecchie.
        // per ogni giorno: { due: cosa resta da pagare, cover: data dell'ultimo pagamento che ha chiuso la seduta }
        function cashUnpaidByDay() {
            const days = {};
            Object.keys(state.dailyLogs).sort().forEach(dk => {
                Object.entries(getCashDayStats(dk).byPatient).forEach(([id, v]) => {
                    (days[id] = days[id] || []).push({ date: dk, euro: v.euro });
                });
            });
            const pays = {};
            state.cashPayments.forEach(p => { (pays[p.patientId] = pays[p.patientId] || []).push(p); });
            const out = {};
            Object.entries(days).forEach(([id, list]) => {
                const pl = (pays[id] || []).slice().sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
                let idx = 0, rem = pl.length ? (Number(pl[0].amount) || 0) : 0;
                out[id] = {};
                list.forEach(x => {
                    let need = x.euro, cover = null, coverId = null;
                    while (need > 0.004 && idx < pl.length) {
                        if (rem <= 0.004) {
                            idx++;
                            rem = idx < pl.length ? (Number(pl[idx].amount) || 0) : 0;
                            continue;
                        }
                        const take = Math.min(rem, need);
                        need -= take; rem -= take; cover = pl[idx].date; coverId = pl[idx].id;
                    }
                    const done = need <= 0.004;
                    out[id][x.date] = { due: Math.round(Math.max(0, need) * 100) / 100, cover: done ? cover : null, coverId: done ? coverId : null };
                });
            });
            return out;
        }

        // testo "pagate a mese anno" (sempre con l'anno)
        function cashPaidLabel(ym) {
            return 'pagate a ' + getMonthNameIT(ym.slice(5, 7)).toLowerCase() + ' ' + ym.slice(0, 4);
        }
        // stessa scritta in piccolo e su due righe ("pagate a" / "mese anno")
        function cashPaidHTML(label) {
            const i = label.indexOf(' a ') + 3;
            return `<span class="block text-[11px] leading-tight font-bold text-right">${escapeHTML(label.slice(0, i - 1))}<br>${escapeHTML(label.slice(i))}</span>`;
        }

        function cashPeriodStats() {
            const { year, month } = periodPayments();
            const inPeriod = d => typeof d === 'string' && d.startsWith(year + '-') && (month === 'all' || d.slice(5, 7) === month);
            const byPatient = {};
            const get = id => byPatient[id] || (byPatient[id] = { name: (cashById(id) || {}).name || 'Paziente', count: 0, euro: 0, days: [], paid: 0, pays: [], due: 0 });
            const unpaid = cashUnpaidByDay();
            let count = 0, earned = 0, paid = 0, due = 0;
            Object.keys(state.dailyLogs).sort().forEach(dk => {
                if (!inPeriod(dk)) return;
                const cs = getCashDayStats(dk);
                Object.entries(cs.byPatient).forEach(([id, v]) => {
                    const bb = get(id);
                    bb.count += v.count; bb.euro += v.euro; bb.days.push({ date: dk, count: v.count, euro: v.euro });
                    const u = unpaid[id] && unpaid[id][dk];
                    if (u) {
                        bb.due += u.due;
                        if (u.cover && (!bb.coverMax || u.cover > bb.coverMax)) bb.coverMax = u.cover;
                    }
                });
                count += cs.count; earned += cs.euro;
            });
            state.cashPayments.forEach(p => {
                if (!inPeriod(p.date)) return;
                const bb = get(p.patientId);
                bb.paid += p.amount; bb.pays.push(p); paid += p.amount;
            });
            const selMonth = month !== 'all' ? `${year}-${month}` : null;
            Object.values(byPatient).forEach(bb => {
                bb.due = Math.round(bb.due * 100) / 100;
                due += bb.due;
                // mese scelto, seduta del mese tutta pagata in un altro mese: niente importo, ma "pagate a mese x"
                const ym = bb.coverMax ? bb.coverMax.slice(0, 7) : null;
                bb.payLabel = (selMonth && bb.euro > 0 && bb.due === 0 && bb.paid === 0 && ym && ym !== selMonth)
                    ? cashPaidLabel(ym) : null;
            });
            return { year, month, count, earned, paid, due, byPatient };
        }

        function renderCashBox() {
            const box = document.getElementById('cash-box');
            if (!box) return;
            const c = catById('cash');
            const st = cashPeriodStats();
            const empty = st.count === 0 && st.paid === 0;
            box.classList.toggle('hidden', !c || hiddenIn(c, 'report') || (!!c.deleted && empty));
            const name = c ? c.name : 'Privati Cash';
            document.getElementById('cash-box-title').textContent = name;
            document.getElementById('cash-box-label').textContent = 'Totale ' + name;
            document.getElementById('kpi-cash-total').textContent = fc(st.paid);
            document.getElementById('kpi-cash-due').textContent = st.due > 0 ? `Da incassare: ${fc(st.due)}` : '';
            const color = c ? c.color : 'black';
            const rows = Object.entries(st.byPatient).filter(([id, v]) => id !== 'storico-cash' && (v.count > 0 || v.paid > 0))
                .sort((x, y) => x[1].name.localeCompare(y[1].name, 'it')).map(([id, v]) => `
                <button type="button" onclick="openCashPatientDetail('${escapeAttr(id)}')"
                    class="pal-${color} pc-soft w-full flex items-center justify-between gap-2 p-2.5 rounded-xl transition-opacity hover:opacity-85 cursor-pointer text-left">
                    <div class="min-w-0">
                        <span class="font-bold block break-words">${escapeHTML(v.name)}</span>
                    </div>
                    <span class="flex items-center gap-1.5 shrink-0">
                        <span class="text-right">
                            <span class="font-extrabold text-sm tabular-nums block">${v.payLabel ? cashPaidHTML(v.payLabel) : fc(v.paid)}</span>
                            ${v.due > 0 ? `<span class="text-[11px] font-bold text-rose-700 tabular-nums block">Da incassare: ${fc(v.due)}</span>` : ''}
                        </span>
                        <i data-lucide="chevron-right" class="w-4 h-4 pc-mid"></i>
                    </span>
                </button>`).join('');
            document.getElementById('kpi-cash-rows').innerHTML = rows;
        }

        let cashDetailId = null;
        function cashPeriodLabel(st) { return st.month === 'all' ? `Anno ${st.year}` : `${getMonthNameIT(st.month)} ${st.year}`; }

        function openCashPatientDetail(id) {
            cashDetailId = id;
            const st = cashPeriodStats();
            const v = st.byPatient[id];
            const period = cashPeriodLabel(st);
            const p = cashById(id);
            if (!v) {
                openInfoModal(p ? p.name : 'Privati Cash', period, `<p class="text-center py-8 text-slate-500 text-sm">Nessuna seduta né incasso in questo periodo.</p>
                    <button type="button" onclick="closeModal('info-modal'); openCashPayModal('${escapeAttr(id)}', true)" class="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer">Registra incasso</button>`);
                return;
            }
            const box = (l, val, cls) => `<div class="p-2 rounded-xl bg-slate-50 border border-slate-200/80"><span class="text-[11px] font-medium text-slate-500 block whitespace-nowrap">${l}</span><span class="text-sm font-extrabold whitespace-nowrap ${cls || 'text-slate-900'} tabular-nums mt-0.5 block">${val}</span></div>`;
            const h4 = t => `<h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">${t}</h4>`;
            const alloc = cashUnpaidByDay()[id] || {};
            const days = v.days.slice().sort((x, y) => y.date.localeCompare(x.date)).map(d => {
                const paid = d.euro > 0 && alloc[d.date] && alloc[d.date].due <= 0.004;
                const trash = paid && alloc[d.date].coverId ? `<button type="button" onclick="deleteCashPayment('${escapeAttr(alloc[d.date].coverId)}')" title="Elimina il pagamento"
                            class="w-7 h-7 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"><i data-lucide="trash-2" class="w-4 h-4"></i></button>` : '';
                return `
                <div class="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                    <span class="font-semibold text-slate-800">${formatWeekdayDMY(d.date)}</span>
                    <span class="flex items-center gap-2 shrink-0">
                        <span class="font-bold text-slate-900 tabular-nums">${fc(d.euro)}</span>
                        <span title="${paid ? 'Pagato' : 'Non pagato'}" class="w-7 h-7 rounded-lg border font-extrabold flex items-center justify-center ${paid ? 'bg-emerald-50 border-emerald-300 text-emerald-600' : 'bg-rose-50 border-rose-300 text-rose-600'}">${paid ? 'V' : 'X'}</span>
                        ${trash}
                    </span>
                </div>`;
            }).join('') || `<p class="text-xs text-slate-500">Nessuna seduta.</p>`;
            const html = `
                <div class="grid grid-cols-3 gap-1.5">${box('Maturato', fc(v.euro))}${box('Incassato', v.payLabel ? cashPaidHTML(v.payLabel) : fc(v.paid))}${box('Da incassare', fc(v.due), v.due > 0 ? 'text-rose-700' : 'text-slate-900')}</div>
                <button type="button" onclick="closeModal('info-modal'); openCashPayModal('${escapeAttr(id)}', true)" class="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer">Registra incasso</button>
                <div>${h4('Date trattamenti effettuati')}<div class="space-y-1.5">${days}</div></div>`;
            openInfoModal(v.name, `${period} · ${v.count} ${v.count === 1 ? 'seduta' : 'sedute'}`, html);
        }

        // ---- registrazione / modifica incassi cash ----
        let cashPayReturn = null;
        let cashPayWorkDate = null;
        function defaultCashPayDate() {
            const { year, month } = periodPayments();
            const today = getTodayISO();
            if (today.startsWith(year + '-') && (month === 'all' || today.slice(5, 7) === month)) return today;
            const mm = month === 'all' ? '12' : month;
            const last = new Date(Number(year), Number(mm), 0).getDate();
            return `${year}-${mm}-${String(last).padStart(2, '0')}`;
        }

        function openCashPayModal(patientId, fromDetail, payId) {
            cashPayWorkDate = null;
            const pay = payId ? state.cashPayments.find(x => x.id === payId) : null;
            const list = sortCashList(activeCash());
            const pid = pay ? pay.patientId : (patientId || state.selectedCashPatient || (list[0] && list[0].id) || '');
            const opts = state.cashPatients.filter(x => !x.deleted || x.id === pid);
            if (!opts.length) { showToast('Aggiungi prima un paziente cash'); return; }
            cashPayReturn = fromDetail ? pid : null;
            const sel = document.getElementById('cash-pay-patient');
            sel.innerHTML = opts.map(x => `<option value="${escapeHTML(x.id)}">${escapeHTML(x.name)}</option>`).join('');
            sel.value = opts.some(x => x.id === pid) ? pid : opts[0].id;
            document.getElementById('cash-pay-id').value = pay ? pay.id : '';
            document.getElementById('cash-pay-title').textContent = pay ? 'Modifica incasso cash' : 'Registra incasso cash';
            document.getElementById('cash-pay-date').value = pay ? pay.date : defaultCashPayDate();
            document.getElementById('cash-pay-note').value = pay ? pay.note : '';
            document.getElementById('cash-pay-amount').value = pay ? Number(pay.amount).toFixed(2) : '';
            if (!pay) onCashPayPatientChange();
            document.getElementById('cash-pay-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        // in nuova registrazione propone l'importo ancora da incassare per il paziente scelto
        function onCashPayPatientChange() {
            if (document.getElementById('cash-pay-id').value) return;
            if (cashPayWorkDate) {
                const pid = document.getElementById('cash-pay-patient').value;
                const pt = cashById(pid);
                const n = pt ? Number((getDayRecord(cashPayWorkDate).cash || {})[pid]) || 0 : 0;
                const a = pt ? n * cashRateFor(pt, cashPayWorkDate) : 0;
                document.getElementById('cash-pay-amount').value = a > 0 ? a.toFixed(2) : '';
                return;
            }
            const v = cashPeriodStats().byPatient[document.getElementById('cash-pay-patient').value];
            document.getElementById('cash-pay-amount').value = v && v.due > 0 ? v.due.toFixed(2) : '';
        }


        function handleCashPaySubmit(e) {
            e.preventDefault();
            const id = document.getElementById('cash-pay-id').value;
            const patientId = document.getElementById('cash-pay-patient').value;
            const amount = Math.round(parseFloat(String(document.getElementById('cash-pay-amount').value).replace(',', '.')) * 100) / 100;
            const date = document.getElementById('cash-pay-date').value;
            const note = document.getElementById('cash-pay-note').value.trim();
            if (!patientId || !date || !Number.isFinite(amount) || amount <= 0) return;
            if (!id) {
                const alloc = cashUnpaidByDay()[patientId] || {};
                const due = Object.values(alloc).reduce((a, x) => a + (Number(x.due) || 0), 0);
                if (amount > Math.round(due * 100) / 100 + 0.01) {
                    if (!confirm(`L'importo (${fc(amount)}) supera il da incassare di questo paziente (${fc(due)}).\n\nRegistrarlo lo stesso?`)) return;
                }
            }
            if (id) {
                const i = state.cashPayments.findIndex(x => x.id === id);
                if (i === -1) return;
                state.cashPayments[i] = { ...state.cashPayments[i], patientId, amount, date, note };
            } else {
                state.cashPayments.push({ id: 'cpay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), patientId, amount, date, note });
            }
            persistChanges();
            closeModal('cash-pay-modal');
            renderPayments();
            showToast(id ? 'Incasso aggiornato' : 'Incasso registrato');
            if (cashPayReturn) { const r = cashPayReturn; cashPayReturn = null; openCashPatientDetail(r); }
        }

        function deleteCashPayment(payId) {
            if (!confirm('Eliminare questo incasso?')) return;
            state.cashPayments = state.cashPayments.filter(x => x.id !== payId);
            persistChanges();
            renderPayments();
            showToast('Incasso eliminato');
            if (cashDetailId && !document.getElementById('info-modal').classList.contains('hidden')) openCashPatientDetail(cashDetailId);
        }

        // ---- schermata incassi: riquadro con totali per categoria cliccabili ----
        let reportCat = null;

        function periodPayments() {
            const year = document.getElementById('filter-year').value || state.selectedDate.slice(0, 4);
            const month = document.getElementById('filter-month').value || 'all';
            return { year, month, list: state.payments.filter(p => p && p.date && p.date.startsWith(year + '-') && (month === 'all' || p.date.slice(5, 7) === month) && !catHidden(p.cat)) };
        }

        // ---- barra periodo incassi: frecce mese precedente/successivo + tasto "Tutti i mesi" ----
        function syncPaymentsBar() {
            populateYearFilter();
            const year = document.getElementById('filter-year').value;
            const month = document.getElementById('filter-month').value || 'all';
            const ml = document.getElementById('period-month-label');
            if (ml) ml.textContent = month === 'all' ? 'Tutti i mesi' : getMonthNameIT(month);
            const yl = document.getElementById('period-year-label');
            if (yl) yl.textContent = year;
            const btn = document.getElementById('payments-all-btn');
            if (btn) btn.className = 'inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-sm font-extrabold cursor-pointer shrink-0 ' +
                (month === 'all' ? 'border-slate-300 bg-white text-slate-700' : 'border-teal-600 bg-teal-600 text-white');
        }

        // frecce del mese: passano anche da un anno all'altro, mai prima del 2021
        function changePeriodMonth(delta) {
            toggleMonthPicker(false); toggleYearPicker(false);
            populateYearFilter();
            const yEl = document.getElementById('filter-year'), mEl = document.getElementById('filter-month');
            const y = parseInt(yEl.value, 10);
            const m = mEl.value === 'all' ? parseInt(state.selectedDate.slice(5, 7), 10) : parseInt(mEl.value, 10);
            const dt = new Date(y, m - 1 + delta, 1);
            if (dt.getFullYear() < MIN_YEAR || dt.getFullYear() > MAX_YEAR) return;
            yEl.value = String(dt.getFullYear());
            mEl.value = String(dt.getMonth() + 1).padStart(2, '0');
            onPeriodChanged();
        }


        function selectPaymentYear(y) {
            document.getElementById('filter-year').value = String(clampYear(y));
            toggleYearPicker(false);
            onPeriodChanged();
        }

        function toggleYearPicker(force) {
            const el = document.getElementById('year-picker');
            if (!el) return;
            const open = force !== undefined ? force : el.classList.contains('hidden');
            el.classList.toggle('hidden', !open);
            if (open) {
                toggleMonthPicker(false);
                const cur = document.getElementById('filter-year').value;
                let html = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.5rem">';
                for (let y = MIN_YEAR; y <= MAX_YEAR; y++) {
                    html += `<button type="button" onclick="selectPaymentYear(${y})" class="py-2 rounded-xl text-sm font-bold cursor-pointer ${String(y) === cur ? 'bg-slate-900 text-white' : 'bg-slate-50 border border-slate-200 text-slate-800'}">${y}</button>`;
                }
                el.innerHTML = html + '</div>';
            }
        }
        // con un mese scelto le frecce cambiano mese (e anno); con "Tutti i mesi" cambiano anno
        // menù mesi: "Tutti i mesi" + tabella 4 righe x 3 colonne
        const MONTH_SHORT = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
        const MIN_YEAR = 2021, MAX_YEAR = 2030;
        const clampYear = y => Math.min(MAX_YEAR, Math.max(MIN_YEAR, y));
        const clampDay = iso => (iso < MIN_YEAR + '-01-01' ? MIN_YEAR + '-01-01' : iso);

        function renderMonthPicker() {
            const cur = document.getElementById('filter-month').value || 'all';
            const on = 'bg-slate-900 text-white', off = 'bg-slate-50 border border-slate-200 text-slate-800';
            const btn = (code, label, st) => `<button type="button" onclick="selectPaymentMonth('${code}')" class="py-2 rounded-xl text-sm font-bold cursor-pointer ${cur === code ? on : off}" ${st || ''}>${label}</button>`;
            document.getElementById('month-picker').innerHTML =
                `<div style="margin-bottom:.5rem">${btn('all', 'Tutti i mesi', 'style="width:100%"')}</div>` +
                `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.5rem">${MONTH_SHORT.map((m, i) => btn(String(i + 1).padStart(2, '0'), m)).join('')}</div>`;
        }
        function toggleMonthPicker(force) {
            const el = document.getElementById('month-picker');
            if (!el) return;
            const open = force !== undefined ? force : el.classList.contains('hidden');
            el.classList.toggle('hidden', !open);
            if (open) renderMonthPicker();
        }
        function selectPaymentMonth(code) {
            populateYearFilter();
            document.getElementById('filter-month').value = code;
            toggleMonthPicker(false);
            onPeriodChanged();
        }
        document.addEventListener('click', e => { if (!e.target.closest('#payments-bar')) { toggleMonthPicker(false); toggleYearPicker(false); } });

        // regime forfettario 15% + INPS 26,07% sul 78% del fatturato: ~32% di prelievo, quindi netto ~68%
        const NET_RATE = 0.68;
        // netto stimato: fino al 2025 (aliquota 5%) incassato x 0,76; dal 2026 regime forfettario (incassato x 0,68)
        const netRateFor = year => (Number(year) <= 2025 ? 0.76 : NET_RATE);
        function renderPayments() { renderRapporto(); }

        function renderRapporto() {
            syncPaymentsBar();
            renderReport();
            renderIncassiBox();
            renderCashBox();
            lucide.createIcons();
        }

        // totale incassato del periodo, tasse e netto, e righe per categoria (con apertura del dettaglio)
        function renderIncassiBox() {
            const { list } = periodPayments();
            const sums = {};
            list.forEach(p => { const k = p.cat || '?'; sums[k] = (sums[k] || 0) + (Number(p.amount) || 0); });
            const total = list.reduce((a, p) => a + (Number(p.amount) || 0), 0);
            const whole = v => Math.round(v).toLocaleString('it-IT') + ' €';
            const netEst = Math.round(list.reduce((a, p) => a + (Number(p.amount) || 0) * netRateFor(String(p.date || '').slice(0, 4)), 0));
            document.getElementById('kpi-total-collected').textContent = fc(total);
            document.getElementById('kpi-tax').textContent = whole(Math.round(total) - netEst);
            document.getElementById('kpi-net').textContent = whole(netEst);
            const row = (id, color, name, amount) => `
                <button type="button" ${isStorico() ? 'disabled' : `onclick="openPaymentReport('${id}')"`}
                    class="pal-${color} pc-soft w-full flex items-center justify-between gap-2 p-2.5 rounded-xl transition-opacity hover:opacity-85 cursor-pointer text-left">
                    <span class="font-bold truncate">${escapeHTML(name)}</span>
                    <span class="flex items-center gap-1.5 shrink-0">
                        <span class="font-extrabold text-sm tabular-nums">${fc(amount)}</span>
                        <i data-lucide="chevron-right" class="w-4 h-4 pc-mid"></i>
                    </span>
                </button>`;
            let html = state.categories.filter(c => c.mode !== 'cash' && !hiddenIn(c, 'report') && (!c.deleted || sums[c.id]) && (sums[c.id] || 0) > 0).map(c => row(c.id, c.color, c.name, sums[c.id] || 0)).join('');
            if (sums['?']) html += row('?', 'gray', 'Altro', sums['?']);
            document.getElementById('kpi-cats').innerHTML = html;
        }

        function openPaymentReport(catId) {
            reportCat = catId;
            const { year, month, list } = periodPayments();
            const items = list.filter(p => (catId === '?' ? !p.cat : p.cat === catId)).sort((a, b) => b.date.localeCompare(a.date));
            const total = items.reduce((a, p) => a + (Number(p.amount) || 0), 0);
            const c = catById(catId);
            const period = month === 'all' ? `Anno ${year}` : `${getMonthNameIT(month)} ${year}`;
            const html = items.map(p => `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <span class="text-sm font-bold text-slate-900 tabular-nums block">${formatDateShortIT(p.date)}</span>
                        ${p.note ? `<span class="text-xs text-slate-600 block whitespace-normal break-words">${escapeHTML(p.note)}</span>` : ''}
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        <span class="text-base font-extrabold text-emerald-700 tabular-nums mr-1">${fc(p.amount)}</span>
                        <button type="button" onclick="closeModal('info-modal'); openEditPaymentModal('${escapeAttr(p.id)}')" title="Modifica incasso" class="p-2 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"><i data-lucide="pencil" class="w-4 h-4"></i></button>
                        <button type="button" onclick="confirmDeletePayment('${escapeAttr(p.id)}')" title="Elimina incasso" class="p-2 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"><i data-lucide="trash-2" class="w-4 h-4"></i></button>
                    </div>
                </div>`).join('') || `<p class="text-center py-8 text-slate-500 text-sm">Nessun incasso in questo periodo.</p>`;
            openInfoModal(c ? c.name : 'Altro', `${period} · Totale ${fc(total)}`, html);
        }

        function confirmDeletePayment(id) {
            if (confirm('Eliminare questo incasso?')) deletePayment(id);
        }


        // ==========================================
        // NAVIGAZIONE, REPORT (RIEPILOGO MESE + GRAFICO)
        // ==========================================
        // porta il giorno selezionato nel mese indicato (stesso giorno, o l'ultimo se il mese e' piu' corto)

        function switchTab(tab) {
            const key = tab === 'rapporto' ? 'rapporto' : 'work';
            const on = 'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all bg-white text-teal-700 shadow-xs cursor-pointer';
            const off = 'flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all text-slate-600 hover:text-slate-900 cursor-pointer';
            ['work', 'rapporto'].forEach(k => {
                document.getElementById('view-' + k).classList.toggle('hidden', k !== key);
                document.getElementById('tab-' + k).className = k === key ? on : off;
            });
            document.getElementById('date-bar').classList.toggle('hidden', key !== 'work');
            document.getElementById('payments-bar').classList.toggle('hidden', key !== 'rapporto');
            toggleMonthPicker(false); toggleYearPicker(false);
            if (key === 'rapporto') {
                // il selettore mese/anno parte dalla data selezionata in Lavoro
                document.getElementById('filter-year').value = state.selectedDate.slice(0, 4);
                document.getElementById('filter-month').value = state.selectedDate.slice(5, 7);
                renderRapporto();
            } else renderWorkView();
            lucide.createIcons();
        }

        function renderMonthSummary() {
            const prefix = reportPrefix();
            const ms = getMonthStats(prefix);
            const monthLabel = document.getElementById('report-month-label');
            if (monthLabel) monthLabel.textContent = getMonthLabelIT(prefix);
            const navBtn = 'w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-95 text-slate-700 flex items-center justify-center transition-all cursor-pointer shrink-0';

            const rows = visibleCats(ms).filter(c => ((ms.byCat[c.id] || {}).euro || 0) > 0).map(c => {
                const b = ms.byCat[c.id] || { count: 0, euro: 0, subs: {} };
                const np = Object.keys(ms.privateByPatient).length;
                const title = c.mode === 'patients' ? `${c.name} (${np} ${np === 1 ? 'paziente' : 'pazienti'})` : c.name;
                return `
                    <button type="button" ${c.mode === 'amount' || c.id === 'coopprog' || isStorico() ? '' : 'onclick="openCategoryDetailModal(\'' + c.id + '\')"'}
                        class="pal-${c.color} pc-soft w-full flex items-center justify-between gap-2 p-2.5 rounded-xl transition-opacity hover:opacity-85 cursor-pointer text-left">
                        <div class="min-w-0">
                            <span class="font-bold block truncate">${escapeHTML(title)}</span>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <span class="font-extrabold text-sm tabular-nums">${fc(b.euro)}</span>
                            <i data-lucide="chevron-right" class="w-4 h-4 pc-mid"></i>
                        </div>
                    </button>`;
            }).join('');

            const wkR = monthWorkStats(ms);
            const avgDay = wkR.avg;
            const monthCard = document.getElementById('month-summary-card');
            if (monthCard) {
                monthCard.innerHTML = `
                    <div id="maturato-block">
                        <span class="text-xs font-medium text-slate-500">${maturatoTitle(reportPrefix())}</span>
                        <div class="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums mt-0.5">${fc(ms.totalEuro)}</div>
                    </div>

                    <div class="mt-3 space-y-2 text-xs">${rows}</div>`;
            }
        }

        // periodo del report: mese scelto, oppure l'anno intero con "Tutti i mesi" (stesso selettore degli incassi)
        // periodo 2021-2025 (storico): le voci del report e degli incassi non sono cliccabili
        function isStorico() {
            return parseInt(document.getElementById('filter-year').value, 10) <= 2025;
        }

        function maturatoTitle(prefix) {
            if (prefix.length === 4) return 'Totale maturato';
            return `Totale maturato nel mese di ${getMonthNameIT(prefix.slice(5, 7)).toLowerCase()} ${prefix.slice(0, 4)}`;
        }

        function reportPrefix() {
            const y = document.getElementById('filter-year').value || state.selectedDate.slice(0, 4);
            const m = document.getElementById('filter-month').value || state.selectedDate.slice(5, 7);
            return m === 'all' ? y : `${y}-${m}`;
        }
        // totale di tutti gli anni (dal 2021): incassato (categorie) e Privati Cash
        function openTotalModal() {
            const yearOf = d => String(d || '').slice(0, 4);
            const inc = {}, cash = {};
            let netAll = 0;
            state.payments.forEach(p => {
                const y = yearOf(p.date);
                if (y < '2021') return;
                const amt = Number(p.amount) || 0;
                inc[y] = (inc[y] || 0) + amt;
                netAll += amt * netRateFor(y);
            });
            state.cashPayments.forEach(p => { const y = yearOf(p.date); if (y >= '2021') cash[y] = (cash[y] || 0) + (Number(p.amount) || 0); });
            const years = Array.from(new Set([...Object.keys(inc), ...Object.keys(cash)])).sort().reverse();
            const sum = o => Object.values(o).reduce((a, v) => a + v, 0);
            const whole = v => Math.round(v).toLocaleString('it-IT') + ' €';
            const totInc = sum(inc), tasse = totInc - netAll;
            const box = (label, value, cls) => `<div class="p-4 rounded-xl border border-slate-200 bg-slate-50"><span class="text-xs font-medium text-slate-500 block">${label}</span><span class="text-2xl font-extrabold tabular-nums ${cls}">${value}</span></div>`;
            const rows = years.map(y => `<div class="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 text-sm"><span class="font-bold text-slate-900">${y}</span><span class="tabular-nums text-slate-700">Incassato ${fc(inc[y] || 0)}</span><span class="tabular-nums text-slate-700">Privati cash ${fc(cash[y] || 0)}</span></div>`).join('');
            document.getElementById('total-body').innerHTML = `
                <div class="space-y-2.5">
                    ${box('Totale incassato', fc(totInc), 'text-slate-900')}
                    <div class="grid grid-cols-2 gap-2.5">
                        <div class="p-4 rounded-xl border border-slate-200 bg-slate-50"><span class="text-xs font-medium text-slate-500 block">Tasse</span><span class="text-2xl font-extrabold tabular-nums text-rose-700">${whole(tasse)}</span></div>
                        <div class="p-4 rounded-xl border border-slate-200 bg-slate-50"><span class="text-xs font-medium text-slate-500 block">Netto</span><span class="text-2xl font-extrabold tabular-nums text-emerald-700">${whole(netAll)}</span></div>
                    </div>
                    ${box('Totale privati cash', fc(sum(cash)), 'text-slate-900')}
                </div>
                <div>
                    <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Per anno</h4>
                    <div class="space-y-1.5">${rows || '<p class="text-xs text-slate-500">Nessun incasso registrato.</p>'}</div>
                </div>`;
            document.getElementById('total-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        function syncChartToPeriod() {
            const { year, month } = periodPayments();
            chartAnchor = month === 'all' ? `${year}-01-01` : `${year}-${month}-01`;
            chartSel = null;
        }

        function toggleChartKindMenu() {
            const menu = document.getElementById('chart-kind-menu');
            if (menu) menu.classList.toggle('hidden');
        }

        // ---- altri grafici: linea cumulativa, confronto anno su anno, barre per categoria (anno scelto) ----
        function chartTypeMonths(y) {
            const mat = [], inc = [];
            for (let m = 1; m <= 12; m++) {
                const mm = String(m).padStart(2, '0');
                mat.push(getMonthStats(`${y}-${mm}`).totalEuro);
                inc.push(state.payments.filter(p => String(p.date || '').startsWith(`${y}-${mm}`)).reduce((a, p) => a + (Number(p.amount) || 0), 0));
            }
            return { mat, inc };
        }
        function openChartType(kind) {
            document.getElementById('chart-kind-menu').classList.add('hidden');
            const y = document.getElementById('filter-year').value || state.selectedDate.slice(0, 4);
            const titles = { cumulativa: 'Linea cumulativa', anno: 'Confronto anno su anno', categorie: 'Barre per categoria' };
            document.getElementById('chart-type-title').textContent = titles[kind] + ' · ' + y;
            const body = document.getElementById('chart-type-body');
            const NS = 'width="100%" viewBox="0 0 340 190" role="img"';
            const M = ['G','F','M','A','M','G','L','A','S','O','N','D'];
            const W = 340, H = 190, L = 40, R = 8, T = 10, B = 22;
            if (kind === 'cumulativa') {
                const { mat, inc } = chartTypeMonths(y);
                const cum = a => a.reduce((acc, v, i) => { acc.push((acc[i - 1] || 0) + v); return acc; }, []);
                const cm = cum(mat), ci = cum(inc), max = Math.max(1, ...cm, ...ci);
                const x = i => L + i * (W - L - R) / 11, yv = v => T + (H - T - B) * (1 - v / max);
                let out = '';
                for (let g = 0; g <= 4; g++) { const v = max * g / 4; out += `<line x1="${L}" x2="${W-R}" y1="${yv(v)}" y2="${yv(v)}" stroke="currentColor" stroke-opacity=".12"/><text x="${L-4}" y="${yv(v)+3}" text-anchor="end" font-size="9" fill="currentColor" fill-opacity=".6">${Math.round(v/1000)}k</text>`; }
                out += `<polyline fill="none" stroke="#0d9488" stroke-width="2" points="${cm.map((v, i) => x(i) + ',' + yv(v)).join(' ')}"/>`;
                out += `<polyline fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3" points="${ci.map((v, i) => x(i) + ',' + yv(v)).join(' ')}"/>`;
                M.forEach((m, i) => out += `<text x="${x(i)}" y="${H-6}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".6">${m}</text>`);
                body.innerHTML = `<svg ${NS} style="color:var(--text-primary)">${out}</svg>
                    <div class="flex gap-4 text-xs font-semibold text-slate-700 mt-2"><span><span style="display:inline-block;width:12px;height:3px;background:#0d9488;margin-right:4px;vertical-align:middle"></span>Maturato cumulato</span><span><span style="display:inline-block;width:12px;height:3px;background:#f59e0b;margin-right:4px;vertical-align:middle"></span>Incassato cumulato</span></div>`;
            } else if (kind === 'anno') {
                const yrs = [y - 2, y - 1, y].map(String);
                const cols = ['#94a3b8', '#0d9488', '#15803d'];
                const data = yrs.map(yy => chartTypeMonths(yy).mat);
                const max = Math.max(1, ...data.flat());
                const gw = (W - L - R) / 12, bw = (gw - 4) / yrs.length;
                let out = '';
                for (let g = 0; g <= 4; g++) { const v = max * g / 4, yy = T + (H - T - B) * (1 - v / max); out += `<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity=".12"/><text x="${L-4}" y="${yy+3}" text-anchor="end" font-size="9" fill="currentColor" fill-opacity=".6">${Math.round(v/1000)}k</text>`; }
                M.forEach((m, i) => {
                    data.forEach((arr, j) => {
                        const hh = (H - T - B) * arr[i] / max, xx = L + i * gw + 2 + j * bw;
                        out += `<rect x="${xx}" y="${H-B-hh}" width="${bw-1}" height="${hh}" fill="${cols[j]}" rx="1"/>`;
                    });
                    out += `<text x="${L+i*gw+gw/2}" y="${H-6}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".6">${m}</text>`;
                });
                body.innerHTML = `<svg ${NS} style="color:var(--text-primary)">${out}</svg>
                    <div class="flex gap-4 text-xs font-semibold text-slate-700 mt-2">${yrs.map((yy, j) => `<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${cols[j]};margin-right:4px"></span>${yy}</span>`).join('')}</div>`;
            } else {
                const tot = {};
                for (let m = 1; m <= 12; m++) {
                    const ms = getMonthStats(`${y}-${String(m).padStart(2, '0')}`);
                    Object.entries(ms.byCat).forEach(([id, b]) => { tot[id] = (tot[id] || 0) + b.euro; });
                }
                const items = Object.entries(tot).filter(([, v]) => v > 0).map(([id, v]) => {
                    const c = catById(id);
                    return { n: c ? c.name : 'Altro', v, c: c && PALETTES[c.color] ? PALETTES[c.color][3] : '#64748b' };
                }).sort((a, b) => b.v - a.v);
                const max = Math.max(1, ...items.map(i => i.v));
                const LL = 110, rowH = 30;
                let out = '';
                items.forEach((it, i) => {
                    const yy = 6 + i * rowH, w = (W - LL - 56) * it.v / max;
                    out += `<text x="${LL-6}" y="${yy+15}" text-anchor="end" font-size="11" fill="currentColor">${escapeHTML(it.n)}</text>`;
                    out += `<rect x="${LL}" y="${yy+3}" width="${w}" height="18" fill="${it.c}" rx="3"/>`;
                    out += `<text x="${LL+w+6}" y="${yy+16}" font-size="11" fill="currentColor" fill-opacity=".7">${fc(it.v)}</text>`;
                });
                body.innerHTML = items.length ? `<svg width="100%" viewBox="0 0 340 ${Math.max(60, items.length * rowH + 12)}" role="img" style="color:var(--text-primary)">${out}</svg>` : '<p class="text-sm text-slate-500">Nessun maturato in questo anno.</p>';
            }
            document.getElementById('chart-type-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        function setChartKind(k) {
            chartKind = k === 'incassato' ? 'incassato' : 'maturato';
            if (chartKind === 'incassato') chartMode = 'year';
            chartSel = null;
            renderChart();
            lucide.createIcons();
        }

        function openChartModal(kind) {
            chartKind = kind === 'incassato' ? 'incassato' : 'maturato';
            if (chartKind === 'incassato') chartMode = 'year';
            if (document.getElementById('view-rapporto').classList.contains('hidden')) {
                document.getElementById('filter-year').value = state.selectedDate.slice(0, 4);
                document.getElementById('filter-month').value = state.selectedDate.slice(5, 7);
            }
            syncChartToPeriod();
            chartMode = 'year';
            renderChart();
            document.getElementById('chart-modal').classList.remove('hidden');
            lucide.createIcons();
        }

        function onPeriodChanged() {
            const rv = document.getElementById('view-rapporto');
            if (rv && !rv.classList.contains('hidden')) { syncChartToPeriod(); renderRapporto(); }
        }

        function renderReport() {
            if (document.getElementById('view-rapporto').classList.contains('hidden')) return;
            syncPaymentsBar();
            renderMonthSummary();
            renderChart();
            lucide.createIcons();
        }

        let chartMode = 'week', chartAnchor = null, chartSel = null, chartKind = 'maturato';
        const DOW_IT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
        const CH_NAV = 'w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-95 text-slate-700 flex items-center justify-center transition-all cursor-pointer shrink-0';
        const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        function isoAdd(iso, n) { const [y, m, d] = iso.split('-').map(Number); return isoOf(new Date(y, m - 1, d + n)); }
        function weekStartISO(iso) { const [y, m, d] = iso.split('-').map(Number); return isoAdd(iso, -((new Date(y, m - 1, d).getDay() + 6) % 7)); }
        function niceStep(x) { const p = Math.pow(10, Math.floor(Math.log10(x))); const n = x / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

        function chartData() {
            if (chartAnchor && chartAnchor < '2021-01-01') chartAnchor = '2021-01-01';
            if (!chartAnchor) chartAnchor = getTodayISO();
            const incKind = chartKind === 'incassato';
            const payByDay = {}, payByMonth = {};
            if (incKind) state.payments.forEach(p => {
                if (!p || !p.date) return;
                const amt = Number(p.amount) || 0, cid = p.cat || '?';
                const dd = String(p.date), mm = dd.slice(0, 7);
                (payByDay[dd] = payByDay[dd] || {})[cid] = ((payByDay[dd] || {})[cid] || 0) + amt;
                (payByMonth[mm] = payByMonth[mm] || {})[cid] = ((payByMonth[mm] || {})[cid] || 0) + amt;
            });
            // categorie: { id: { euro } } e totale
            const toSlot = src => {
                const byCat = {}; let total = 0;
                Object.entries(src || {}).forEach(([id, v]) => {
                    const c = catById(id);
                    if (chartMode === 'week' && c && c.mode === 'amount') return; // nella settimana non mostro le categorie a importo mensile
                    byCat[id] = { euro: v }; total += v;
                });
                return { byCat, total };
            };
            const slots = []; let title;
            if (chartMode === 'week') {
                const start = weekStartISO(chartAnchor);
                for (let i = 0; i < 7; i++) {
                    const iso = isoAdd(start, i);
                    let src;
                    if (incKind) src = payByDay[iso];
                    else {
                        src = {};
                        const ds = state.dailyLogs[iso] ? getDayStats(iso) : { byCat: {} };
                        Object.entries(ds.byCat).forEach(([id, b]) => { src[id] = b.euro; });
                    }
                    const r = toSlot(src);
                    slots.push({ label: DOW_IT[i], sub: iso.slice(8), full: formatDateExtendedIT(iso), byCat: r.byCat, total: r.total });
                }
                title = `${formatDateShortIT(start)} – ${formatDateShortIT(isoAdd(start, 6))}`;
            } else {
                const year = chartAnchor.slice(0, 4);
                for (let m = 1; m <= 12; m++) {
                    const mm = String(m).padStart(2, '0');
                    let src;
                    if (incKind) src = payByMonth[`${year}-${mm}`];
                    else {
                        src = {};
                        const ms = getMonthStats(`${year}-${mm}`);
                        Object.entries(ms.byCat).forEach(([id, b]) => { src[id] = b.euro; });
                    }
                    const r = toSlot(src);
                    slots.push({ label: getMonthNameIT(mm).slice(0, 3), sub: '', full: getMonthLabelIT(`${year}-${mm}`), byCat: r.byCat, total: r.total });
                }
                title = year;
            }
            return { slots, title };
        }

        function renderChart() {
            const el = document.getElementById('report-chart-card');
            if (!el) return;
            const { slots, title } = chartData();
            if (chartSel !== null && !slots[chartSel]) chartSel = null;
            const cats = state.categories.filter(c => c.mode !== 'cash' && !hiddenIn(c, 'report') && (!c.deleted || slots.some(s => s.byCat[c.id])));
            const max = Math.max(0, ...slots.map(s => s.total));
            const step = niceStep((max || 40) / 4);
            const top = Math.max(step, Math.ceil(max / step) * step);
            const W = 340, H = 200, L = 36, R = 6, T = 16, B = 32;
            const pw = W - L - R, ph = H - T - B, sw = pw / slots.length, bw = Math.min(sw * 0.62, 30);
            const yOf = v => T + ph - (v / top) * ph;
            let g = '';
            for (let v = 0; v <= top + 0.001; v += step) {
                g += `<line x1="${L}" x2="${W - R}" y1="${yOf(v)}" y2="${yOf(v)}" stroke="currentColor" stroke-opacity=".15"/><text x="${L - 4}" y="${yOf(v) + 3}" text-anchor="end" font-size="8" fill="currentColor">${Math.round(v * 100) / 100}</text>`;
            }
            slots.forEach((s, i) => {
                const x = L + i * sw + (sw - bw) / 2;
                let y = yOf(0);
                cats.forEach(c => {
                    const val = (s.byCat[c.id] || {}).euro || 0;
                    if (val <= 0) return;
                    const h = (val / top) * ph;
                    y -= h;
                    g += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${PALETTES[c.color][3]}"/>`;
                });
                if (s.total > 0) g += `<text x="${x + bw / 2}" y="${y - 3}" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor">${Math.round(s.total)}</text>`;
                g += `<text x="${x + bw / 2}" y="${H - B + 12}" text-anchor="middle" font-size="9" font-weight="600" fill="currentColor">${s.label}</text>`;
                if (s.sub) g += `<text x="${x + bw / 2}" y="${H - B + 23}" text-anchor="middle" font-size="8" fill="currentColor" fill-opacity=".7">${s.sub}</text>`;
                if (chartSel === i) g += `<rect x="${L + i * sw + 1}" y="${T}" width="${sw - 2}" height="${ph}" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="3 2" rx="3"/>`;
                g += `<rect x="${L + i * sw}" y="${T}" width="${sw}" height="${H - T}" fill="transparent" style="cursor:pointer" onclick="selectChartBar(${i})"/>`;
            });

            const periodTotal = slots.reduce((a, s) => a + s.total, 0);
            const legend = cats.map(c => `<span class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 whitespace-nowrap"><span class="w-2 h-2 rounded-sm shrink-0" style="background:${PALETTES[c.color][3]}"></span>${escapeHTML(c.name)}</span>`).join('');
            const sel = chartSel !== null ? slots[chartSel] : null;
            const detail = sel
                ? `<span class="block font-bold text-slate-900">${escapeHTML(sel.full)} · <span class="font-medium text-slate-500 tabular-nums">${fc(sel.total)}</span></span>` +
                  cats.filter(c => (sel.byCat[c.id] || {}).euro > 0).map(c => `<span class="flex items-center justify-center gap-1.5 mt-1"><span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${PALETTES[c.color][3]}"></span><span class="font-semibold text-slate-900">${escapeHTML(c.name)} · <span class="font-medium text-slate-500 tabular-nums">${fc(sel.byCat[c.id].euro)}</span></span></span>`).join('')
                : 'Tocca una colonna per vedere il dettaglio';
            const tog = (m, label) => `<button type="button" onclick="setChartMode('${m}')" class="px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${chartMode === m ? 'bg-white text-teal-700 shadow-xs' : 'text-slate-600'}">${label}</button>`;
            ['maturato', 'incassato'].forEach(k => {
                const b = document.getElementById('kind-' + k);
                if (b) b.className = 'px-3 py-1.5 rounded-xl text-sm font-bold cursor-pointer ' + (chartKind === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200');
            });
            el.innerHTML = `
                <div class="flex items-center justify-center gap-2 pb-3 border-b border-slate-100">
                    <button type="button" onclick="chartGoToday()" class="px-3 py-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-bold cursor-pointer">Oggi</button>
                    <div class="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200/80">${chartKind === 'incassato' ? '' : tog('week', 'Settimana')}${tog('year', 'Anno')}</div>
                    <label class="relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer" title="Vai a un giorno">
                        <i data-lucide="calendar" class="w-4 h-4"></i>
                        <input type="date" min="2021-01-01" value="${chartAnchor || getTodayISO()}" onchange="chartPickDate(this.value)" class="absolute inset-0 w-full h-full opacity-0 cursor-pointer">
                    </label>
                </div>
                <div class="mt-3 flex items-center justify-center gap-3">
                    <button type="button" onclick="shiftChart(-1)" title="Precedente" class="${CH_NAV}"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
                    <span class="text-sm font-extrabold text-slate-900 min-w-[150px] text-center tabular-nums">${escapeHTML(title)}</span>
                    <button type="button" onclick="shiftChart(1)" title="Successivo" class="${CH_NAV}"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
                </div>
                <div class="text-center text-xs text-slate-500 mt-1">Totale periodo <b class="text-slate-900 tabular-nums">${fc(periodTotal)}</b></div>
                <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto mt-2 text-slate-600" role="img" aria-label="Grafico del maturato per categoria">${g}</svg>
                                <div class="mt-3 text-xs text-center text-slate-500 min-h-[3rem]">${detail}</div>`;
        }

        function chartPickDate(iso) {
            if (!iso) return;
            chartAnchor = iso < '2021-01-01' ? '2021-01-01' : iso;
            chartSel = null;
            renderChart();
            lucide.createIcons();
        }

        function chartGoToday() { chartAnchor = getTodayISO(); chartSel = null; renderChart(); lucide.createIcons(); }
        function setChartMode(m) { chartMode = m; chartSel = null; renderChart(); lucide.createIcons(); }
        function selectChartBar(i) { chartSel = chartSel === i ? null : i; renderChart(); lucide.createIcons(); }
        function shiftChart(d) {
            if (!chartAnchor) chartAnchor = getTodayISO();
            chartAnchor = chartMode === 'week' ? isoAdd(chartAnchor, 7 * d) : `${Number(chartAnchor.slice(0, 4)) + d}-${chartAnchor.slice(5)}`;
            chartSel = null;
            renderChart();
            lucide.createIcons();
        }

        // ==========================================
        // STUDIO 3R: dati 2026 gennaio-ottobre inseriti una sola volta (novembre e dicembre si inseriscono a mano)
        // maturato = fatturato del mese (gia' con bollo) nell'ultima domenica; incasso = fatturato + rivalsa 4%, il 10 del mese dopo
        // ==========================================

        // storico 2025 (fogli Casa Serena e Studio 3R): maturato all'ultima domenica, incasso il 10 del mese dopo

        // storico 2024: Studio 3R (fatturato con bollo, incasso il 10 del mese dopo con rivalsa) e privati (202 € a settembre e a ottobre)

        // Casa Serena 2024: accessi ADI e RSA aperta per mese (26 € ad accesso + 2 € di bollo); incasso il 10 del mese dopo con rivalsa 4%

        // Casa Serena 2024: tolta la rivalsa 4% dagli incassi gia' salvati (resta fatturato = accessi x 26 € + 2 € bollo)

        // storico 2023: Studio 3R (fatturato + rivalsa del foglio, incasso il 10 del mese dopo) e Casa Serena (ADI/RSA, 25 € fino a ottobre, 26 € da novembre, bonus 5 ore a novembre)

        // privati 2023: 202 € maturati e incassati a luglio, agosto e settembre (stesso giorno)

        // storico 2022: Studio 3R (fatturato + rivalsa del foglio, incasso il 10 del mese dopo) e Casa Serena (ADI/RSA a 25 €, incasso = fatturato del foglio il 10 del mese dopo)

        // storico 2021: Studio 3R (fatturato + rivalsa del foglio), Casa Serena (RSA a 25 €, incasso = fatturato), Cooperativa Progettazione (ore a 25 €, incasso = fatturato)

        // incassi storici Privati Cash (solo incassi, nessuna seduta): paziente archiviato, un incasso per anno il 31/12

        // correzione una tantum: novembre e dicembre 2026 tornano a 0 (si tolgono i valori inseriti in precedenza)

        // toccando fuori dalla finestra (sullo sfondo scuro) la finestra si chiude
        document.addEventListener('click', e => {
            const m = e.target;
            if (m && m.classList && m.classList.contains('fixed') && m.classList.contains('inset-0') && !m.classList.contains('hidden')) {
                if (m.id) closeModal(m.id); else m.classList.add('hidden');
                if (m.id === 'chart-type-modal') closeModal('chart-modal');
            }
            const menu = document.getElementById('chart-kind-menu');
            if (menu && !menu.classList.contains('hidden') && !(m.closest && (m.closest('#chart-kind-menu') || m.closest('#btn-chart-kinds')))) menu.classList.add('hidden');
        });

        // niente suggerimenti di riempimento automatico (password, carte, indirizzi) sopra la tastiera
        (function noAutofill() {
            const apply = root => {
                (root.querySelectorAll ? root.querySelectorAll('input, textarea, select, form') : []).forEach(el => el.setAttribute('autocomplete', 'off'));
            };
            apply(document);
            new MutationObserver(muts => muts.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches && n.matches('input, textarea, select, form')) n.setAttribute('autocomplete', 'off'); apply(n); } })))
                .observe(document.body, { childList: true, subtree: true });
        })();

        // ==========================================
        // INIZIALIZZAZIONE
        // ==========================================
        // ==========================================
        // TASTO INDIETRO DI ANDROID: se c'e' una finestra aperta la chiude, altrimenti l'app resta com'e'
        // (ogni finestra aperta aggiunge un passo alla cronologia; il tasto indietro toglie quel passo)
        // ==========================================
        (function initBackButton() {
            // ogni finestra aperta = un passo nella cronologia; il tasto indietro toglie un passo
            const openModals = () => Array.from(document.querySelectorAll('.fixed.inset-0:not(.hidden)'));
            let count = 0, skipPops = 0;

            new MutationObserver(() => {
                const now = openModals().length;
                if (now > count) {
                    for (let i = count; i < now; i++) history.pushState({ fisioModal: true }, '');
                } else if (now < count) {
                    // chiuse con i pulsanti dell'app: togliamo i passi corrispondenti, senza chiudere altro
                    const n = count - now;
                    skipPops += n;
                    history.go(-n); // una sola chiamata: piu' chiamate ravvicinate possono andare perse
                }
                count = now;
            }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });

            window.addEventListener('popstate', () => {
                if (skipPops > 0) { skipPops--; return; }
                const zOf = el => { const m = /z-\[?(\d+)\]?/.exec(el.className); return m ? parseInt(m[1], 10) : 0; };
                const top = openModals().sort((a, b) => zOf(a) - zOf(b)).pop();
                if (!top) return; // nessuna finestra aperta: il tasto indietro esce dall'app
                if (top.id && typeof closeModal === 'function') closeModal(top.id); else top.classList.add('hidden');
                count = openModals().length; // il passo e' gia' stato tolto dal tasto indietro
            });
        })();

        // ==========================================
        // BLOCCO DELLO SCORRIMENTO DI SFONDO QUANDO C'E' UNA FINESTRA APERTA
        // ==========================================
        (function initScrollLock() {
            const lock = () => {
                const open = !!document.querySelector('.fixed.inset-0:not(.hidden)');
                document.documentElement.style.overflow = open ? 'hidden' : '';
                document.body.style.overflow = open ? 'hidden' : '';
            };
            new MutationObserver(lock).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
            lock();
        })();

        // ==========================================
        // SWIPE TRA LE SEZIONI (lavoro / report / incassi)
        // ==========================================
        (function initTabSwipe() {
            const ORDER = ['work', 'rapporto'];
            let sx = 0, sy = 0, t0 = 0, active = false;
            document.addEventListener('touchstart', e => {
                const blocked = e.touches.length !== 1
                    || e.target.closest('input, select, textarea, [data-noswipe]')
                    || document.querySelector('.fixed.inset-0:not(.hidden)');
                active = !blocked;
                if (active) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; t0 = Date.now(); }
            }, { passive: true });
            document.addEventListener('touchcancel', () => { active = false; }, { passive: true });
            document.addEventListener('touchend', e => {
                if (!active) return;
                active = false;
                const t = e.changedTouches[0];
                const dx = t.clientX - sx, dy = t.clientY - sy;
                if (Date.now() - t0 > 700 || Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
                const current = ORDER.find(k => !document.getElementById('view-' + k).classList.contains('hidden'));
                const next = ORDER.indexOf(current) + (dx < 0 ? 1 : -1);
                if (next >= 0 && next < ORDER.length) switchTab(ORDER[next]);
            }, { passive: true });
        })();

        window.addEventListener('DOMContentLoaded', () => {
            loadState();
            seedStudio3R();
            fixStudio3RNovDec();
            seedHistory2025();
            seedHistory2024();
            seedHistoryCasa2024();
            fixCasa2024NoRivalsa();
            seedHistory2023();
            seedPrivati2023();
            seedHistory2022();
            seedHistory2021();
            seedHistoryCashTotals();
            fixStudio3RNovembre();
            state.cashPatients = state.cashPatients.filter(x => x.id !== 'storico-cash');
            applyTheme();
            state.cloudUrl = ''; // versione offline: nessun dato lascia il telefono
            populateYearFilter();
            renderWorkView();
            renderBackupPill();
            checkBackupReminder();
            lucide.createIcons();

            syncHeaderHeight();
            syncBarHeight();
            window.addEventListener('resize', () => { syncHeaderHeight(); syncBarHeight(); });
            if (window.ResizeObserver) {
                new ResizeObserver(syncHeaderHeight).observe(document.querySelector('header'));
                new ResizeObserver(syncBarHeight).observe(document.getElementById('date-bar'));
            }

            // Chiede al browser di non cancellare i dati in caso di poco spazio
            if (navigator.storage && navigator.storage.persist) {
                navigator.storage.persist().catch(() => {});
            }

            if ('serviceWorker' in navigator) {
                const hadController = !!navigator.serviceWorker.controller;
                let reloaded = false;
                navigator.serviceWorker.addEventListener('controllerchange', () => {
                    // nuova versione dell'app installata: ricarica (i dati sono gia' salvati)
                    if (!hadController || reloaded) return;
                    reloaded = true;
                    window.location.reload();
                });
                navigator.serviceWorker.register('sw.js').catch(err => console.error('Service worker:', err));
            }
        });
