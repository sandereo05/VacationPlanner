import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn("Missing VITE_SUPABASE_URL or VITE_SUPABASE_KEY in .env");
}

export const supabase = createClient(supabaseUrl, supabaseKey);

export async function fetchUsers() {
  const { data, error } = await supabase.from("users").select("*");

  if (error) {
    console.error("Failed to fetch users:", error.message);
    throw error;
  }

  return data;
}

// Everyone who has joined one trip, oldest first.
export async function fetchTripMembers(tripId) {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("trip_id", tripId)
    .order("created_at");

  if (error) throw error;
  return data;
}

// Returns null when no trip has that code, so callers can tell a typo from a
// real trip instead of quietly creating one.
export async function fetchTrip(tripId) {
  const { data, error } = await supabase
    .from("trips")
    .select("*")
    .eq("id", tripId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// Picks an unused code. Only the create button should make a trip.
export async function createTrip() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = Math.random().toString(36).slice(2, 8).toUpperCase();

    const { data, error } = await supabase
      .from("trips")
      .insert({ id })
      .select()
      .single();

    if (!error) return data;
    if (error.code !== "23505") throw error; // 23505 = code already taken
  }

  throw new Error("Could not generate an unused trip ID");
}

// Joining twice with the same name returns the existing member.
export async function joinTrip(tripId, name) {
  const { data, error } = await supabase
    .from("users")
    .upsert({ trip_id: tripId, name }, { onConflict: "trip_id,name" })
    .select()
    .single();

  if (error) throw error;
  return data;
}

// All availability rows for a trip, joined back to the member who set them.
export async function fetchAvailability(tripId) {
  const { data, error } = await supabase
    .from("availability")
    .select("day, user_id, users!inner (trip_id)")
    .eq("users.trip_id", tripId);

  if (error) throw error;
  return data;
}

export async function setAvailable(userId, day) {
  const { error } = await supabase
    .from("availability")
    .upsert({ user_id: userId, day }, { onConflict: "user_id,day" });

  if (error) throw error;
}

export async function clearAvailable(userId, day) {
  const { error } = await supabase
    .from("availability")
    .delete()
    .eq("user_id", userId)
    .eq("day", day);

  if (error) throw error;
}

export async function fetchSuggestions(tripId) {
  const { data, error } = await supabase
    .from("suggestions")
    .select("*")
    .eq("trip_id", tripId)
    .order("created_at");

  if (error) throw error;
  return data;
}
