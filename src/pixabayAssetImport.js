async function readPixabayJsonResponse(response) {
  let payload = null;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload?.error ||
      payload?.message ||
      `Pixabay request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return payload;
}

function buildPixabayQueryString(query, options = {}) {
  const params = new URLSearchParams();
  const searchQuery = String(query || "").trim();

  if (searchQuery) {
    params.set("q", searchQuery);
  }

  params.set("type", String(options.type || "video"));

  if (options.page) {
    params.set("page", String(options.page));
  }

  if (options.perPage) {
    params.set("perPage", String(options.perPage));
  }

  return params.toString();
}

export async function searchPixabayAssets(query, options = {}) {
  const queryString = buildPixabayQueryString(query, options);
  const response = await fetch(`/api/pixabay/search?${queryString}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
  });

  return readPixabayJsonResponse(response);
}

export async function importPixabayAsset(payload) {
  const response = await fetch("/api/pixabay/import", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload || {}),
  });

  return readPixabayJsonResponse(response);
}
