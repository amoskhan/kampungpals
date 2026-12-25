const test = require("node:test");
const assert = require("node:assert/strict");
const {
    CLASS_SUMMARY_HEADINGS,
    classLabel,
    classSummaryRows,
    orderArchivedClasses,
    readSchoolYear,
    suggestedSchoolYear
} = require("../js/class-records.js");

test("January and February suggest last year; other months this year", () => {
    assert.equal(suggestedSchoolYear(new Date(2027, 0, 1)), 2026);
    assert.equal(suggestedSchoolYear(new Date(2027, 1, 28)), 2026);
    assert.equal(suggestedSchoolYear(new Date(2027, 2, 1)), 2027);
    assert.equal(suggestedSchoolYear(new Date(2026, 11, 25)), 2026);
});

test("only a four-digit year counts as a school year", () => {
    assert.equal(readSchoolYear(" 2026 "), 2026);
    for (const typed of ["", null, "26", "1999", "20266", "2026/27", "TG1"]) {
        assert.equal(readSchoolYear(typed), null, String(typed));
    }
});

test("archived Classes are listed newest first, then by name, with no year last", () => {
    const names = orderArchivedClasses([
        { class_name: "TG3" },
        { class_name: "TG10", school_year: 2026 },
        { class_name: "TG2", school_year: 2026 },
        { class_name: "TG1", school_year: 2025 },
        { class_name: "TG1", school_year: 2026 }
    ]).map(classLabel);

    assert.deepEqual(names, ["TG1 (2026)", "TG2 (2026)", "TG10 (2026)", "TG1 (2025)", "TG3"]);
});

const at = (month, day) => new Date(2026, month - 1, day, 12).toISOString();

const student = (id, register_no, active = true) =>
    ({ id, student_name: id, register_no, active });

function summary(changes = {}) {
    return classSummaryRows({
        students: [student("Bea", 2), student("Ali", 1)],
        tasks: [{ id: "t1", title: "Map" }],
        taskIds: ["t1"],
        projects: [],
        members: [],
        reviews: [],
        ...changes
    });
}

const project = (id, changes = {}) =>
    ({ id, task_id: "t1", status: "submitted", submitted_at: at(3, 4), submission_number: 1, ...changes });

const member = (submission_id, student_id) => ({ submission_id, student_id });

test("a student with no map still has a row for each Task, in register order", () => {
    assert.deepEqual(summary(), [
        [1, "Ali", "Map", "", "", "No map", "", "", ""],
        [2, "Bea", "Map", "", "", "No map", "", "", ""]
    ]);
    assert.equal(summary()[0].length, CLASS_SUMMARY_HEADINGS.length);
});

test("every member of a Group has the Group's result", () => {
    const rows = summary({
        projects: [project("p1", { group_name: "Ali, Bea" })],
        members: [member("p1", "Ali"), member("p1", "Bea")],
        reviews: [{ submission_id: "p1", verdict: "approved", teacher_feedback: "Good", updated_at: at(3, 5) }]
    });

    assert.deepEqual(rows.map(row => row.slice(1)), ["Ali", "Bea"].map(name =>
        [name, "Map", "Ali, Bea", "Original", "Approved", "2026-03-04", "2026-03-05", "Good"]));
});

test("a Revised Map has its own row, after the Returned map", () => {
    const rows = summary({
        students: [student("Ali", 1)],
        projects: [project("p2", { submission_number: 2, status: "draft", submitted_at: null }), project("p1")],
        members: [member("p1", "Ali"), member("p2", "Ali")],
        reviews: [{ submission_id: "p1", verdict: "returned", teacher_feedback: "Add the canteen", updated_at: at(3, 5) }]
    });

    assert.deepEqual(rows.map(row => row.slice(4)), [
        ["Original", "Returned", "2026-03-04", "2026-03-05", "Add the canteen"],
        ["Revised Map", "Still being drawn", "", "", ""]
    ]);
});

test("a student with no member record is found as the map's main student", () => {
    const rows = summary({ projects: [project("p1", { primary_student_id: "Ali" })] });

    assert.deepEqual(rows.map(row => row[5]), ["Submitted", "No map"]);
});

test("a removed student is included only for the maps they made", () => {
    const rows = summary({
        students: [student("Cam", null, false), student("Dee", null, false), student("Ali", 1)],
        projects: [project("p1")],
        members: [member("p1", "Cam")]
    });

    assert.deepEqual(rows.map(row => [row[0], row[1], row[5]]), [
        [1, "Ali", "No map"],
        ["", "Cam (removed from Roster)", "Submitted"]
    ]);
});

test("a Task no longer set for the Class is listed only where there is a map", () => {
    const rows = summary({
        taskIds: [],
        projects: [project("p1")],
        members: [member("p1", "Bea")]
    });

    assert.deepEqual(rows.map(row => row[1]), ["Bea"]);
});

test("a Guest's map is left out", () => {
    const rows = summary({ projects: [project("guest-map")] });

    assert.deepEqual(rows.map(row => row[5]), ["No map", "No map"]);
});
