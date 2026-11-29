import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const CHUNK_SIZE = 400;

const secureSessionStorage = {
  async getItem(key) {
    const countValue = await SecureStore.getItemAsync(key + ".chunks");
    if (!countValue) return SecureStore.getItemAsync(key);
    const count = Number(countValue);
    if (!Number.isInteger(count) || count < 1 || count > 20) {
      await this.removeItem(key);
      return null;
    }
    const parts = [];
    for (let index = 0; index < count; index += 1) {
      const part = await SecureStore.getItemAsync(key + "." + index);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join("");
  },

  async setItem(key, value) {
    const chars = Array.from(String(value));
    const parts = [];
    for (let index = 0; index < chars.length; index += CHUNK_SIZE) {
      parts.push(chars.slice(index, index + CHUNK_SIZE).join(""));
    }
    if (parts.length > 20) throw new Error("DYNEX session data is too large for secure device storage.");
    const oldCount = Number(await SecureStore.getItemAsync(key + ".chunks") || 0);
    for (let index = 0; index < parts.length; index += 1) {
      await SecureStore.setItemAsync(key + "." + index, parts[index]);
    }
    await SecureStore.setItemAsync(key + ".chunks", String(parts.length));
    for (let index = parts.length; index < oldCount; index += 1) {
      await SecureStore.deleteItemAsync(key + "." + index);
    }
    await SecureStore.deleteItemAsync(key);
  },

  async removeItem(key) {
    const count = Number(await SecureStore.getItemAsync(key + ".chunks") || 0);
    for (let index = 0; index < Math.min(count, 20); index += 1) {
      await SecureStore.deleteItemAsync(key + "." + index);
    }
    await SecureStore.deleteItemAsync(key + ".chunks");
    await SecureStore.deleteItemAsync(key);
  }
};

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: secureSessionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: "pkce"
      }
    })
  : null;

export const isSupabaseConfigured = Boolean(supabase);