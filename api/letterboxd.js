// Serverless Letterboxd RSS & boxd.it resolver (zero dependencies)
// Standalone copy for the public Row G Film Club site

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<p>\s*<img[^>]*>\s*<\/p>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTag(xml, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = xml.match(re);
  if (!m) return '';
  return m[1].replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
}

function extractUsernameFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (!u.hostname.toLowerCase().endsWith('letterboxd.com')) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (!parts.length) return null;
    const candidate = parts[0];
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(candidate)) return null;
    const blocked = ['film', 'films', 'list', 'lists', 'members', 'activity', 'search', 'journal', 'reviews'];
    if (blocked.includes(candidate.toLowerCase())) return null;
    return candidate;
  } catch (e) {
    return null;
  }
}

async function resolveUser(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return { ok: false, error: 'Please enter a Letterboxd username or boxd.it link.' };

  if (!/[:/]/.test(s)) {
    const user = s.replace(/^@/, '');
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(user)) {
      return { ok: false, error: 'Invalid Letterboxd username.' };
    }
    return { ok: true, user, profileUrl: `https://letterboxd.com/${user}/` };
  }

  const urlStr = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  let u;
  try {
    u = new URL(urlStr);
  } catch (e) {
    return { ok: false, error: 'Please enter a valid Letterboxd link.' };
  }

  const host = u.hostname.toLowerCase();
  if (host === 'boxd.it' || host.endsWith('.boxd.it')) {
    const r = await fetch(urlStr, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RowGFilmClub/1.0)' }
    });
    const user = extractUsernameFromUrl(r.url);
    if (user) return { ok: true, user, profileUrl: `https://letterboxd.com/${user}/` };
    return { ok: false, error: `Could not resolve a Letterboxd profile from ${s}.` };
  }

  if (host === 'letterboxd.com' || host.endsWith('.letterboxd.com')) {
    const user = extractUsernameFromUrl(urlStr);
    if (user) return { ok: true, user, profileUrl: `https://letterboxd.com/${user}/` };
    return { ok: false, error: 'Please paste a Letterboxd profile link.' };
  }

  return { ok: false, error: 'Please enter a Letterboxd username, letterboxd.com link, or boxd.it link.' };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');

  try {
    const raw = (req.query && req.query.user) ? String(req.query.user) : '';
    const resolved = await resolveUser(raw);
    if (!resolved.ok) {
      res.status(400).end(JSON.stringify(resolved));
      return;
    }

    const rssRes = await fetch(`https://letterboxd.com/${resolved.user}/rss/`, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RowGFilmClub/1.0)' }
    });
    if (!rssRes.ok) {
      res.status(502).end(JSON.stringify({ ok: false, error: `Letterboxd returned status ${rssRes.status} for "${resolved.user}".` }));
      return;
    }

    const xml = await rssRes.text();
    const canonicalUser = extractUsernameFromUrl(rssRes.url) || resolved.user;
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
    const entries = [];

    for (const itemXml of itemMatches) {
      const film = getTag(itemXml, 'letterboxd:filmTitle');
      if (!film) continue;
      const year = getTag(itemXml, 'letterboxd:filmYear');
      const ratingRaw = getTag(itemXml, 'letterboxd:memberRating');
      const watchedDate = getTag(itemXml, 'letterboxd:watchedDate');
      const link = getTag(itemXml, 'link');
      let review = stripHtml(getTag(itemXml, 'description'));
      if (/^Watched on ([A-Za-z]+,?\s+)?[A-Za-z]+ \d+, \d{4}\.?$/i.test(review)) {
        review = '';
      }
      entries.push({
        film,
        year,
        rating: ratingRaw ? parseFloat(ratingRaw) || 0 : 0,
        watchedDate,
        review,
        link
      });
      if (entries.length >= 12) break;
    }

    res.status(200).end(JSON.stringify({
      ok: true,
      user: canonicalUser,
      profileUrl: `https://letterboxd.com/${canonicalUser}/`,
      entries
    }));
  } catch (e) {
    res.status(502).end(JSON.stringify({
      ok: false,
      error: 'Could not reach Letterboxd right now. You can still upload a Letterboxd CSV or add reviews manually.'
    }));
  }
};
