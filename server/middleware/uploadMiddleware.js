const multer = require("multer");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (!file || !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new Error("Only JPEG, PNG, or WebP image files are allowed.")
      );
    }
    cb(null, true);
  },
});

function uploadSingleImage(fieldName) {
  const middleware = upload.single(fieldName);

  return (req, res, next) => {
    middleware(req, res, (err) => {
      if (!err) {
        return next();
      }

      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            success: false,
            message: "Image size must not exceed 5MB.",
          });
        }
        return res.status(400).json({
          success: false,
          message: err.message || "Invalid file upload.",
        });
      }

      return res.status(400).json({
        success: false,
        message: err.message || "Unsupported file format.",
      });
    });
  };
}

module.exports = {
  upload,
  uploadSingleImage,
  ALLOWED_MIME_TYPES,
  MAX_IMAGE_BYTES,
};
