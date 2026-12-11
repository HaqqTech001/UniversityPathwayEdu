import {Router} from 'express';

const router = Router();

const educationTopics = /\b(jamb|utme|waec|neco|nabteb|post[ -]?utme|admission|scholarship|grant|bursary|fellowship|education|university|polytechnic|college|school|student|examination|exam|academic|curriculum|ministry of education|tertiary|higher education|teacher|teaching|learning|school fees|school calendar|school resumption|exam timetable|exam results|cut[ -]?off mark|accreditation|asuu|nuc|nbte|ncce|tetfund|federal ministry of education|state ministry of education|primary school|secondary school|basic education|ssce|wassce|postgraduate|matriculation|graduation)\b/i;
const priorityTopics = /\b(jamb|utme|waec|neco|nabteb|post[ -]?utme|wassce|ssce|exam timetable|exam results|cut[ -]?off mark|asuu|nuc|nbte|ncce|tetfund)\b/i;
const excludedTopics = /\b(entertainment|celebrity|football|premier league|betting|gossip)\b/i;


const EMBEDDABLE_PUBLISHER_HOSTS = [
  'punchng.com',
  'thegazette.ng',
  'schoolngr.com',
  'fellowpress.com',
  'premiumtimesng.com',
  'guardian.ng',
];

function isSupportedPublisherHost(hostname) {
  const host = hostname.toLowerCase();
  return EMBEDDABLE_PUBLISHER_HOSTS.some(domain => host === domain || host.endsWith('.' + domain));
}

function framePolicyAllowsEmbedding(headers, parentOrigin) {
  // A publisher's explicit frame restrictions always win; UPEC never proxies
  // or rewrites a publisher page to bypass them.
  if (headers.get('x-frame-options')) return false;
  const policies = headers.get('content-security-policy');
  if (!policies) return true;

  const directives = policies.split(',').map(policy => {
    const directive = policy.split(';').map(part => part.trim()).find(part => /^frame-ancestors\s/i.test(part));
    return directive ? directive.replace(/^frame-ancestors\s+/i, '').split(/\s+/) : null;
  }).filter(Boolean);

  if (!directives.length) return true;
  let publisherOrigin;
  try { publisherOrigin = new URL(headers.get('x-upec-publisher-url') || '').origin; } catch { publisherOrigin = ''; }
  return directives.every(allowed => {
    if (allowed.includes("'none'")) return false;
    if (allowed.includes('*') || allowed.includes('https:')) return true;
    return Boolean(parentOrigin && allowed.some(value => {
      if (value === "'self'") return parentOrigin === publisherOrigin;
      return value.replace(/\/$/, '') === parentOrigin;
    }));
  });
}

async function inspectPublisherEmbed(urlValue, parentOrigin) {
  let target;
  try {
    target = new URL(String(urlValue || ''));
  } catch {
    return { embeddable: false, reason: 'invalid_url' };
  }
  if (target.protocol !== 'https:' || target.username || target.password || !isSupportedPublisherHost(target.hostname)) {
    return { embeddable: false, reason: 'publisher_not_supported' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    let response;
    let current = target;
    for (let redirects = 0; redirects <= 4; redirects += 1) {
      response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'UPEC-Education-News/1.0', Accept: 'text/html', Range: 'bytes=0-0' },
        signal: controller.signal,
        });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get('location');
      if (!location || redirects === 4) return { embeddable: false, reason: 'redirect_unavailable' };
      const next = new URL(location, current);
      if (next.protocol !== 'https:' || !isSupportedPublisherHost(next.hostname)) {
        return { embeddable: false, reason: 'publisher_redirect_not_supported' };
      }
      current = next;
    }

    if (!response?.ok && response?.status !== 206) return { embeddable: false, reason: 'publisher_unavailable' };
    try { await response.body?.cancel(); } catch {}
    if (!/^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '')) {
      return { embeddable: false, reason: 'not_html' };
    }
    const embeddable = framePolicyAllowsEmbedding(new Headers([...response.headers, ['x-upec-publisher-url', current.href]]), parentOrigin);
    return { embeddable, reason: embeddable ? 'publisher_headers_allow_embedding' : 'publisher_restricts_embedding' };
  } catch {
    return { embeddable: false, reason: 'publisher_check_unavailable' };
  } finally {
    clearTimeout(timer);
  }
}
\nconst CACHE_TTL_MS = 30 * 60 * 1000;
const EMPTY_CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 9000;
let cache = { until: 0, items: [], provider: null };

function safeArticleUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function normalizeNewsData(article) {
  const url = safeArticleUrl(article.url);
  if (!url) return null;
  return {
    title: String(article.title || '').trim().slice(0, 240),
    summary: String(article.description || article.meta_description || '').trim().slice(0, 500),
    url,
    source: String(article.source?.name || article.source_name || new URL(url).hostname).slice(0, 100),
    imageUrl: safeArticleUrl(article.media?.image_url || article.image_url),
    publishedAt: article.published_at || article.pubDate || null,
  };
}

function normalizeCurrents(article) {
  const url = safeArticleUrl(article.url);
  if (!url) return null;
  return {
    title: String(article.title || '').trim().slice(0, 240),
    summary: String(article.description || '').trim().slice(0, 500),
    url,
    source: String(article.author || new URL(url).hostname).slice(0, 100),
    imageUrl: safeArticleUrl(article.image),
    publishedAt: article.published || null,
  };
}

function relevanceScore(item) {
  const text = item.title + ' ' + item.summary;
  if (priorityTopics.test(text)) return 5;
  if (/\b(admission|scholarship|grant|bursary|fellowship|school|teacher|university|polytechnic|college|curriculum|education policy)\b/i.test(text)) return 3;
  return 1;
}

function publishedTime(item) {
  const value = Date.parse(item.publishedAt || '');
  return Number.isFinite(value) ? value : 0;
}

function filterAndDedupe(items) {
  const seen = new Set();
  return items
    .filter(item => item && item.title && educationTopics.test(item.title + ' ' + item.summary) && !excludedTopics.test(item.title + ' ' + item.summary))
    .filter(item => {
      const key = item.url.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => relevanceScore(b) - relevanceScore(a) || publishedTime(b) - publishedTime(a))
    .slice(0, 18);
}

async function fetchNewsData(apiKey) {
  const endpoint = new URL('https://newsdata.io/api/2/news');
  endpoint.searchParams.set('country', 'ng');
  endpoint.searchParams.set('category', 'education');
  endpoint.searchParams.set('language', 'en');
  endpoint.searchParams.set('timeframe', '168');
  endpoint.searchParams.set('size', '10');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      headers: { 'X-ACCESS-KEY': apiKey, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('NewsData.io returned HTTP ' + response.status);
    const body = await response.json();
    if (!Array.isArray(body.results)) throw new Error('NewsData.io returned an unexpected response.');
    return filterAndDedupe(body.results.map(normalizeNewsData));
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCurrents(apiKey) {
  const headers = { Authorization: 'Bearer ' + apiKey, Accept: 'application/json' };

  async function request(endpoint) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, { headers, signal: controller.signal });
      if (!response.ok) throw new Error('Currents API returned HTTP ' + response.status);
      const body = await response.json();
      if (!Array.isArray(body.news)) throw new Error('Currents API returned an unexpected response.');
      return body.news.map(normalizeCurrents);
    } finally {
      clearTimeout(timer);
    }
  }

  // Latest-news country/category feeds can be sparse. Search directly for
  // Nigeria's major examination bodies and education institutions as well.
  const latestEndpoint = new URL('https://api.currentsapi.services/v1/latest-news');
  latestEndpoint.searchParams.set('language', 'en');
  latestEndpoint.searchParams.set('country', 'NG');
  latestEndpoint.searchParams.set('page_size', '20');

  const searchEndpoint = new URL('https://api.currentsapi.services/v1/search');
  searchEndpoint.searchParams.set(
    'query',
    '(JAMB OR UTME OR WAEC OR NECO OR NABTEB OR "post UTME" OR WASSCE OR SSCE OR ASUU OR "Nigerian university" OR "school admission" OR "education Nigeria")'
  );
  searchEndpoint.searchParams.set('language', 'en');
  searchEndpoint.searchParams.set('country', 'NG');
  searchEndpoint.searchParams.set('page_number', '1');
  searchEndpoint.searchParams.set('page_size', '20');

  const results = await Promise.allSettled([
    request(latestEndpoint),
    request(searchEndpoint),
  ]);
  const articles = results.flatMap(result => {
    if (result.status === 'fulfilled') return result.value;
    console.error('Currents API feed request unavailable:', String(result.reason?.message || 'request failed'));
    return [];
  });

  if (results.every(result => result.status === 'rejected')) {
    throw new Error('Currents API latest-news and keyword-search requests both failed.');
  }
  return filterAndDedupe(articles);
}

router.get('/education/embed-check', async (req, res) => {
  const result = await inspectPublisherEmbed(req.query.url, req.get('origin'));
  res.set('Cache-Control', 'public, max-age=300');
  res.json(result);
});

router.get('/education', async (_req, res) => {
  const newsDataKey = process.env.NEWSDATA_API_KEY?.trim();
  const currentsKey = process.env.CURRENTS_API_KEY?.trim();

  if (!newsDataKey && !currentsKey) {
    return res.json({
      articles: [],
      configured: false,
      notice: 'Educational news providers are not configured.',
    });
  }

  if (cache.until > Date.now()) {
    return res.json({ articles: cache.items, configured: true, provider: cache.provider, cached: true, region: 'NG' });
  }

  const providers = [
    newsDataKey && { name: 'NewsData.io', fetch: () => fetchNewsData(newsDataKey) },
    currentsKey && { name: 'Currents API', fetch: () => fetchCurrents(currentsKey) },
  ].filter(Boolean);

  const failures = [];
  const successfulProviders = [];
  const collected = [];

  // Query both configured providers. An empty result from the primary provider
  // must not prevent the Nigerian feed from being populated by the fallback.
  for (const provider of providers) {
    try {
      const articles = await provider.fetch();
      successfulProviders.push(provider.name);
      collected.push(...articles);
    } catch (error) {
      failures.push(provider.name + ': ' + String(error?.message || 'request failed'));
      console.error('Education news provider unavailable:', failures[failures.length - 1]);
    }
  }

  const articles = filterAndDedupe(collected);
  if (articles.length) {
    cache = {
      until: Date.now() + CACHE_TTL_MS,
      items: articles,
      provider: successfulProviders.join(' + '),
    };
    return res.json({ articles, configured: true, provider: cache.provider, cached: false, region: 'NG' });
  }

  // Retain the last successful Nigerian feed if providers are temporarily unavailable.
  if (cache.items.length) {
    return res.json({
      articles: cache.items,
      configured: true,
      provider: cache.provider,
      stale: true,
      region: 'NG',
    });
  }

  if (successfulProviders.length) {
    cache = {
      until: Date.now() + EMPTY_CACHE_TTL_MS,
      items: [],
      provider: successfulProviders.join(' + '),
    };
    return res.json({
      articles: [],
      configured: true,
      provider: cache.provider,
      region: 'NG',
      notice: 'No recent Nigerian education headlines were returned. Please check again shortly.',
    });
  }

  return res.status(503).json({
    articles: [],
    configured: true,
    error: 'Nigerian education news is temporarily unavailable. Please try again shortly.',
  });
});

export default router;
