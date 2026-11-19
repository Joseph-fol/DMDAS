const getRepTier = (semester) => {
  const activeSemester =
    semester ||
    process.env.CURRENT_SEMESTER ||
    "Harmattan";

  if (activeSemester === "Rain") {
    const feePercentage = Number(
      process.env.REP_PLATFORM_FEE_PERCENT || 1.37,
    );

    return {
      name: "Paid tier",
      feePercentage,
      isFree: false,
      activeSemester,
    };
  }

  return {
    name: "Free tier",
    feePercentage: 0,
    isFree: true,
    activeSemester,
  };
};

const syncRepTierSubaccount = async (rep) => {
  const subaccountCode = rep.settlementAccount?.subaccountCode;
  if (!subaccountCode || !process.env.PAYSTACK_SECRET_KEY) {
    return getRepTier();
  }

  const tier = getRepTier();

  try {
    const response = await fetch(
      `https://api.paystack.co/subaccount/${encodeURIComponent(subaccountCode)}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          business_name: `${rep.fullName} - DMDAS`,
          settlement_bank: rep.settlementAccount.bankCode,
          account_number: rep.settlementAccount.accountNumber,
          percentage_charge: tier.feePercentage,
        }),
      },
    );
    await response.json();

    if (!response.ok) {
      console.error("Could not synchronize the rep tier with Paystack.");
    }
  } catch (error) {
    console.error("Error synchronizing rep tier:", error.message);
  }

  return tier;
};

module.exports = { getRepTier, syncRepTierSubaccount };
