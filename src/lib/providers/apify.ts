// Apify compass/google-maps-reviews-scraper. Optional: without APIFY_TOKEN
// the review signals stay unverified and the operator confirms manually.

export interface FetchedReview {
  author: string;
  rating: number;
  text: string;
  reviewDate: string; // ISO
  ownerResponse: string;
  language: string;
}

export function apifyConfigured(): boolean {
  return Boolean(process.env.APIFY_TOKEN);
}

export async function fetchReviews(
  placeQuery: string,
  maxReviews = 30,
): Promise<FetchedReview[] | null> {
  const token = process.env.APIFY_TOKEN;
  if (!token) return null;
  const run = await fetch(
    // run-sync-get-dataset-items blocks until the actor finishes (small runs only)
    "https://api.apify.com/v2/acts/compass~google-maps-reviews-scraper/run-sync-get-dataset-items?timeout=300",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        searchStringsArray: [placeQuery],
        maxReviews,
        reviewsSort: "newest",
        language: "de",
      }),
    },
  );
  if (!run.ok) return null;
  const items = (await run.json()) as Record<string, unknown>[];
  return items
    .filter((i) => typeof i.text === "string" || typeof i.stars === "number")
    .map((i) => ({
      author: String(i.name ?? i.reviewerName ?? "Reviewer"),
      rating: Number(i.stars ?? 0),
      text: String(i.text ?? ""),
      reviewDate: String(i.publishedAtDate ?? i.publishAt ?? ""),
      ownerResponse: String(i.responseFromOwnerText ?? ""),
      language: String(i.originalLanguage ?? i.language ?? ""),
    }));
}
