const { body, validationResult } = require("express-validator");

const nameValidation = (field, label) =>
  body(field)
    .trim()
    .notEmpty()
    .withMessage(`${label} is required`)
    .isLength({ min: 2, max: 100 })
    .withMessage(`${label} must be between 2 and 100 characters`)
    .matches(/^[\p{L}\d][\p{L}\d .,'&()/-]*$/u)
    .withMessage(`${label} contains invalid characters`);

const emailValidation = body("email")
  .isString()
  .withMessage("Email must be a string")
  .bail()
  .trim()
  .notEmpty()
  .withMessage("Email is required")
  .isEmail()
  .withMessage("Please provide a valid email address")
  .normalizeEmail();

const pinValidation = (field, label, requireString = false) => {
  const validator = body(field);

  if (requireString) {
    validator
      .isString()
      .withMessage(`${label} must be a string`)
      .bail();
  }

  return validator
    .trim()
    .notEmpty()
    .withMessage(`${label} is required`)
    .isLength({ min: 6, max: 6 })
    .withMessage(`${label} must be exactly 6 digits`)
    .isNumeric()
    .withMessage(`${label} must contain only digits`);
};

const normalizeNigerianPhoneNumber = (rawValue) => {
  const cleaned = String(rawValue || "")
    .trim()
    .replace(/[\s()-]/g, "");

  if (/^0\d{10}$/.test(cleaned)) {
    return cleaned;
  }

  // Handle +234081..., 234081..., +23481..., and 23481... inputs uniformly.
  const withoutCountry = cleaned.replace(/^\+?2340?/, "");
  if (/^\+?2340?\d{10}$/.test(cleaned) && /^\d{10}$/.test(withoutCountry)) {
    return `0${withoutCountry}`;
  }

  return cleaned;
};

const phoneValidation = body("phoneNumber")
  .customSanitizer(normalizeNigerianPhoneNumber)
  .notEmpty()
  .withMessage("WhatsApp phone number is required")
  .matches(/^0\d{10}$/)
  .withMessage(
    "Enter a valid Nigerian phone number (e.g., 08123456789 or +2348123456789)"
  );

const validateSignup = [
  nameValidation("fullName", "Full name"),
  emailValidation,
  body("matricNumber")
    .trim()
    .notEmpty()
    .withMessage("Matric number is required")
    .isLength({ min: 2, max: 30 })
    .withMessage("Matric number must be between 2 and 30 characters")
    .matches(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/)
    .withMessage("Matric number contains invalid characters")
    .toUpperCase(),
  nameValidation("department", "Department"),
  phoneValidation,
  body("level")
    .trim()
    .notEmpty()
    .withMessage("Academic level is required")
    .matches(/^(?:100|200|300|400|500)(?:\s*Level)?$/i)
    .withMessage("Academic level must be 100, 200, 300, 400, or 500"),
  pinValidation("pin", "PIN"),
  body("role")
    .trim()
    .notEmpty()
    .withMessage("Role is required")
    .isIn(["student", "rep"])
    .withMessage("Role must be either student or rep"),
];

const signinValidation = [
  body("matricNumber")
    .isString()
    .withMessage("Matric number must be a string")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Matric number is required")
    .isLength({ min: 2, max: 30 })
    .withMessage("Matric number must be between 2 and 30 characters")
    .matches(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/)
    .withMessage("Matric number contains invalid characters")
    .toUpperCase(),
  pinValidation("pin", "PIN", true),
];

const requestPinValidation = [emailValidation];

const resetPinValidation = [
  body("otp")
    .isString()
    .withMessage("OTP must be a string")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("OTP is required")
    .isLength({ min: 6, max: 6 })
    .withMessage("OTP must be exactly 6 digits")
    .isNumeric()
    .withMessage("OTP must contain only digits"),
  pinValidation("newPin", "New PIN", true),
  pinValidation("confirmPin", "Confirm PIN", true),
  body("confirmPin").custom((value, { req }) => {
    if (value !== req.body.newPin) {
      throw new Error("New PIN and confirm PIN do not match");
    }
    return true;
  }),
];

const updatePinValidation = [
  pinValidation("currentPin", "Current PIN"),
  pinValidation("newPin", "New PIN"),
  pinValidation("confirmNewPin", "Confirm PIN"),
  body("confirmNewPin").custom((value, { req }) => {
    if (value !== req.body.newPin) {
      throw new Error("New PIN and confirm PIN do not match");
    }
    return true;
  }),
];

const updateProfileValidation = [
  nameValidation("fullName", "Full name"),
  emailValidation,
  body("matricNumber")
    .trim()
    .notEmpty()
    .withMessage("Matric number is required")
    .matches(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/)
    .withMessage("Matric number contains invalid characters")
    .toUpperCase(),
  nameValidation("department", "Department"),
  phoneValidation,
  body("level")
    .trim()
    .notEmpty()
    .withMessage("Academic level is required")
    .matches(/^(?:100|200|300|400|500)(?:\s*Level)?$/i)
    .withMessage("Academic level must be 100, 200, 300, 400, or 500"),
];

const checkErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formattedErrors = errors
      .array()
      .map(({ path, msg }) => ({ field: path, message: msg }));
    const summaryMessage =
      formattedErrors.length === 1
        ? formattedErrors[0].message
        : `Please fix the following: ${formattedErrors
            .map((item) => item.message)
            .join("; ")}`;

    return res.status(400).json({
      message: summaryMessage,
      errors: formattedErrors,
    });
  }

  next();
};

module.exports = {
  validateSignup,
  signinValidation,
  requestPinValidation,
  resetPinValidation,
  updatePinValidation,
  updateProfileValidation,
  checkErrors,
};
