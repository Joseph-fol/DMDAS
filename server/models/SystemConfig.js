const mongoose = require("mongoose");

const systemConfigSchema = new mongoose.Schema(
  {
    minMatricYear: {
      type: Number,
      default: 2022,
      min: 1990,
      max: 2100,
    },
    maxMatricYear: {
      type: Number,
      default: 2026,
      min: 1990,
      max: 2100,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

const SystemConfig =
  mongoose.models.SystemConfig ||
  mongoose.model("SystemConfig", systemConfigSchema);

/**
 * Fetches the singleton SystemConfig document, automatically creating one
 * with default matric year bounds if none exists yet.
 */
async function getOrCreateSystemConfig() {
  let config = await SystemConfig.findOne();
  if (!config) {
    config = await SystemConfig.create({
      minMatricYear: 2022,
      maxMatricYear: 2026,
    });
  }
  return config;
}

module.exports = {
  SystemConfig,
  getOrCreateSystemConfig,
};
