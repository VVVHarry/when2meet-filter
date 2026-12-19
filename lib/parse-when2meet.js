'use strict';

/**
 * Extract a valid When2meet event ID (e.g. "40392392-6nVrE") from a full URL,
 * partial URL, query string, or raw event ID.
 * Only allows safe characters to prevent SSRF or path injection.
 */
function extractEventId(rawInput) {
  if (typeof rawInput !== 'string') {
    throw new Error('Please enter a valid When2meet link or event ID.');
  }

  let input = rawInput.trim();
  if (!input) {
    throw new Error('Please enter a When2meet link or event ID.');
  }

  // Strip fragment if present
  const hashIndex = input.indexOf('#');
  if (hashIndex !== -1) {
    input = input.slice(0, hashIndex).trim();
  }

  let candidate = '';

  if (input.includes('?')) {
    const queryPart = input.slice(input.indexOf('?') + 1).trim();
    // Take the first token before '&' or whitespace
    candidate = queryPart.split(/[&\s]/)[0];
  } else {
    // Allow passing just the ID itself, e.g. "40392392-6nVrE"
    candidate = input.split(/\s+/)[0];
  }

  // Reject reserved non-event query keys like ?About
  if (!/^\d{4,}-[A-Za-z0-9]+$/.test(candidate)) {
    throw new Error(
      'Invalid When2meet link. Expected something like https://www.when2meet.com/?40392392-6nVrE or ?40392392-6nVrE'
    );
  }

  return candidate;
}

function unescapeJsString(str) {
  return str
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

/**
 * Parse raw HTML returned by https://www.when2meet.com/?<eventId>
 * into structured event data.
 */
function parseWhen2meetHtml(html, eventId) {
  if (typeof html !== 'string' || !html.includes('TimeOfSlot')) {
    throw new Error('Could not find event availability data on that When2meet page.');
  }

  // Event title
  let title = '';
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    title = decodeHtmlEntities(titleMatch[1].trim()).replace(/\s*-\s*When2meet\s*$/i, '').trim();
  }
  if (!title) {
    const divMatch = html.match(/id=["']?NewEventNameDiv["']?[^>]*>([\s\S]*?)<br/i);
    if (divMatch) {
      title = decodeHtmlEntities(divMatch[1].replace(/<[^>]+>/g, '').trim());
    }
  }
  if (!title) {
    title = `When2meet ${eventId}`;
  }

  // Default timezone embedded by When2meet
  let timeZone = '';
  const tzMatch = html.match(/if\s*\(\s*select\.value\s*!=\s*["']([^"']+)["']\s*\)/);
  if (tzMatch) {
    timeZone = tzMatch[1];
  }

  // Parse TimeOfSlot[index] = timestamp;
  const timeOfSlot = [];
  const slotRegex = /TimeOfSlot\[(\d+)\]\s*=\s*(\d+)\s*;/g;
  let m;
  while ((m = slotRegex.exec(html)) !== null) {
    timeOfSlot[Number(m[1])] = Number(m[2]);
  }

  // Parse PeopleNames[index] = '...'; and PeopleIDs[index] = 123;
  const peopleNamesByIndex = {};
  const peopleIdsByIndex = {};
  const nameRegex = /PeopleNames\[(\d+)\]\s*=\s*'((?:\\'|[^'])*)'\s*;/g;
  while ((m = nameRegex.exec(html)) !== null) {
    peopleNamesByIndex[Number(m[1])] = decodeHtmlEntities(unescapeJsString(m[2]));
  }
  const idRegex = /PeopleIDs\[(\d+)\]\s*=\s*(\d+)\s*;/g;
  while ((m = idRegex.exec(html)) !== null) {
    peopleIdsByIndex[Number(m[1])] = Number(m[2]);
  }

  const peopleById = new Map();
  const indices = Object.keys(peopleIdsByIndex)
    .map(Number)
    .sort((a, b) => a - b);
  for (const idx of indices) {
    const id = peopleIdsByIndex[idx];
    const name = peopleNamesByIndex[idx] ?? `User ${id}`;
    if (!peopleById.has(id)) {
      peopleById.set(id, { id, name, slotCount: 0 });
    }
  }

  // Parse AvailableAtSlot[slotIndex].push(personId);
  const availableSets = timeOfSlot.map(() => new Set());
  const availRegex = /AvailableAtSlot\[(\d+)\]\.push\((\d+)\)\s*;/g;
  while ((m = availRegex.exec(html)) !== null) {
    const slotIdx = Number(m[1]);
    const personId = Number(m[2]);
    if (slotIdx >= 0 && slotIdx < availableSets.length) {
      availableSets[slotIdx].add(personId);
    }
  }

  // Count how many slots each person marked
  for (const set of availableSets) {
    for (const pid of set) {
      if (!peopleById.has(pid)) {
        peopleById.set(pid, { id: pid, name: `User ${pid}`, slotCount: 0 });
      }
      peopleById.get(pid).slotCount += 1;
    }
  }

  // Parse AvailableIDs.push(personId);
  const availableIdSet = new Set();
  const availIdRegex = /AvailableIDs\.push\((\d+)\)\s*;/g;
  while ((m = availIdRegex.exec(html)) !== null) {
    availableIdSet.add(Number(m[1]));
  }

  const participants = Array.from(peopleById.values()).map((p) => ({
    id: p.id,
    name: p.name,
    slotCount: p.slotCount,
    hasAvailability: p.slotCount > 0 || availableIdSet.has(p.id),
  }));

  // Build ordered slots array (preserving original slot index mapping)
  const slots = [];
  for (let i = 0; i < timeOfSlot.length; i++) {
    if (typeof timeOfSlot[i] !== 'number') continue;
    slots.push({
      time: timeOfSlot[i],
      availableIds: Array.from(availableSets[i]),
    });
  }

  // Detect whether this event is "Days of the week" (no specific dates)
  const isWeekly =
    !html.includes('Specific Dates') &&
    /(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}<br>/i.test(html) === false &&
    />(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)</i.test(html);

  return {
    eventId,
    url: `https://www.when2meet.com/?${eventId}`,
    title,
    timeZone: timeZone || 'UTC',
    isWeekly,
    participants,
    slots,
    fetchedAt: new Date().toISOString(),
  };
}

module.exports = {
  extractEventId,
  parseWhen2meetHtml,
};
