/**
 * Transaction origins. Undo tracks only LOCAL_ORIGIN, so loading files, merging other
 * devices' edits and running migrations never land on the user's undo stack.
 */
export const LOCAL_ORIGIN = Symbol('haoua.local');
export const REMOTE_ORIGIN = Symbol('haoua.remote');
export const MIGRATION_ORIGIN = Symbol('haoua.migration');
/**
 * What Haoua records for the author rather than an edit of theirs, such as which parts went to
 * the studio in a recording list (stage AD): saved, never undone.
 */
export const RECORD_ORIGIN = Symbol('haoua.record');
