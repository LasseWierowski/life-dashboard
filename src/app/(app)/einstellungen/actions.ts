"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { str } from "@/lib/form";
import { saveSettings, START_PAGES, type Theme, THEMES } from "@/lib/settings";

export async function saveSettingsAction(f: FormData) {
  await requireUser();
  const theme = str(f, "theme");
  const startPage = str(f, "startPage");
  await saveSettings("ui", {
    name: str(f, "name").slice(0, 40),
    theme: (THEMES as readonly string[]).includes(theme) ? (theme as Theme) : "system",
    greetByName: f.get("greetByName") != null,
    startPage: (START_PAGES as readonly string[]).includes(startPage) ? startPage : "/",
    weeklyReview: f.get("weeklyReview") != null,
    monthlyReview: f.get("monthlyReview") != null,
  });
  revalidatePath("/", "layout");
}
