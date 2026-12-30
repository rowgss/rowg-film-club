(function () {
  // Public-only storage key — NEVER reads or touches private Row G Studio state
  const PUBLIC_CLUB_KEY = 'rowg_public_club_v2';

  let activeFilter = 'all';
  let selectedRating = 4.0;
  let signedIds = {};
  let stagedLbEntries = [];

  function defaultPublicData() {
    return {
      site: {
        title: 'Row G Film Club',
        headline: 'Watch, rate, and talk film with us.',
        bio: 'Our shared movie club diary hosted by Sydney (psychology) and Simone (film). Log what you watched, leave honest ratings, and recommend films for upcoming episodes.',
        prompt: 'What film stayed with you longest after the credits rolled — and why?',
        showMovieOfWeek: true,
        tiktokHandle: '@sydney.simone7',
        igHandle: '@rowg.ss',
        letterboxdHandle: '',
        sydneyLetterboxd: 'sydneyami',
        simoneLetterboxd: 'Sisiapple'
      },
      movieOfWeek: {
        title: 'The Holdovers',
        year: '2023',
        director: 'Alexander Payne',
        note: 'Watch along with us before Saturday’s debrief.',
        status: 'watching',
        sydneyScore: null,
        sydneyNote: '',
        simoneScore: null,
        simoneNote: ''
      },
      pastMovieClub: [],
      hostReviews: [],
      posts: []
    };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(PUBLIC_CLUB_KEY);
      if (!raw) return defaultPublicData();
      const parsed = JSON.parse(raw);
      const base = defaultPublicData();
      const site = { ...base.site, ...(parsed.site || {}) };
      if ((site.letterboxdHandle || '').toLowerCase() === 'rowg') site.letterboxdHandle = '';
      if (!site.tiktokHandle || site.tiktokHandle.toLowerCase() === '@rowg' || site.tiktokHandle.toLowerCase() === 'rowg') site.tiktokHandle = '@sydney.simone7';
      if (!site.igHandle || site.igHandle.toLowerCase() === '@rowg' || site.igHandle.toLowerCase() === 'rowg') site.igHandle = '@rowg.ss';
      if (!site.sydneyLetterboxd) site.sydneyLetterboxd = 'sydneyami';
      if (!site.simoneLetterboxd) site.simoneLetterboxd = 'Sisiapple';
      return {
        ...base,
        ...parsed,
        site,
        movieOfWeek: { ...base.movieOfWeek, ...(parsed.movieOfWeek || {}) }
      };
    } catch (e) {
      return defaultPublicData();
    }
  }

  function getCloudCfg() {
    const c = window.ROWG_PUBLIC_CONFIG || {};
    const url = String(c.supabaseUrl || '').trim().replace(/\/+$/, '');
    const key = String(c.supabaseAnonKey || '').trim();
    return { url, key, enabled: Boolean(url && key) };
  }

  async function pullFromCloud() {
    const cfg = getCloudCfg();
    if (!cfg.enabled) return false;
    try {
      const res = await fetch(`${cfg.url}/rest/v1/rowg_store?id=eq.public_club&select=data`, {
        headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}` }
      });
      if (!res.ok) return false;
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length && rows[0].data) {
        localStorage.setItem(PUBLIC_CLUB_KEY, JSON.stringify(rows[0].data));
        renderAll();
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }

  async function pushToCloud(data) {
    const cfg = getCloudCfg();
    if (!cfg.enabled) return;
    try {
      await fetch(`${cfg.url}/rest/v1/rowg_store`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify({ id: 'public_club', data, updated_at: new Date().toISOString() })
      });
    } catch (e) {
      // ignore offline sync errors
    }
  }

  function saveData(data) {
    try {
      localStorage.setItem(PUBLIC_CLUB_KEY, JSON.stringify(data));
    } catch (e) {
      // ignore storage errors
    }
    pushToCloud(data);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function showToast(msg) {
    const el = document.getElementById('pubToast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function starsSvg(rating) {
    const val = Math.max(0, Math.min(5, Number(rating) || 0));
    let out = '';
    for (let i = 0; i < 5; i++) {
      const amt = val - i;
      const full = amt >= 1;
      const half = !full && amt >= 0.5;
      if (full) {
        out += '<svg width="13" height="13" viewBox="0 0 24 24" fill="#A9864E" stroke="#A9864E" stroke-width="1.6"><polygon points="12,2 15,9 22,9.5 16.5,14.5 18.2,22 12,18 5.8,22 7.5,14.5 2,9.5 9,9"/></svg>';
      } else if (half) {
        const gid = 'half_' + i + '_' + Math.floor(Math.random() * 9999);
        out += `<svg width="13" height="13" viewBox="0 0 24 24" stroke="#A9864E" stroke-width="1.6"><defs><linearGradient id="${gid}"><stop offset="50%" stop-color="#A9864E"/><stop offset="50%" stop-color="transparent"/></linearGradient></defs><polygon fill="url(#${gid})" points="12,2 15,9 22,9.5 16.5,14.5 18.2,22 12,18 5.8,22 7.5,14.5 2,9.5 9,9"/></svg>`;
      } else {
        out += '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#A9864E" stroke-width="1.6"><polygon points="12,2 15,9 22,9.5 16.5,14.5 18.2,22 12,18 5.8,22 7.5,14.5 2,9.5 9,9"/></svg>';
      }
    }
    return `<span class="stars-inline" title="${val.toFixed(1)} / 5">${out}</span>`;
  }

  function formatTime(iso) {
    const t = new Date(iso).getTime();
    if (!t) return '';
    const mins = Math.round((Date.now() - t) / 60000);
    if (mins < 2) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function renderHeaderAndHero(data) {
    const s = data.site;
    const buildLb = (raw) => {
      const v = String(raw || '').trim();
      if (!v) return 'https://letterboxd.com/';
      if (/^https?:\/\//i.test(v)) return v;
      if (/^(boxd\.it|letterboxd\.com)\//i.test(v)) return `https://${v}`;
      return `https://letterboxd.com/${encodeURIComponent(v.replace(/^@/, ''))}/`;
    };
    const labelLb = (raw, fallback) => {
      const v = String(raw || '').trim();
      if (!v || /[:\/]/.test(v)) return fallback;
      return `@${v.replace(/^@/, '')} ↗`;
    };
    const sydRaw = s.sydneyLetterboxd || 'sydneyami';
    const simRaw = s.simoneLetterboxd || 'Sisiapple';
    const ttUser = (s.tiktokHandle || '@sydney.simone7').replace(/^@/, '');
    const igUser = (s.igHandle || '@rowg.ss').replace(/^@/, '');

    document.getElementById('linkTikTok').href = `https://www.tiktok.com/@${encodeURIComponent(ttUser)}`;
    document.getElementById('linkIG').href = `https://www.instagram.com/${encodeURIComponent(igUser)}/`;
    document.getElementById('linkLbSydney').href = buildLb(sydRaw);
    document.getElementById('linkLbSimone').href = buildLb(simRaw);
    document.getElementById('hostsLbSydneyBtn').href = buildLb(sydRaw);
    document.getElementById('hostsLbSydneyBtn').textContent = labelLb(sydRaw, 'Sydney ↗');
    document.getElementById('hostsLbSimoneBtn').href = buildLb(simRaw);
    document.getElementById('hostsLbSimoneBtn').textContent = labelLb(simRaw, 'Simone ↗');

    document.getElementById('pubHeadline').textContent = s.headline || 'Watch, rate, and talk film with us.';
    document.getElementById('pubBio').textContent = s.bio || '';
    document.getElementById('pubPrompt').textContent = s.prompt || '';

    const motwCard = document.getElementById('pubMotwCard');
    if (s.showMovieOfWeek === false) {
      motwCard.classList.add('hidden');
    } else {
      motwCard.classList.remove('hidden');
      const m = data.movieOfWeek;
      document.getElementById('motwTitle').textContent = m.title || 'TBA';
      const meta = [m.year, m.director ? `Dir. ${m.director}` : ''].filter(Boolean).join(' · ');
      document.getElementById('motwMeta').textContent = meta;
      document.getElementById('motwNote').textContent = m.note || 'Watch along with us before Saturday’s debrief.';

      const pill = document.getElementById('motwStatusPill');
      const revBox = document.getElementById('motwReviewsBox');
      if (m.status === 'reviewed' && (m.sydneyScore || m.simoneScore)) {
        pill.textContent = 'Debrief Live';
        pill.classList.add('live');
        revBox.classList.remove('hidden');
        revBox.innerHTML = `
          <div class="motw-rev-item">
            <strong>Sydney</strong> ${starsSvg(m.sydneyScore || 0)} <span class="small muted">${Number(m.sydneyScore || 0).toFixed(1)}</span>
            <p>${escapeHtml(m.sydneyNote || '')}</p>
          </div>
          <div class="motw-rev-item">
            <strong>Simone</strong> ${starsSvg(m.simoneScore || 0)} <span class="small muted">${Number(m.simoneScore || 0).toFixed(1)}</span>
            <p>${escapeHtml(m.simoneNote || '')}</p>
          </div>
        `;
      } else {
        pill.textContent = 'Now Watching';
        pill.classList.remove('live');
        revBox.classList.add('hidden');
      }
    }
  }

  function renderHostReviews(data) {
    const wrap = document.getElementById('hostReviewsGrid');
    const items = (data.hostReviews || []).slice(0, 6);
    if (!items.length) {
      wrap.innerHTML = '<div class="card small muted" style="grid-column:1/-1;">Loading latest Letterboxd logs from @sydneyami and @Sisiapple...</div>';
      return;
    }
    wrap.innerHTML = items.map((r) => `
      <article class="host-card">
        <div class="host-card-head">
          <h4>${escapeHtml(r.film)} <span class="muted small">${r.year ? escapeHtml(r.year) : ''}</span></h4>
          <span class="reviewer-tag">${escapeHtml(r.reviewer || 'Row G')}</span>
        </div>
        <div>${starsSvg(r.rating)} <span class="small muted">${r.rating ? Number(r.rating).toFixed(1) : 'No rating'}</span></div>
        <p>${escapeHtml(r.text || (r.watchedDate ? `Watched ${r.watchedDate} on Letterboxd` : 'Logged on Letterboxd'))}</p>
      </article>
    `).join('');

    const pastSec = document.getElementById('pastClubSection');
    const pastGrid = document.getElementById('pastClubGrid');
    const past = data.pastMovieClub || [];
    if (!past.length) {
      pastSec.classList.add('hidden');
    } else {
      pastSec.classList.remove('hidden');
      pastGrid.innerHTML = past.slice(0, 6).map(p => `
        <article class="host-card">
          <div class="host-card-head">
            <h4>${escapeHtml(p.title)} <span class="muted small">${p.year ? escapeHtml(p.year) : ''}</span></h4>
            <span class="reviewer-tag">Movie Club</span>
          </div>
          <div class="small muted">Sydney ${Number(p.sydneyScore || 0).toFixed(1)} &middot; Simone ${Number(p.simoneScore || 0).toFixed(1)}</div>
          <p>${escapeHtml(p.sydneyNote || '')}</p>
          <p>${escapeHtml(p.simoneNote || '')}</p>
        </article>
      `).join('');
    }
  }

  function renderStarPicker() {
    const wrap = document.getElementById('fStarPicker');
    const steps = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    wrap.innerHTML = '';
    steps.forEach((val) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'star-btn' + (selectedRating === val ? ' active' : '');
      b.textContent = val % 1 === 0 ? String(val) : val.toFixed(1);
      b.addEventListener('click', () => {
        selectedRating = val;
        document.getElementById('fRatingVal').textContent = `${val.toFixed(1)} / 5`;
        renderStarPicker();
      });
      wrap.appendChild(b);
    });
  }

  function renderFeedAndSidebar(data) {
    const feed = document.getElementById('communityFeed');
    const q = (document.getElementById('feedSearch').value || '').toLowerCase().trim();
    const sortBy = document.getElementById('feedSort').value;

    const list = (data.posts || []).filter((p) => {
      if (activeFilter !== 'all' && p.type !== activeFilter) return false;
      if (!q) return true;
      return (p.film + ' ' + p.author + ' ' + p.text + ' ' + (p.tag || '')).toLowerCase().includes(q);
    }).slice().sort((a, b) => {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
      if (sortBy === 'rating') return (Number(b.rating) || 0) - (Number(a.rating) || 0);
      if (sortBy === 'cosigns') return (Number(b.cosigns) || 0) - (Number(a.cosigns) || 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    if (!list.length) {
      feed.innerHTML = '<div class="card small muted" style="text-align:center;">No entries match yet. Be the first to post a review or recommendation above.</div>';
    } else {
      feed.innerHTML = '';
      list.forEach((p) => {
        const card = document.createElement('article');
        card.className = 'review-card' + (p.pinned ? ' pinned' : '');
        const isSigned = Boolean(signedIds[p.id]);
        card.innerHTML = `
          <div class="review-top">
            <div>
              <div class="review-film">${escapeHtml(p.film)} <span class="review-year">${p.year ? escapeHtml(p.year) : ''}</span></div>
              <div style="margin-top:3px;">${starsSvg(p.rating)} <span class="small muted">${Number(p.rating).toFixed(1)} / 5</span></div>
            </div>
            <span class="small muted">${escapeHtml(formatTime(p.createdAt))}</span>
          </div>
          <div class="review-badges">
            ${p.pinned ? '<span class="pill pill-gold">Pinned</span>' : ''}
            <span class="pill pill-velvet">${escapeHtml(p.type)}</span>
            ${p.tag ? `<span class="pill">${escapeHtml(p.tag)}</span>` : ''}
            ${p.source === 'letterboxd' ? '<span class="pill pill-gold">via Letterboxd</span>' : ''}
          </div>
          <p class="review-body">${escapeHtml(p.text)}</p>
          <div class="review-foot">
            <span>Logged by <strong>${escapeHtml(p.author)}</strong>${p.lbHandle ? ` · <a class="lb-source-link" href="https://letterboxd.com/${encodeURIComponent(p.lbHandle.replace(/^@/, ''))}/" target="_blank" rel="noopener noreferrer">@${escapeHtml(p.lbHandle.replace(/^@/, ''))} on Letterboxd ↗</a>` : ''}</span>
            <button type="button" class="cosign-btn ${isSigned ? 'signed' : ''}" data-cosign="${p.id}">
              ${isSigned ? 'Co-Signed' : 'Co-Sign'} (${Number(p.cosigns) || 0})
            </button>
          </div>
        `;
        card.querySelector('[data-cosign]').addEventListener('click', () => {
          const fresh = loadData();
          const target = fresh.posts.find(x => x.id === p.id);
          if (!target) return;
          if (signedIds[p.id]) {
            target.cosigns = Math.max(0, (Number(target.cosigns) || 0) - 1);
            delete signedIds[p.id];
          } else {
            target.cosigns = (Number(target.cosigns) || 0) + 1;
            signedIds[p.id] = true;
          }
          saveData(fresh);
          renderAll();
        });
        feed.appendChild(card);
      });
    }

    // Sidebar: Top Rated aggregation
    const grouped = {};
    (data.posts || []).forEach((p) => {
      const key = (p.film || '').trim().toLowerCase();
      if (!key) return;
      if (!grouped[key]) grouped[key] = { film: p.film, year: p.year, sum: 0, count: 0 };
      grouped[key].sum += Number(p.rating) || 0;
      grouped[key].count += 1;
    });
    const ranked = Object.values(grouped)
      .map(g => ({ ...g, avg: g.sum / g.count }))
      .sort((a, b) => b.avg - a.avg || b.count - a.count)
      .slice(0, 5);

    document.getElementById('topRatedList').innerHTML = ranked.length
      ? ranked.map(g => `
        <div class="side-item">
          <strong>${escapeHtml(g.film)} ${g.year ? `<span class="muted small">(${escapeHtml(g.year)})</span>` : ''}</strong>
          <div>${starsSvg(g.avg)} <span class="small muted">${g.avg.toFixed(1)} · ${g.count} ${g.count === 1 ? 'log' : 'logs'}</span></div>
        </div>
      `).join('')
      : '<p class="small muted">No ratings logged yet.</p>';

    // Sidebar: Recent Recommendations for Sydney & Simone
    const recs = (data.posts || []).filter(p => p.type === 'Rec for Sydney & Simone').slice(0, 4);
    document.getElementById('recentRecsList').innerHTML = recs.length
      ? recs.map(r => `
        <div class="side-item">
          <strong>${escapeHtml(r.film)} ${r.year ? `<span class="muted small">(${escapeHtml(r.year)})</span>` : ''}</strong>
          <span class="small muted">Suggested by ${escapeHtml(r.author)}</span>
        </div>
      `).join('')
      : '<p class="small muted">Suggest a movie using "Rec for Sydney &amp; Simone" above.</p>';
  }

  function renderAll() {
    const data = loadData();
    renderHeaderAndHero(data);
    renderHostReviews(data);
    renderFeedAndSidebar(data);
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { field += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else field += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\r' && next === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += ch;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim().length > 0));
  }

  function renderLbPreview() {
    const wrap = document.getElementById('fLbPreviewWrap');
    const list = document.getElementById('fLbPreviewList');
    if (!stagedLbEntries.length) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    list.innerHTML = stagedLbEntries.map((item, idx) => `
      <label class="lb-preview-item">
        <input type="checkbox" data-lb-idx="${idx}" checked />
        <div>
          <strong>${escapeHtml(item.film)} ${item.year ? `<span class="small muted">(${escapeHtml(item.year)})</span>` : ''}</strong>
          <div class="small muted">${item.rating ? `${Number(item.rating).toFixed(1)} / 5` : 'No rating'}</div>
          ${item.review ? `<div class="small">${escapeHtml(item.review.slice(0, 140))}</div>` : ''}
        </div>
      </label>
    `).join('');
  }

  function bindEvents() {
    // Composer mode switcher (Write vs. Letterboxd Import)
    document.querySelectorAll('#composerModeToggle .mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#composerModeToggle .mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const isLb = btn.dataset.mode === 'letterboxd';
        document.getElementById('followerForm').classList.toggle('hidden', isLb);
        document.getElementById('followerLbPanel').classList.toggle('hidden', !isLb);
      });
    });

    document.getElementById('fLbSyncBtn').addEventListener('click', async () => {
      const handle = (document.getElementById('fLbHandle').value || '').trim();
      const statusEl = document.getElementById('fLbStatusMsg');
      if (!handle) {
        statusEl.textContent = 'Enter a Letterboxd username or boxd.it link first.';
        return;
      }
      statusEl.textContent = `Fetching recent logs from Letterboxd...`;
      try {
        const res = await fetch(`/api/letterboxd?user=${encodeURIComponent(handle)}`);
        const data = await res.json();
        if (!res.ok || !data.ok) {
          statusEl.textContent = data.error || 'Could not reach Letterboxd right now. You can upload your Letterboxd CSV instead.';
          return;
        }
        if (data.user) document.getElementById('fLbHandle').value = data.user;
        stagedLbEntries = data.entries || [];
        statusEl.textContent = stagedLbEntries.length
          ? `Found ${stagedLbEntries.length} recent entries from @${data.user || handle}. Choose which ones to share:`
          : `No recent entries found for @${data.user || handle}.`;
        renderLbPreview();
      } catch (e) {
        statusEl.textContent = 'Live sync is unavailable offline — upload your Letterboxd CSV below or switch to Write a Review.';
      }
    });

    document.getElementById('fLbCsvInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const rows = parseCsv(String(reader.result || ''));
        const statusEl = document.getElementById('fLbStatusMsg');
        if (rows.length < 2) {
          statusEl.textContent = 'That CSV looked empty.';
          return;
        }
        const headers = rows[0].map(h => h.trim().toLowerCase());
        const nameI = headers.indexOf('name');
        const yearI = headers.indexOf('year');
        const ratingI = headers.indexOf('rating');
        const reviewI = headers.indexOf('review');
        if (nameI < 0) {
          statusEl.textContent = 'Please upload diary.csv, ratings.csv, or reviews.csv from Letterboxd.';
          return;
        }
        stagedLbEntries = rows.slice(1, 13).map(cols => ({
          film: (cols[nameI] || '').trim(),
          year: yearI >= 0 ? (cols[yearI] || '').trim() : '',
          rating: ratingI >= 0 && cols[ratingI] ? parseFloat(cols[ratingI]) || 0 : 0,
          review: reviewI >= 0 ? (cols[reviewI] || '').trim() : ''
        })).filter(x => x.film);
        statusEl.textContent = `Loaded ${stagedLbEntries.length} entries from CSV. Select which ones to post:`;
        renderLbPreview();
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('fLbImportBtn').addEventListener('click', () => {
      const author = (document.getElementById('fLbName').value || '').trim() || 'Guest';
      const handle = (document.getElementById('fLbHandle').value || '').trim().replace(/^@/, '');
      const checks = Array.from(document.querySelectorAll('#fLbPreviewList input[type="checkbox"]:checked'));
      if (!checks.length) {
        showToast('Select at least one film to import.');
        return;
      }
      const data = loadData();
      data.posts = data.posts || [];
      checks.forEach((chk) => {
        const item = stagedLbEntries[parseInt(chk.dataset.lbIdx, 10)];
        if (!item) return;
        data.posts.unshift({
          id: 'pub_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4),
          author,
          lbHandle: handle,
          source: 'letterboxd',
          film: item.film,
          year: item.year || '',
          rating: Number(item.rating) || 4.0,
          type: 'Review',
          tag: '',
          text: item.review || `Rated ${Number(item.rating || 0).toFixed(1)}/5 on Letterboxd.`,
          createdAt: new Date().toISOString(),
          cosigns: 0,
          pinned: false
        });
      });
      saveData(data);
      stagedLbEntries = [];
      renderLbPreview();
      document.getElementById('fLbStatusMsg').textContent = '';
      renderAll();
      showToast(`Imported ${checks.length} Letterboxd review${checks.length === 1 ? '' : 's'}.`);
    });

    document.getElementById('reviewMotwBtn').addEventListener('click', () => {
      const data = loadData();
      document.getElementById('fFilm').value = data.movieOfWeek.title || '';
      document.getElementById('fYear').value = data.movieOfWeek.year || '';
      document.getElementById('fType').value = 'Movie Club Debrief';
      document.getElementById('composerCard').scrollIntoView({ behavior: 'smooth' });
      document.getElementById('fText').focus();
    });

    document.getElementById('followerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const data = loadData();
      const lbHandle = (document.getElementById('fLbUser').value || '').trim().replace(/^@/, '');
      const post = {
        id: 'pub_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4),
        author: document.getElementById('fName').value.trim() || 'Guest',
        lbHandle,
        source: lbHandle ? 'manual_linked' : 'manual',
        film: document.getElementById('fFilm').value.trim(),
        year: document.getElementById('fYear').value.trim(),
        rating: selectedRating,
        type: document.getElementById('fType').value,
        tag: document.getElementById('fTag').value,
        text: document.getElementById('fText').value.trim(),
        createdAt: new Date().toISOString(),
        cosigns: 0,
        pinned: false
      };
      data.posts = data.posts || [];
      data.posts.unshift(post);
      saveData(data);
      e.target.reset();
      selectedRating = 4.0;
      document.getElementById('fRatingVal').textContent = '4.0 / 5';
      renderStarPicker();
      renderAll();
      showToast('Posted to Row G Film Club.');
    });

    document.querySelectorAll('#feedFilters .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.type;
        document.querySelectorAll('#feedFilters .chip-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderAll();
      });
    });

    document.getElementById('feedSearch').addEventListener('input', renderAll);
    document.getElementById('feedSort').addEventListener('change', renderAll);

    // Refresh if Sydney & Simone update the public site in another tab
    window.addEventListener('storage', (ev) => {
      if (ev.key === PUBLIC_CLUB_KEY) renderAll();
    });
    window.addEventListener('focus', renderAll);
  }

  async function syncRealHostLogs(silent) {
    const btn = document.getElementById('refreshHostLogsBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Syncing...'; }
    const data = loadData();
    const sydUser = (data.site.sydneyLetterboxd || 'sydneyami').trim();
    const simUser = (data.site.simoneLetterboxd || 'Sisiapple').trim();
    const combined = [];
    try {
      const accounts = [
        { user: sydUser, reviewer: 'Sydney' },
        { user: simUser, reviewer: 'Simone' }
      ];
      for (const acc of accounts) {
        if (!acc.user) continue;
        const res = await fetch(`/api/letterboxd?user=${encodeURIComponent(acc.user)}`);
        if (!res.ok) continue;
        const json = await res.json();
        if (!json.ok || !Array.isArray(json.entries)) continue;
        json.entries.forEach((e, idx) => {
          combined.push({
            id: `live_${acc.reviewer.toLowerCase()}_${idx}_${(e.film || '').replace(/\W+/g, '')}`,
            reviewer: acc.reviewer,
            film: e.film,
            year: e.year || '',
            rating: Number(e.rating) || 0,
            watchedDate: e.watchedDate || '',
            text: e.review || ''
          });
        });
      }
      if (combined.length) {
        combined.sort((a, b) => (b.watchedDate || '').localeCompare(a.watchedDate || ''));
        data.hostReviews = combined.slice(0, 6);
        saveData(data);
        renderHostReviews(data);
        if (!silent) showToast('Synced latest Letterboxd ratings.');
      } else if (!silent) {
        showToast('Could not reach Letterboxd right now.');
      }
    } catch (e) {
      if (!silent) showToast('Could not reach Letterboxd right now.');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Refresh Logs'; }
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderStarPicker();
    bindEvents();
    renderAll();
    pullFromCloud();
    const refreshBtn = document.getElementById('refreshHostLogsBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', () => syncRealHostLogs(false));
    const current = loadData();
    if (!current.hostReviews || !current.hostReviews.length) {
      syncRealHostLogs(true);
    }
  });
})();
