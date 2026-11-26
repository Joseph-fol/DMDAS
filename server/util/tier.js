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

module.exports = { getRepTier };
