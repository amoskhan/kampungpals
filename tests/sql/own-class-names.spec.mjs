// Issue #72: every Teacher can have their own TG1.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const root = new URL("../../", import.meta.url);
const sql = (path) => readFileSync(fileURLToPath(new URL(path, root)), "utf8");

const SCHEMA = sql("tests/sql/schema.sql");
const APPLY = sql("docs/sql/own-class-names/apply.sql");
const CHECK = sql("docs/sql/own-class-names/check.sql");
const UNDO = sql("docs/sql/own-class-names/undo.sql");

const AMY = "00000000-0000-0000-0000-00000000000a";
const BEN = "00000000-0000-0000-0000-00000000000b";
const TAKEN = { code: "23505" };

const create = (db, teacher, name, active = true) =>
    db.query("insert into classes (teacher_id, class_name, active) values ($1, $2, $3)", [teacher, name, active]);

const classes = async (db) =>
    (await db.query("select * from classes order by teacher_id, class_name")).rows;

const failedChecks = async (db) =>
    (await db.query(CHECK)).rows.filter((row) => !row.ok).map((row) => row.item);

// Amy has an active TG1, as in the live database.
async function school({ apply = true } = {}) {
    const db = new PGlite();
    await db.exec(SCHEMA);
    await create(db, AMY, "TG1");
    if (apply) await db.exec(APPLY);
    return db;
}

test("before the change, a second Teacher can't create a TG1", async () => {
    const db = await school({ apply: false });

    await assert.rejects(create(db, BEN, "TG1"), TAKEN);
    assert.equal((await failedChecks(db)).length, 2);
});

test("two Teachers can each have an active TG1", async () => {
    const db = await school();

    await create(db, BEN, "TG1");

    assert.deepEqual((await classes(db)).map((row) => row.teacher_id), [AMY, BEN]);
});

test("one Teacher can't have two active Classes with the same name", async () => {
    const db = await school();

    for (const name of ["TG1", "tg1", " TG1 "]) {
        await assert.rejects(create(db, AMY, name), TAKEN, name);
    }
    await create(db, AMY, "TG2");
    await assert.rejects(db.query("update classes set class_name = 'tg1' where class_name = 'TG2'"), TAKEN);
});

test("an archived name still can't be reused by the same Teacher", async () => {
    const db = await school();
    await db.query("update classes set active = false");

    await assert.rejects(create(db, AMY, "TG1"), TAKEN);
});

test("no Class changes, the check passes, and applying twice is harmless", async () => {
    const db = await school({ apply: false });
    await create(db, BEN, "TG1", false);
    const before = await classes(db);

    await db.exec(APPLY);
    await db.exec(APPLY);

    assert.deepEqual(await classes(db), before);
    assert.deepEqual(await failedChecks(db), []);
});

test("undo brings the shared rule back", async () => {
    const db = await school();

    await db.exec(UNDO);

    await assert.rejects(create(db, BEN, "TG1"), TAKEN);
    assert.equal((await failedChecks(db)).length, 2);
});

test("undo changes nothing once two Teachers have a TG1", async () => {
    const db = await school();
    await create(db, BEN, "TG1");

    await assert.rejects(db.exec(UNDO), TAKEN);
    await db.exec("rollback");

    assert.deepEqual(await failedChecks(db), []);
    assert.equal((await classes(db)).length, 2);
});
