import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

// Supabase project: App Rotina (gestao-nexus)
const supabaseUrl = 'https://vwqwkwwgabvsunekujej.supabase.co';
const supabaseAnonKey = 'sb_publishable_YivPMDIYOc3cF9Vibp3PPA_BMwxkbu4';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        // On native, persist the session in AsyncStorage.
        // On web, supabase-js falls back to localStorage automatically.
        storage: Platform.OS === 'web' ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
});
