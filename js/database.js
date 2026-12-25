/*
Database: every call the app makes to Supabase. No other script may use sb,
and a test checks that.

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

    // The Teacher's archived Classes, in no particular order.
    async function loadArchivedClasses() {
        return dataFrom(
            await sb
                .from("classes")
                .select("*")
                .eq("active", false)
        ) || [];
    }

    // Throws an error with code 23505 if the Teacher has an active Class with
    // this name. So do renameClass and restoreClass, for the Teacher who
    // created the Class.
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

    async function archiveClass(classId, schoolYear) {
        dataFrom(
            await sb
                .from("classes")
                .update({ active: false, school_year: schoolYear })
                .eq("id", classId)
        );
    }

    // The school year is asked for again when the Class is next archived.
    async function restoreClass(classId) {
        dataFrom(
            await sb
                .from("classes")
                .update({ active: true, school_year: null })
                .eq("id", classId)
        );
    }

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

    // Sets a Task for some Classes and stops setting it for others. Any Class in
    // neither list, such as an archived one, stays as it is.
    async function setTaskClasses(taskId, classIds, removedClassIds) {
        if (classIds.length) {
            await addTaskToClasses(taskId, classIds);
        }

        if (removedClassIds.length) {
            dataFrom(
                await sb
                    .from("task_classes")
                    .delete()
                    .eq("task_id", taskId)
                    .in("class_id", removedClassIds)
            );
        }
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

    /* ---------- Projects: students and Guests ---------- */

    /*
    Many database functions come as a pair: one for a Roster student, which
    takes the student, and one for a Guest, which goes by their session.
    studentId is null for a Guest.
    */
    async function callFor(studentId, name, args = {}) {
        return dataFrom(
            await (
                studentId === null
                    ? sb.rpc(`guest_${name}`, args)
                    : sb.rpc(`student_${name}`, { ...args, p_student_id: studentId })
            )
        );
    }

    async function call(name, args) {
        return dataFrom(await sb.rpc(name, args));
    }

    // A list of rows, from a function that may answer with one row or none.
    async function callForRows(name, args) {
        const data = await call(name, args);

        return data == null ? [] : [].concat(data);
    }

    // Everything for My Projects.
    async function loadProjects(studentId) {
        const projects = await callFor(studentId, "project_history");

        return Array.isArray(projects) ? projects : [];
    }

    // The Project with its Task, map and Group, or null.
    async function loadProject(projectId, studentId) {
        return firstRow(
            await callFor(studentId, "load_project", { p_submission_id: projectId })
        );
    }

    /*
    Returns the Project's status. Throws an error whose message includes
    PROJECT_HANDED_IN or EDIT_LOCK_REQUIRED if this device may not save it.
    */
    async function saveProject({ projectId, studentId, map, handIn, editorToken }) {
        return callFor(studentId, "save_project_locked", {
            p_submission_id: projectId,
            p_map_data: map,
            p_submit: handIn,
            p_editor_token: editorToken
        });
    }

    // These four return the new Project's id.
    async function startGuestProject(code) {
        return call("guest_start_project", { p_task_code: code });
    }

    async function startGroupProject(code, studentId, memberIds) {
        return call("student_start_group_project", {
            p_task_code: code,
            p_student_id: studentId,
            p_member_ids: memberIds
        });
    }

    async function startGuestFollowOnProject(code) {
        return firstRow(
            await call("guest_start_follow_on_project", { p_task_code: code })
        );
    }

    async function startFollowOnProject(code, studentId, memberIds) {
        return firstRow(
            await call("student_start_follow_on_project", {
                p_task_code: code,
                p_student_id: studentId,
                p_member_ids: memberIds
            })
        );
    }

    /* ---------- The Editor and Edit Requests ---------- */

    // Whether this device is now the Editor, and who is if it isn't.
    async function becomeEditor(projectId, editorToken) {
        return firstRow(
            await call("claim_submission_edit_lock", {
                p_submission_id: projectId,
                p_editor_token: editorToken
            })
        );
    }

    // Returns false if this device is no longer the Editor.
    async function stayEditor(projectId, editorToken) {
        return Boolean(
            await call("renew_submission_edit_lock", {
                p_submission_id: projectId,
                p_editor_token: editorToken
            })
        );
    }

    async function stopBeingEditor(projectId, editorToken) {
        await call("release_submission_edit_lock", {
            p_submission_id: projectId,
            p_editor_token: editorToken
        });
    }

    // Whose turn it is, and any Edit Request waiting for an answer.
    async function checkEditRequest(projectId, editorToken) {
        return firstRow(
            await call("student_check_edit_request", {
                p_submission_id: projectId,
                p_editor_token: editorToken
            })
        );
    }

    // Returns "free" when nobody is drawing, "waiting" once the Editor is
    // asked, or something else when someone asked first.
    async function askToDraw(projectId, editorToken) {
        return call("student_ask_to_draw", {
            p_submission_id: projectId,
            p_editor_token: editorToken
        });
    }

    // Returns "granted", "refused", or something else when they have gone.
    async function answerEditRequest(projectId, editorToken, handOver) {
        return call("student_answer_edit_request", {
            p_submission_id: projectId,
            p_editor_token: editorToken,
            p_hand_over: handOver
        });
    }

    async function cancelEditRequest(projectId, editorToken) {
        await call("student_cancel_edit_request", {
            p_submission_id: projectId,
            p_editor_token: editorToken
        });
    }

    /* ---------- Revised Maps ---------- */

    // Which Submission this is, and the ones before and after it, or null.
    async function loadRevisionInfo(projectId, studentId) {
        return firstRow(
            await callFor(studentId, "get_revision_info", { p_submission_id: projectId })
        );
    }

    // Returns the Revised Map's id.
    async function startRevisedMap(projectId, studentId) {
        return callFor(studentId, "start_corrections", { p_submission_id: projectId });
    }

    /* ---------- Follow-on Tasks ---------- */

    // Whether the class has moved on to a Follow-on Task of this map's Task.
    async function hasFollowOnTask(projectId) {
        return firstRow(
            await call("task_has_follow_on", { p_submission_id: projectId })
        ) === true;
    }

    // Copies the earlier map into a Follow-on map that is still empty.
    async function fillEmptyFollowOnProject(projectId) {
        await call("follow_on_fill_empty_project", { p_submission_id: projectId });
    }

    // The earlier map a Follow-on Task would start from. studentId is null for
    // a Guest.
    async function loadFollowOnStartInfo(code, studentId) {
        return firstRow(
            await call("follow_on_start_info", {
                p_task_code: code,
                p_student_id: studentId
            })
        );
    }

    async function loadGroupsToJoin(code, studentId) {
        return callForRows("student_list_follow_on_groups", {
            p_task_code: code,
            p_student_id: studentId
        });
    }

    // Returns the Group's Project's id.
    async function joinGroup(code, studentId, projectId) {
        return firstRow(
            await call("student_join_follow_on_group", {
                p_task_code: code,
                p_student_id: studentId,
                p_submission_id: projectId
            })
        );
    }

    // Classmates with no Project for this Task yet.
    async function loadFreeClassmates(code, studentId) {
        return callForRows("student_list_follow_on_free", {
            p_task_code: code,
            p_student_id: studentId
        });
    }

    async function addGroupmate(projectId, studentId, newMemberId) {
        await call("student_add_groupmate", {
            p_submission_id: projectId,
            p_student_id: studentId,
            p_new_member_id: newMemberId
        });
    }

    // The Tasks before and after this Project's Task, or null.
    async function loadTaskLinks(projectId) {
        return firstRow(
            await call("project_task_links", { p_submission_ids: [projectId] })
        );
    }

    /* ---------- Projects: Teachers ---------- */

    // Every Project for a Task, without the maps.
    async function loadTaskProjects(taskId) {
        return dataFrom(
            await sb
                .from("submissions")
                .select(
                    "id,student_name,class_name,group_name,status,updated_at," +
                    "submitted_at,submission_number,class_id,primary_student_id"
                )
                .eq("task_id", taskId)
        ) || [];
    }

    // Which students are in each Project for a Task.
    async function loadTaskMembers(taskId) {
        return dataFrom(
            await sb
                .from("submission_members")
                .select("submission_id,student_id")
                .eq("task_id", taskId)
        ) || [];
    }

    async function loadProjectMembers(projectIds) {
        return dataFrom(
            await sb
                .from("submission_members")
                .select("submission_id,student_id")
                .in("submission_id", projectIds)
        ) || [];
    }

    async function loadProjectMaps(projectIds) {
        return dataFrom(
            await sb
                .from("submissions")
                .select("id,updated_at,map_data")
                .in("id", projectIds)
        ) || [];
    }

    async function loadProjectToMark(projectId) {
        return dataFrom(
            await sb
                .from("submissions")
                .select("*")
                .eq("id", projectId)
                .single()
        );
    }

    // Only what changes while a student draws.
    async function loadProjectChanges(projectId) {
        return dataFrom(
            await sb
                .from("submissions")
                .select("id,status,submitted_at,updated_at,map_data")
                .eq("id", projectId)
                .single()
        );
    }

    // The map a Follow-on Project was copied from, or null.
    async function loadEarlierProject(projectId) {
        return dataFrom(
            await sb
                .from("submissions")
                .select("map_data, task_id")
                .eq("id", projectId)
                .maybeSingle()
        );
    }

    async function hasRevisedMap(projectId) {
        const revisedMaps = dataFrom(
            await sb
                .from("submissions")
                .select("id")
                .eq("parent_submission_id", projectId)
        );

        return Boolean(revisedMaps?.length);
    }

    const handedInNow = () => ({
        status: "submitted",
        submitted_at: new Date().toISOString()
    });

    // Hands in a map for the student, and returns the Project.
    async function handInProject(projectId) {
        return dataFrom(
            await sb
                .from("submissions")
                .update(handedInNow())
                .eq("id", projectId)
                .select()
                .single()
        );
    }

    // Leaves alone any that were handed in meanwhile.
    async function handInDrafts(projectIds) {
        dataFrom(
            await sb
                .from("submissions")
                .update(handedInNow())
                .in("id", projectIds)
                .eq("status", "draft")
        );
    }

    async function findProjectIdsByClass(classId) {
        const projects = dataFrom(
            await sb
                .from("submissions")
                .select("id")
                .eq("class_id", classId)
        ) || [];

        return projects.map(project => project.id);
    }

    async function findProjectIdsByStudents(studentIds) {
        const members = dataFrom(
            await sb
                .from("submission_members")
                .select("submission_id")
                .in("student_id", studentIds)
        ) || [];

        return members.map(member => member.submission_id);
    }

    /*
    Everything the year-end summary of a Class needs. Supabase returns at most
    1,000 rows at a time without saying there are more, so the long lists are
    read in pages, and long lists of ids are asked for in parts.
    */
    async function loadClassRecord(classId) {
        const PAGE = 1000;
        const PART = 100;

        async function everyRow(query) {
            const rows = [];

            for (;;) {
                const page = dataFrom(
                    await query().range(rows.length, rows.length + PAGE - 1)
                ) || [];

                rows.push(...page);

                if (page.length < PAGE) {
                    return rows;
                }
            }
        }

        async function inParts(ids, query) {
            const rows = [];

            for (let start = 0; start < ids.length; start += PART) {
                const part = ids.slice(start, start + PART);

                rows.push(...await everyRow(() => query(part)));
            }

            return rows;
        }

        const projectRows = () =>
            sb
                .from("submissions")
                .select(
                    "id,task_id,group_name,status,submitted_at," +
                    "submission_number,primary_student_id"
                )
                .order("id");

        const [students, tasks, links, ownProjects] = await Promise.all([
            loadEveryStudent(classId),
            loadTasks(),
            everyRow(() =>
                sb
                    .from("task_classes")
                    .select("task_id")
                    .eq("class_id", classId)
                    .order("task_id")
            ),
            everyRow(() => projectRows().eq("class_id", classId))
        ]);

        const members = await inParts(
            students.map(student => student.id),
            ids =>
                sb
                    .from("submission_members")
                    .select("submission_id,student_id")
                    .in("student_id", ids)
                    .order("submission_id")
                    .order("student_id")
        );

        // Projects a student is in that aren't recorded under this Class.
        const known = new Set(ownProjects.map(project => project.id));
        const others = [...new Set(members.map(member => member.submission_id))]
            .filter(id => !known.has(id));

        const projects = [
            ...ownProjects,
            ...await inParts(others, ids => projectRows().in("id", ids))
        ];

        const reviews = await inParts(
            projects.map(project => project.id),
            ids =>
                sb
                    .from("submission_reviews")
                    .select("submission_id,verdict,teacher_feedback,updated_at")
                    .in("submission_id", ids)
                    .order("submission_id")
        );

        return {
            students,
            tasks: tasks.reverse(),
            taskIds: links.map(link => link.task_id),
            projects,
            members,
            reviews
        };
    }

    // The database deletes their Reviews and members with them.
    async function deleteProjects(projectIds) {
        dataFrom(
            await sb
                .from("submissions")
                .delete()
                .in("id", projectIds)
        );
    }

    async function deleteReviewsAndMembers(projectIds) {
        for (const table of ["submission_reviews", "submission_members"]) {
            dataFrom(
                await sb
                    .from(table)
                    .delete()
                    .in("submission_id", projectIds)
            );
        }
    }

    async function deleteProject(projectId) {
        await deleteReviewsAndMembers([projectId]);
        await deleteProjects([projectId]);
    }

    async function deleteTaskProjects(taskId) {
        const projects = dataFrom(
            await sb
                .from("submissions")
                .select("id")
                .eq("task_id", taskId)
        );

        if (projects?.length) {
            await deleteReviewsAndMembers(projects.map(project => project.id));
        }

        dataFrom(
            await sb
                .from("submissions")
                .delete()
                .eq("task_id", taskId)
        );
    }

    /* ---------- Reviews ---------- */

    // A student's own Review, or null.
    async function loadReviewForStudent(projectId, studentId) {
        return firstRow(
            await callFor(studentId, "get_review", { p_submission_id: projectId })
        );
    }

    // "approved", "returned", or null when there is no Review.
    async function loadReviewVerdict(projectId) {
        return firstRow(
            await call("review_verdict", { p_submission_id: projectId })
        );
    }

    async function loadReview(projectId) {
        return dataFrom(
            await sb
                .from("submission_reviews")
                .select("*")
                .eq("submission_id", projectId)
                .maybeSingle()
        );
    }

    async function loadReviews(projectIds) {
        if (!projectIds.length) {
            return [];
        }

        return dataFrom(
            await sb
                .from("submission_reviews")
                .select("submission_id,teacher_feedback,teacher_annotations,updated_at")
                .in("submission_id", projectIds)
        ) || [];
    }

    // Which of these Projects have a Review.
    async function findReviewed(projectIds) {
        if (!projectIds.length) {
            return [];
        }

        return dataFrom(
            await sb
                .from("submission_reviews")
                .select("submission_id")
                .in("submission_id", projectIds)
        ) || [];
    }

    // Replaces any Review the Project has. Returns when it was saved.
    async function saveReview(review) {
        const updated_at = new Date().toISOString();
        const saved = dataFrom(
            await sb
                .from("submission_reviews")
                .upsert({ ...review, updated_at }, { onConflict: "submission_id" })
                .select("updated_at")
                .single()
        );

        return saved?.updated_at ?? updated_at;
    }

    // Approves each with no comments. Someone may have Reviewed one meanwhile:
    // theirs is kept.
    async function approveProjects(projectIds, teacherId) {
        const updated_at = new Date().toISOString();

        dataFrom(
            await sb
                .from("submission_reviews")
                .upsert(
                    projectIds.map(id => ({
                        submission_id: id,
                        teacher_id: teacherId,
                        teacher_feedback: "",
                        teacher_annotations: [],
                        verdict: "approved",
                        updated_at
                    })),
                    { onConflict: "submission_id", ignoreDuplicates: true }
                )
        );
    }

    /* ---------- App Feedback ---------- */

    async function uploadAppFeedbackScreenshot(path, file) {
        dataFrom(
            await sb.storage
                .from("app-feedback")
                .upload(path, file, { contentType: file.type })
        );
    }

    async function sendAppFeedback(feedback) {
        dataFrom(await sb.from("app_feedback").insert(feedback));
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
        loadArchivedClasses,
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
        deleteReferenceMap,
        loadProjects,
        loadProject,
        saveProject,
        startGuestProject,
        startGroupProject,
        startGuestFollowOnProject,
        startFollowOnProject,
        becomeEditor,
        stayEditor,
        stopBeingEditor,
        checkEditRequest,
        askToDraw,
        answerEditRequest,
        cancelEditRequest,
        loadRevisionInfo,
        startRevisedMap,
        hasFollowOnTask,
        fillEmptyFollowOnProject,
        loadFollowOnStartInfo,
        loadGroupsToJoin,
        joinGroup,
        loadFreeClassmates,
        addGroupmate,
        loadTaskLinks,
        loadTaskProjects,
        loadTaskMembers,
        loadProjectMembers,
        loadProjectMaps,
        loadProjectToMark,
        loadProjectChanges,
        loadEarlierProject,
        hasRevisedMap,
        handInProject,
        handInDrafts,
        findProjectIdsByClass,
        findProjectIdsByStudents,
        loadClassRecord,
        deleteProjects,
        deleteProject,
        deleteTaskProjects,
        loadReviewForStudent,
        loadReviewVerdict,
        loadReview,
        loadReviews,
        findReviewed,
        saveReview,
        approveProjects,
        uploadAppFeedbackScreenshot,
        sendAppFeedback
    };
})();
