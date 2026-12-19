'use strict';

const { extractEventId, parseWhen2meetHtml } = require('../lib/parse-when2meet');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const rawUrl = (req.query && req.query.url) || '';
  let eventId;
  try {
    eventId = extractEventId(String(rawUrl));
  } catch (err) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: err.message }));
    return;
  }

  const targetUrl = `https://www.when2meet.com/?${eventId}`;

  try {
    const response = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; when2meet-filter/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });

    if (!response.ok) {
      res.statusCode = 502;
      res.end(
        JSON.stringify({
          error: `When2meet returned HTTP ${response.status} for ${targetUrl}`,
        })
      );
      return;
    }

    const html = await response.text();
    const data = parseWhen2meetHtml(html, eventId);
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch (err) {
    res.statusCode = 500;
    res.end(
      JSON.stringify({
        error: err.message || 'Failed to fetch event from When2meet.',
      })
    );
  }
};
