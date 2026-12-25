// Issues #74 and #75: archived Classes keep a school year, and their names can
// be used again.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const root = new URL("../../", import.meta.url);
const sql = (path) => readFileSync(fileURLToPath(new URL(path, root)), "utf8");
const script = (name) => ({
    apply: sql(`docs/sql/${name}/apply.sql`),
    check: sql(`docs/sql/${name}/check.sql`),
    undo: sql(`docs/sql/${name}/undo.sql`)
});

const SCHEMA = sql("tests/sql/schema.sql");
const OWN = script("own-class-names");
const YEARS = script("school-years");
const REUSE = script("reuse-class-names");

const AMY = "00000000-0000-0000-0000-00000000000a";
const TAKEN = { code: "23505" };

const create = (db, name, active = true) =>
    db.query("insert into classes (teacher_id, class_name, active) values ($1, $2, $3)", [AMY, name, active]);
const failedChecks = async (db, check) =>
    (await db.query(check)).rows.filter((row) => !row.ok).map((row) => row.item);
const count = async (db) => (await db.query("select count(*)::int as n from classes")).rows[0].n;

async function school(...scripts) {
    const db = new PGlite();
    await db.exec(SCHEMA);
    await create(db, "TG1");
    for (const { apply } of scripts) await db.exec(apply);
    return db;
}

test("a school year is optional, and must be a real year", async () => {
    const db = await school(OWN, YEARS);

    assert.deepEqual(await failedChecks(db, YEARS.check), []);
    assert.equal((await db.query("select school_year from classes")).rows[0].school_year, null);
    await db.query("update classes set active = false, school_year = 2026");
    await assert.rejects(db.query("update classes set school_year = 26"), { code: "23514" });
});

test("applying school years twice keeps the years; undo removes the column", async () => {
    const db = await school(OWN, YEARS);
    await db.query("update classes set school_year = 2026");

    await db.exec(YEARS.apply);
    assert.equal((await db.query("select school_year from classes")).rows[0].school_year, 2026);

    await db.exec(YEARS.undo);
    assert.equal((await failedChecks(db, YEARS.check)).length, 2);
    assert.equal(await count(db), 1);
});

test("a name can be used again each year, with only one active", async () => {
    const db = await school(OWN, YEARS, REUSE);
    assert.deepEqual(await failedChecks(db, REUSE.check), []);
    await assert.rejects(create(db, "tg1"), TAKEN);

    for (const year of [2026, 2027]) {
        await db.query("update classes set active = false, school_year = $1 where active", [year]);
        await create(db, "TG1");
    }

    assert.equal(await count(db), 3);
    await assert.rejects(db.query("update classes set active = true where school_year = 2026"), TAKEN);
});

test("names can't be reused before each Teacher has their own", async () => {
    const db = await school();

    await assert.rejects(db.exec(REUSE.apply), /own-class-names/);
    await db.exec("rollback");
    assert.equal((await failedChecks(db, REUSE.check)).length, 2);
});

test("undo stops names being reused, but only while none have been", async () => {
    const db = await school(OWN, REUSE);
    await db.exec(REUSE.undo);
    await db.query("update classes set active = false");
    await assert.rejects(create(db, "TG1"), TAKEN);

    await db.exec(REUSE.apply);
    await create(db, "TG1");
    await assert.rejects(db.exec(REUSE.undo), TAKEN);
    await db.exec("rollback");
    assert.equal(await count(db), 2);
    assert.deepEqual(await failedChecks(db, REUSE.check), []);
});
