// Storico: dati inseriti una sola volta dal codice (ogni blocco ha il suo contrassegno nel localStorage)
        function seedStudio3R() {
            const FLAG = 'fisioconto_seed_studio3r_2026_v2';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            let c = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
            if (!c) {
                c = { id: 'studio3r', name: 'Studio 3R', color: 'blue', icon: 'hospital', mode: 'amount', unit: 'fattura', deleted: false, subs: [] };
                state.categories.push(c);
            }
            if (!state.rateHistory[c.id]) state.rateHistory[c.id] = [{ from: '0000-01-01', rate: 1 }];
            if (!(c.hideIn || []).includes('work')) c.hideIn = (c.hideIn || []).concat(['work']);
            // fatturato 2026 (con marca da bollo): gennaio-dicembre
            const DATA = [754, 786, 1184, 792, 752, 696.8, 706, 556, 574, 412, 0, 0]; // novembre e dicembre: 0 finche' non si conoscono
            const p2 = n => String(n).padStart(2, '0');
            const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            DATA.forEach((fat, i) => {
                const m = i + 1;
                const last = new Date(2026, m, 0);              // ultimo giorno del mese
                last.setDate(last.getDate() - last.getDay());   // domenica precedente (o la stessa)
                const rec = getDayRecord(iso(last));
                if (fat > 0 && !rec.counts[c.id]) rec.counts[c.id] = fat;
                const pid = `seed-s3r-2026-${p2(m)}`;
                if (fat > 0 && !state.payments.some(x => x.id === pid)) {
                    const riv = Math.round(fat * 0.04 * 100) / 100;
                    state.payments.push({
                        id: pid, cat: c.id, category: c.name,
                        amount: Math.round((fat + riv) * 100) / 100,
                        date: iso(new Date(2026, m, 10)),          // il 10 del mese successivo
                        note: `Studio 3R ${getMonthNameIT(p2(m)).toLowerCase()} 2026 (con rivalsa)`,
                        forMonth: `2026-${p2(m)}`
                    });
                }
            });
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function fixStudio3RNovDec() {
            const FLAG = 'fisioconto_seed_studio3r_2026_v3';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const c = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
            if (c) {
                [['2026-11-29', 252.4, 'seed-s3r-2026-11'], ['2026-12-27', 2, 'seed-s3r-2026-12']].forEach(([day, val, pid]) => {
                    const rec = state.dailyLogs[day];
                    if (rec && rec.counts && Number(rec.counts[c.id]) === val) delete rec.counts[c.id];
                    state.payments = state.payments.filter(p => p.id !== pid);
                });
            }
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedHistory2025() {
            const FLAG = 'fisioconto_hist_2025_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const STUDIO = [1011.60, 1197.20, 1075.60, 858.80, 574.80, 490.00, 623.60, 705.20, 656.00, 742.00, 1192.00, 840.00]; // con bollo
            const ADI = [18, 21, 17, 16, 26, 24, 33, 24, 27, 20, 20, 16];
            const RSA = [20, 20, 19, 22, 20, 19, 15, 15, 15, 15, 15, 27];
            const RATE_DOM = 26, BOLLO = 2;
            const p2 = n => String(n).padStart(2, '0');
            const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            const studio = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
            const dom = state.categories.find(x => x.id === 'domiciliari');
            STUDIO.forEach((fat, i) => {
                const m = i + 1;
                const last = new Date(2025, m, 0); last.setDate(last.getDate() - last.getDay());
                if (studio) {
                    const rec = getDayRecord(iso(last));
                    if (!rec.counts[studio.id]) rec.counts[studio.id] = fat;
                    const pid = `hist25-s3r-${p2(m)}`;
                    if (!state.payments.some(x => x.id === pid)) state.payments.push({
                        id: pid, cat: studio.id, category: studio.name,
                        amount: Math.round((fat + fat * 0.04) * 100) / 100,
                        date: iso(new Date(2025, m, 10)), note: `Studio 3R ${getMonthNameIT(p2(m)).toLowerCase()} 2025 (con rivalsa)`, forMonth: `2025-${p2(m)}`
                    });
                }
                if (dom) {
                    const rec = getDayRecord(iso(last));
                    if (ADI[i] > 0 && !rec.counts['domiciliari:adi']) rec.counts['domiciliari:adi'] = ADI[i];
                    if (RSA[i] > 0 && !rec.counts['domiciliari:rsa']) rec.counts['domiciliari:rsa'] = RSA[i];
                    const pid = `hist25-dom-${p2(m)}`;
                    if (!state.payments.some(x => x.id === pid)) state.payments.push({
                        id: pid, cat: dom.id, category: dom.name,
                        amount: Math.round(((ADI[i] + RSA[i]) * RATE_DOM + BOLLO) * 100) / 100,
                        date: iso(new Date(2025, m, 10)), note: `Casa Serena ${getMonthNameIT(p2(m)).toLowerCase()} 2025`, forMonth: `2025-${p2(m)}`
                    });
                }
            });
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedHistory2024() {
            const FLAG = 'fisioconto_hist_2024_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const STUDIO = [745.20, 833.20, 958.80, 856.40, 1384.40, 707.60, 686.00, 610.80, 1627.60, 1632.40, 1310.80, 1239.60];
            const p2 = n => String(n).padStart(2, '0');
            const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            const lastSunday = (y, m) => { const d = new Date(y, m, 0); d.setDate(d.getDate() - d.getDay()); return d; };
            const studio = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
            STUDIO.forEach((fat, i) => {
                const m = i + 1;
                if (!studio) return;
                const rec = getDayRecord(iso(lastSunday(2024, m)));
                if (!rec.counts[studio.id]) rec.counts[studio.id] = fat;
                const pid = `hist24-s3r-${p2(m)}`;
                if (!state.payments.some(x => x.id === pid)) state.payments.push({
                    id: pid, cat: studio.id, category: studio.name,
                    amount: Math.round((fat + fat * 0.04) * 100) / 100,
                    date: iso(new Date(2024, m, 10)), note: `Studio 3R ${getMonthNameIT(p2(m)).toLowerCase()} 2024 (con rivalsa)`, forMonth: `2024-${p2(m)}`
                });
            });
            // privati: 202 € maturati e incassati a settembre e a ottobre 2024
            const priv = state.categories.find(x => x.id === 'privati');
            if (priv) {
                const PRIV_RATE = 202;
                let hist = (state.rateHistory.privati || []).filter(e => e.from !== '2024-09-01' && e.from !== '2024-11-01');
                const afterOct = rateFor('privati', '2024-11-01');
                hist = hist.concat([{ from: '2024-09-01', rate: PRIV_RATE }, { from: '2024-11-01', rate: afterOct }]);
                hist.sort((a, b) => (a.from < b.from ? -1 : 1));
                hist[0].from = '0000-01-01';
                state.rateHistory.privati = hist;
                [[9, 'hist24-priv-09'], [10, 'hist24-priv-10']].forEach(([m, pid]) => {
                    const day = iso(lastSunday(2024, m));
                    const rec = getDayRecord(day);
                    if (!rec.privati['Storico 2024']) rec.privati['Storico 2024'] = 1;
                    if (!state.payments.some(x => x.id === pid)) state.payments.push({
                        id: pid, cat: 'privati', category: priv.name, amount: PRIV_RATE,
                        date: day, note: `Privati ${getMonthNameIT(p2(m)).toLowerCase()} 2024`, forMonth: `2024-${p2(m)}`
                    });
                });
            }
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedHistoryCasa2024() {
            const FLAG = 'fisioconto_hist_2024_dom_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const ADI = [22, 19, 0, 0, 0, 0, 0, 9, 12, 16, 10, 18];
            const RSA = [36, 39, 49, 50, 49, 43, 43, 36, 40, 43, 34, 23];
            const RATE_DOM = 26, BOLLO = 2;
            const dom = state.categories.find(x => x.id === 'domiciliari');
            const p2 = n => String(n).padStart(2, '0');
            const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            if (dom) ADI.forEach((adi, i) => {
                const m = i + 1;
                const last = new Date(2024, m, 0); last.setDate(last.getDate() - last.getDay());
                const rec = getDayRecord(iso(last));
                if (adi > 0 && !rec.counts['domiciliari:adi']) rec.counts['domiciliari:adi'] = adi;
                if (RSA[i] > 0 && !rec.counts['domiciliari:rsa']) rec.counts['domiciliari:rsa'] = RSA[i];
                const fat = (adi + RSA[i]) * RATE_DOM + BOLLO;
                const pid = `hist24-dom-${p2(m)}`;
                if (!state.payments.some(x => x.id === pid)) state.payments.push({
                    id: pid, cat: dom.id, category: dom.name,
                    amount: Math.round(fat * 100) / 100,
                    date: iso(new Date(2024, m, 10)), note: `Casa Serena ${getMonthNameIT(p2(m)).toLowerCase()} 2024`, forMonth: `2024-${p2(m)}`
                });
            });
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function fixCasa2024NoRivalsa() {
            const FLAG = 'fisioconto_fix_casa2024_v2';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const ADI = [22, 19, 0, 0, 0, 0, 0, 9, 12, 16, 10, 18];
            const RSA = [36, 39, 49, 50, 49, 43, 43, 36, 40, 43, 34, 23];
            state.payments.forEach(p => {
                const m = /^hist24-dom-(\d\d)$/.exec(String(p.id));
                if (!m) return;
                const i = Number(m[1]) - 1;
                p.amount = Math.round(((ADI[i] + RSA[i]) * 26 + 2) * 100) / 100;
                p.note = `Casa Serena ${getMonthNameIT(m[1]).toLowerCase()} 2024`;
            });
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedHistory2023() {
            const FLAG = 'fisioconto_hist_2023_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const STUDIO_FAT = [1360.40, 1006.80, 1061.20, 1112.40, 700.40, 904.40, 872.40, 506.00, 880.40, 765.20, 785.20, 429.20];
            const STUDIO_RIV = [54.34, 40.19, 42.37, 44.42, 27.94, 36.10, 34.82, 20.16, 35.14, 30.53, 31.33, 17.09];
            const ADI = [2, 0, 7, 7, 6, 2, 14, 7, 4, 6, 9, 17];
            const RSA = [52, 46, 45, 43, 45, 45, 44, 43, 43, 41, 35, 37];
            const BONUS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0];
            const FAT_DOM = [1352, 1152, 1302, 1252, 1277, 1177, 1452, 1252, 1177, 1177, 1276, 1406];
            const p2 = n => String(n).padStart(2, '0');
            const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            const lastSunday = (y, m) => { const d = new Date(y, m, 0); d.setDate(d.getDate() - d.getDay()); return d; };

            const studio = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
            STUDIO_FAT.forEach((fat, i) => {
                const m = i + 1;
                if (!studio) return;
                const rec = getDayRecord(iso(lastSunday(2023, m)));
                if (!rec.counts[studio.id]) rec.counts[studio.id] = fat;
                const pid = `hist23-s3r-${p2(m)}`;
                if (!state.payments.some(x => x.id === pid)) state.payments.push({
                    id: pid, cat: studio.id, category: studio.name,
                    amount: Math.round((fat + STUDIO_RIV[i]) * 100) / 100,
                    date: iso(new Date(2023, m, 10)), note: `Studio 3R ${getMonthNameIT(p2(m)).toLowerCase()} 2023 (con rivalsa)`, forMonth: `2023-${p2(m)}`
                });
            });

            const dom = state.categories.find(x => x.id === 'domiciliari');
            if (dom) {
                const findSub = (name, fallbackId) => {
                    let sub = (dom.subs || []).find(x => String(x.name).trim().toLowerCase() === name);
                    if (!sub) { sub = { id: fallbackId, name: name === 'bonus' ? 'Bonus' : name.toUpperCase(), deleted: false }; dom.subs.push(sub); }
                    return sub;
                };
                const adiSub = findSub('adi', 'adi'), rsaSub = findSub('rsa aperta', 'rsa');
                const bonusSub = findSub('bonus', 'bonus');
                const kAdi = `domiciliari:${adiSub.id}`, kRsa = `domiciliari:${rsaSub.id}`, kBonus = `domiciliari:${bonusSub.id}`;
                // tariffa per accesso: 25 € fino a ottobre 2023, 26 € da novembre 2023
                [kAdi, kRsa].forEach(k => {
                    const later = (state.rateHistory[k] || []).filter(e => e.from > '2023-11-01');
                    state.rateHistory[k] = [{ from: '0000-01-01', rate: 25 }, { from: '2023-11-01', rate: 26 }].concat(later);
                });
                if (!state.rateHistory[kBonus]) state.rateHistory[kBonus] = [{ from: '0000-01-01', rate: 26 }];
                FAT_DOM.forEach((fat, i) => {
                    const m = i + 1;
                    const rec = getDayRecord(iso(lastSunday(2023, m)));
                    if (ADI[i] > 0 && !rec.counts[kAdi]) rec.counts[kAdi] = ADI[i];
                    if (RSA[i] > 0 && !rec.counts[kRsa]) rec.counts[kRsa] = RSA[i];
                    if (BONUS[i] > 0 && !rec.counts[kBonus]) rec.counts[kBonus] = BONUS[i];
                    const pid = `hist23-dom-${p2(m)}`;
                    if (!state.payments.some(x => x.id === pid)) state.payments.push({
                        id: pid, cat: dom.id, category: dom.name, amount: fat,
                        date: iso(new Date(2023, m, 10)), note: `Casa Serena ${getMonthNameIT(p2(m)).toLowerCase()} 2023`, forMonth: `2023-${p2(m)}`
                    });
                });
            }
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedPrivati2023() {
            const FLAG = 'fisioconto_hist_privati_2023_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const priv = state.categories.find(x => x.id === 'privati');
            if (priv) {
                const p2 = n => String(n).padStart(2, '0');
                const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
                const lastSunday = (y, m) => { const d = new Date(y, m, 0); d.setDate(d.getDate() - d.getDay()); return d; };
                const afterSep = rateFor('privati', '2023-10-01');
                let hist = (state.rateHistory.privati || []).filter(e => e.from !== '2023-07-01' && e.from !== '2023-10-01');
                hist = hist.concat([{ from: '2023-07-01', rate: 202 }, { from: '2023-10-01', rate: afterSep }]);
                hist.sort((a, b) => (a.from < b.from ? -1 : 1));
                hist[0].from = '0000-01-01';
                state.rateHistory.privati = hist;
                [[7, 'hist23-priv-07'], [8, 'hist23-priv-08'], [9, 'hist23-priv-09']].forEach(([m, pid]) => {
                    const day = iso(lastSunday(2023, m));
                    const rec = getDayRecord(day);
                    if (!rec.privati['Storico 2023']) rec.privati['Storico 2023'] = 1;
                    if (!state.payments.some(x => x.id === pid)) state.payments.push({
                        id: pid, cat: 'privati', category: priv.name, amount: 202,
                        date: day, note: `Privati ${getMonthNameIT(p2(m)).toLowerCase()} 2023`, forMonth: `2023-${p2(m)}`
                    });
                });
            }
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedHistory2022() {
            const FLAG = 'fisioconto_hist_2022_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const STUDIO_FAT = [1223.20, 1520.00, 1439.60, 1039.20, 1006.80, 1209.20, 409.40, 316.40, 884.40, 1221.40, 1681.70, 1564.60];
            const STUDIO_RIV = [48.85, 60.72, 57.50, 41.49, 40.19, 48.29, 16.30, 12.58, 35.30, 48.78, 67.19, 62.50];
            const ADI = [0, 1, 9, 7, 3, 1, 6, 0, 0, 2, 0, 6];
            const RSA = [28, 29, 43, 40, 45, 39, 42, 39, 43, 42, 44, 47];
            const FAT_DOM = [702, 752, 1302, 1177, 1202, 1002, 1202, 977, 1077, 1102, 1102, 1327];
            const p2 = n => String(n).padStart(2, '0');
            const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            const lastSunday = (y, m) => { const d = new Date(y, m, 0); d.setDate(d.getDate() - d.getDay()); return d; };

            const studio = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
            STUDIO_FAT.forEach((fat, i) => {
                const m = i + 1;
                if (!studio) return;
                const rec = getDayRecord(iso(lastSunday(2022, m)));
                if (!rec.counts[studio.id]) rec.counts[studio.id] = fat;
                const pid = `hist22-s3r-${p2(m)}`;
                if (!state.payments.some(x => x.id === pid)) state.payments.push({
                    id: pid, cat: studio.id, category: studio.name,
                    amount: Math.round((fat + STUDIO_RIV[i]) * 100) / 100,
                    date: iso(new Date(2022, m, 10)), note: `Studio 3R ${getMonthNameIT(p2(m)).toLowerCase()} 2022 (con rivalsa)`, forMonth: `2022-${p2(m)}`
                });
            });

            const dom = state.categories.find(x => x.id === 'domiciliari');
            if (dom) {
                const findSub = (name, fallbackId) => {
                    let sub = (dom.subs || []).find(x => String(x.name).trim().toLowerCase() === name);
                    if (!sub) { sub = { id: fallbackId, name: name === 'adi' ? 'ADI' : 'RSA aperta', deleted: false }; dom.subs.push(sub); }
                    return sub;
                };
                const kAdi = `domiciliari:${findSub('adi', 'adi').id}`, kRsa = `domiciliari:${findSub('rsa aperta', 'rsa').id}`;
                // tariffa per accesso: 25 € fino al 31/10/2023, 26 € dal 01/11/2023 (le date successive restano)
                [kAdi, kRsa].forEach(k => {
                    const later = (state.rateHistory[k] || []).filter(e => e.from > '2023-11-01');
                    state.rateHistory[k] = [{ from: '0000-01-01', rate: 25 }, { from: '2023-11-01', rate: 26 }].concat(later);
                });
                FAT_DOM.forEach((fat, i) => {
                    const m = i + 1;
                    const rec = getDayRecord(iso(lastSunday(2022, m)));
                    if (ADI[i] > 0 && !rec.counts[kAdi]) rec.counts[kAdi] = ADI[i];
                    if (RSA[i] > 0 && !rec.counts[kRsa]) rec.counts[kRsa] = RSA[i];
                    const pid = `hist22-dom-${p2(m)}`;
                    if (!state.payments.some(x => x.id === pid)) state.payments.push({
                        id: pid, cat: dom.id, category: dom.name, amount: fat,
                        date: iso(new Date(2022, m, 10)), note: `Casa Serena ${getMonthNameIT(p2(m)).toLowerCase()} 2022`, forMonth: `2022-${p2(m)}`
                    });
                });
            }
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedHistory2021() {
            const FLAG = 'fisioconto_hist_2021_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const p2 = n => String(n).padStart(2, '0');
            const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
            const lastSunday = (y, m) => { const d = new Date(y, m, 0); d.setDate(d.getDate() - d.getDay()); return d; };

            // Studio 3R: [mese, fatturato, rivalsa]
            const STUDIO = [[4, 400.40, 15.94], [5, 524.80, 20.91], [6, 344.00, 13.68], [7, 764.80, 30.51], [8, 722.40, 28.82], [9, 1104.00, 44.08], [10, 1314.40, 52.50], [11, 1640.00, 65.52], [12, 1126.80, 44.99]];
            const studio = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
            if (studio) STUDIO.forEach(([m, fat, riv]) => {
                const rec = getDayRecord(iso(lastSunday(2021, m)));
                if (!rec.counts[studio.id]) rec.counts[studio.id] = fat;
                const pid = `hist21-s3r-${p2(m)}`;
                if (!state.payments.some(x => x.id === pid)) state.payments.push({
                    id: pid, cat: studio.id, category: studio.name, amount: Math.round((fat + riv) * 100) / 100,
                    date: iso(new Date(2021, m, 10)), note: `Studio 3R ${getMonthNameIT(p2(m)).toLowerCase()} 2021 (con rivalsa)`, forMonth: `2021-${p2(m)}`
                });
            });

            // Casa Serena: [mese, accessi RSA, fatturato]
            const DOM = [[8, 25, 627], [9, 26, 652], [10, 30, 752], [11, 32, 802], [12, 30, 752]];
            const dom = state.categories.find(x => x.id === 'domiciliari');
            const rsa = dom && (dom.subs || []).find(x => String(x.name).trim().toLowerCase() === 'rsa aperta');
            if (dom && rsa) DOM.forEach(([m, n, fat]) => {
                const rec = getDayRecord(iso(lastSunday(2021, m)));
                if (!rec.counts[`domiciliari:${rsa.id}`]) rec.counts[`domiciliari:${rsa.id}`] = n;
                const pid = `hist21-dom-${p2(m)}`;
                if (!state.payments.some(x => x.id === pid)) state.payments.push({
                    id: pid, cat: dom.id, category: dom.name, amount: fat,
                    date: iso(new Date(2021, m, 10)), note: `Casa Serena ${getMonthNameIT(p2(m)).toLowerCase()} 2021`, forMonth: `2021-${p2(m)}`
                });
            });

            // Cooperativa Progettazione: categoria a ore (25 €/h), incasso = fatturato del foglio (con 2 € di bollo)
            let coop = state.categories.find(x => String(x.name).trim().toLowerCase() === 'cooperativa progettazione');
            if (!coop) {
                coop = { id: 'coopprog', name: 'Cooperativa Progettazione', color: 'indigo', icon: 'activity', mode: 'count', unit: 'ora', deleted: false, subs: [], hideIn: ['work'] };
                state.categories.push(coop);
            }
            if (!state.rateHistory[coop.id]) state.rateHistory[coop.id] = [{ from: '0000-01-01', rate: 25 }];
            // [mese, ore, fatturato]
            const COOP = [[3, 26.5, 664.50], [4, 36, 902], [5, 24, 602], [6, 24, 602], [7, 36, 902], [8, 18, 452], [9, 30, 752], [10, 24, 602], [11, 24, 602], [12, 18, 452]];
            COOP.forEach(([m, ore, fat]) => {
                const rec = getDayRecord(iso(lastSunday(2021, m)));
                if (!rec.counts[coop.id]) rec.counts[coop.id] = ore;
                const pid = `hist21-coop-${p2(m)}`;
                if (!state.payments.some(x => x.id === pid)) state.payments.push({
                    id: pid, cat: coop.id, category: coop.name, amount: fat,
                    date: iso(new Date(2021, m, 10)), note: `Cooperativa progettazione ${getMonthNameIT(p2(m)).toLowerCase()} 2021`, forMonth: `2021-${p2(m)}`
                });
            });
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

        function seedHistoryCashTotals() {
            const FLAG = 'fisioconto_hist_cash_totali_v1';
            try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
            const PID = 'storico-cash';
            [[2021, 330], [2022, 1275], [2023, 815], [2024, 1720], [2025, 2620]].forEach(([y, amt]) => {
                const pid = `hist-cash-${y}`;
                if (!state.cashPayments.some(x => x.id === pid)) state.cashPayments.push({ id: pid, patientId: PID, amount: amt, date: `${y}-12-31`, note: `Privati cash ${y} (storico)` });
            });
            try { localStorage.setItem(FLAG, '1'); } catch (e) {}
            persistChanges({ syncCloud: false });
        }

// Studio 3R novembre 2026: maturato 252,40 € (fatturato intero), incasso 262,50 € (bollo 2 € e rivalsa 4% compresi) il 10/12/2026
function fixStudio3RNovembre() {
    const FLAG = 'fisioconto_fix_s3r_nov_v5';
    try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
    const c = state.categories.find(x => x.mode === 'amount' && String(x.name).trim().toLowerCase() === 'studio 3r');
    if (c) {
        const rec = getDayRecord('2026-11-29');
        rec.counts[c.id] = 252.4;
        const pid = 'seed-s3r-2026-11';
        const pay = { id: pid, cat: c.id, category: c.name, amount: 262.5, date: '2026-12-10', note: 'Studio 3R novembre 2026 (con bollo e rivalsa)', forMonth: '2026-11' };
        const i = state.payments.findIndex(x => x.id === pid);
        if (i === -1) state.payments.push(pay); else state.payments[i] = pay;
    }
    try { localStorage.setItem(FLAG, '1'); } catch (e) {}
    persistChanges({ syncCloud: false });
}

