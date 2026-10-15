/**
 * Transaction origins. Undo tracks only LOCAL_ORIGIN, so loading files, merging other
 * devices' edits and running migrations never land on the user's undo stack.
 */
export const LOCAL_ORIGIN = Symbol('haoua.local');
export const REMOTE_ORIGIN = Symbol('haoua.remote');
export const MIGRATION_ORIGIN = Symbol('haoua.migration');
