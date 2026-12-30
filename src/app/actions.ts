"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { deleteScreenshot } from "@/lib/browser";
import { inspectPortfolio } from "@/lib/crawler";
import { deletePortfolio, removeAndBlockDeveloper, updateCuration } from "@/lib/portfolios";
import type { ReviewFlag } from "@/lib/types";

export async function setReview(id: number, review: ReviewFlag) {
  if (!["unseen", "approved", "rejected"].includes(review)) return;
  updateCuration(id, { review });
  refresh();
}

export async function toggleFavorite(id: number, favorite: boolean) {
  updateCuration(id, { favorite });
  refresh();
}

export async function setRating(id: number, rating: number) {
  updateCuration(id, { rating });
  refresh();
}

export async function saveCuration(id: number, formData: FormData) {
  const tags = String(formData.get("tags") ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  updateCuration(id, {
    tags: [...new Set(tags)].slice(0, 30),
    notes: String(formData.get("notes") ?? "").slice(0, 10_000),
  });
  refresh();
}

export async function reinspect(id: number, screenshots: boolean) {
  await inspectPortfolio(id, screenshots);
  refresh();
}

export async function removePortfolio(id: number) {
  deleteScreenshot(deletePortfolio(id));
  redirect("/");
}

export async function removeAndBlock(developerId: number) {
  for (const shot of removeAndBlockDeveloper(developerId)) deleteScreenshot(shot);
  redirect("/");
}
