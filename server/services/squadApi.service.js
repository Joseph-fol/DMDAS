const getSquadBaseUrl = () => {
  const configured = String(process.env.SQUAD_BASE_URL || "").trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  const secretKey = String(process.env.SQUAD_SECRET_KEY || "").trim();
  if (secretKey.startsWith("live_sk_")) {
    return "https://api-d.squadco.com";
  }

  return "https://sandbox-api-d.squadco.com";
};

const squadRequest = async (path, { method = "GET", body } = {}) => {
  const secretKey = String(process.env.SQUAD_SECRET_KEY || "").trim();
  if (!secretKey) {
    const error = new Error("Squad payment gateway is not configured (missing SQUAD_SECRET_KEY).");
    error.statusCode = 500;
    throw error;
  }

  const response = await fetch(`${getSquadBaseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    const error = new Error(payload?.message || "Squad API request failed.");
    error.statusCode =
      response.status >= 400
        ? response.status
        : Number(payload?.status) >= 400
          ? Number(payload.status)
          : 502;
    error.gatewayPayload = payload;
    throw error;
  }

  return {
    ...payload,
    status: payload?.status ?? response.status,
  };
};

module.exports = { getSquadBaseUrl, squadRequest };
