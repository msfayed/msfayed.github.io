const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
    const html = fs.readFileSync(path.join(__dirname, '../pharmacy-scheduler.html'), 'utf8');
    const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const elements = new Map();
    const context = vm.createContext({
        document: {
            getElementById(id) {
                if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', checked: false });
                return elements.get(id);
            }
        },
        alert(message) { context.lastAlert = message; },
        confirm() { return true; }
    });
    vm.runInContext(script, context);
    return { context, elements, html, run: code => vm.runInContext(code, context) };
}

function verifyShifts(result, staff, vacations = {}, weekendStaff = null) {
    const totals = staff.map(() => 0);
    result.days.forEach((day, dayIndex) => {
        const daily = staff.map(() => 0);
        const occupied = staff.map(() => new Set());
        const coverage = new Set();
        day.shifts.forEach(shift => {
            assert.ok(!day.shifts.some(other => other !== shift && other.staff === shift.staff), 'staff may only have one shift per day');
            if (weekendStaff !== null && dayIndex >= 5) {
                assert.equal(shift.staff, weekendStaff);
            } else {
                assert.ok(shift.end - shift.start <= 480, 'normal shifts must not exceed eight hours');
            }
            assert.ok(day.intervals.some(interval => shift.start >= interval.start && shift.end <= interval.end));
            assert.ok(!(vacations[shift.staff] || []).includes(day.dateStr));
            for (let minute = shift.start; minute < shift.end; minute++) {
                assert.ok(!occupied[shift.staff].has(minute), 'staff shifts must not overlap');
                occupied[shift.staff].add(minute);
                coverage.add(minute);
            }
            daily[shift.staff] += shift.end - shift.start;
        });
        daily.forEach((minutes, i) => {
            if (weekendStaff === null || dayIndex < 5) assert.ok(minutes <= 480);
            totals[i] += minutes;
        });
        const open = day.intervals.reduce((sum, interval) => sum + interval.end - interval.start, 0);
        assert.equal(day.uncovered, open - coverage.size);
        if (weekendStaff !== null && dayIndex === 4 && day.intervals.length) {
            const shift = day.shifts.find(item => item.staff === weekendStaff);
            const interval = day.intervals[0];
            assert.ok(shift, 'weekend staff must cover the end of Friday');
            assert.equal(shift.end, interval.end);
            assert.equal(shift.start, Math.max(interval.start, interval.end - 480));
        }
    });
    totals.forEach((minutes, i) => assert.ok(minutes <= staff[i].hours * 60));
    assert.deepEqual(Array.from(result.totals), totals);
    assert.deepEqual(Array.from(result.shortfalls), staff.map((person, i) => person.hours * 60 - totals[i]));
}

test('default settings enable rotation and open every day from 9 AM to 8 PM', () => {
    const { html, run } = setup();
    assert.match(html, /<input\b[^>]*id="rotateWeekends"[^>]*\bchecked\b/);
    for (let day = 0; day < 7; day++) {
        assert.equal(run(`openHours[${day}].start`), '09:00');
        assert.equal(run(`openHours[${day}].end`), '20:00');
        assert.equal(run(`openHours[${day}].closed`), false);
    }
});

test('reopening a day with blank times restores the default opening hours', () => {
    const { elements, run } = setup();
    elements.set('closed_0', { checked: false });
    elements.set('start_0', { value: '' });
    elements.set('end_0', { value: '' });
    run('toggleClosed(0)');
    assert.equal(elements.get('start_0').value, '09:00');
    assert.equal(elements.get('end_0').value, '20:00');
});

test('actual shifts meet individual weekly targets and use available coverage', () => {
    const { run } = setup();
    run("staffList = [{name: 'Alex', hours: 40}, {name: 'Sam', hours: 32}, {name: 'Zero', hours: 0}]");
    const result = run("scheduleWeek(new Date(2027, 0, 4))");
    verifyShifts(result, [{ hours: 40 }, { hours: 32 }, { hours: 0 }]);
    assert.deepEqual(Array.from(result.totals), [2400, 1920, 0]);
});

test('vacation reduces availability, not the weekly target', () => {
    const { run } = setup();
    run("staffList = [{name: 'Alex', hours: 40}]; vacationMap = {0: ['2027-01-04']}");
    const result = run("scheduleWeek(new Date(2027, 0, 4))");
    verifyShifts(result, [{ hours: 40 }], { 0: ['2027-01-04'] });
    assert.equal(result.days[0].shifts.length, 0);
});

test('overlapping eight-hour shifts cover opening hours with non-hour start times', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 8}, {name: 'Sam', hours: 8}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[0] = {start: '09:15', end: '18:15', closed: false};
    `);
    const result = run("scheduleWeek(new Date(2027, 0, 4))");
    verifyShifts(result, [{ hours: 8 }, { hours: 8 }]);
    assert.equal(result.days[0].uncovered, 0);
    assert.ok(result.days[0].shifts.some(shift => shift.start % 60 !== 0 || shift.end % 60 !== 0));
});

test('regular full shifts prefer opening time when coverage is already complete', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 8}, {name: 'Sam', hours: 8}, {name: 'Lee', hours: 8}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[0] = {start: '09:00', end: '20:00', closed: false};
    `);
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 8 }, { hours: 8 }, { hours: 8 }]);
    assert.equal(result.days[0].uncovered, 0);
    assert.equal(result.days[0].shifts.find(shift => shift.staff === 2).start, 540);
});

test('a shorter regular shift prefers opening time when coverage gain is equal', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 8}, {name: 'Sam', hours: 2}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[0] = {start: '09:00', end: '20:00', closed: false};
        openHours[1] = {start: '09:00', end: '11:00', closed: false};
    `);
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 8 }, { hours: 2 }]);
    const shift = result.days[1].shifts.find(item => item.staff === 1);
    assert.ok(shift);
    assert.deepEqual([shift.start, shift.end], [540, 660]);
});

test('redistribution prefers an opening-time shift when coverage gains are equal', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 8}, {name: 'Sam', hours: 24}, {name: 'Lee', hours: 36}];
        vacationMap = {0: ['2027-01-06', '2027-01-10'], 2: ['2027-01-04']};
        for (let d = 0; d < 7; d++) openHours[d] = {start: '09:00', end: '16:00', closed: false};
        openHours[2].end = '20:00';
        openHours[5].end = '22:00';
        openHours[6].end = '21:00';
    `);
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 8 }, { hours: 24 }, { hours: 36 }],
        { 0: ['2027-01-06', '2027-01-10'], 2: ['2027-01-04'] });
    assert.equal(result.days.reduce((sum, day) => sum + day.uncovered, 0), 0);
    const shift = result.days[5].shifts.find(item => item.staff === 0);
    assert.deepEqual([shift.start, shift.end], [540, 600]);
});

test('coverage and vacation do not fragment a staff member into multiple shifts', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 40}, {name: 'Sam', hours: 32}];
        vacationMap = {0: ['2027-01-04']};
        openHours[0].end = '20:30';
    `);
    const result = run("scheduleWeek(new Date(2027, 0, 4))");
    verifyShifts(result, [{ hours: 40 }, { hours: 32 }], { 0: ['2027-01-04'] });
});

test('a calendar day with separated overnight and daytime hours uses one interval per person', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 8}, {name: 'Sam', hours: 8}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[6] = {start: '20:00', end: '06:00', closed: false};
        openHours[0] = {start: '09:00', end: '17:00', closed: false};
    `);
    const result = run("scheduleWeek(new Date(2027, 0, 4))");
    verifyShifts(result, [{ hours: 8 }, { hours: 8 }]);
});

test('disconnected opening periods cannot be combined into two shifts to meet a target', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 8}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[6] = {start: '22:00', end: '02:00', closed: false};
        openHours[0] = {start: '10:00', end: '12:00', closed: false};
    `);
    const result = run("scheduleWeek(new Date(2027, 0, 4))");
    verifyShifts(result, [{ hours: 8 }]);
    assert.equal(result.shortfalls[0], 240);
    assert.equal(result.totals[0], 240);
});

test('unassigned hours are reported without suppressing a valid schedule', () => {
    const { run, elements } = setup();
    run("staffList = [{name: 'Alex', hours: 40}]; vacationMap = {0: ['2027-01-04', '2027-01-05']}; openHours[6] = {start: '', end: '', closed: true}");
    elements.set('rotateWeekends', { checked: false });
    elements.get('startDate').value = '2027-01-04';
    elements.set('numWeeks', { value: '2' });
    run('generateSchedule()');
    assert.match(elements.get('scheduleOutput').innerHTML, /Hours below weekly maximum/);
    assert.match(elements.get('scheduleOutput').innerHTML, /Alex: 8h below maximum/);
    assert.match(elements.get('scheduleOutput').innerHTML.split('Week 2:')[0], /shift-item/);
});

test('overnight hours and vacations are attributed to the calendar day and week worked', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Night', hours: 8}];
        vacationMap = {0: ['2027-01-10']};
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[6] = {start: '12:00', end: '10:00', closed: false};
    `);
    const result = run("scheduleWeek(new Date(2027, 0, 4))");
    verifyShifts(result, [{ hours: 8 }], { 0: ['2027-01-10'] });
    assert.equal(result.days[0].shifts[0].start, 0);
    assert.equal(result.days[0].shifts[0].end, 480);
    assert.equal(result.days[6].uncovered, 720);
});

test('zero-hour input, validation, and vacation removal work', () => {
    const { run, elements, context } = setup();
    elements.set('staffName', { value: 'Alex' });
    elements.set('staffHours', { value: '0' });
    run('addStaff()');
    assert.equal(run('staffList[0].hours'), 0);
    elements.get('staffName').value = 'Invalid';
    elements.get('staffHours').value = '30.001';
    run('addStaff()');
    assert.match(context.lastAlert, /whole minutes/);
    assert.equal(run('staffList.length'), 1);
    elements.get('staffHours').value = '30.5';
    run('addStaff()');
    assert.equal(run('staffList[1].hours'), 30.5);
    run("vacationMap[0] = ['2027-01-04', '2027-01-05']; updateStaffTable()");
    assert.match(elements.get('staffTableBody').innerHTML, /removeVacation\(0, '2027-01-04'\)/);
    run("removeVacation(0, '2027-01-04')");
    assert.equal(run('vacationMap[0].length'), 1);
    elements.get('startDate').value = '2027-01-05';
    run('generateSchedule()');
    assert.match(context.lastAlert, /Monday/);
});

test('staff day selections are saved, displayed, and cannot overlap', () => {
    const { run, elements, context } = setup();
    elements.set('staffName', { value: 'Alex' });
    elements.set('staffHours', { value: '40' });
    elements.set('off_0', { checked: true });
    elements.set('night_0', { checked: true });
    run('addStaff()');
    assert.match(context.lastAlert, /cannot be both/);
    assert.equal(run('staffList.length'), 0);
    elements.get('night_0').checked = false;
    elements.set('night_1', { checked: true });
    elements.set('night_4', { checked: true });
    run('addStaff()');
    assert.deepEqual(Array.from(run('staffList[0].daysOff')), [0]);
    assert.deepEqual(Array.from(run('staffList[0].nightDays')), [1, 4]);
    assert.match(elements.get('staffTableBody').innerHTML, /Off: Monday<br>Night: Tuesday, Friday/);
});

test('required night shifts are reserved and days off remain unavailable', () => {
    const { run } = setup();
    run(`
        staffList = [
            {name: 'Alex', hours: 32, daysOff: [2, 5], nightDays: [0, 1]},
            {name: 'Sam', hours: 40, daysOff: [], nightDays: [0]}
        ];
        openHours[1] = {start: '09:00', end: '15:00', closed: false};
    `);
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 32 }, { hours: 40 }]);
    assert.deepEqual(Array.from(result.days[0].shifts.filter(shift => shift.staff === 0 || shift.staff === 1),
        shift => [shift.start, shift.end]), [[720, 1200], [720, 1200]]);
    const tuesday = result.days[1].shifts.find(shift => shift.staff === 0);
    assert.deepEqual([tuesday.start, tuesday.end], [540, 900]);
    assert.ok([2, 5].every(day => !result.days[day].shifts.some(shift => shift.staff === 0)));
});

test('night shifts respect vacation, closed days and separate overnight intervals', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 16, daysOff: [6], nightDays: [0, 1, 2]}];
        vacationMap = {0: ['2027-01-05']};
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[6] = {start: '20:00', end: '06:00', closed: false};
        openHours[0] = {start: '09:00', end: '15:00', closed: false};
        openHours[1] = {start: '09:00', end: '20:00', closed: false};
    `);
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 16 }], { 0: ['2027-01-05'] });
    assert.deepEqual([result.days[0].shifts[0].start, result.days[0].shifts[0].end], [540, 900]);
    assert.equal(result.days[1].shifts.length, 0);
    assert.equal(result.days[2].shifts.length, 0);
    assert.equal(result.days[6].shifts.length, 0);
    assert.match(result.notes.join('; '), /Tuesday night shift skipped due to vacation/);
});

test('weekend night shifts are required when rotation is disabled', () => {
    const { run } = setup();
    run("staffList = [{name: 'Alex', hours: 16, daysOff: [], nightDays: [5, 6]}]");
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 16 }]);
    for (const day of [5, 6]) {
        assert.deepEqual([result.days[day].shifts[0].start, result.days[day].shifts[0].end], [720, 1200]);
    }
});

test('rotation respects days off and overrides other staff weekend night shifts', () => {
    const { run } = setup();
    run(`
        staffList = [
            {name: 'Alex', hours: 40, daysOff: [5], nightDays: []},
            {name: 'Sam', hours: 40, daysOff: [], nightDays: [4, 5]},
            {name: 'Lee', hours: 40, daysOff: [], nightDays: [4, 5, 6]}
        ];
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    assert.equal(rotation.staff, 1);
    assert.match(rotation.skipped[0], /Saturday as a weekly day off/);
    verifyShifts(rotation.result, [{ hours: 40 }, { hours: 40 }, { hours: 40 }], {}, 1);
    const friday = rotation.result.days[4];
    assert.deepEqual(Array.from(friday.shifts.filter(shift => shift.staff === 1 || shift.staff === 2),
        shift => [shift.start, shift.end]), [[720, 1200], [720, 1200]]);
    assert.match(rotation.result.notes.join('; '), /Lee: Saturday night shift overridden by weekend rotation/);
    assert.match(rotation.result.notes.join('; '), /Lee: Sunday night shift overridden by weekend rotation/);
});

test('night shifts are shortened or skipped in weekday order at the weekly limit', () => {
    const { run, elements } = setup();
    run("staffList = [{name: 'Alex', hours: 10.5, daysOff: [], nightDays: [2, 1, 0]}]");
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 10.5 }]);
    const monday = result.days[0].shifts[0];
    const tuesday = result.days[1].shifts[0];
    assert.deepEqual([monday.start, monday.end], [720, 1200]);
    assert.deepEqual([tuesday.start, tuesday.end], [1050, 1200]);
    assert.equal(result.days[2].shifts.length, 0);
    assert.equal(result.totals[0], 630);
    assert.match(result.notes.join('; '), /Tuesday night shift shortened to 2h 30m.*weekly maximum/);
    assert.match(result.notes.join('; '), /Wednesday night shift skipped.*weekly maximum/);
    elements.get('startDate').value = '2027-01-04';
    elements.set('numWeeks', { value: '2' });
    elements.set('rotateWeekends', { checked: false });
    run('generateSchedule()');
    const output = elements.get('scheduleOutput').innerHTML;
    assert.match(output, /Tuesday night shift shortened to 2h 30m.*weekly maximum/);
    assert.match(output, /Wednesday night shift skipped.*weekly maximum/);
    assert.match(output, /Week 2:/);
    assert.match(output, /shift-item/);
});

test('weekend rotation takes priority over weekday night shifts and weekly limits', () => {
    const { run } = setup();
    run(`
        staffList = [
            {name: 'Alex', hours: 32, daysOff: [], nightDays: [1, 0, 4]},
            {name: 'Sam', hours: 40, daysOff: [], nightDays: [5, 6]}
        ];
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    assert.equal(rotation.staff, 0);
    assert.equal(rotation.skipped.length, 0);
    verifyShifts(rotation.result, [{ hours: 32 }, { hours: 40 }], {}, 0);
    const monday = rotation.result.days[0].shifts.find(shift => shift.staff === 0);
    assert.deepEqual([monday.start, monday.end], [1080, 1200]);
    assert.ok(!rotation.result.days[1].shifts.some(shift => shift.staff === 0));
    assert.equal(rotation.result.totals[0], 1920);
    assert.match(rotation.result.notes.join('; '), /Monday night shift shortened to 2h.*weekly maximum/);
    assert.match(rotation.result.notes.join('; '), /Tuesday night shift skipped.*weekly maximum/);
    assert.match(rotation.result.notes.join('; '), /Sam: Saturday night shift overridden by weekend rotation/);
    assert.match(rotation.result.notes.join('; '), /Sam: Sunday night shift overridden by weekend rotation/);
    assert.doesNotMatch(rotation.result.notes.join('; '), /Alex: Friday night shift/);
});

test('weekend shifts consuming the weekly maximum skip requested weekday nights', () => {
    const { run } = setup();
    run(`
        staffList = [
            {name: 'Alex', hours: 30, daysOff: [], nightDays: [0]},
            {name: 'Sam', hours: 40, daysOff: [], nightDays: []}
        ];
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    assert.equal(rotation.staff, 0);
    verifyShifts(rotation.result, [{ hours: 30 }, { hours: 40 }], {}, 0);
    assert.equal(rotation.result.totals[0], 1800);
    assert.ok(!rotation.result.days[0].shifts.some(shift => shift.staff === 0));
    assert.match(rotation.result.notes.join('; '), /Monday night shift skipped.*weekly maximum/);
});

test('zero weekly hours skip requested night shifts without creating empty shifts', () => {
    const { run } = setup();
    run("staffList = [{name: 'Alex', hours: 0, daysOff: [], nightDays: [0]}]");
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 0 }]);
    assert.equal(result.days[0].shifts.length, 0);
    assert.match(result.notes.join('; '), /Monday night shift skipped.*weekly maximum/);
});

test('weekend coverage rotates in staff order with longer shifts and exact weekly totals', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 32}, {name: 'Sam', hours: 32}, {name: 'Lee', hours: 32}];
        openHours[4] = {start: '08:00', end: '20:00', closed: false};
        openHours[5] = {start: '08:00', end: '20:00', closed: false};
        openHours[6] = {start: '08:00', end: '16:00', closed: false};
    `);
    for (let week = 0; week < 4; week++) {
        const rotation = run(`chooseWeekendStaff(new Date(2027, 0, ${4 + week * 7}), ${week % 3}, ${week === 0 ? 'null' : (week - 1) % 3})`);
        assert.equal(rotation.staff, week % 3);
        verifyShifts(rotation.result, [{ hours: 32 }, { hours: 32 }, { hours: 32 }], {}, rotation.staff);
        assert.deepEqual(Array.from(rotation.result.days.slice(5), day => day.shifts.length), [1, 1]);
        assert.deepEqual(Array.from(rotation.result.days.slice(5), day => day.uncovered), [0, 0]);
    }
});

test('rotation skips an unavailable person and explains why', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 32}, {name: 'Sam', hours: 32}, {name: 'Lee', hours: 32}];
        vacationMap = {1: ['2027-01-15']};
        openHours[4] = {start: '08:00', end: '20:00', closed: false};
        openHours[5] = {start: '08:00', end: '20:00', closed: false};
        openHours[6] = {start: '08:00', end: '16:00', closed: false};
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 11), 1, 0)');
    assert.equal(rotation.staff, 2);
    assert.match(rotation.skipped[0], /Sam: on vacation on 2027-01-15/);
    verifyShifts(rotation.result, [{ hours: 32 }, { hours: 32 }, { hours: 32 }], { 1: ['2027-01-15'] }, 2);
});

test('weekend hours are deducted before assigning weekday shifts', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 32}, {name: 'Sam', hours: 32}];
        openHours[4] = {start: '08:00', end: '21:00', closed: false};
        openHours[5] = {start: '08:00', end: '19:00', closed: false};
        openHours[6] = {start: '', end: '', closed: true};
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    verifyShifts(rotation.result, [{ hours: 32 }, { hours: 32 }], {}, 0);
    assert.deepEqual(Array.from(rotation.result.days.slice(4, 6), day => {
        const shift = day.shifts.find(item => item.staff === 0);
        return shift.end - shift.start;
    }), [480, 660]);
    assert.equal(rotation.result.days.slice(0, 4).flatMap(day => day.shifts.filter(shift => shift.staff === 0))
        .reduce((sum, shift) => sum + shift.end - shift.start, 0), 780);
});

test('rotation does not assign the same person to consecutive weekends', () => {
    const { run, elements } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 32}, {name: 'Sam', hours: 32}];
        vacationMap = {1: ['2027-01-15']};
        openHours[4] = {start: '08:00', end: '20:00', closed: false};
        openHours[5] = {start: '08:00', end: '20:00', closed: false};
        openHours[6] = {start: '08:00', end: '16:00', closed: false};
    `);
    elements.get('startDate').value = '2027-01-04';
    elements.set('numWeeks', { value: '3' });
    elements.set('rotateWeekends', { checked: true });
    run('generateSchedule()');
    const output = elements.get('scheduleOutput').innerHTML;
    assert.match(output, /Weekend coverage:<\/strong>Alex/);
    assert.match(output, /Sam: on vacation on 2027-01-15/);
    assert.match(output, /Alex: covered the previous weekend/);
    assert.match(output, /Unable to generate this weekend/);
    assert.doesNotMatch(output, /Week 3:/);
});

test('rotation uses a shorter weekday shift and reports unused hours without exceeding maximums', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 40}, {name: 'Sam', hours: 40}];
        for (let d = 0; d < 6; d++) openHours[d] = {start: '09:00', end: '18:00', closed: false};
        openHours[6] = {start: '', end: '', closed: true};
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    assert.equal(rotation.staff, 0);
    verifyShifts(rotation.result, [{ hours: 40 }, { hours: 40 }], {}, 0);
    assert.deepEqual(Array.from(rotation.result.totals), [2400, 2400]);
    assert.deepEqual(Array.from(rotation.result.shortfalls), [0, 0]);
    assert.equal(rotation.result.days.slice(0, 4).flatMap(day => day.shifts.filter(shift => shift.staff === 0))
        .reduce((sum, shift) => sum + shift.end - shift.start, 0), 1380);
    assert.deepEqual(Array.from(rotation.result.days.slice(4, 6), day => {
        const shift = day.shifts.find(item => item.staff === 0);
        return shift.end - shift.start;
    }), [480, 540]);
    assert.ok(rotation.result.days[4].shifts.some(shift => shift.staff === 1 && shift.start === 540));
});

test('overlapping shifts are shortened and hours moved to an uncovered day', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 40}, {name: 'Sam', hours: 40}];
        for (let d = 0; d < 6; d++) openHours[d] = {start: '09:00', end: '20:00', closed: false};
        openHours[6] = {start: '', end: '', closed: true};
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    assert.equal(rotation.staff, 0);
    verifyShifts(rotation.result, [{ hours: 40 }, { hours: 40 }], {}, 0);
    assert.deepEqual(Array.from(rotation.result.totals), [2400, 2400]);
    assert.equal(rotation.result.days.reduce((sum, day) => sum + day.uncovered, 0), 0);
    assert.ok(rotation.result.days[3].shifts.some(shift => shift.staff === 0 && shift.start === 1020 && shift.end === 1200));
    assert.ok(rotation.result.days.slice(0, 4).filter(day => day.shifts.some(shift => shift.staff === 0)).length > 3);
});

test('coverage improvement never moves hours onto a vacation day', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 40}, {name: 'Sam', hours: 40}];
        vacationMap = {0: ['2027-01-07']};
        for (let d = 0; d < 6; d++) openHours[d] = {start: '09:00', end: '20:00', closed: false};
        openHours[6] = {start: '', end: '', closed: true};
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    verifyShifts(rotation.result, [{ hours: 40 }, { hours: 40 }], { 0: ['2027-01-07'] }, 0);
    assert.equal(rotation.result.days[3].uncovered, 180);
    assert.ok(!rotation.result.days[3].shifts.some(shift => shift.staff === 0));
});

test('redistribution can extend an existing shift when weekend rotation is disabled', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 28}, {name: 'Sam', hours: 36}, {name: 'Lee', hours: 8}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[1] = {start: '09:00', end: '22:00', closed: false};
        openHours[2] = {start: '09:00', end: '20:00', closed: false};
        for (const d of [3, 4, 6]) openHours[d] = {start: '09:00', end: '21:00', closed: false};
    `);
    const result = run('scheduleWeek(new Date(2027, 0, 4))');
    verifyShifts(result, [{ hours: 28 }, { hours: 36 }, { hours: 8 }]);
    assert.equal(result.days.reduce((sum, day) => sum + day.uncovered, 0), 0);
    assert.deepEqual(Array.from(result.totals), [1680, 2160, 480]);
    assert.ok(result.days[6].shifts.some(shift => shift.staff === 0 && shift.start === 540 && shift.end === 1020));
});

test('rotation skips staff whose maximum cannot cover the weekend', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 16}, {name: 'Sam', hours: 18.5}];
        openHours[4] = {start: '09:00', end: '18:00', closed: false};
        openHours[5] = {start: '09:00', end: '18:00', closed: false};
        openHours[6] = {start: '', end: '', closed: true};
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    assert.equal(rotation.staff, 1);
    assert.match(rotation.skipped[0], /exceed their weekly maximum/);
    verifyShifts(rotation.result, [{ hours: 16 }, { hours: 18.5 }], {}, 1);
    assert.equal(rotation.result.totals[1], 1110);
    assert.ok(rotation.result.days.slice(0, 4).some(day =>
        day.shifts.some(shift => shift.staff === 1 && shift.end - shift.start === 90)));
});

test('Friday night ends at closing and only its last eight hours count toward the weekend maximum', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 16}, {name: 'Sam', hours: 16}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[4] = {start: '07:15', end: '21:45', closed: false};
        openHours[5] = {start: '09:00', end: '17:00', closed: false};
    `);
    const rotation = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    assert.equal(rotation.staff, 0);
    verifyShifts(rotation.result, [{ hours: 16 }, { hours: 16 }], {}, 0);
    const friday = rotation.result.days[4];
    const night = friday.shifts.find(shift => shift.staff === 0);
    assert.equal(night.start, 13 * 60 + 45);
    assert.equal(night.end, 21 * 60 + 45);
    assert.ok(friday.shifts.some(shift => shift.staff === 1 && shift.start === 7 * 60 + 15));
    assert.equal(friday.uncovered, 0);
    assert.equal(rotation.result.totals[0], 960);
});

test('a short Friday opening is covered fully and a closed Friday has no night shift', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 16}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[4] = {start: '10:30', end: '16:00', closed: false};
        openHours[5] = {start: '09:00', end: '17:00', closed: false};
    `);
    const short = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)').result;
    verifyShifts(short, [{ hours: 16 }], {}, 0);
    assert.equal(short.days[4].shifts[0].end - short.days[4].shifts[0].start, 330);
    run("openHours[4] = {start: '', end: '', closed: true}");
    const closed = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)').result;
    verifyShifts(closed, [{ hours: 16 }], {}, 0);
    assert.equal(closed.days[4].shifts.length, 0);
});

test('rotation skips closed weekend days and enforces a single continuous shift', () => {
    const { run } = setup();
    run(`
        staffList = [{name: 'Alex', hours: 16}];
        for (let d = 0; d < 7; d++) openHours[d] = {start: '', end: '', closed: true};
        openHours[4] = {start: '08:00', end: '16:00', closed: false};
        openHours[5] = {start: '08:00', end: '16:00', closed: false};
    `);
    const result = run('chooseWeekendStaff(new Date(2027, 0, 4), 0, null)');
    verifyShifts(result.result, [{ hours: 16 }], {}, 0);
    assert.equal(result.result.days[6].shifts.length, 0);
});
