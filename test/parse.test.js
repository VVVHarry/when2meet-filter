'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { extractEventId, parseWhen2meetHtml } = require('../lib/parse-when2meet');

test('extractEventId accepts full and partial When2meet links', () => {
  assert.equal(
    extractEventId('https://www.when2meet.com/?40392392-6nVrE'),
    '40392392-6nVrE'
  );
  assert.equal(
    extractEventId('http://when2meet.com/?40392392-6nVrE#top'),
    '40392392-6nVrE'
  );
  assert.equal(
    extractEventId('when2meet.com/?40392392-6nVrE'),
    '40392392-6nVrE'
  );
  assert.equal(extractEventId('?40392392-6nVrE'), '40392392-6nVrE');
  assert.equal(extractEventId('/?40392392-6nVrE'), '40392392-6nVrE');
  assert.equal(extractEventId('  40392392-6nVrE  '), '40392392-6nVrE');
});

test('extractEventId rejects invalid or unsafe inputs', () => {
  assert.throws(() => extractEventId(''));
  assert.throws(() => extractEventId('https://www.when2meet.com/?About'));
  assert.throws(() => extractEventId('https://example.com/?../../etc/passwd'));
  assert.throws(() => extractEventId('not-a-valid-event'));
});

test('parseWhen2meetHtml extracts title, timezone, participants, and slots', () => {
  const sampleHtml = `
    <html>
      <head><title>周末哪些时间可以去采集声音？ - When2meet</title></head>
      <body>
        <script>
          TimeOfSlot[0]=1798153200;
          AvailableAtSlot[0]=new Array();
          TimeOfSlot[1]=1798154100;
          AvailableAtSlot[1]=new Array();
          PeopleNames[0] = 'Alice';PeopleIDs[0] = 1001;
          PeopleNames[1] = 'O\\'Brien';PeopleIDs[1] = 1002;
          AvailableAtSlot[0].push(1001);
          AvailableAtSlot[1].push(1001);
          AvailableAtSlot[1].push(1002);
          AvailableAtSlot[1].push(1002); // duplicate should be deduped
          var AvailableIDs=new Array();AvailableIDs.push(1001);AvailableIDs.push(1002);
          if (select.value != "Asia/Shanghai") { LoadAvailabilityGrids(); }
        </script>
      </body>
    </html>
  `;

  const result = parseWhen2meetHtml(sampleHtml, '40392392-6nVrE');
  assert.equal(result.title, '周末哪些时间可以去采集声音？');
  assert.equal(result.timeZone, 'Asia/Shanghai');
  assert.equal(result.participants.length, 2);
  assert.equal(result.participants[0].name, 'Alice');
  assert.equal(result.participants[0].slotCount, 2);
  assert.equal(result.participants[1].name, "O'Brien");
  assert.equal(result.participants[1].slotCount, 1);
  assert.deepEqual(result.slots[0].availableIds, [1001]);
  assert.deepEqual(result.slots[1].availableIds, [1001, 1002]);
});
