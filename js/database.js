/*
Database: every sign-in call the app makes to Supabase. The rest of the
app's calls are moving here one area at a time (docs/specs/safer-changes.md).
Until they have, app.js and revised-map.js also use sb directly.

Each action in database returns plain data, and throws the error if a call
fails. What to show on the page is up to the caller.
*/
const APP_CONFIG = {
    supabaseUrl: "https://rdchyopkpbphcefkcnqs.supabase.co",
    supabaseAnonKey: "sb_publishable_t5MAatZBfgjK0ldu-TTKzw_6Fexkgcf",
    referenceBucket: "reference-maps"
};

const BACKEND_READY =
    !APP_CONFIG.supabaseUrl.includes("PASTE_") &&
    !APP_CONFIG.supabaseAnonKey.includes("PASTE_");

const sb =
    BACKEND_READY
        ? window.supabase.createClient(
            APP_CONFIG.supabaseUrl,
            APP_CONFIG.supabaseAnonKey
        )
        : null;

const database = (() => {
    // The data from a reply, or its error thrown.
    function dataFrom({ data, error }) {
        if (error) {
            throw error;
        }

        return data;
    }

    // Database functions answer with a list of rows or with one row.
    function firstRow(data) {
        return (Array.isArray(data) ? data[0] : data) || null;
    }

    async function sessionUser() {
        const { data } = await sb.auth.getSession();

        return data.session?.user || null;
    }

    /* ---------- Teachers ---------- */

    // The Teacher signed in on this device, or null.
    async function signedInTeacher() {
        const user = await sessionUser();

        return user && !user.is_anonymous ? user : null;
    }

    async function signInTeacher(email, password) {
        await sb.auth.signOut();

        return dataFrom(
            await sb.auth.signInWithPassword({ email, password })
        ).user;
    }

    // Leaves the app for Google, which sends the Teacher back to returnTo.
    async function signInTeacherWithGoogle(returnTo) {
        await sb.auth.signOut();

        dataFrom(
            await sb.auth.signInWithOAuth({
                provider: "google",
                options: {
                    redirectTo: returnTo,
                    queryParams: { prompt: "select_account" }
                }
            })
        );
    }

    async function signOutTeacher() {
        await sb.auth.signOut();
    }

    // Leaves an existing profile, and its Teacher Name, as it is.
    async function createTeacherProfile(teacherId) {
        dataFrom(
            await sb
                .from("teacher_profiles")
                .upsert(
                    { id: teacherId },
                    { onConflict: "id", ignoreDuplicates: true }
                )
        );
    }

    async function loadTeacherName(teacherId) {
        const profile = dataFrom(
            await sb
                .from("teacher_profiles")
                .select("display_name")
                .eq("id", teacherId)
                .maybeSingle()
        );

        return profile?.display_name ?? null;
    }

    async function saveTeacherName(teacherId, name) {
        dataFrom(
            await sb
                .from("teacher_profiles")
                .update({ display_name: name })
                .eq("id", teacherId)
        );
    }

    /* ---------- Students and Guests ---------- */

    async function startStudentSession() {
        dataFrom(await sb.auth.signInAnonymously());
    }

    /*
    Makes sure this device has a student session. A remembered one can
    outlive its user, for example when the user is deleted, so it is checked.
    A failure to check, such as being offline, keeps the session.
    */
    async function ensureStudentSession() {
        const user = await sessionUser();
        let userIsGone = false;

        if (user?.is_anonymous) {
            const { error } = await sb.auth.getUser();

            userIsGone = error?.status >= 400 && error.status < 500;

            if (!userIsGone) {
                return;
            }

            console.warn(
                "Remembered student sign-in no longer exists; starting a fresh one.",
                error
            );
        }

        if (user) {
            await sb.auth.signOut(
                userIsGone ? { scope: "local" } : undefined
            );
        }

        await startStudentSession();
    }

    async function startFreshStudentSession() {
        const { error } = await sb.auth.signOut();

        if (error) {
            await sb.auth.signOut({ scope: "local" });
        }

        await startStudentSession();
    }

    // The students who may choose their name for this Task Code.
    async function findNamesForTaskCode(code) {
        await ensureStudentSession();

        const names = dataFrom(
            await sb.rpc("student_list_task_roster", { p_code: code })
        );

        return Array.isArray(names) ? names : [];
    }

    // Signs in as a student on a Roster. Returns their profile, or null.
    async function signInStudent(studentId) {
        const selectProfile = async () =>
            firstRow(
                dataFrom(
                    await sb.rpc("student_select_profile", {
                        p_student_id: studentId
                    })
                )
            );

        await ensureStudentSession();

        // A Guest's session can't be used for a student on a Roster.
        if (await loadGuest()) {
            await startFreshStudentSession();
        }

        try {
            return await selectProfile();
        } catch (error) {
            // 23503: the session belongs to a user who has been deleted.
            if (error?.code !== "23503") {
                throw error;
            }

            console.warn(
                "Student sign-in pointed at a deleted user; starting a fresh one.",
                error
            );

            await startFreshStudentSession();
            return selectProfile();
        }
    }

    // The student this session is signed in as, or null.
    async function loadSignedInStudent() {
        return firstRow(dataFrom(await sb.rpc("student_current_profile")));
    }

    // The Guest this device remembers, or null.
    async function loadGuest() {
        return firstRow(dataFrom(await sb.rpc("guest_current_profile")));
    }

    // Creates a Guest with a new session. Returns their profile, or null.
    async function createGuest(name) {
        await startFreshStudentSession();

        return firstRow(
            dataFrom(
                await sb.rpc("guest_create_profile", { p_guest_name: name })
            )
        );
    }

    return {
        signedInTeacher,
        signInTeacher,
        signInTeacherWithGoogle,
        signOutTeacher,
        createTeacherProfile,
        loadTeacherName,
        saveTeacherName,
        ensureStudentSession,
        findNamesForTaskCode,
        signInStudent,
        loadSignedInStudent,
        loadGuest,
        createGuest
    };
})();
