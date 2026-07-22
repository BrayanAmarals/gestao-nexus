import { supabase } from './supabase';

export type Row = { id: string;[key: string]: any };

// Monotonic id so concurrent subscriptions to the same table/user get distinct
// realtime channel names (multiple screens can watch the same table at once).
let channelSeq = 0;

/**
 * Data-access helpers over Supabase that mirror the ergonomics of the old
 * Firestore layer (collections scoped by userId, live snapshots via onSnapshot).
 *
 * Row access is scoped per-user by RLS at the database level, so the client
 * queries never need to send a userId filter for reads — the policies handle it.
 */

// One-shot fetch of every row the current user can see in a table.
export async function fetchRows(table: string): Promise<Row[]> {
    const { data, error } = await supabase.from(table).select('*');
    if (error) {
        console.error(`fetchRows(${table}):`, error.message);
        return [];
    }
    return (data ?? []) as Row[];
}

// Fetch rows matching an extra equality filter (e.g. a recurrence series).
export async function fetchWhere(table: string, column: string, value: any): Promise<Row[]> {
    const { data, error } = await supabase.from(table).select('*').eq(column, value);
    if (error) {
        console.error(`fetchWhere(${table}.${column}):`, error.message);
        return [];
    }
    return (data ?? []) as Row[];
}

/**
 * Live subscription that mirrors Firestore's onSnapshot: invokes `onData` with
 * the full current list immediately and again whenever any row for this user
 * changes. Returns an unsubscribe function.
 */
export function subscribeTable(
    table: string,
    userId: string,
    onData: (rows: Row[]) => void,
    onError?: (e: any) => void,
): () => void {
    let active = true;

    const load = async () => {
        const { data, error } = await supabase.from(table).select('*');
        if (!active) return;
        if (error) {
            console.error(`subscribeTable(${table}):`, error.message);
            onError?.(error);
            return;
        }
        onData((data ?? []) as Row[]);
    };

    // Initial snapshot.
    load();

    // Push updates on any insert/update/delete for this user's rows.
    const channel = supabase
        .channel(`realtime:${table}:${userId}:${channelSeq++}`)
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table, filter: `userId=eq.${userId}` },
            () => load(),
        )
        .subscribe();

    return () => {
        active = false;
        supabase.removeChannel(channel);
    };
}

// Insert a single row; returns the created row (with its generated id).
export async function insertRow(table: string, values: Record<string, any>): Promise<Row> {
    const { data, error } = await supabase.from(table).insert(values).select().single();
    if (error) throw error;
    return data as Row;
}

// Insert many rows at once (replaces Firestore writeBatch for creates).
export async function insertRows(table: string, values: Record<string, any>[]): Promise<Row[]> {
    if (values.length === 0) return [];
    const { data, error } = await supabase.from(table).insert(values).select();
    if (error) throw error;
    return (data ?? []) as Row[];
}

// Update a row by id.
export async function updateRow(table: string, id: string, values: Record<string, any>): Promise<void> {
    const { error } = await supabase.from(table).update(values).eq('id', id);
    if (error) throw error;
}

// Update every row matching a column equality (replaces batch series edits).
export async function updateWhere(
    table: string,
    column: string,
    value: any,
    values: Record<string, any>,
): Promise<void> {
    const { error } = await supabase.from(table).update(values).eq(column, value);
    if (error) throw error;
}

// Delete a row by id.
export async function deleteRow(table: string, id: string): Promise<void> {
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
}

// Delete every row matching a column equality (replaces batch series deletes).
export async function deleteWhere(table: string, column: string, value: any): Promise<void> {
    const { error } = await supabase.from(table).delete().eq(column, value);
    if (error) throw error;
}
