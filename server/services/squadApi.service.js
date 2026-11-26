const getSquadBaseUrl = () =>
  (process.env.SQUAD_BASE_URL || "https://sandbox-api-d.squadco.com").replace(/\/+$/, "");

const squadRequest = (path, { method = "GET", body } = {}) => {
  if (!process.env.SQUAD_SECRET_KEY) {
    const error = new Error("Payment service is not configured.");
    error.statusCode = 500;
    return Promise.reject(error);
  }

  return fetch(`${getSquadBaseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.SQUAD_SECRET_KEY}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).then((response) =>
    response.json().then((payload) => {
      if (!response.ok || payload?.success === false) {
        const error = new Error(payload?.message || "Squad API request failed.");
        error.statusCode =
          response.status >= 400
            ? response.status
            : Number(payload?.status) >= 400
              ? Number(payload.status)
              : 502;
        throw error;
      }

      return {
        ...payload,
        status: payload?.status ?? response.status,
      };
    }),
  );
};

module.exports = { squadRequest };
