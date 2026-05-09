import { getSupabaseClient, hasSupabaseConfig } from "./supabaseClient";

let cachedClient;

export function getBase44Client() {
  if (cachedClient !== undefined) {
    return cachedClient;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    cachedClient = null;
    return cachedClient;
  }

  cachedClient = {
    auth: supabase.auth,
    functions: {
      invoke: async (functionName, payload = {}) => {
        const { data, error } = await supabase.functions.invoke(functionName, { body: payload });
        if (error) {
          throw error;
        }
        return data;
      },
    },
  };

  return cachedClient;
}

export function hasBase44ClientConfig() {
  return hasSupabaseConfig();
}
