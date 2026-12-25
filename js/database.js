/*
Database: every call the app makes to Supabase for signing in, Classes,
Rosters, Tasks and Reference Maps. The rest are moving here one area at a time
(docs/specs/safer-changes.md).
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

    /* ---------- Classes ---------- */

    // The Teacher's Classes, without archived ones.
    async function loadClasses() {
        return dataFrom(
            await sb
                .from("classes")
                .select("*")
                .eq("active", true)
                .order("class_name", { ascending: true })
        ) || [];
    }

    // The Teacher's archived Class with this name, or null.
    async function findArchivedClass(teacherId, name) {
        return dataFrom(
            await sb
                .from("classes")
                .select("*")
                .eq("teacher_id", teacherId)
                .eq("class_name", name)
                .eq("active", false)
                .maybeSingle()
        );
    }

    // Throws an error with code 23505 if the Teacher has used the name before,
    // even for an archived Class. So does renameClass.
    async function createClass(teacherId, name) {
        return dataFrom(
            await sb
                .from("classes")
                .insert({
                    teacher_id: teacherId,
                    class_name: name,
                    active: true
                })
                .select()
                .single()
        );
    }

    async function renameClass(classId, name) {
        return dataFrom(
            await sb
                .from("classes")
                .update({ class_name: name })
                .eq("id", classId)
                .select()
                .single()
        );
    }

    async function setClassActive(classId, active) {
        dataFrom(
            await sb
                .from("classes")
                .update({ active })
                .eq("id", classId)
        );
    }

    const archiveClass = classId => setClassActive(classId, false);
    const restoreClass = classId => setClassActive(classId, true);

    // Returns false if nothing was deleted, such as when the Teacher no longer
    // has access to the Class.
    async function deleteClass(classId) {
        const deleted = dataFrom(
            await sb
                .from("classes")
                .delete()
                .eq("id", classId)
                .select("id")
        );

        return Boolean(deleted?.length);
    }

    /* ---------- Rosters ---------- */

    // A Class's Roster, by register number and then name.
    async function loadRoster(classId) {
        return dataFrom(
            await sb
                .from("students")
                .select("*")
                .eq("class_id", classId)
                .eq("active", true)
                .order("register_no", { ascending: true, nullsFirst: false })
                .order("student_name", { ascending: true })
        ) || [];
    }

    // Everyone on the Rosters of these Classes, in no particular order.
    async function loadStudents(classIds) {
        return dataFrom(
            await sb
                .from("students")
                .select("id,student_name,class_id,register_no")
                .in("class_id", classIds)
                .eq("active", true)
        ) || [];
    }

    // Everyone who has ever been on a Class's Roster. Removed students have
    // active set to false.
    async function loadEveryStudent(classId) {
        return dataFrom(
            await sb
                .from("students")
                .select("id,student_name,register_no,active")
                .eq("class_id", classId)
        ) || [];
    }

    // The student with this name in a Class, removed or not, or null.
    async function findStudentByName(classId, name) {
        return dataFrom(
            await sb
                .from("students")
                .select("*")
                .eq("class_id", classId)
                .eq("student_name", name)
                .maybeSingle()
        );
    }

    async function addStudents(students) {
        dataFrom(await sb.from("students").insert(students));
    }

    // Takes a student off the Roster, keeping their record and their maps.
    async function removeStudent(studentId) {
        dataFrom(
            await sb
                .from("students")
                .update({ active: false })
                .eq("id", studentId)
        );
    }

    async function restoreStudents(studentIds) {
        dataFrom(
            await sb
                .from("students")
                .update({ active: true })
                .in("id", studentIds)
        );
    }

    async function clearRegisterNumber(studentId) {
        dataFrom(
            await sb
                .from("students")
                .update({ register_no: null })
                .eq("id", studentId)
        );
    }

    // The Roster of the signed-in student's own Class.
    async function loadClassmates(classId) {
        return dataFrom(
            await sb.rpc("student_list_roster", { p_class_id: classId })
        ) || [];
    }

    /* ---------- Tasks ---------- */

    // The Teacher's Tasks, newest first.
    async function loadTasks() {
        return dataFrom(
            await sb
                .from("tasks")
                .select("*")
                .order("created_at", { ascending: false })
        ) || [];
    }

    // Throws an error with code 23505 if the Task Code is taken.
    async function createTask(task) {
        return dataFrom(
            await sb
                .from("tasks")
                .insert(task)
                .select()
                .single()
        );
    }

    // Returns the Task with its changes.
    async function updateTask(taskId, changes) {
        return dataFrom(
            await sb
                .from("tasks")
                .update(changes)
                .eq("id", taskId)
                .select()
                .single()
        );
    }

    // Returns false if nothing was deleted, such as when the Teacher no longer
    // has access to the Task.
    async function deleteTask(taskId) {
        const deleted = dataFrom(
            await sb
                .from("tasks")
                .delete()
                .eq("id", taskId)
                .select("id")
        );

        return Boolean(deleted?.length);
    }

    // The Classes a Task is set for.
    async function loadTaskClassIds(taskId) {
        const links = dataFrom(
            await sb
                .from("task_classes")
                .select("class_id")
                .eq("task_id", taskId)
        ) || [];

        return links.map(link => link.class_id);
    }

    // Leaves the Classes it is already set for as they are.
    async function addTaskToClasses(taskId, classIds) {
        dataFrom(
            await sb
                .from("task_classes")
                .upsert(
                    classIds.map(classId => ({
                        task_id: taskId,
                        class_id: classId
                    })),
                    {
                        onConflict: "task_id,class_id",
                        ignoreDuplicates: true
                    }
                )
        );
    }

    // Sets a Task for these Classes and no others.
    async function setTaskClasses(taskId, classIds) {
        if (classIds.length) {
            await addTaskToClasses(taskId, classIds);
        }

        const others = sb
            .from("task_classes")
            .delete()
            .eq("task_id", taskId);

        dataFrom(
            await (
                classIds.length
                    ? others.not("class_id", "in", `(${classIds.join(",")})`)
                    : others
            )
        );
    }

    // The Task with this code, if it is set for the student's Class, or null.
    async function findTaskForStudent(code, studentId) {
        return firstRow(
            dataFrom(
                await sb.rpc("student_get_task_by_code", {
                    p_code: code,
                    p_student_id: studentId
                })
            )
        );
    }

    // The Task with this code, if it allows Guests, or null.
    async function findTaskForGuest(code) {
        return firstRow(
            dataFrom(
                await sb.rpc("guest_get_task_by_code", { p_code: code })
            )
        );
    }

    /* ---------- Reference Maps ---------- */

    const referenceMaps = () => sb.storage.from(APP_CONFIG.referenceBucket);

    // An address for showing the image, which works for an hour.
    async function loadReferenceMapUrl(path) {
        const data = dataFrom(
            await referenceMaps().createSignedUrl(path, 3600)
        );

        return data?.signedUrl || "";
    }

    async function uploadReferenceMap(path, file) {
        dataFrom(
            await referenceMaps().upload(path, file, {
                upsert: false,
                contentType: file.type
            })
        );
    }

    async function deleteReferenceMap(path) {
        dataFrom(await referenceMaps().remove([path]));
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
        createGuest,
        loadClasses,
        findArchivedClass,
        createClass,
        renameClass,
        archiveClass,
        restoreClass,
        deleteClass,
        loadRoster,
        loadStudents,
        loadEveryStudent,
        findStudentByName,
        addStudents,
        removeStudent,
        restoreStudents,
        clearRegisterNumber,
        loadClassmates,
        loadTasks,
        createTask,
        updateTask,
        deleteTask,
        loadTaskClassIds,
        addTaskToClasses,
        setTaskClasses,
        findTaskForStudent,
        findTaskForGuest,
        loadReferenceMapUrl,
        uploadReferenceMap,
        deleteReferenceMap
    };
})();
