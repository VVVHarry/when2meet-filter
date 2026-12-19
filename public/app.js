(function () {
  'use strict';

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  var COMMON_TIMEZONES = [
    'Asia/Shanghai',
    'Asia/Hong_Kong',
    'Asia/Tokyo',
    'Asia/Seoul',
    'Asia/Singapore',
    'Asia/Taipei',
    'Europe/London',
    'Europe/Paris',
    'Europe/Berlin',
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'Australia/Sydney',
    'Pacific/Auckland',
    'UTC',
  ];

  var state = {
    event: null,
    selectedIds: new Set(),
    slotLookup: new Map(), // timestamp -> Set<personId>
    activeTimeZone: 'Asia/Shanghai',
    pinnedTime: null,
    autoLoadTimer: null,
  };

  var el = {
    form: document.getElementById('EventForm'),
    urlInput: document.getElementById('EventUrlInput'),
    loadBtn: document.getElementById('LoadBtn'),
    status: document.getElementById('StatusMessage'),
    eventTitle: document.getElementById('EventTitle'),
    eventShareLine: document.getElementById('EventShareLine'),
    eventSourceLink: document.getElementById('EventSourceLink'),
    navOpenOriginal: document.getElementById('NavOpenOriginal'),
    navRefresh: document.getElementById('NavRefresh'),
    chooseTimeZone: document.getElementById('ChooseTimeZone'),
    tzSelect: document.getElementById('ParticipantTimeZone'),
    gridsWrapper: document.getElementById('AvailabilityGrids'),
    leftPanel: document.getElementById('LeftPanel'),
    slotAvailability: document.getElementById('SlotAvailability'),
    availableFraction: document.getElementById('AvailableFraction'),
    availableDate: document.getElementById('AvailableDate'),
    availableList: document.getElementById('Available'),
    unavailableList: document.getElementById('Unavailable'),
    selectAllLink: document.getElementById('SelectAllLink'),
    selectNoneLink: document.getElementById('SelectNoneLink'),
    selectedCountText: document.getElementById('SelectedCountText'),
    peopleTable: document.getElementById('PeopleTable'),
    groupGridTitle: document.getElementById('GroupGridTitle'),
    minAvailable: document.getElementById('MinAvailable'),
    maxAvailable: document.getElementById('MaxAvailable'),
    groupKey: document.getElementById('GroupKey'),
    timeAxis: document.getElementById('TimeAxis'),
    dateHeaders: document.getElementById('DateHeaders'),
    groupGridSlots: document.getElementById('GroupGridSlots'),
  };

  function extractClientEventId(rawInput) {
    if (!window.When2meetParser) return null;
    try {
      return window.When2meetParser.extractEventId(rawInput);
    } catch (_) {
      return null;
    }
  }

  var CORS_PROXIES = [
    {
      name: 'cors.dev',
      url: function (targetUrl) {
        return 'https://proxy.cors.dev/?url=' + encodeURIComponent(targetUrl);
      },
    },
    {
      name: 'allorigins-raw',
      url: function (targetUrl) {
        return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(targetUrl);
      },
    },
    {
      name: 'allorigins-get',
      url: function (targetUrl) {
        return 'https://api.allorigins.win/get?url=' + encodeURIComponent(targetUrl);
      },
      extractHtml: function (text) {
        var data = JSON.parse(text);
        if (!data || typeof data.contents !== 'string') {
          throw new Error('Empty response from allorigins.');
        }
        return data.contents;
      },
    },
    {
      name: 'codetabs',
      url: function (targetUrl) {
        return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(targetUrl);
      },
    },
  ];

  async function fetchWithTimeout(url, timeoutMs) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller
      ? setTimeout(function () {
          controller.abort();
        }, timeoutMs)
      : null;
    try {
      return await fetch(url, controller ? { signal: controller.signal } : undefined);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchEventData(rawInput) {
    if (!window.When2meetParser) {
      throw new Error('Parser script failed to load.');
    }

    var eventId = window.When2meetParser.extractEventId(rawInput);
    var host = (window.location.hostname || '').toLowerCase();
    var isGitHubPages = host.endsWith('.github.io');

    // On local Node server (or any host exposing /api/when2meet), try the backend first.
    if (!isGitHubPages) {
      try {
        var apiRes = await fetchWithTimeout(
          '/api/when2meet?url=' + encodeURIComponent(rawInput),
          10000
        );
        var contentType = (apiRes.headers.get('content-type') || '').toLowerCase();
        if (contentType.indexOf('application/json') !== -1) {
          var apiData = await apiRes.json();
          if (apiRes.ok) return apiData;
          if (apiRes.status !== 404 && apiRes.status !== 405) {
            throw new Error(apiData.error || 'Failed to load event.');
          }
        }
      } catch (err) {
        // Re-throw explicit API validation errors; otherwise fall back to browser proxies.
        if (err && err.message && err.message.indexOf('Invalid When2meet') !== -1) {
          throw err;
        }
      }
    }

    // Pure static hosting (e.g. GitHub Pages): fetch via CORS proxy and parse in browser.
    var targetUrl = 'https://www.when2meet.com/?' + eventId;
    var proxyErrors = [];
    for (var i = 0; i < CORS_PROXIES.length; i++) {
      var proxy = CORS_PROXIES[i];
      var proxyUrl = proxy.url(targetUrl);
      try {
        var res = await fetchWithTimeout(proxyUrl, 15000);
        if (!res.ok) {
          var detail = 'HTTP ' + res.status;
          try {
            var errText = await res.text();
            var errJson = JSON.parse(errText);
            if (errJson && errJson.corsfix_error === 'domain_not_registered') {
              detail = 'domain not registered on corsfix.com (' + host + ')';
            } else if (errJson && errJson.error) {
              detail = String(errJson.error);
            }
          } catch (_) {}
          proxyErrors.push(proxy.name + ': ' + detail);
          continue;
        }
        var rawText = await res.text();
        var html = proxy.extractHtml ? proxy.extractHtml(rawText) : rawText;
        return window.When2meetParser.parseWhen2meetHtml(html, eventId);
      } catch (err) {
        var msg = err && err.name === 'AbortError'
          ? 'timed out'
          : (err && err.message ? err.message : 'failed');
        proxyErrors.push(proxy.name + ': ' + msg);
      }
    }

    throw new Error(
      'Unable to fetch event directly from When2meet in the browser (' +
        proxyErrors.join('; ') +
        '). Please try refreshing later.'
    );
  }

  function setStatus(text, kind) {
    el.status.textContent = text || '';
    el.status.className = kind || '';
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function toHex2(n) {
    var clamped = Math.max(0, Math.min(255, Math.round(n)));
    var h = clamped.toString(16);
    return h.length < 2 ? '0' + h : h;
  }

  function computeSlotColor(count, minAvail, maxAvail) {
    if (minAvail === maxAvail) {
      return count === 0 ? '#ffffff' : '#339900';
    }
    var ratio = (maxAvail - count) / (maxAvail - minAvail);
    var r = Math.round(204 * ratio + 51);
    var g = Math.round(102 * ratio + 153);
    var b = Math.round(255 * ratio);
    return '#' + toHex2(r) + toHex2(g) + toHex2(b);
  }

  function getZonedParts(unixSeconds, timeZone) {
    var date = new Date(unixSeconds * 1000);
    var formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    });
    var parts = formatter.formatToParts(date);
    var map = {};
    for (var i = 0; i < parts.length; i++) {
      map[parts[i].type] = parts[i].value;
    }
    var hour = Number(map.hour);
    if (hour === 24) hour = 0;
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      weekday: map.weekday,
      hour: hour,
      minute: Number(map.minute),
      second: Number(map.second),
      tzName: map.timeZoneName || timeZone,
    };
  }

  function formatHourLabel(hour24) {
    var ampm = hour24 >= 12 ? 'PM' : 'AM';
    var h = hour24 % 12;
    if (h === 0) h = 12;
    return h + ':00  ' + ampm;
  }

  function formatFullTimeString(parts, isWeekly) {
    var ampm = parts.hour >= 12 ? 'PM' : 'AM';
    var h = parts.hour % 12;
    if (h === 0) h = 12;
    var timePart = pad2(h) + ':' + pad2(parts.minute) + ':' + pad2(parts.second) + ' ' + ampm;
    if (isWeekly) {
      return parts.weekday + ' ' + timePart + ' ' + parts.tzName;
    }
    return (
      parts.weekday +
      ' ' +
      pad2(parts.day) +
      ' ' +
      MONTHS[parts.month - 1] +
      ' ' +
      parts.year +
      ' ' +
      timePart +
      ' ' +
      parts.tzName
    );
  }

  function dayKey(parts, isWeekly) {
    if (isWeekly) return parts.weekday;
    return parts.year + '-' + pad2(parts.month) + '-' + pad2(parts.day);
  }

  function dateDiffDays(a, b) {
    var utcA = Date.UTC(a.year, a.month - 1, a.day);
    var utcB = Date.UTC(b.year, b.month - 1, b.day);
    return Math.round((utcB - utcA) / (24 * 60 * 60 * 1000));
  }

  function populateTimeZones(defaultTz) {
    var list = COMMON_TIMEZONES.slice();
    try {
      var localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (localTz && list.indexOf(localTz) === -1) {
        list.unshift(localTz);
      }
    } catch (_) {}
    if (defaultTz && list.indexOf(defaultTz) === -1) {
      list.unshift(defaultTz);
    }

    el.tzSelect.innerHTML = '';
    for (var i = 0; i < list.length; i++) {
      var opt = document.createElement('option');
      opt.value = list[i];
      opt.textContent = list[i];
      if (list[i] === defaultTz) opt.selected = true;
      el.tzSelect.appendChild(opt);
    }
    el.chooseTimeZone.style.display = '';
  }

  function getSelectedParticipants() {
    if (!state.event) return [];
    return state.event.participants.filter(function (p) {
      return state.selectedIds.has(p.id);
    });
  }

  function updateGroupGridTitle(selectedParticipants) {
    var total = state.event ? state.event.participants.length : 0;
    if (selectedParticipants.length === 0) {
      el.groupGridTitle.textContent = "Group's Availability (0 selected)";
    } else if (selectedParticipants.length === total) {
      el.groupGridTitle.textContent = "Group's Availability";
    } else if (selectedParticipants.length === 1) {
      el.groupGridTitle.textContent = selectedParticipants[0].name + "'s Availability";
    } else if (selectedParticipants.length <= 3) {
      el.groupGridTitle.textContent =
        selectedParticipants
          .map(function (p) {
            return p.name;
          })
          .join(', ') + "'s Availability";
    } else {
      el.groupGridTitle.textContent =
        selectedParticipants.length + " Selected's Availability";
    }
  }

  function renderPeopleList() {
    var people = state.event ? state.event.participants : [];
    el.peopleTable.innerHTML = '';

    if (people.length === 0) {
      var emptyRow = document.createElement('tr');
      var emptyCell = document.createElement('td');
      emptyCell.textContent = 'No one has filled out this event yet.';
      emptyCell.className = 'EmptyNote';
      emptyRow.appendChild(emptyCell);
      el.peopleTable.appendChild(emptyRow);
      el.selectedCountText.textContent = '';
      return;
    }

    el.selectedCountText.textContent =
      '(' + state.selectedIds.size + '/' + people.length + ' selected)';

    people.forEach(function (person) {
      var tr = document.createElement('tr');

      var tdCheck = document.createElement('td');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.id = 'person-' + person.id;
      cb.checked = state.selectedIds.has(person.id);
      cb.addEventListener('change', function () {
        if (cb.checked) {
          state.selectedIds.add(person.id);
        } else {
          state.selectedIds.delete(person.id);
        }
        el.selectedCountText.textContent =
          '(' + state.selectedIds.size + '/' + people.length + ' selected)';
        reColorGroup();
      });
      tdCheck.appendChild(cb);

      var tdName = document.createElement('td');
      var label = document.createElement('label');
      label.setAttribute('for', cb.id);
      label.textContent = person.name;
      tdName.appendChild(label);
      if (person.slotCount === 0) {
        var span = document.createElement('span');
        span.className = 'EmptyNote';
        span.textContent = ' (empty)';
        tdName.appendChild(span);
      }

      var tdCount = document.createElement('td');
      tdCount.className = 'SlotCount';
      tdCount.textContent = person.slotCount + ' slots';

      var tdOnly = document.createElement('td');
      var onlyBtn = document.createElement('button');
      onlyBtn.type = 'button';
      onlyBtn.className = 'OnlyLink';
      onlyBtn.textContent = 'only';
      onlyBtn.addEventListener('click', function () {
        state.selectedIds = new Set([person.id]);
        renderPeopleList();
        reColorGroup();
      });
      tdOnly.appendChild(onlyBtn);

      tr.appendChild(tdCheck);
      tr.appendChild(tdName);
      tr.appendChild(tdCount);
      tr.appendChild(tdOnly);
      el.peopleTable.appendChild(tr);
    });
  }

  function buildGridGeometry() {
    var ev = state.event;
    var tz = state.activeTimeZone;
    var isWeekly = ev.isWeekly;

    var colMap = new Map();
    var rowMinutesSet = new Set();

    ev.slots.forEach(function (slot) {
      var parts = getZonedParts(slot.time, tz);
      var dKey = dayKey(parts, isWeekly);
      var mins = parts.hour * 60 + parts.minute;
      rowMinutesSet.add(mins);

      if (!colMap.has(dKey)) {
        colMap.set(dKey, {
          key: dKey,
          sampleParts: parts,
          minTime: slot.time,
          slotsByMinute: new Map(),
        });
      }
      var col = colMap.get(dKey);
      if (slot.time < col.minTime) {
        col.minTime = slot.time;
        col.sampleParts = parts;
      }
      col.slotsByMinute.set(mins, {
        time: slot.time,
        parts: parts,
      });
    });

    var columns = Array.from(colMap.values());
    if (isWeekly) {
      columns.sort(function (a, b) {
        return DAYS.indexOf(a.sampleParts.weekday) - DAYS.indexOf(b.sampleParts.weekday);
      });
    } else {
      columns.sort(function (a, b) {
        return a.minTime - b.minTime;
      });
    }

    var rowMinutes = Array.from(rowMinutesSet).sort(function (a, b) {
      return a - b;
    });

    return { columns: columns, rowMinutes: rowMinutes, isWeekly: isWeekly };
  }

  function renderGrid() {
    if (!state.event) return;
    var geom = buildGridGeometry();
    var columns = geom.columns;
    var rowMinutes = geom.rowMinutes;
    var isWeekly = geom.isWeekly;

    // 1. Time axis
    el.timeAxis.innerHTML = '';
    rowMinutes.forEach(function (mins, rowIdx) {
      var rowDiv = document.createElement('div');
      rowDiv.className = 'TimeAxisRow';
      var cellDiv = document.createElement('div');
      cellDiv.className = 'TimeAxisCell';
      if (mins % 30 === 0 && mins % 60 !== 0) {
        cellDiv.className += ' hour-spacer';
      }
      if (rowIdx === 0) {
        cellDiv.className += ' hour-spacer';
      }
      if (rowIdx === rowMinutes.length - 1) {
        cellDiv.className += ' last-row';
      }
      if (mins % 60 === 45 && rowIdx !== rowMinutes.length - 1) {
        var nextHour = Math.floor((mins + 15) / 60) % 24;
        var label = document.createElement('div');
        label.className = 'TimeAxisLabel';
        label.textContent = formatHourLabel(nextHour);
        cellDiv.appendChild(label);
      } else if (rowIdx === rowMinutes.length - 1 && mins % 60 === 45) {
        var endHour = Math.floor((mins + 15) / 60) % 24;
        var endLabel = document.createElement('div');
        endLabel.className = 'TimeAxisLabel';
        endLabel.textContent = formatHourLabel(endHour);
        cellDiv.appendChild(endLabel);
      }
      rowDiv.appendChild(cellDiv);
      el.timeAxis.appendChild(rowDiv);
    });

    // Determine gaps between non-consecutive date columns
    var gapAfter = columns.map(function (col, idx) {
      if (idx === columns.length - 1) return false;
      if (isWeekly) {
        var curDay = DAYS.indexOf(col.sampleParts.weekday);
        var nextDay = DAYS.indexOf(columns[idx + 1].sampleParts.weekday);
        return nextDay - curDay > 1;
      }
      return dateDiffDays(col.sampleParts, columns[idx + 1].sampleParts) > 1;
    });

    // 2. Date headers
    el.dateHeaders.innerHTML = '';
    columns.forEach(function (col, idx) {
      var hd = document.createElement('div');
      hd.className = 'DateHeader' + (gapAfter[idx] ? ' gap-after' : '');
      if (!isWeekly) {
        var dayText =
          col.sampleParts.day < 10
            ? ' ' + col.sampleParts.day
            : String(col.sampleParts.day);
        hd.appendChild(
          document.createTextNode(MONTHS[col.sampleParts.month - 1] + ' ' + dayText)
        );
        hd.appendChild(document.createElement('br'));
      }
      var dow = document.createElement('div');
      dow.className = 'DateHeaderDay';
      dow.textContent = col.sampleParts.weekday;
      hd.appendChild(dow);
      el.dateHeaders.appendChild(hd);
    });

    // 3. Grid cells
    el.groupGridSlots.innerHTML = '';
    rowMinutes.forEach(function (mins, rowIdx) {
      var rowDiv = document.createElement('div');
      rowDiv.className = 'GridRow';

      columns.forEach(function (col, colIdx) {
        var entry = col.slotsByMinute.get(mins);
        var cell = document.createElement('div');
        cell.className = 'GridCell';

        if (rowIdx === 0 || mins % 60 === 0) {
          cell.className += ' hour-top';
        } else if (mins % 60 === 30) {
          cell.className += ' half-top';
        }
        if (gapAfter[colIdx] || colIdx === columns.length - 1) {
          cell.className += ' block-right';
        }
        if (gapAfter[colIdx]) {
          cell.className += ' gap-after';
        }
        if (rowIdx === rowMinutes.length - 1) {
          cell.className += ' last-row';
        }

        if (entry) {
          var timeStr = formatFullTimeString(entry.parts, isWeekly);
          cell.id = 'GroupTime' + entry.time;
          cell.setAttribute('data-time', String(entry.time));
          cell.setAttribute('data-label', timeStr);

          cell.addEventListener('mouseover', function () {
            showSlot(entry.time, timeStr);
          });
          cell.addEventListener('mouseout', function () {
            if (state.pinnedTime === null) {
              restoreLeftSide();
            }
          });
          cell.addEventListener('click', function () {
            if (state.pinnedTime === entry.time) {
              state.pinnedTime = null;
              restoreLeftSide();
            } else {
              state.pinnedTime = entry.time;
              showSlot(entry.time, timeStr);
            }
          });
        } else {
          cell.style.background = '#efefef';
        }

        rowDiv.appendChild(cell);
      });

      el.groupGridSlots.appendChild(rowDiv);
    });

    reColorGroup();
  }

  function reColorGroup() {
    if (!state.event) return;

    var selectedParticipants = getSelectedParticipants();
    var selectedCount = selectedParticipants.length;
    updateGroupGridTitle(selectedParticipants);

    var counts = new Array(state.event.slots.length);
    var minAvail = 100000;
    var maxAvail = 0;

    if (selectedCount === 0) {
      minAvail = 0;
      maxAvail = 0;
      for (var z = 0; z < counts.length; z++) counts[z] = 0;
    } else {
      for (var i = 0; i < state.event.slots.length; i++) {
        var slot = state.event.slots[i];
        var c = 0;
        var availSet = state.slotLookup.get(slot.time);
        if (availSet) {
          selectedParticipants.forEach(function (p) {
            if (availSet.has(p.id)) c++;
          });
        }
        counts[i] = c;
        if (c < minAvail) minAvail = c;
        if (c > maxAvail) maxAvail = c;
      }
    }

    el.minAvailable.textContent = minAvail + '/' + selectedCount;
    el.maxAvailable.textContent = maxAvail + '/' + selectedCount;

    // Color legend table
    var table = document.createElement('table');
    table.width = '100';
    table.height = '10';
    table.cellPadding = '0';
    table.cellSpacing = '0';
    table.style.border = 'solid 1px black';
    var tr = document.createElement('tr');
    for (var v = minAvail; v <= maxAvail; v++) {
      var td = document.createElement('td');
      td.bgColor = computeSlotColor(v, minAvail, maxAvail);
      td.innerHTML = '&nbsp;';
      tr.appendChild(td);
    }
    table.appendChild(tr);
    el.groupKey.innerHTML = '';
    el.groupKey.appendChild(table);

    // Recolor cells
    for (var j = 0; j < state.event.slots.length; j++) {
      var t = state.event.slots[j].time;
      var cell = document.getElementById('GroupTime' + t);
      if (cell) {
        cell.style.background = computeSlotColor(counts[j], minAvail, maxAvail);
      }
    }
  }

  function showSlot(time, timeString) {
    if (!state.event) return;
    var selectedParticipants = getSelectedParticipants();
    var availSet = state.slotLookup.get(time) || new Set();

    var availHtml = [];
    var unavailHtml = [];
    selectedParticipants.forEach(function (p) {
      if (availSet.has(p.id)) {
        availHtml.push(p.name);
      } else {
        unavailHtml.push(p.name);
      }
    });

    el.availableFraction.textContent = availHtml.length + '/' + selectedParticipants.length;
    el.availableDate.textContent = timeString;

    el.availableList.innerHTML = '';
    availHtml.forEach(function (name) {
      el.availableList.appendChild(document.createTextNode(name));
      el.availableList.appendChild(document.createElement('br'));
    });

    el.unavailableList.innerHTML = '';
    unavailHtml.forEach(function (name) {
      el.unavailableList.appendChild(document.createTextNode(name));
      el.unavailableList.appendChild(document.createElement('br'));
    });

    el.slotAvailability.style.display = '';
    el.leftPanel.style.display = 'none';
  }

  function restoreLeftSide() {
    el.slotAvailability.style.display = 'none';
    el.leftPanel.style.display = '';
  }

  async function loadEvent(rawInput) {
    var trimmed = (rawInput || '').trim();
    if (!trimmed) {
      setStatus('Please enter a When2meet link or ?eventId.', 'error');
      return;
    }

    el.loadBtn.disabled = true;
    setStatus('Checking When2meet...', 'loading');
    state.pinnedTime = null;
    restoreLeftSide();

    try {
      var data = await fetchEventData(trimmed);

      state.event = data;
      state.slotLookup = new Map();
      data.slots.forEach(function (slot) {
        state.slotLookup.set(slot.time, new Set(slot.availableIds));
      });

      // Default select all participants
      state.selectedIds = new Set(
        data.participants.map(function (p) {
          return p.id;
        })
      );

      // Update header & browser URL query string for easy sharing
      el.eventTitle.textContent = data.title;
      document.title = data.title + ' - When2meet';
      el.eventSourceLink.href = data.url;
      el.eventSourceLink.textContent = data.url;
      el.eventShareLine.style.display = '';
      el.navOpenOriginal.href = data.url;
      el.navOpenOriginal.style.display = '';
      el.navRefresh.style.display = '';

      if (window.history && window.history.replaceState) {
        var basePath = window.location.pathname || '/';
        window.history.replaceState(null, '', basePath + '?' + data.eventId);
      }

      state.activeTimeZone =
        data.timeZone ||
        (Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai');
      populateTimeZones(state.activeTimeZone);

      el.gridsWrapper.style.display = '';
      renderPeopleList();
      renderGrid();
      setStatus('', '');
    } catch (err) {
      setStatus(err.message || 'Error loading event.', 'error');
    } finally {
      el.loadBtn.disabled = false;
    }
  }

  // Event bindings
  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    loadEvent(el.urlInput.value);
  });

  // Auto-detect when pasting or typing a valid When2meet link / ?eventId
  el.urlInput.addEventListener('input', function () {
    clearTimeout(state.autoLoadTimer);
    var id = extractClientEventId(el.urlInput.value);
    if (!id) return;
    if (state.event && state.event.eventId === id) return;
    state.autoLoadTimer = setTimeout(function () {
      loadEvent(el.urlInput.value);
    }, 350);
  });

  el.tzSelect.addEventListener('change', function () {
    state.activeTimeZone = el.tzSelect.value;
    state.pinnedTime = null;
    restoreLeftSide();
    renderGrid();
  });

  el.selectAllLink.addEventListener('click', function (e) {
    e.preventDefault();
    if (!state.event) return;
    state.selectedIds = new Set(
      state.event.participants.map(function (p) {
        return p.id;
      })
    );
    renderPeopleList();
    reColorGroup();
  });

  el.selectNoneLink.addEventListener('click', function (e) {
    e.preventDefault();
    state.selectedIds = new Set();
    renderPeopleList();
    reColorGroup();
  });

  el.navRefresh.addEventListener('click', function (e) {
    e.preventDefault();
    if (state.event) {
      loadEvent(state.event.url);
    }
  });

  // Initial load: only load automatically when a valid event ID is present in the URL query string.
  // Keep the input empty when the page opens (including when the browser restores form values on reload).
  function clearUrlInput() {
    el.urlInput.value = '';
  }
  clearUrlInput();
  window.addEventListener('pageshow', function () {
    clearUrlInput();
    setTimeout(clearUrlInput, 0);
  });
  window.addEventListener('load', function () {
    clearUrlInput();
  });

  var initialQuery = window.location.search;
  var initialId = extractClientEventId(initialQuery);
  if (initialId) {
    loadEvent('https://www.when2meet.com/?' + initialId);
  }
})();
